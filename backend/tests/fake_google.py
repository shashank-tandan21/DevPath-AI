"""A stand-in for Google sign-in and Google Drive that keeps everything in memory."""
import base64
import hashlib
import json
from itertools import count
from urllib.parse import urlencode

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, RedirectResponse, Response


class FakeGoogle:
    def __init__(self, base: str = "http://google.test"):
        self.base = base
        self.next_user = "asha"  # who signs in at the next visit to the sign-in page
        self.granted = "openid email profile https://www.googleapis.com/auth/drive.file"
        self.codes: dict[str, dict] = {}
        self.revoked: set[str] = set()
        self.files: dict[str, dict] = {}
        self.uploads: dict[str, tuple[str, dict]] = {}
        self.fail: list[tuple[int, str]] = []  # the next Drive requests fail with these
        self.log: list[str] = []
        self.ids = count(1)
        self.app = FastAPI()
        self._routes()

    def owned_by(self, user: str) -> list[dict]:
        return [f for f in self.files.values() if f["owner"] == user]

    def _about(self, f: dict) -> dict:
        return {key: f[key] for key in ("id", "name", "modifiedTime", "appProperties")}

    def _save(self, user: str, about: dict, data: bytes, file_id: str | None = None) -> dict:
        n = next(self.ids)
        old = self.files.get(file_id, {})
        f = {"appProperties": {}, "trashed": False, **old, **about, "id": file_id or f"file{n}", "owner": user, "data": data, "modifiedTime": f"2026-01-01T00:00:00.{n:06d}Z"}
        self.files[f["id"]] = f
        return f

    def _routes(self) -> None:
        app = self.app

        @app.get("/authorize")
        async def authorize(request: Request):
            q = request.query_params
            code = f"code{next(self.ids)}"
            self.codes[code] = {"user": self.next_user, "challenge": q["code_challenge"], "client": q["client_id"], "redirect": q["redirect_uri"]}
            return RedirectResponse(f"{q['redirect_uri']}?{urlencode({'code': code, 'state': q['state']})}", 303)

        @app.post("/token")
        async def token(request: Request):
            form = await request.form()
            if form["client_secret"] != "secret":
                return JSONResponse({"error": "invalid_client"}, 401)
            if form["grant_type"] == "refresh_token":
                user = form["refresh_token"].removeprefix("refresh-")
                if user in self.revoked:
                    return JSONResponse({"error": "invalid_grant"}, 400)
                return {"access_token": f"access-{user}", "expires_in": 3600}
            started = self.codes.pop(form["code"], None)
            proof = base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).decode().rstrip("=")
            if not started or started["challenge"] != proof or started["redirect"] != form["redirect_uri"]:
                return JSONResponse({"error": "invalid_grant"}, 400)
            user = started["user"]
            claims = {"sub": f"id-{user}", "aud": started["client"], "name": user.title(), "email": f"{user}@example.com"}
            body = base64.urlsafe_b64encode(json.dumps(claims).encode()).decode().rstrip("=")
            return {"access_token": f"access-{user}", "refresh_token": f"refresh-{user}", "scope": self.granted, "id_token": f"x.{body}.x"}

        @app.api_route("/{path:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
        async def drive(path: str, request: Request):
            self.log.append(f"{request.method} {path}")
            if self.fail:
                status, reason = self.fail.pop(0)
                return JSONResponse({"error": {"errors": [{"reason": reason}]}}, status)
            user = request.headers["authorization"].removeprefix("Bearer access-")
            data = await request.body()
            *_, last = path.split("/")
            mine = self.files.get(last)
            if request.method == "PUT":
                owner, about = self.uploads.pop(last)
                return self._about(self._save(owner, about, data))
            if last == "files" and request.method == "GET":
                assert "'me' in owners" in request.query_params["q"] and "trashed = false" in request.query_params["q"]
                found = [f for f in self.owned_by(user) if not f["trashed"] and f["appProperties"].get("app") == "devpath"]
                return {"files": [self._about(f) for f in sorted(found, key=lambda f: f["modifiedTime"], reverse=True)]}
            if last == "files":
                about = json.loads(data)
                if request.query_params.get("uploadType") != "resumable":
                    return self._about(self._save(user, about, b""))
                upload = f"upload{next(self.ids)}"
                self.uploads[upload] = (user, about)
                return Response(headers={"location": f"{self.base}/{upload}"})
            if not mine or mine["owner"] != user:
                return JSONResponse({"error": {"errors": [{"reason": "notFound"}]}}, 404)
            if request.method == "GET":
                return Response(mine["data"])
            if request.method == "DELETE":
                del self.files[last]
                return Response(status_code=204)
            return self._about(self._save(user, {}, data, last))
