"""Google sign-in. It asks for the person's name and email, and for the files this app makes in their Google Drive."""
import asyncio
import base64
import hashlib
import json
import logging
import secrets
import time
from dataclasses import dataclass
from urllib.parse import urlencode

import httpx
from cryptography.fernet import Fernet, InvalidToken

log = logging.getLogger("devpath")

AUTHORIZE_URL = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN_URL = "https://oauth2.googleapis.com/token"
DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file"  # only files this app creates, never the rest of the Drive

PENDING_SECONDS = 5 * 60
SESSION_SECONDS = 30 * 24 * 3600
STATE_SECONDS = 10 * 60


class SignInAgain(Exception):
    """There's no valid session, or Google no longer accepts it."""

    def __str__(self) -> str:
        return "You've been signed out. Sign in with Google to carry on."


class SignInFailed(Exception):
    """`reason` is a short code that the sign-in page turns into a message."""

    def __init__(self, reason: str):
        super().__init__(reason)
        self.reason = reason


@dataclass
class User:
    id: str
    name: str
    email: str
    picture: str
    refresh_token: str


def _hash(text: str) -> str:
    return base64.urlsafe_b64encode(hashlib.sha256(text.encode()).digest()).decode().rstrip("=")


def safe_path(path: str) -> str:
    """Where to go after signing in. Anything that could lead to another site becomes the lessons page."""
    is_local = path.startswith("/") and not path.startswith("//") and "\\" not in path and path.isprintable()
    return path if is_local else "/home"


class Google:
    def __init__(self, client_id: str, client_secret: str, app_url: str, http: httpx.AsyncClient):
        self.client_id = client_id
        self.client_secret = client_secret
        self.redirect_uri = f"{app_url}/api/auth/google/callback"
        self.http = http
        # The session cookie holds everything needed to sign the person back in, so there's no database.
        # Its key comes from the client secret: replacing the secret signs everyone out.
        key = hashlib.scrypt(client_secret.encode(), salt=b"devpath session cookie", n=2**14, r=8, p=1, dklen=32)
        self.box = Fernet(base64.urlsafe_b64encode(key))

    def _seal(self, kind: str, values: dict) -> str:
        return self.box.encrypt(json.dumps({**values, "kind": kind}).encode()).decode()

    def _open(self, kind: str, cookie: str | None, max_age: int) -> dict | None:
        try:
            values = json.loads(self.box.decrypt((cookie or "").encode(), ttl=max_age))
        except InvalidToken:
            return None
        return values if values.pop("kind", None) == kind else None

    def start(self, next_path: str) -> tuple[str, str]:
        """Google's sign-in address, and a cookie that proves the answer belongs to this browser."""
        state, verifier = secrets.token_urlsafe(32), secrets.token_urlsafe(48)
        query = urlencode({
            "client_id": self.client_id,
            "redirect_uri": self.redirect_uri,
            "response_type": "code",
            "scope": f"openid email profile {DRIVE_SCOPE}",
            "access_type": "offline",  # so lessons still save after the first hour
            "prompt": "select_account consent",  # Google only gives a refresh token along with consent
            "state": state,
            "code_challenge": _hash(verifier),
            "code_challenge_method": "S256",
        })
        return f"{AUTHORIZE_URL}?{query}", self._seal("state", {"state": state, "verifier": verifier, "next": safe_path(next_path)})

    async def finish(self, code: str, state: str, cookie: str | None) -> str:
        """Checks Google's answer. Returns a cookie for the last step, where Firebase confirms who this is."""
        started = self._open("state", cookie, STATE_SECONDS)
        if not started or not secrets.compare_digest(started["state"].encode(), state.encode()):
            raise SignInFailed("expired")
        reply = await self._token({"grant_type": "authorization_code", "code": code, "redirect_uri": self.redirect_uri, "code_verifier": started["verifier"]})
        if DRIVE_SCOPE not in reply.get("scope", "").split():
            raise SignInFailed("drive")
        if "refresh_token" not in reply:
            raise SignInFailed("failed")
        # This came straight from Google over HTTPS, so its signature doesn't need checking
        body = reply["id_token"].split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        if claims["aud"] != self.client_id:
            raise SignInFailed("failed")
        user = User(claims["sub"], claims.get("name") or claims.get("email", ""), claims.get("email", ""), claims.get("picture", ""), reply["refresh_token"])
        return self._seal("pending", {"user": vars(user), "google_token": reply["id_token"], "next": started["next"]})

    def read_pending(self, cookie: str | None) -> tuple[User, str, str]:
        """Who is signing in, their Google ID token for Firebase, and where they were going."""
        values = self._open("pending", cookie, PENDING_SECONDS)
        if not values:
            raise SignInFailed("expired")
        return User(**values["user"]), values["google_token"], values["next"]

    def session_cookie(self, user: User) -> str:
        return self._seal("session", vars(user))

    def read_session(self, cookie: str | None) -> User | None:
        values = self._open("session", cookie, SESSION_SECONDS)
        return User(**values) if values else None

    async def _token(self, fields: dict) -> dict:
        try:
            response = await self.http.post(TOKEN_URL, data={"client_id": self.client_id, "client_secret": self.client_secret, **fields})
            reply = response.json()
        except (httpx.HTTPError, ValueError) as error:
            log.error("Couldn't reach Google sign-in: %s", type(error).__name__)
            raise SignInFailed("google") from error
        if response.is_success:
            return reply
        # Only the error code is logged: the rest can hold codes and tokens
        reason = reply.get("error") if isinstance(reply, dict) else None
        log.error("Google sign-in refused: %s", reason)
        if reason == "invalid_grant":
            raise SignInAgain
        raise SignInFailed("setup" if reason in ("invalid_client", "redirect_uri_mismatch", "unauthorized_client") else "google")

    async def access_token(self, refresh_token: str) -> tuple[str, float]:
        """A new access token and when to stop using it."""
        reply = await self._token({"grant_type": "refresh_token", "refresh_token": refresh_token})
        return reply["access_token"], time.monotonic() + reply.get("expires_in", 3600) - 60


class Access:
    """One person's permission to use their Drive. Renews the access token when it runs out."""

    def __init__(self, google: Google, refresh_token: str):
        self.google = google
        self.refresh_token = refresh_token
        self._token = ""
        self._expires = 0.0
        self._lock = asyncio.Lock()

    async def token(self, renew: bool = False) -> str:
        async with self._lock:
            if renew or time.monotonic() >= self._expires:
                self._token, self._expires = await self.google.access_token(self.refresh_token)
            return self._token
