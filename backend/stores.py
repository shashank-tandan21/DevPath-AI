"""Where lessons, quiz scores and PDFs are kept: the person's own Google Drive, or files here when sign-in isn't set up."""
import asyncio
import json
import logging
import re
import time
from pathlib import Path
from typing import Protocol

from drive import Drive, DriveFile, FileGoneError
from storage import JsonList

log = logging.getLogger("devpath")

JSON, PDF = "application/json", "application/pdf"
FOLDER_NAME = "DevPath AI"
CHECK_AGAIN_SECONDS = 300  # how long before looking for changes made elsewhere, e.g. a file deleted in Drive


class Store(Protocol):
    id: str
    lessons: list[dict]  # newest first
    attempts: list[dict]

    async def save_lesson(self, lesson: dict) -> None: ...
    async def delete_lesson(self, lesson_id: str) -> None: ...
    async def add_attempt(self, attempt: dict) -> None: ...
    async def save_pdf(self, lesson_id: str, name: str, data: bytes) -> None: ...
    async def read_pdf(self, lesson_id: str) -> bytes | None: ...
    async def delete_pdf(self, lesson_id: str) -> None: ...


def _put(lessons: list[dict], lesson: dict) -> None:
    """Replaces the lesson with the same id, or adds it at the top."""
    for i, old in enumerate(lessons):
        if old["id"] == lesson["id"]:
            lessons[i] = lesson
            return
    lessons.insert(0, lesson)


class LocalStore:
    """One set of lessons in files on this computer, without signing in."""
    id = "local"

    def __init__(self, folder: Path):
        self._lessons = JsonList(folder / "modules.json")
        self._attempts = JsonList(folder / "quiz_attempts.json")
        self._uploads = folder / "uploads"

    @property
    def lessons(self) -> list[dict]:
        return self._lessons.items

    @property
    def attempts(self) -> list[dict]:
        return self._attempts.items

    async def save_lesson(self, lesson: dict) -> None:
        _put(self._lessons.items, lesson)
        self._lessons.save()

    async def delete_lesson(self, lesson_id: str) -> None:
        self._lessons.items = [lesson for lesson in self._lessons.items if lesson["id"] != lesson_id]
        self._lessons.save()

    async def add_attempt(self, attempt: dict) -> None:
        self._attempts.items.append(attempt)
        self._attempts.save()

    async def save_pdf(self, lesson_id: str, name: str, data: bytes) -> None:
        self._uploads.mkdir(parents=True, exist_ok=True)
        (self._uploads / f"{lesson_id}.pdf").write_bytes(data)

    async def read_pdf(self, lesson_id: str) -> bytes | None:
        path = self._uploads / f"{lesson_id}.pdf"
        return path.read_bytes() if path.exists() else None

    async def delete_pdf(self, lesson_id: str) -> None:
        (self._uploads / f"{lesson_id}.pdf").unlink(missing_ok=True)


def _file_name(title: str, ending: str) -> str:
    return f"{re.sub(r'[^\w.()-]+', ' ', title).strip()[:80] or 'Lesson'}{ending}"


class DriveStore:
    """One person's lessons, in the "DevPath AI" folder of their Drive. A copy is kept in memory so reading is fast."""

    def __init__(self, user_id: str, drive: Drive):
        self.id = user_id
        self.drive = drive
        self.lessons: list[dict] = []
        self.attempts: list[dict] = []
        self._files: dict[str, DriveFile] = {}
        self._lock = asyncio.Lock()  # one change at a time, so an older save can't land on top of a newer one
        self._checked: float | None = None

    async def refresh(self) -> None:
        """Loads what's in the Drive. Later calls only fetch files that changed, and only look every few minutes."""
        async with self._lock:
            if self._checked is not None and time.monotonic() - self._checked < CHECK_AGAIN_SECONDS:
                return
            files: dict[str, DriveFile] = {}
            for file in await self.drive.list():
                files.setdefault(file.key, file)  # the newest, should there be two
            wanted = [f for key, f in files.items() if key.startswith("lesson/") or key == "attempts"]
            limit = asyncio.Semaphore(8)

            async def load(file: DriveFile):
                known = self._files.get(file.key)
                if known and (known.id, known.changed) == (file.id, file.changed):
                    return self._known(file.key)
                async with limit:
                    data = await self.drive.read(file.id)
                try:
                    return json.loads(data)
                except ValueError:
                    log.warning("Skipped a damaged file in someone's Drive")
                    return None

            contents = dict(zip([f.key for f in wanted], await asyncio.gather(*map(load, wanted))))
            attempts = contents.pop("attempts", None)
            lessons = [
                lesson for key, lesson in contents.items()
                if isinstance(lesson, dict) and f"lesson/{lesson.get('id')}" == key and isinstance(lesson.get("title"), str)
            ]
            self.lessons = sorted(lessons, key=lambda lesson: str(lesson.get("created_at")), reverse=True)
            self.attempts = attempts if isinstance(attempts, list) else []
            self._files = files
            self._checked = time.monotonic()

    def _known(self, key: str):
        if key == "attempts":
            return self.attempts
        return next((lesson for lesson in self.lessons if f"lesson/{lesson['id']}" == key), None)

    async def _write(self, key: str, name: str, data: bytes, kind: str) -> None:
        if file := self._files.get(key):
            try:
                self._files[key] = await self.drive.update(file.id, data, kind)
                return
            except FileGoneError:
                del self._files[key]  # deleted in Drive just now, so save it as a new file
        if "folder" not in self._files:
            self._files["folder"] = await self.drive.create_folder("folder", FOLDER_NAME)
        self._files[key] = await self.drive.create(key, name, self._files["folder"].id, data, kind)
        # A new file can take a moment to show up in Drive's list, so don't look again right away
        self._checked = time.monotonic()

    async def _remove(self, key: str) -> None:
        if file := self._files.get(key):
            try:
                await self.drive.delete(file.id)
            except FileGoneError:
                pass
            del self._files[key]

    async def save_lesson(self, lesson: dict) -> None:
        async with self._lock:
            data = json.dumps(lesson, ensure_ascii=False, indent=1).encode()
            await self._write(f"lesson/{lesson['id']}", _file_name(lesson["title"], ".json"), data, JSON)
            _put(self.lessons, lesson)

    async def delete_lesson(self, lesson_id: str) -> None:
        async with self._lock:
            await self._remove(f"lesson/{lesson_id}")
            self.lessons = [lesson for lesson in self.lessons if lesson["id"] != lesson_id]

    async def add_attempt(self, attempt: dict) -> None:
        async with self._lock:
            attempts = [*self.attempts, attempt]
            await self._write("attempts", "Quiz scores.json", json.dumps(attempts, ensure_ascii=False).encode(), JSON)
            self.attempts = attempts

    async def save_pdf(self, lesson_id: str, name: str, data: bytes) -> None:
        async with self._lock:
            await self._write(f"pdf/{lesson_id}", name, data, PDF)

    async def read_pdf(self, lesson_id: str) -> bytes | None:
        file = self._files.get(f"pdf/{lesson_id}")
        return await self.drive.read(file.id) if file else None

    async def delete_pdf(self, lesson_id: str) -> None:
        async with self._lock:
            await self._remove(f"pdf/{lesson_id}")
