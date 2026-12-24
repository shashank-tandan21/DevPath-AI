"""Finds out what a video says: its title and description, and its transcript if one can be had."""
import asyncio
import html
import logging
import re
import tempfile
from pathlib import Path

import httpx
import yt_dlp
from openai import AsyncOpenAI
from youtube_transcript_api import NoTranscriptFound, YouTubeTranscriptApi

from .source import Source

log = logging.getLogger("devpath")


def extract_video_id(url: str) -> str | None:
    match = re.match(r".*(?:youtu.be/|v/|u/\w/|embed/|watch\?v=|&v=|shorts/|live/)([^#&?]*)", url or "")
    return match[1] if match and re.fullmatch(r"[\w-]{11}", match[1], re.ASCII) else None


async def _read_page(video_id: str) -> tuple[str, str]:
    title, description = "Unknown Title", "No description available."
    try:
        async with httpx.AsyncClient(follow_redirects=True, timeout=20) as client:
            page = (await client.get(f"https://www.youtube.com/watch?v={video_id}")).text
        if match := re.search(r"<title>(.*?)</title>", page):
            title = html.unescape(match[1]).removesuffix(" - YouTube").strip() or title
        if match := re.search(r'<meta\s+name="description"\s+content="([^"]*)"', page, re.IGNORECASE):
            description = html.unescape(match[1]).strip() or description
    except httpx.HTTPError as error:
        log.warning("Could not read the video page: %r", error)
    return title, description


def _read_captions(video_id: str) -> str:
    available = YouTubeTranscriptApi().list(video_id)
    try:
        captions = available.find_transcript(["en", "en-US", "en-GB"])
    except NoTranscriptFound:
        captions = next(iter(available))
    text = " ".join(line.text for line in captions.fetch()).strip()
    if not text:
        raise ValueError("The captions are empty")
    return text


def _download_audio(video_id: str, folder: str) -> Path:
    options = {"format": "bestaudio[ext=m4a]/bestaudio", "outtmpl": f"{folder}/audio.%(ext)s", "quiet": True, "noprogress": True, "js_runtimes": {"deno": {}, "node": {}}}
    with yt_dlp.YoutubeDL(options) as downloader:
        downloader.download([f"https://www.youtube.com/watch?v={video_id}"])
    return next(Path(folder).iterdir())


async def _transcribe_audio(video_id: str, client: AsyncOpenAI) -> str:
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        audio = await asyncio.to_thread(_download_audio, video_id, folder)
        text = (await client.audio.transcriptions.create(file=audio, model="whisper-1")).text
    if not text or not text.strip():
        raise ValueError("No speech found")
    return text


async def read_video(video_id: str, client: AsyncOpenAI, on_step) -> Source:
    on_step("captions")
    title, description = await _read_page(video_id)
    # Each source can fail in many ways (blocked, private, no captions); any failure means trying the next one
    try:
        return Source(title, description, await asyncio.to_thread(_read_captions, video_id), "captions")
    except Exception as error:
        log.warning("Captions failed, trying the audio: %s", type(error).__name__)
    on_step("audio")
    try:
        return Source(title, description, await _transcribe_audio(video_id, client), "audio")
    except Exception as error:
        log.warning("Audio failed, using the title and description only: %s", type(error).__name__)
    return Source(title, description, None, "description")
