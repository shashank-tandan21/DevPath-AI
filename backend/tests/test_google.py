import json
import time
from datetime import datetime, timedelta, timezone

import httpx
import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi.testclient import TestClient
from qdrant_client import QdrantClient

import drive
import firebase_auth
import google_auth
import main
from agent.library import Library
from fake_google import FakeGoogle
from google_auth import Google, safe_path
from test_api import API, MEMBRANE, URL, fake_agent, fake_chat, make_pdf, upload, upload_biology, word_vectors

LESSON = {"title": "Lists: part 1/2", "content": {"raw_markdown": "text", "concept_graph": {"nodes": [{"id": "1", "label": "Slices"}], "edges": []}}}


KEY, OTHER_KEY = (rsa.generate_private_key(public_exponent=65537, key_size=2048) for _ in range(2))


def certificate(key) -> str:
    name, day = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "test")]), datetime.now(timezone.utc)
    made = x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(key.public_key()).serial_number(1)
    return made.not_valid_before(day - timedelta(1)).not_valid_after(day + timedelta(1)).sign(key, hashes.SHA256()).public_bytes(serialization.Encoding.PEM).decode()


def firebase_token(name, key=KEY, provider="google.com", **changes) -> str:
    now = int(time.time())
    claims = {
        "iss": "https://securetoken.google.com/test-project", "aud": "test-project", "sub": f"fb-{name}", "iat": now, "exp": now + 3600, "auth_time": now,
        "name": name.title(), "email": f"{name}@example.com", "firebase": {"sign_in_provider": provider, "identities": {"google.com": [f"id-{name}"]}},
    }
    return jwt.encode({**claims, **changes}, key, "RS256", headers={"kid": "k1"})


@pytest.fixture
def fake(monkeypatch):
    # The real Admin SDK does the checking, with our own key in place of Google's
    monkeypatch.setattr("google.oauth2.id_token._fetch_certs", lambda request, url: {"k1": certificate(KEY)})
    monkeypatch.setattr(main, "firebase", firebase_auth.Firebase("test-project"))
    fake = FakeGoogle()
    http = httpx.AsyncClient(transport=httpx.ASGITransport(app=fake.app))
    monkeypatch.setattr(google_auth, "AUTHORIZE_URL", f"{fake.base}/authorize")
    monkeypatch.setattr(google_auth, "TOKEN_URL", f"{fake.base}/token")
    monkeypatch.setattr(drive, "FILES", f"{fake.base}/drive/files")
    monkeypatch.setattr(drive, "UPLOAD", f"{fake.base}/upload/files")
    monkeypatch.setattr(main, "google_http", http)
    monkeypatch.setattr(main, "google", Google("client", "secret", "http://testserver", http))
    monkeypatch.setattr(main, "APP_URL", "http://testserver")
    monkeypatch.setattr(main, "local_store", None)
    monkeypatch.setattr(main, "library", Library(lambda: QdrantClient(":memory:"), word_vectors))
    monkeypatch.setattr(main, "found_videos", {})
    main.stores.clear()
    main.used.clear()
    return fake


def start_sign_in(fake, name, next_path="/home"):
    """Goes to Google and back. Firebase still has to confirm who it is."""
    browser = TestClient(main.app, follow_redirects=False)
    to_google = browser.get("/api/auth/google/login", params={"next": next_path})
    fake.next_user = name
    back = TestClient(fake.app, follow_redirects=False).get(to_google.headers["location"])
    done = browser.get(back.headers["location"])
    browser.landed = done.headers["location"]
    return browser


def sign_in(fake, name, next_path="/home"):
    browser = start_sign_in(fake, name, next_path)
    browser.next = browser.post("/api/auth/firebase", json={"token": firebase_token(name)}).json()["next"]
    return browser


def make_lesson(browser, monkeypatch, title="Lists: part 1/2"):
    fake_agent(monkeypatch, json.loads(json.dumps({**LESSON, "title": title})))
    return browser.post(f"{API}/analyze-video", json={"videoUrl": URL}).json()["moduleData"]


def names(fake, user):
    return sorted(f["name"] for f in fake.owned_by(user))


def test_nothing_works_without_signing_in(fake):
    stranger = TestClient(main.app)
    assert stranger.get("/api/auth/me").json() == {"needsSignIn": True, "user": None}
    paths = [("GET", ""), ("GET", "/quiz/attempts"), ("GET", "/x"), ("GET", "/x/quiz"), ("GET", "/x/graph"), ("GET", "/x/pdf"), ("GET", "/x/videos?concept=a"), ("DELETE", "/x")]
    paths += [("POST", p) for p in ("/x/quiz/attempt", "/analyze-video", "/analyze-pdf", "/x/graph/1/explain", "/ask-video-question")] + [("PATCH", "/x")]
    listed = {(method, route.path) for route in main.router.routes for method in route.methods}
    assert len(paths) == len(listed), "a route is missing from this test"
    bodies = {"/x/quiz/attempt": {"score": 1, "totalQuestions": 1, "passed": True}, "/analyze-video": {"videoUrl": URL}, "/ask-video-question": {"question": "x"}, "/x": {"title": "t"}}
    for method, path in paths:
        extra = {"files": {"file": ("a.pdf", b"%PDF-")}} if path == "/analyze-pdf" else {"json": bodies.get(path)}
        assert stranger.request(method, API + path, **extra).status_code == 401, (method, path)
    stranger.cookies.set(main.SESSION_COOKIE, "made-up")
    assert stranger.get(API).status_code == 401


def test_lessons_live_in_the_persons_own_drive(fake, monkeypatch):
    asha = sign_in(fake, "asha", "/home?new=abc")
    assert asha.landed == "http://testserver/auth?finish=1" and asha.next == "/home?new=abc"
    assert asha.get("/api/auth/me").json()["user"] == {"name": "Asha", "email": "asha@example.com", "picture": ""}
    lesson = make_lesson(asha, monkeypatch)
    asha.post(f"{API}/{lesson['id']}/quiz/attempt", json={"score": 2, "totalQuestions": 3, "passed": False})
    assert names(fake, "asha") == ["DevPath AI", "Lists part 1 2.json", "Quiz scores.json"]

    ravi = sign_in(fake, "ravi")
    assert ravi.get(API).json() == [] and ravi.get(f"{API}/quiz/attempts").json() == []
    assert ravi.get(f"{API}/{lesson['id']}").status_code == 404
    ravi.delete(f"{API}/{lesson['id']}")
    assert names(fake, "ravi") == []

    # A restarted server knows nothing, and gets everything back from Drive
    main.stores.clear()
    again = sign_in(fake, "asha")
    assert again.get(API).json() == [lesson] and again.get(f"{API}/quiz/attempts").json()[0]["score"] == 2
    again.delete(f"{API}/{lesson['id']}")
    assert names(fake, "asha") == ["DevPath AI", "Quiz scores.json"]
    again.post("/api/auth/logout")
    assert again.get(API).status_code == 401


def test_pdfs_and_their_pages_stay_private(fake, monkeypatch):
    asha, ravi = sign_in(fake, "asha"), sign_in(fake, "ravi")
    lesson = upload_biology(asha, monkeypatch)
    assert names(fake, "asha") == ["Cells.json", "DevPath AI", "Notes.pdf"]
    shown = asha.get(f"{API}/{lesson['id']}/pdf")
    assert shown.content.startswith(b"%PDF-") and "private" in shown.headers["cache-control"]
    assert ravi.get(f"{API}/{lesson['id']}/pdf").status_code == 404

    # Even a lesson file in Ravi's Drive edited to use Asha's lesson id must not reach her pages
    prompts = fake_chat(monkeypatch)
    forged = {"id": lesson["id"], "title": "Mine", "transcript_source": "pdf", "content": {}}
    fake._save("ravi", {"name": "x.json", "appProperties": {"app": "devpath", "key": f"lesson/{lesson['id']}"}}, json.dumps(forged).encode())
    main.stores.clear()
    ask = {"lessonId": lesson["id"], "question": "mitochondria energy"}
    assert ravi.post(f"{API}/ask-video-question", json=ask).json()["pages"] == [] and "Mitochondria" not in prompts[0]
    assert asha.post(f"{API}/ask-video-question", json=ask).json()["pages"] == [2]

    # A new, empty Qdrant is filled again from the PDF in Drive
    monkeypatch.setattr(main, "library", Library(lambda: QdrantClient(":memory:"), word_vectors))
    assert asha.post(f"{API}/ask-video-question", json=ask).json()["pages"] == [2]


def test_changes_made_in_drive_are_noticed(fake, monkeypatch):
    asha = sign_in(fake, "asha")
    first, second = make_lesson(asha, monkeypatch, "One"), make_lesson(asha, monkeypatch, "Two")
    assert [m["title"] for m in asha.get(API).json()] == ["Two", "One"]
    by_name = {f["name"]: f for f in fake.owned_by("asha")}
    by_name["One.json"]["trashed"] = True
    fake._save("asha", {"name": "bad", "appProperties": {"app": "devpath", "key": "lesson/bad"}}, b"{not json")
    fake.log.clear()
    main.stores["fb-asha"]._checked -= 1000
    assert [m["title"] for m in asha.get(API).json()] == ["Two"]
    assert len(fake.log) == 2, "only the list and the new file should be fetched"
    # Deleted for good while the app still knows it: saving makes a new file
    del fake.files[by_name["Two.json"]["id"]]
    assert asha.patch(f"{API}/{second['id']}", json={"title": "Two again"}).status_code == 200
    assert "Two again.json" in names(fake, "asha")


def test_drive_problems_are_explained(fake, monkeypatch):
    monkeypatch.setattr(drive.asyncio, "sleep", lambda _: no_wait())
    asha = sign_in(fake, "asha")
    fake.fail = [(503, "backendError")] * 2 + [(401, "authError")]
    assert asha.get(API).status_code == 200
    fake.fail = [(403, "storageQuotaExceeded")]
    fake_agent(monkeypatch, dict(LESSON))
    refused = asha.post(f"{API}/analyze-video", json={"videoUrl": URL})
    assert "Drive is full" in refused.json()["details"] and asha.get(API).json() == []
    # Taking back permission in the Google account signs the person out here too
    fake.revoked.add("asha")
    main.stores.clear()
    signed_out = asha.get(API)
    assert signed_out.status_code == 401 and main.SESSION_COOKIE not in asha.cookies


async def no_wait():
    pass


def test_a_pdf_that_cant_be_saved_leaves_nothing_behind(fake, monkeypatch):
    asha = sign_in(fake, "asha")
    asha.get(API)
    fake_agent(monkeypatch, dict(LESSON))
    fake.fail = [(403, "storageQuotaExceeded")]
    assert "Drive is full" in upload(asha, make_pdf(MEMBRANE * 5))[1][-1]["message"]
    assert main.library._run(lambda c: c.count(main.library.collection).count) == 0


def test_daily_limits_are_per_person(fake, monkeypatch):
    monkeypatch.setattr(main, "DAILY_LIMITS", {"lessons": 1, "questions": 1})
    fake_chat(monkeypatch)
    asha, ravi = sign_in(fake, "asha"), sign_in(fake, "ravi")
    fake_agent(monkeypatch, ValueError("x"))
    asha.post(f"{API}/analyze-video", json={"videoUrl": URL})  # a failure doesn't count
    lesson = make_lesson(asha, monkeypatch)
    main.used.clear()  # nor does a restart give another lesson
    refused = asha.post(f"{API}/analyze-video", json={"videoUrl": URL})
    assert refused.status_code == 429 and "used your 1 lessons" in refused.json()["error"]
    ask = {"lessonId": lesson["id"], "question": "Why?"}
    assert [asha.post(f"{API}/ask-video-question", json=ask).status_code for _ in range(2)] == [200, 429]
    assert make_lesson(ravi, monkeypatch)["id"]


def test_sign_in_refuses_anything_suspicious(fake, monkeypatch):
    browser = TestClient(main.app, follow_redirects=False)
    started = browser.get("/api/auth/google/login")
    cookie = started.headers["set-cookie"]
    assert "HttpOnly" in cookie and "samesite=lax" in cookie.lower()
    back = TestClient(fake.app, follow_redirects=False).get(started.headers["location"]).headers["location"]
    # Someone else's browser, a changed state, and the real browser a second time
    assert "problem=expired" in TestClient(main.app, follow_redirects=False).get(back).headers["location"]
    assert "problem=expired" in browser.get(back + "x").headers["location"]
    assert "problem=cancelled" in browser.get("/api/auth/google/callback?error=access_denied").headers["location"]
    fake.granted = "openid email profile"
    assert start_sign_in(fake, "asha").landed.endswith("problem=drive")
    for path in ("https://evil.test", "//evil.test", "/\\evil.test", "javascript:x", "/a\nb", ""):
        assert safe_path(path) == "/home"


def test_only_a_verified_firebase_token_signs_someone_in(fake):
    asha = start_sign_in(fake, "asha")
    assert asha.get(API).status_code == 401, "Google alone must not be enough"
    assert asha.get("/api/auth/pending").json()["googleToken"].startswith("x.")
    now = int(time.time())
    refused = {
        "made up": "nonsense",
        "empty": "",
        "signed by someone else": firebase_token("asha", key=OTHER_KEY),
        "not signed": jwt.encode({"sub": "fb-asha"}, None, "none"),
        "another project": firebase_token("asha", aud="other", iss="https://securetoken.google.com/other"),
        "expired": firebase_token("asha", iat=now - 7200, exp=now - 3600),
        "an old sign-in": firebase_token("asha", auth_time=now - 3600),
        "another person": firebase_token("ravi"),
        "not a Google sign-in": firebase_token("asha", provider="password"),
    }
    for why, token in refused.items():
        answer = asha.post("/api/auth/firebase", json={"token": token})
        assert answer.status_code == 401 and main.SESSION_COOKIE not in asha.cookies, why
    assert asha.get(API).status_code == 401
    # A real token is no use in a browser that didn't go through Google
    assert TestClient(main.app).post("/api/auth/firebase", json={"token": firebase_token("asha")}).status_code == 400
    # What the browser claims about itself is ignored
    good = asha.post("/api/auth/firebase", json={"token": firebase_token("asha"), "uid": "fb-ravi", "email": "ravi@example.com"})
    assert good.status_code == 200 and asha.get("/api/auth/me").json()["user"]["email"] == "asha@example.com"
    assert main.google.read_session(asha.cookies[main.SESSION_COOKIE]).id == "fb-asha"


def test_a_session_ends_after_30_days_and_cookies_cant_be_swapped(fake, monkeypatch):
    asha = sign_in(fake, "asha")
    session = asha.cookies[main.SESSION_COOKIE]
    assert "refresh-asha" not in session and main.google.read_session(session).id == "fb-asha"
    _, state = main.google.start("/home")
    pending = start_sign_in(fake, "asha").cookies[main.PENDING_COOKIE]
    assert main.google.read_session(state) is None and main.google.read_session(pending) is None
    now = time.time()
    monkeypatch.setattr(time, "time", lambda: now + 31 * 24 * 3600)
    assert main.google.read_session(session) is None
