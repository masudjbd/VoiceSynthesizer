"""Translation via the provider configured in /settings.

Resolution order:
  1. task_defaults.translate (provider, model)
  2. provider_settings.api_key + selected_model
  3. legacy env: GEMINI_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY / GROQ_API_KEY
  4. deep-translator (free Google scrape) as last-ditch fallback

Caches by (text, src, tgt) — saved across the process lifetime.
"""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from threading import Lock
from typing import Optional

import settings_store


_cache: dict[tuple[str, str, str], str] = {}
_lock = Lock()


_LANG_NAMES: dict[str, str] = {
    "en": "English",
    "es": "Spanish",
    "ar": "Arabic",
    "hi": "Hindi",
    "ru": "Russian",
    "bn": "Bangla (Bengali)",
    "auto": "the source language",
}


class TranslateError(Exception):
    pass


def _build_prompt(text: str, src: str, tgt: str) -> str:
    src_name = _LANG_NAMES.get(src, src)
    tgt_name = _LANG_NAMES.get(tgt, tgt)
    return (
        f"Translate the following text from {src_name} to {tgt_name}.\n"
        f"Return ONLY the translation — no quotes, no commentary, no language "
        f"name, no explanations. Preserve punctuation and proper nouns.\n\n"
        f"Text:\n{text}"
    )


def translate(text: str, src: str, tgt: str) -> str:
    text = (text or "").strip()
    if not text:
        return text
    src = (src or "auto").lower()
    tgt = (tgt or "").lower()
    if not tgt or src == tgt:
        return text

    key = (text, src, tgt)
    with _lock:
        if key in _cache:
            return _cache[key]

    provider, model, api_key = settings_store.resolve_for(
        "translate",
        env_provider_default="gemini" if os.environ.get("GEMINI_API_KEY") else "openai",
        env_model_default="gemini-2.5-flash"
        if os.environ.get("GEMINI_API_KEY")
        else "gpt-4o-mini",
    )

    prompt = _build_prompt(text, src, tgt)

    out: Optional[str] = None
    err: Optional[Exception] = None
    in_tokens = out_tokens = 0
    if api_key and provider in ("openai", "groq", "gemini", "anthropic"):
        try:
            if provider == "openai":
                out, in_tokens, out_tokens = _translate_openai(prompt, model, api_key)
            elif provider == "groq":
                out, in_tokens, out_tokens = _translate_openai(
                    prompt, model, api_key, base_url="https://api.groq.com/openai/v1"
                )
            elif provider == "anthropic":
                out, in_tokens, out_tokens = _translate_anthropic(prompt, model, api_key)
            elif provider == "gemini":
                out, in_tokens, out_tokens = _translate_gemini(prompt, model, api_key)
        except Exception as e:
            err = e
            out = None

    if not out:
        # Last-ditch fallback. Free, no usage logged.
        try:
            out = _translate_google(text, src, tgt)
            cost = 0.0
            settings_store.log_usage(
                provider="google",
                model="deep-translator",
                task="translate",
                cost_usd=cost,
                status="ok" if not err else "error",
                error_message=(str(err) + " (fellback to google)") if err else None,
            )
        except TranslateError as e:
            if err:
                raise TranslateError(f"{provider}: {err}; google fallback: {e}") from err
            raise
    else:
        cost = settings_store.estimate_cost(
            provider, model, input_tokens=in_tokens, output_tokens=out_tokens
        )
        settings_store.log_usage(
            provider=provider,
            model=model,
            task="translate",
            input_tokens=in_tokens,
            output_tokens=out_tokens,
            cost_usd=cost,
            status="ok",
        )

    with _lock:
        _cache[key] = out
    return out


# --- Provider adapters ---


def _translate_openai(
    prompt: str,
    model: str,
    api_key: str,
    base_url: Optional[str] = None,
) -> tuple[str, int, int]:
    try:
        from openai import OpenAI  # type: ignore[import-untyped]
    except ImportError as e:
        raise TranslateError("openai package not installed") from e
    client = OpenAI(api_key=api_key, base_url=base_url) if base_url else OpenAI(api_key=api_key)
    resp = client.chat.completions.create(
        model=model,
        messages=[{"role": "user", "content": prompt}],
        temperature=0.0,
    )
    text = (resp.choices[0].message.content or "").strip().strip('"').strip("'").strip()
    if not text:
        raise TranslateError("empty translation")
    in_t = getattr(resp.usage, "prompt_tokens", 0) or 0
    out_t = getattr(resp.usage, "completion_tokens", 0) or 0
    return text, in_t, out_t


def _translate_anthropic(prompt: str, model: str, api_key: str) -> tuple[str, int, int]:
    body = {
        "model": model,
        "max_tokens": 4096,
        "temperature": 0.0,
        "messages": [{"role": "user", "content": prompt}],
    }
    req = urllib.request.Request(
        "https://api.anthropic.com/v1/messages",
        data=json.dumps(body).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-api-key": api_key,
            "anthropic-version": "2023-06-01",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            payload = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body_s = e.read().decode("utf-8")
        except Exception:
            body_s = str(e)
        raise TranslateError(f"anthropic http {e.code}: {body_s[:300]}") from e
    except Exception as e:
        raise TranslateError(f"anthropic request failed: {e}") from e

    try:
        text = payload["content"][0]["text"]
    except (KeyError, IndexError, TypeError) as e:
        raise TranslateError(f"anthropic malformed response: {payload}") from e
    in_t = payload.get("usage", {}).get("input_tokens", 0) or 0
    out_t = payload.get("usage", {}).get("output_tokens", 0) or 0
    return text.strip().strip('"').strip("'").strip(), in_t, out_t


def _translate_gemini(prompt: str, model: str, api_key: str) -> tuple[str, int, int]:
    body = {
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.0, "maxOutputTokens": 4096},
    }
    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            payload = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body_s = e.read().decode("utf-8")
        except Exception:
            body_s = str(e)
        raise TranslateError(f"gemini http {e.code}: {body_s[:300]}") from e
    except Exception as e:
        raise TranslateError(f"gemini request failed: {e}") from e

    try:
        text = payload["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError, TypeError) as e:
        raise TranslateError(f"gemini malformed response: {payload}") from e

    meta = payload.get("usageMetadata", {})
    in_t = meta.get("promptTokenCount", 0) or 0
    out_t = meta.get("candidatesTokenCount", 0) or 0
    return text.strip().strip('"').strip("'").strip(), in_t, out_t


def _translate_google(text: str, src: str, tgt: str) -> str:
    try:
        from deep_translator import GoogleTranslator  # type: ignore[import-untyped]
    except ImportError as e:
        raise TranslateError(
            "translation needs deep-translator; "
            "install with `pip install deep-translator`"
        ) from e
    try:
        out = GoogleTranslator(source=src, target=tgt).translate(text)
    except Exception as e:
        raise TranslateError(f"google translate failed ({src}→{tgt}): {e}") from e
    if not out:
        raise TranslateError(f"empty translation ({src}→{tgt})")
    return out
