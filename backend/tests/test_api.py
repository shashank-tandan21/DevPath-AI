import asyncio
import io
import json
import re
import zlib
from types import SimpleNamespace

import httpx
import openai
import pytest
from qdrant_client import QdrantClient
from pypdf import PdfWriter
from fastapi.testclient import TestClient

import main
from agent.lesson_agent import NothingToTeachError
from agent.ai import BadReplyError
from agent import concepts
from agent.concepts import rank_videos, usable_videos
from agent.library import PASSAGE_CHARACTERS, Library, split_page
from agent.source import Source
from agent.video import extract_video_id
from storage import JsonList
from stores import LocalStore

URL = "https://youtu.be/x7X9w_GIm1s"
API = "/api/tutorial-modules"


def word_vectors(texts):
    """Stands in for the search model: texts that share words are close."""
    vectors = []
    for text in texts:
        vector = [0.001] * 256
        for word in re.findall(r"\w{4,}", text.lower()):
            vector[zlib.crc32(word.encode()) % 256] = 1.0
        vectors.append(vector)
    return vectors


@pytest.fixture
def api(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "local_store", LocalStore(tmp_path))
    monkeypatch.setattr(main, "found_videos", {})
    monkeypatch.setattr(main, "library", Library(lambda: QdrantClient(":memory:"), word_vectors))
    main.local_store.lessons[:] = [
        {"id": "a", "title": "Lists", "source_video_id": "x7X9w_GIm1s", "content": {"quiz": [{"id": "q1"}], "concept_graph": {"nodes": [{"id": "1", "label": "Slices"}], "edges": []}, "raw_markdown": "text", "primary_language": "Python"}},
        {"id": "b", "title": "Old", "quiz": {"title": "Old quiz", "questions": [{"id": "q9"}]}},
    ]
    return TestClient(main.app)


def reopened():
    """What a restarted backend would load."""
    return LocalStore(uploads().parent)


def uploads():
    return main.local_store._uploads


def fake_agent(monkeypatch, result):
    async def read_video(video_id, client, on_step):
        on_step("captions")
        return Source("T", "D", "naïve ✓", "captions")

    async def create_lesson(ai, video, on_step):
        on_step("planning")
        if isinstance(result, Exception):
            raise result
        return result

    monkeypatch.setattr(main, "read_video", read_video)
    monkeypatch.setattr(main, "create_lesson", create_lesson)


def test_reading_lessons(api):
    assert [m["id"] for m in api.get(API).json()] == ["a", "b"]
    assert api.get(f"{API}/a").json()["title"] == "Lists"
    assert api.get(f"{API}/a/quiz").json() == {"title": "Lists Quiz", "difficulty": "intermediate", "timeLimit": 300, "questions": [{"id": "q1"}]}
    assert api.get(f"{API}/b/quiz").json()["questions"] == [{"id": "q9"}]
    assert api.get(f"{API}/a/graph").status_code == 200
    assert api.get(f"{API}/b/graph").json() == {"error": "No concept graph available for this module", "nodes": [], "edges": []}
    for path in ("nope", "nope/quiz", "nope/graph"):
        assert api.get(f"{API}/{path}").status_code == 404


def test_scores_and_deletes_are_kept_on_disk(api):
    api.post(f"{API}/a/quiz/attempt", json={"score": 2, "totalQuestions": 3, "passed": False})
    assert api.get(f"{API}/quiz/attempts").json()[0]["score"] == 2
    assert reopened().attempts == main.local_store.attempts
    api.delete(f"{API}/a")
    assert [m["id"] for m in reopened().lessons] == ["b"]


def test_creating_a_lesson_streams_steps_then_saves(api, monkeypatch):
    fake_agent(monkeypatch, {"title": "New ✓", "content": {"raw_markdown": "text"}})
    response = api.post(f"{API}/analyze-video", json={"videoUrl": URL}, headers={"Accept": "application/x-ndjson"})
    events = [json.loads(line) for line in response.text.splitlines()]
    assert [e.get("step", e["type"]) for e in events] == ["captions", "planning", "saving", "done"]
    saved = reopened().lessons[0]
    assert saved == events[-1]["moduleData"] and saved["content"]["transcript_text"] == "naïve ✓"
    assert api.post(f"{API}/analyze-video", json={"videoUrl": URL}).json()["summary"] == "text"


def test_failures_are_explained_and_save_nothing(api, monkeypatch):
    rejected = openai.AuthenticationError("bad", response=httpx.Response(401, request=httpx.Request("POST", "http://x")), body=None)
    for error, expected in ((rejected, "rejected the key"), (NothingToTeachError(), "nothing in this"), (ValueError("x"), "couldn't be created")):
        fake_agent(monkeypatch, error)
        streamed = api.post(f"{API}/analyze-video", json={"videoUrl": URL}, headers={"Accept": "application/x-ndjson"})
        assert expected in json.loads(streamed.text.splitlines()[-1])["message"]
        plain = api.post(f"{API}/analyze-video", json={"videoUrl": URL})
        assert plain.status_code == 500 and expected in plain.json()["details"]
    assert len(main.local_store.lessons) == 2


def test_bad_requests_get_a_400_with_an_error(api):
    for body in ({}, {"videoUrl": ""}, {"videoUrl": "https://example.com"}, {"videoUrl": 5}):
        response = api.post(f"{API}/analyze-video", json=body)
        assert response.status_code == 400 and response.json()["error"]


def test_renames_and_chats_are_kept(api, monkeypatch):
    prompts = fake_chat(monkeypatch)
    assert api.patch(f"{API}/a", json={"title": "  My lists "}).json()["title"] == "My lists"
    assert api.patch(f"{API}/a", json={"title": " "}).status_code == 400
    ask = {"lessonId": "a", "question": "Why?"}
    api.post(f"{API}/ask-video-question", json=ask)
    assert "chats" not in reopened().lessons[0]
    api.post(f"{API}/ask-video-question", json={**ask, "save": True})
    api.post(f"{API}/ask-video-question", json={**ask, "save": True, "nodeId": "1"})
    saved = reopened().lessons[0]
    assert saved["title"] == "My lists" and len(prompts) == 3
    assert saved["chats"]["lesson"] == saved["chats"]["1"] == [{"role": "user", "content": "Why?"}, {"role": "ai", "content": "Like a power station.", "pages": []}]
    assert api.get(f"{API}/a/graph").json()["chats"] == saved["chats"]


def test_only_real_video_ids_are_accepted():
    for url in (URL, "https://www.youtube.com/watch?v=x7X9w_GIm1s&t=5", "https://www.youtube.com/shorts/x7X9w_GIm1s", "https://www.youtube.com/watch?list=1&v=x7X9w_GIm1s"):
        assert extract_video_id(url) == "x7X9w_GIm1s"
    for url in ("", "https://youtu.be/x7X9w", 'https://youtu.be/x7X9"&calc', "https://youtu.be/ééééééééééé"):
        assert extract_video_id(url) is None


def test_a_damaged_data_file_is_not_overwritten(tmp_path):
    path = tmp_path / "modules.json"
    path.write_text('[{"id":', encoding="utf-8")
    with pytest.raises(ValueError):
        JsonList(path)


def join_pdfs(*files: bytes) -> bytes:
    writer, out = PdfWriter(), io.BytesIO()
    for file in files:
        writer.append(io.BytesIO(file))
    writer.write(out)
    return out.getvalue()


def make_pdf(text="", password=None) -> bytes:
    """A one-page PDF. Written by hand because pypdf can't draw text."""
    stream = f"BT /F1 12 Tf 20 700 Td ({text}) Tj ET".encode()
    objects = [
        b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
        b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
        b"<</Length %d>>stream\n%s\nendstream" % (len(stream), stream), b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ]
    out, offsets = b"%PDF-1.4\n", []
    for i, body in enumerate(objects, 1):
        offsets.append(len(out))
        out += b"%d 0 obj%sendobj\n" % (i, body)
    table = b"".join(b"%010d 00000 n \n" % o for o in offsets)
    out += b"xref\n0 6\n0000000000 65535 f \n%strailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % (table, len(out))
    if password:
        writer, locked = PdfWriter(io.BytesIO(out)), io.BytesIO()
        writer.encrypt(password, algorithm="RC4-128")
        writer.write(locked)
        return locked.getvalue()
    return out


def upload(api, data, name="Notes.pdf"):
    response = api.post(f"{API}/analyze-pdf", files={"file": (name, data)}, headers={"Accept": "application/x-ndjson"})
    return response, [json.loads(line) for line in response.text.splitlines()] if response.status_code == 200 else []


def test_a_pdf_becomes_a_lesson_and_is_removed_with_it(api, monkeypatch):
    seen = []

    async def create_lesson(ai, source, on_step):
        seen.append(source)
        return {"title": "Cells", "content": {"raw_markdown": "text"}}

    monkeypatch.setattr(main, "create_lesson", create_lesson)
    data = make_pdf("Cells are the unit of life. " * 20)
    _, events = upload(api, data, "../../Biology notes.pdf")
    lesson = events[-1]["moduleData"]
    assert [e.get("step", e["type"]) for e in events] == ["reading", "saving", "done"]
    assert seen[0].title == "Biology notes" and "unit of life" in seen[0].text
    assert (lesson["transcript_source"], lesson["source_file"], lesson["pages_read"], lesson["pages_total"]) == ("pdf", "Biology notes.pdf", 1, 1)
    shown = api.get(f"{API}/{lesson['id']}/pdf")
    assert shown.content == data and shown.headers["content-type"] == "application/pdf"
    api.delete(f"{API}/{lesson['id']}")
    assert list(uploads().iterdir()) == []
    assert api.get(f"{API}/a/pdf").status_code == 404


MEMBRANE = "The membrane surrounds each cell and controls what enters. "
ENERGY = "Mitochondria release energy stored inside glucose. "


def upload_biology(api, monkeypatch):
    async def create_lesson(ai, source, on_step):
        nodes = [{"id": "1", "label": "Mitochondria", "explanation": "They release energy.", "page": 99}, {"id": "2", "label": "French Revolution", "explanation": "Unrelated.", "page": 1}]
        return {"title": "Cells", "content": {"raw_markdown": "SUMMARY", "concept_graph": {"nodes": nodes, "edges": []}}}

    monkeypatch.setattr(main, "create_lesson", create_lesson)
    return upload(api, join_pdfs(make_pdf(MEMBRANE * 5), make_pdf(ENERGY * 5), make_pdf("Onion slides need iodine. " * 5)))[1][-1]["moduleData"]


def fake_chat(monkeypatch):
    prompts = []

    class Completions:
        async def create(self, messages, **_):
            prompts.append(messages[0]["content"])
            return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content="Like a power station."), finish_reason="stop")])

    monkeypatch.setattr(main.ai, "client", SimpleNamespace(chat=SimpleNamespace(completions=Completions())))
    return prompts


def test_concepts_link_to_their_page_and_answers_come_from_it(api, monkeypatch):
    lesson = upload_biology(api, monkeypatch)
    energy, unrelated = lesson["content"]["concept_graph"]["nodes"]
    assert energy["page"] == 2 and energy["passage"].startswith("Mitochondria release")
    assert "page" not in unrelated
    assert "transcript_text" not in lesson["content"]

    prompts = fake_chat(monkeypatch)
    monkeypatch.setattr(main, "PAGES_PER_ANSWER", 1)
    reply = api.post(f"{API}/ask-video-question", json={"lessonId": lesson["id"], "nodeId": "1", "question": "Explain this simply"}).json()
    assert reply == {"answer": "Like a power station.", "pages": [2]}
    assert "[Page 2]" in prompts[0] and '"Mitochondria"' in prompts[0] and "SUMMARY" in prompts[0] and "membrane" not in prompts[0]

    reply = api.post(f"{API}/ask-video-question", json={"lessonId": lesson["id"], "question": "What does the membrane control?"}).json()
    assert reply["pages"] == [1]
    missing = api.post(f"{API}/ask-video-question", json={"lessonId": lesson["id"], "nodeId": "9", "question": "x"})
    assert missing.status_code == 404


def test_the_ais_page_settles_a_close_call(api, monkeypatch):
    lesson = {"id": "x", "content": {"concept_graph": {"nodes": [{"label": "Mitochondria", "page": page} for page in (1, 2)]}}}
    main.library.add("me/x", [ENERGY, ENERGY])
    main.link_to_pages("me/x", lesson)
    assert [n["page"] for n in lesson["content"]["concept_graph"]["nodes"]] == [1, 2]


def test_video_lessons_are_answered_from_the_transcript(api, monkeypatch):
    prompts = fake_chat(monkeypatch)
    main.local_store.lessons[0]["content"]["transcript_text"] = "SPOKEN WORDS"
    assert api.post(f"{API}/ask-video-question", json={"lessonId": "a", "nodeId": "1", "question": "Simpler?"}).json()["pages"] == []
    assert "SPOKEN WORDS" in prompts[0] and '"Slices"' in prompts[0]


def test_stored_pages_follow_their_lesson(api, monkeypatch):
    lesson = upload_biology(api, monkeypatch)
    assert main.library.has(f"local/{lesson['id']}")
    # Another Qdrant starts out empty, so the pages are stored again from the saved PDF
    monkeypatch.setattr(main, "library", Library(lambda: QdrantClient(":memory:"), word_vectors))
    fake_chat(monkeypatch)
    assert api.post(f"{API}/ask-video-question", json={"lessonId": lesson["id"], "question": "mitochondria energy"}).json()["pages"] == [2]
    assert main.library.has(f"local/{lesson['id']}")
    api.delete(f"{API}/{lesson['id']}")
    assert not main.library.has(f"local/{lesson['id']}")


def test_a_failed_pdf_lesson_leaves_nothing_behind(api, monkeypatch):
    added = []
    original = main.library.add
    monkeypatch.setattr(main.library, "add", lambda *args: (added.append(args[0]), original(*args)))
    fake_agent(monkeypatch, ValueError("x"))
    assert "couldn't be created" in upload(api, make_pdf(MEMBRANE * 5))[1][-1]["message"]
    assert added and not main.library.has(added[0]) and not uploads().exists()

    def broken():
        raise RuntimeError("folder is locked")

    monkeypatch.setattr(main, "library", Library(broken, word_vectors))
    fake_agent(monkeypatch, {"title": "T", "content": {"raw_markdown": "text"}})
    assert "PDF search isn't working" in upload(api, make_pdf(MEMBRANE * 5))[1][-1]["message"]
    assert len(main.local_store.lessons) == 2


def test_pages_are_split_without_losing_words():
    text = "A short sentence. " * 60 + "word " * 300 + "x" * 1000
    passages = split_page(text)
    assert all(len(p) <= PASSAGE_CHARACTERS + 1 for p in passages)
    assert "".join("".join(passages).split()) == "".join(text.split())
    assert split_page("  \n ") == []


def test_unusable_files_are_refused_with_a_reason(api, monkeypatch):
    assert upload(api, b"hello")[0].json()["error"] == "This file isn't a PDF."
    monkeypatch.setattr(main, "MAX_PDF_BYTES", 10)
    assert upload(api, make_pdf("x"))[0].status_code == 413
    monkeypatch.undo()
    for data, reason in ((make_pdf("short"), "no text to read"), (make_pdf("x" * 500, "secret"), "password"), (b"%PDF-1.4 broken", "couldn't be read")):
        assert reason in upload(api, data)[1][-1]["message"]


def test_a_concept_is_explained_once_and_saved(api, monkeypatch):
    replies = [BadReplyError("cut off"), {"explanation": "Part of a list.", "subtopics": [{"label": "Steps", "explanation": "Skip items."}, {"label": 5}, None]}]

    async def reply(system, prompt):
        assert '"Slices"' in prompt
        next_reply = replies.pop(0)
        if isinstance(next_reply, Exception):
            raise next_reply
        return next_reply

    monkeypatch.setattr(main.ai, "json", reply)
    expected = {"explanation": "Part of a list.", "subtopics": [{"label": "Steps", "explanation": "Skip items."}]}
    assert api.post(f"{API}/a/graph/1/explain").json() == expected
    assert api.post(f"{API}/a/graph/1/explain").json() == expected
    assert reopened().lessons[0]["content"]["concept_graph"]["nodes"][0]["subtopics"]
    assert api.post(f"{API}/a/graph/9/explain").status_code == 404


def test_video_suggestions_are_searched_once_and_failures_can_be_retried(api, monkeypatch):
    calls = []

    async def suggest(concept, subject, gemini):
        calls.append((concept, subject))
        if len(calls) == 1:
            raise OSError("offline")
        return {"hindi": [], "english": []}

    monkeypatch.setattr(main, "suggest_videos", suggest)
    codes = [api.get(f"{API}/a/videos", params={"concept": "Slices"}).status_code for _ in range(3)]
    assert codes == [502, 200, 200] and calls == [("Slices", "Python")] * 2


def test_videos_are_picked_by_language_length_and_views():
    def video(id, title, minutes=10, views=1000, channel="C"):
        return {"id": id, "title": title, "duration": minutes * 60, "view_count": views, "channel": channel}

    found = [
        video("short", "Slices", 1), video("course", "Slices full course", 600), video("tamil", "Slices in Tamil"), video("russian", "Срезы в Python"),
        video("hindi", "Slices in Hindi"), video("script", "स्लाइस क्या है"), video("small", "Slices", views=10), video("big", "Slices", views=5_000_000),
        video("off-topic", "Pydantic", views=900_000), video("channel", "Slices", channel="CampusX"), {"id": "x", "title": None},
    ]
    assert [v["id"] for v in rank_videos(usable_videos(found), "Slices", hindi=False)] == ["big", "small", "off-topic"]
    assert {v["id"] for v in rank_videos(usable_videos(found), "Slices", hindi=True)} == {"hindi", "channel", "big"}


def test_gemini_picks_only_from_real_results_and_has_a_fallback(monkeypatch):
    results = [{"id": f"v{i}", "title": f"Slices {i}", "duration": 600, "view_count": 10, "channel": "C"} for i in range(4)]
    monkeypatch.setattr(concepts, "_search", lambda query: results)

    class Gemini:
        def __init__(self, reply):
            self.reply = reply

        async def json(self, system, prompt):
            if isinstance(self.reply, Exception):
                raise self.reply
            return self.reply

    def suggest(reply):
        found = asyncio.run(concepts.suggest_videos("Slices", "Python", Gemini(reply)))
        return [v["id"] for v in found["hindi"]], [v["id"] for v in found["english"]]

    assert suggest({"hindi": [3, 3, 99, 0, "1"], "english": []}) == (["v2"], [])
    for failure in (BadReplyError("cut off"), {"hindi": 1}, openai.APIConnectionError(request=httpx.Request("POST", "http://x"))):
        assert suggest(failure) == (["v0", "v1", "v2"], ["v0", "v1", "v2"])


@pytest.mark.parametrize("key, url, model, expected", [
    ("freellmapi-x", None, None, ("http://localhost:31415/v1", "auto")),
    ("freellmapi-x", "http://other/v1", "one-fixed-model", ("http://other/v1", "auto")),
    ("sk-x", None, None, (None, "gpt-4o-mini")),
    ("sk-x", "http://other/v1", "m", ("http://other/v1", "m")),
])
def test_freellmapi_always_chooses_the_model_itself(key, url, model, expected):
    assert main.ai_settings(key, url, model) == expected
