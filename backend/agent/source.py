"""What a lesson is made from."""
from dataclasses import dataclass


@dataclass
class Source:
    title: str
    description: str
    text: str | None  # the transcript, or the text of the PDF
    origin: str  # "captions", "audio", "description" (a video without a transcript) or "pdf"


class UnreadableError(Exception):
    """The source can't be used. The message is shown to the person who chose it."""
