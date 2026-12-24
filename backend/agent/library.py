"""Keeps the text of uploaded PDFs in Qdrant, page by page, so the app can find the page that covers an idea."""
import logging
import re
import threading
import uuid
import warnings
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

from qdrant_client import QdrantClient, models

log = logging.getLogger("devpath")

COLLECTION = "pdf_passages"
# Understands about 50 languages, so a question in Hindi finds the right English page. It reads 128 tokens at a time.
SEARCH_MODEL = "sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2"
PASSAGE_CHARACTERS = 450
BATCH = 64
GOOD_MATCH = 0.4  # below this a passage is probably about something else


class LibraryError(Exception):
    """Qdrant or the search model isn't available."""

    def __str__(self) -> str:
        return "The PDF search isn't working. Check the backend log for the reason, restart the backend, then try again."


@dataclass
class Match:
    page: int  # counted from 1, like PDF viewers do
    text: str
    score: float  # about 0 (unrelated) to 1 (same meaning)


class Embedder:
    """Turns text into vectors on this computer. The model loads on first use, and downloads once (220 MB) if it's missing."""

    def __init__(self, folder: Path):
        self.folder = folder
        self.model = None
        self.lock = threading.Lock()

    def __call__(self, texts: list[str]) -> list[list[float]]:
        with self.lock:
            if self.model is None:
                from fastembed import TextEmbedding  # slow to import, and only PDF lessons need it

                try:
                    self.model = TextEmbedding(SEARCH_MODEL, cache_dir=str(self.folder), local_files_only=True)
                except Exception:
                    log.info("Downloading the PDF search model (220 MB, only once)")
                    self.model = TextEmbedding(SEARCH_MODEL, cache_dir=str(self.folder))
        return [vector.tolist() for vector in self.model.embed(texts, batch_size=32)]


class CloudEmbedder:
    """Lets Qdrant Cloud turn the text into vectors itself, so a small server doesn't need room for a model."""

    def __init__(self, model: str, size: int):
        self.model = model
        self.size = size
        self.collection = f"{COLLECTION}_{re.sub(r'[^a-z0-9]+', '-', model.lower())}"  # vectors of two models can't be mixed

    def __call__(self, texts: list[str]) -> list[models.Document]:
        return [models.Document(text=text, model=self.model) for text in texts]


def split_page(text: str) -> list[str]:
    """Cuts a page into passages of whole sentences, short enough for the search model to read in full."""
    pieces = []
    for sentence in re.split(r"(?<=[.!?।])\s+", " ".join(text.split())):
        # Tables and lists can go on without a full stop
        while len(sentence) > PASSAGE_CHARACTERS:
            cut = sentence.rfind(" ", 1, PASSAGE_CHARACTERS)
            cut = cut if cut > 0 else PASSAGE_CHARACTERS
            pieces.append(sentence[:cut])
            sentence = sentence[cut:].strip()
        pieces.append(sentence)
    passages: list[str] = []
    for piece in filter(None, pieces):
        if passages and len(passages[-1]) + len(piece) < PASSAGE_CHARACTERS:
            passages[-1] += f" {piece}"
        else:
            passages.append(piece)
    return passages


def _of(lesson_id: str, page: int | None = None) -> models.Filter:
    must = [models.FieldCondition(key="lesson_id", match=models.MatchValue(value=lesson_id))]
    if page is not None:
        must.append(models.FieldCondition(key="page", match=models.MatchValue(value=page)))
    return models.Filter(must=must)


class Library:
    def __init__(self, connect: Callable[[], QdrantClient], embed: Callable[[list[str]], list[list[float]] | list[models.Document]]):
        self.connect = connect
        self.embed = embed
        self.collection = getattr(embed, "collection", COLLECTION)
        self.client: QdrantClient | None = None
        self.lock = threading.RLock()  # Qdrant's built-in mode isn't made for several threads at once

    def _run(self, action: Callable[[QdrantClient], object]):
        try:
            with self.lock:
                self.client = self.client or self.connect()
                return action(self.client)
        except Exception as error:
            log.error("Qdrant failed: %r", error)
            raise LibraryError from error

    def _embed(self, texts: list[str]) -> list[list[float]] | list[models.Document]:
        try:
            return self.embed(texts)
        except Exception as error:
            log.error("The PDF search model failed: %r", error)
            raise LibraryError from error

    def _prepare(self, client: QdrantClient, size: int) -> None:
        if client.collection_exists(self.collection):
            return
        client.create_collection(self.collection, vectors_config=models.VectorParams(size=size, distance=models.Distance.COSINE))
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # only a Qdrant server uses these; the built-in mode warns that it doesn't
            client.create_payload_index(self.collection, "lesson_id", models.PayloadSchemaType.KEYWORD)
            client.create_payload_index(self.collection, "page", models.PayloadSchemaType.INTEGER)

    def add(self, lesson_id: str, pages: list[str], stop: threading.Event | None = None) -> None:
        """Stores every page of a lesson's PDF. Takes about 2 minutes for 300 pages; set `stop` to give up early."""
        passages = [(number, order, text) for number, page in enumerate(pages, 1) for order, text in enumerate(split_page(page))]
        for start in range(0, len(passages), BATCH):
            if stop and stop.is_set():
                return
            batch = passages[start:start + BATCH]
            vectors = self._embed([text for _, _, text in batch])
            points = [
                models.PointStruct(id=str(uuid.uuid5(uuid.NAMESPACE_OID, f"{lesson_id}/{page}/{order}")), vector=vector, payload={"lesson_id": lesson_id, "page": page, "order": order, "text": text})
                for (page, order, text), vector in zip(batch, vectors)
            ]

            def save(client: QdrantClient) -> None:
                self._prepare(client, getattr(self.embed, "size", None) or len(vectors[0]))
                client.upsert(self.collection, points)

            self._run(save)

    def has(self, lesson_id: str) -> bool:
        return self._run(lambda client: client.collection_exists(self.collection) and client.count(self.collection, _of(lesson_id)).count > 0)

    def search(self, lesson_id: str, query: str, limit: int = 8) -> list[Match]:
        """The passages of one lesson's PDF that are closest in meaning, best first."""
        vector = self._embed([query])[0]
        found = self._run(lambda client: client.query_points(self.collection, query=vector, query_filter=_of(lesson_id), limit=limit).points)
        return [Match(p.payload["page"], p.payload["text"], p.score) for p in found]

    def find_concept(self, lesson_id: str, label: str, explanation: str, suggested: int | None = None) -> Match | None:
        """The passage that covers a concept, or None if the PDF doesn't seem to.

        `suggested` is the page the AI named. It can be wrong, so it only counts when a passage there also fits.
        """
        words = set(re.findall(r"\w{3,}", label.lower()))

        def fit(match: Match) -> float:
            # Prefer a passage that uses the concept's own words to one that is only about the same subject
            text = match.text.lower()
            return match.score + (0.25 if match.page == suggested else 0) + 0.15 * sum(word in text for word in words) / max(1, len(words))

        good = [m for m in self.search(lesson_id, f"{label}. {explanation}") if m.score >= GOOD_MATCH]
        return max(good, key=fit, default=None)

    def page_text(self, lesson_id: str, page: int) -> str:
        points, _ = self._run(lambda client: client.scroll(self.collection, scroll_filter=_of(lesson_id, page), limit=1000))
        return " ".join(p.payload["text"] for p in sorted(points, key=lambda p: p.payload["order"]))

    def remove(self, lesson_id: str) -> None:
        def delete(client: QdrantClient) -> None:
            if client.collection_exists(self.collection):
                client.delete(self.collection, models.FilterSelector(filter=_of(lesson_id)))

        self._run(delete)

    def close(self) -> None:
        if self.client:
            self.client.close()
