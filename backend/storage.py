"""Keeps lessons and quiz scores in JSON files."""
import json
import logging
import os
from pathlib import Path

log = logging.getLogger("devpath")


class JsonList:
    """A list kept in memory and written to its file on every save."""

    def __init__(self, path: Path):
        self.path = path
        # A damaged file stops the server here. Starting empty would overwrite it on the next save.
        self.items: list[dict] = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
        log.info("Loaded %d entries from %s", len(self.items), path.name)

    def save(self) -> None:
        # Write a new file and swap it in, so a crash halfway can't damage the old one
        self.path.parent.mkdir(parents=True, exist_ok=True)
        temporary = self.path.with_suffix(".tmp")
        temporary.write_text(json.dumps(self.items, ensure_ascii=False, indent=2), encoding="utf-8", newline="\n")
        os.replace(temporary, self.path)
