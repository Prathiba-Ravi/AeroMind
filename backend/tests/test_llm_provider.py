import asyncio
import json
from io import BytesIO
from urllib.error import HTTPError

import pytest
from fastapi import HTTPException

from app.api.dependencies import get_llm_provider
from app.core.config import Settings
from app.llm import GeminiProvider, LLMConfigurationError, LLMProviderError


def test_gemini_provider_uses_verified_rest_request_without_key_in_url(monkeypatch) -> None:
    request_details = {}

    def fake_urlopen(request, timeout):
        request_details["url"] = request.full_url
        request_details["headers"] = request.headers
        request_details["body"] = json.loads(request.data)
        request_details["timeout"] = timeout
        return BytesIO(
            json.dumps(
                {
                    "candidates": [
                        {"content": {"parts": [{"text": "Grounded "}, {"text": "response"}]}}
                    ]
                }
            ).encode()
        )

    monkeypatch.setattr("app.llm.provider.urlopen", fake_urlopen)
    provider = GeminiProvider(api_key="test-api-key")

    result = asyncio.run(
        provider.generate("Answer from facts", system_instruction="Use only provided facts.")
    )

    assert result == "Grounded response"
    assert request_details["url"] == (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        "gemini-3.8-flash:generateContent"
    )
    assert "test-api-key" not in request_details["url"]
    assert request_details["headers"]["X-goog-api-key"] == "test-api-key"
    assert request_details["body"]["contents"][0]["parts"][0]["text"] == "Answer from facts"
    assert request_details["body"]["systemInstruction"]["parts"][0]["text"] == (
        "Use only provided facts."
    )
    assert request_details["body"]["generationConfig"]["maxOutputTokens"] == 1024
    assert request_details["timeout"] == 20


def test_gemini_provider_rejects_missing_key_and_invalid_model() -> None:
    with pytest.raises(LLMConfigurationError, match="GEMINI_API_KEY"):
        GeminiProvider(api_key="")
    with pytest.raises(LLMConfigurationError, match="model identifier"):
        GeminiProvider(api_key="test-api-key", model="../unsafe")


def test_gemini_provider_sanitizes_rate_limit_errors(monkeypatch) -> None:
    def rate_limited_urlopen(_request, *, timeout):
        assert timeout == 20
        raise HTTPError(
            "https://generativelanguage.googleapis.com/",
            429,
            "rate limited",
            hdrs=None,
            fp=BytesIO(b"provider response"),
        )

    monkeypatch.setattr("app.llm.provider.urlopen", rate_limited_urlopen)
    provider = GeminiProvider(api_key="test-api-key")

    with pytest.raises(LLMProviderError, match="rate limit exceeded") as error:
        asyncio.run(provider.generate("Prompt"))

    assert "test-api-key" not in str(error.value)


def test_gemini_provider_rejects_oversized_responses(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.llm.provider.urlopen",
        lambda *_args, **_kwargs: BytesIO(b"x" * 2_000_001),
    )

    with pytest.raises(LLMProviderError, match="exceeds the size limit"):
        asyncio.run(GeminiProvider(api_key="test-api-key").generate("Prompt"))


def test_llm_dependency_returns_clear_503_when_key_is_missing(monkeypatch) -> None:
    monkeypatch.setattr(
        "app.api.dependencies.get_settings",
        lambda: Settings(gemini_api_key=None),
    )

    with pytest.raises(HTTPException) as error:
        get_llm_provider()

    assert error.value.status_code == 503
    assert error.value.detail == (
        "AI assistant unavailable: GEMINI_API_KEY is not configured"
    )
