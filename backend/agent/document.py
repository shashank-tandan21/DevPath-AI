"""Reads the text of an uploaded PDF."""
import io

from pypdf import PdfReader
from pypdf.errors import PyPdfError

from .source import Source, UnreadableError

# Every request to the AI includes the text, so very long documents are cut to about 30,000 tokens
MAX_CHARACTERS = 120_000


def read_pdf(data: bytes, name: str) -> tuple[Source, list[str], int]:
    """Returns the source, the text of every page, and how many pages fit in the source."""
    try:
        reader = PdfReader(io.BytesIO(data))
        if reader.is_encrypted and not reader.decrypt(""):
            raise UnreadableError("This PDF is locked with a password. Remove the password, then upload it again.")
        pages = [page.extract_text().strip() for page in reader.pages]
    except (PyPdfError, ValueError, KeyError, TypeError, AttributeError, RecursionError) as error:
        # pypdf raises all of these on damaged files
        raise UnreadableError("This file couldn't be read as a PDF. It may be damaged, so try saving it again.") from error
    if sum(map(len, pages)) < 200:
        raise UnreadableError("This PDF has no text to read. It's probably a scan, so run it through a text recognition (OCR) tool first.")
    fits = 0
    length = 0
    for page in pages:
        length += len(page)
        if fits and length > MAX_CHARACTERS:
            break
        fits += 1
    text = "\n\n".join(f"[Page {number}]\n{page}" for number, page in enumerate(pages[:fits], 1))[:MAX_CHARACTERS]
    return Source(name.removesuffix(".pdf").removesuffix(".PDF"), f"A PDF document with {len(pages)} pages", text, "pdf"), pages, fits
