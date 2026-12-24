"""The few things this app does with Google Drive: list, read, write and delete its own files."""
import asyncio
import logging
from dataclasses import dataclass

import httpx

from google_auth import Access, SignInAgain, SignInFailed

log = logging.getLogger("devpath")

FILES = "https://www.googleapis.com/drive/v3/files"
UPLOAD = "https://www.googleapis.com/upload/drive/v3/files"
FOLDER = "application/vnd.google-apps.folder"
FIELDS = "id,name,modifiedTime,appProperties"
ATTEMPTS = 4


class DriveError(Exception):
    """The message is shown to the person using the app."""


class FileGoneError(DriveError):
    """The person deleted this file in Drive."""


@dataclass
class DriveFile:
    id: str
    changed: str
    key: str  # what the app calls it, e.g. "lesson/4f1c..."


def _to_file(reply: dict) -> DriveFile:
    return DriveFile(reply["id"], reply["modifiedTime"], (reply.get("appProperties") or {}).get("key", ""))


class Drive:
    def __init__(self, access: Access, http: httpx.AsyncClient):
        self.access = access
        self.http = http

    async def _call(self, method: str, url: str, **options) -> httpx.Response:
        renew = False
        for attempt in range(ATTEMPTS):
            try:
                token = await self.access.token(renew)
                headers = {**options.get("headers", {}), "Authorization": f"Bearer {token}"}
                response = await self.http.request(method, url, **{**options, "headers": headers})
            except (httpx.HTTPError, SignInFailed) as error:
                log.warning("Google Drive didn't answer: %s", type(error).__name__)
                raise DriveError("Couldn't reach Google Drive. Check your connection, then try again.") from error
            if response.is_success:
                return response
            if response.status_code == 401:
                if renew:
                    raise SignInAgain
                renew = True
                continue
            reason = self._reason(response)
            busy = response.status_code in (429, 500, 502, 503, 504) or reason in ("rateLimitExceeded", "userRateLimitExceeded")
            if busy and attempt < ATTEMPTS - 1:
                await asyncio.sleep(0.5 * 2**attempt)
                continue
            break
        log.error("Google Drive refused %s: %s %s", method, response.status_code, reason)
        if response.status_code == 404:
            raise FileGoneError("That file isn't in your Google Drive any more. Refresh the page.")
        if reason == "storageQuotaExceeded":
            raise DriveError("Your Google Drive is full. Free up some space, then try again.")
        if reason == "accessNotConfigured":
            raise DriveError("The Google Drive API isn't turned on for this app. Turn it on in Google Cloud, wait a few minutes, then try again.")
        if reason == "insufficientPermissions":
            raise SignInAgain
        raise DriveError("Google Drive couldn't do that right now. Try again in a moment.")

    @staticmethod
    def _reason(response: httpx.Response) -> str:
        try:
            return response.json()["error"]["errors"][0]["reason"]
        except (ValueError, KeyError, IndexError, TypeError):
            return ""

    async def list(self) -> list[DriveFile]:
        """Every file this app made that isn't in the bin, newest first, wherever the person moved it."""
        files: list[DriveFile] = []
        page = None
        while True:
            params = {
                "q": "appProperties has { key='app' and value='devpath' } and trashed = false and 'me' in owners",
                "fields": f"nextPageToken,files({FIELDS})", "orderBy": "modifiedTime desc", "pageSize": 1000,
            }
            reply = (await self._call("GET", FILES, params={**params, "pageToken": page} if page else params)).json()
            files += map(_to_file, reply["files"])
            page = reply.get("nextPageToken")
            if not page:
                return files

    async def read(self, file_id: str) -> bytes:
        return (await self._call("GET", f"{FILES}/{file_id}", params={"alt": "media"})).content

    def _about(self, key: str, name: str, folder: str | None) -> dict:
        return {"name": name, "appProperties": {"app": "devpath", "key": key}, **({"parents": [folder]} if folder else {})}

    async def create_folder(self, key: str, name: str) -> DriveFile:
        reply = await self._call("POST", FILES, params={"fields": FIELDS}, json={**self._about(key, name, None), "mimeType": FOLDER})
        return _to_file(reply.json())

    async def create(self, key: str, name: str, folder: str, data: bytes, kind: str) -> DriveFile:
        # Two steps, because Google takes files over 5 MB only this way
        started = await self._call(
            "POST", UPLOAD, params={"uploadType": "resumable", "fields": FIELDS}, json=self._about(key, name, folder), headers={"X-Upload-Content-Type": kind}
        )
        return _to_file((await self._call("PUT", started.headers["location"], content=data, headers={"Content-Type": kind})).json())

    async def update(self, file_id: str, data: bytes, kind: str) -> DriveFile:
        reply = await self._call("PATCH", f"{UPLOAD}/{file_id}", params={"uploadType": "media", "fields": FIELDS}, content=data, headers={"Content-Type": kind})
        return _to_file(reply.json())

    async def delete(self, file_id: str) -> None:
        await self._call("DELETE", f"{FILES}/{file_id}")
