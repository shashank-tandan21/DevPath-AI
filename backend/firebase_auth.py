"""Checks Firebase sign-ins. Who someone is comes only from a token verified here, never from what the browser says."""
import logging
import time

import firebase_admin
import google.auth.credentials
from firebase_admin import auth, credentials, exceptions

from google_auth import SignInFailed, User

log = logging.getLogger("devpath")

MAX_AGE_SECONDS = 5 * 60  # the token must come from the sign-in that is happening now


class _NoCredential(credentials.Base):
    """Verifying a token only needs Firebase's public keys, so there's no service account to keep secret."""

    def get_credential(self):
        return google.auth.credentials.AnonymousCredentials()


class Firebase:
    def __init__(self, project_id: str):
        self.app = firebase_admin.initialize_app(_NoCredential(), {"projectId": project_id}, name=f"devpath-{time.monotonic_ns()}")

    def verify(self, token: str, google_user: User) -> User:
        """The person a Firebase ID token belongs to. It must be the Google account that just gave access to its Drive."""
        try:
            # Checks Google's signature, the expiry, and that the token was made for this Firebase project
            claims = auth.verify_id_token(token, self.app, clock_skew_seconds=10)
        except auth.CertificateFetchError as error:
            log.error("Couldn't get Firebase's public keys")
            raise SignInFailed("google") from error
        except (ValueError, exceptions.FirebaseError) as error:
            log.warning("Refused a Firebase token: %s", type(error).__name__)
            raise SignInFailed("firebase") from error
        details = claims.get("firebase") or {}
        accounts = (details.get("identities") or {}).get("google.com") or []
        if details.get("sign_in_provider") != "google.com" or google_user.id not in accounts:
            log.warning("Refused a Firebase token for a different account")
            raise SignInFailed("firebase")
        if time.time() - claims.get("auth_time", 0) > MAX_AGE_SECONDS:
            raise SignInFailed("expired")
        return User(claims["uid"], claims.get("name") or claims.get("email", ""), claims.get("email", ""), claims.get("picture", ""), google_user.refresh_token)
