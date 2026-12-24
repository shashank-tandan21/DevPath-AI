"""Talks to the AI service. Works with OpenAI and with other services that copy its API."""
import asyncio
import json
import logging
import re
from collections.abc import Callable, Sequence
from typing import Any

from openai import APIConnectionError, AsyncOpenAI, BadRequestError, InternalServerError, RateLimitError

log = logging.getLogger("devpath")

# Failures that say nothing about our request, so another try or another model may work
TEMPORARY_ERRORS = (APIConnectionError, InternalServerError, RateLimitError)


class BadReplyError(Exception):
    """The AI answered, but the answer can't be used (cut off, empty or not valid JSON)."""


def _strip_fence(text: str) -> str:
    return re.sub(r"^```(?:json|markdown|md)?\s*\n([\s\S]*?)\n?```$", r"\1", text.strip()).strip()


def _messages(system: str, user: str) -> list[dict]:
    return [{"role": "system", "content": system}, {"role": "user", "content": user}]


def _read_object(content: str) -> dict:
    try:
        value = json.loads(content)
    except ValueError:
        value = None
    if not isinstance(value, dict):
        raise BadReplyError("The reply was not a valid JSON object.")
    return value


class Ai:
    """With several `models`, the next one is asked too when the first fails or is slow, and the first good answer wins."""

    def __init__(self, client: AsyncOpenAI, models: str | Sequence[str], max_tokens: int | None = None, patience: float = 15):
        self.client = client
        self.models = [models] if isinstance(models, str) else list(models)
        self.max_tokens = max_tokens
        self.patience = patience  # seconds to wait before also asking the next model
        self._left_running: set[asyncio.Task] = set()
        self._supports_json_mode = True

    async def _send(self, model: str, messages: list[dict], want_json: bool, temperature: float):
        request = {"model": model, "messages": messages, "temperature": temperature}
        if self.max_tokens:
            request["max_tokens"] = self.max_tokens
        create = self.client.chat.completions.create
        if not (want_json and self._supports_json_mode):
            return await create(**request)
        try:
            return await create(**request, response_format={"type": "json_object"})
        except BadRequestError:
            # Some OpenAI-compatible services reject JSON mode. The prompts ask for JSON anyway.
            response = await create(**request)
            self._supports_json_mode = False
            return response

    async def _ask(self, model: str, messages: list[dict], want_json: bool, temperature: float) -> str:
        response = await self._send(model, messages, want_json, temperature)
        choice = response.choices[0] if response.choices else None
        if choice and choice.finish_reason == "length":
            raise BadReplyError("The reply was cut off because it was too long. Write a shorter one.")
        content = _strip_fence((choice and choice.message.content) or "")
        if not content:
            raise BadReplyError("The reply was empty.")
        return content

    async def _first_good(self, messages: list[dict], read: Callable[[str], Any], want_json: bool = False, temperature: float = 0.2):
        async def attempt(model: str):
            return read(await self._ask(model, messages, want_json, temperature))

        waiting = list(self.models)
        running: dict[asyncio.Task, str] = {}
        error: Exception | None = None
        try:
            while waiting or running:
                if waiting:
                    model = waiting.pop(0)
                    running[asyncio.create_task(attempt(model))] = model
                done, _ = await asyncio.wait(running, timeout=self.patience if waiting else None, return_when=asyncio.FIRST_COMPLETED)
                for task in done:
                    model = running.pop(task)
                    if task.exception() is None:
                        if model != self.models[0]:
                            log.info("AI: %s answered first, so it is asked first from now on", model)
                            self.models.sort(key=lambda m: m != model)
                        self._let_finish(running)
                        return task.result()
                    failure = task.exception()
                    if not isinstance(failure, (BadReplyError, *TEMPORARY_ERRORS)):
                        raise failure  # a rejected key, for example: no other model will help
                    # A bad reply says more than a busy service, so prefer to report that
                    error = failure if error is None or isinstance(failure, BadReplyError) else error
            raise error
        finally:
            for task in running:
                task.cancel()

    def _let_finish(self, running: dict[asyncio.Task, str]) -> None:
        """Leaves slow requests open. FreeLLMAPI only stops choosing a model that hangs if nobody hangs up on it."""
        for task in running:
            self._left_running.add(task)
            task.add_done_callback(self._left_running.discard)
            task.add_done_callback(lambda t: t.cancelled() or t.exception())
        running.clear()

    async def text(self, system: str, user: str) -> str:
        return await self._first_good(_messages(system, user), read=str)

    async def json(self, system: str, user: str) -> dict:
        return await self._first_good(_messages(system, user), read=_read_object, want_json=True)

    async def chat(self, messages: list[dict]) -> str:
        return await self._first_good(messages, read=str, temperature=0.7)
