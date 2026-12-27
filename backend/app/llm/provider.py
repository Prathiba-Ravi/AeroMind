import asyncio
import json
import re
from dataclasses import dataclass
from typing import Protocol
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen

MAX_RESPONSE_BYTES = 2_000_000
MAX_OUTPUT_TOKENS = 1024


class LLMConfigurationError(RuntimeError):
    pass


class LLMProviderError(RuntimeError):
    pass


class LLMProvider(Protocol):
    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
    ) -> str:
        ...


@dataclass(frozen=True)
class GeminiProvider:
    api_key: str
    model: str = "gemini-3.8-flash"
    timeout_seconds: int = 20

    def __post_init__(self) -> None:
        if not self.api_key:
            raise LLMConfigurationError("GEMINI_API_KEY is not configured")
        if not re.fullmatch(r"[A-Za-z0-9._-]+", self.model):
            raise LLMConfigurationError("GEMINI_MODEL must be a model identifier")
        if not 1 <= self.timeout_seconds <= 120:
            raise LLMConfigurationError("Gemini timeout must be between 1 and 120 seconds")

    async def generate(
        self,
        prompt: str,
        *,
        system_instruction: str | None = None,
    ) -> str:
        if not prompt.strip():
            raise ValueError("Prompt must not be blank")
        return await asyncio.to_thread(self._generate_sync, prompt, system_instruction)

    def _generate_sync(self, prompt: str, system_instruction: str | None) -> str:
        body: dict[str, object] = {
            "contents": [{"role": "user", "parts": [{"text": prompt}]}],
            "generationConfig": {
                "candidateCount": 1,
                "maxOutputTokens": MAX_OUTPUT_TOKENS,
            },
        }
        if system_instruction:
            body["systemInstruction"] = {"parts": [{"text": system_instruction}]}
        request = Request(
            (
                "https://generativelanguage.googleapis.com/v1beta/models/"
                f"{quote(self.model, safe='._-')}:generateContent"
            ),
            data=json.dumps(body).encode(),
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": self.api_key,
            },
            method="POST",
        )
        try:
            with urlopen(request, timeout=self.timeout_seconds) as response:
                response_body = response.read(MAX_RESPONSE_BYTES + 1)
        except HTTPError as exc:
            if exc.code == 429:
                raise LLMProviderError("Gemini API rate limit exceeded") from exc
            raise LLMProviderError(
                f"Gemini API request failed with HTTP status {exc.code}"
            ) from exc
        except (OSError, TimeoutError) as exc:
            raise LLMProviderError("Gemini API is temporarily unavailable") from exc
        if len(response_body) > MAX_RESPONSE_BYTES:
            raise LLMProviderError("Gemini API response exceeds the size limit")
        try:
            result = json.loads(response_body)
        except (json.JSONDecodeError, UnicodeDecodeError) as exc:
            raise LLMProviderError("Gemini API returned an invalid response") from exc

        if not isinstance(result, dict):
            raise LLMProviderError("Gemini API returned an invalid response")
        candidates = result.get("candidates")
        if not isinstance(candidates, list) or not candidates:
            raise LLMProviderError("Gemini API returned no text response")
        candidate = candidates[0]
        if not isinstance(candidate, dict):
            raise LLMProviderError("Gemini API returned an invalid response")
        content = candidate.get("content")
        if not isinstance(content, dict):
            raise LLMProviderError("Gemini API returned no text response")
        parts = content.get("parts")
        if not isinstance(parts, list):
            raise LLMProviderError("Gemini API returned no text response")
        text_parts = [
            part["text"]
            for part in parts
            if isinstance(part, dict) and isinstance(part.get("text"), str)
        ]
        text = "".join(text_parts).strip()
        if not text:
            raise LLMProviderError("Gemini API returned no text response")
        return text
