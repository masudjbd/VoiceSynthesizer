"""Speech-to-text via the provider configured in /settings.

Resolution order:
  1. task_defaults.transcribe (provider, model) from sqlite
  2. provider_settings (api_key, selected_model)
  3. env fallback: OPENAI_API_KEY / GROQ_API_KEY / GEMINI_API_KEY,
     OPENAI_STT_MODEL (legacy)

Only providers with native STT are implemented: openai, groq, gemini.
Anthropic has no transcription endpoint.
"""

from __future__ import annotations

import io
import os
import time
from typing import Optional

import soundfile as sf

import settings_store


_PARA_PAUSE_S = float(os.environ.get("STT_PARA_PAUSE_S", "1.2"))
_LINE_PAUSE_S = float(os.environ.get("STT_LINE_PAUSE_S", "0.45"))


class TranscribeError(Exception):
    pass


def _audio_duration(audio_bytes: bytes) -> float:
    try:
        with sf.SoundFile(io.BytesIO(audio_bytes)) as f:
            return float(f.frames) / float(f.samplerate)
    except Exception:
        return 0.0


def _format_with_pauses(segments: list[dict]) -> str:
    parts: list[str] = []
    prev_end: Optional[float] = None
    for s in segments:
        text = (s.get("text") or "").strip()
        if not text:
            continue
        start = float(s.get("start") or 0.0)
        if prev_end is not None:
            gap = start - prev_end
            if gap >= _PARA_PAUSE_S:
                parts.append("\n\n")
            elif gap >= _LINE_PAUSE_S:
                parts.append("\n")
            else:
                parts.append(" ")
        parts.append(text)
        prev_end = float(s.get("end") or start)
    return "".join(parts).strip()


def transcribe(
    audio_bytes: bytes,
    suffix_hint: Optional[str] = None,
    hint_language: Optional[str] = None,
) -> dict:
    """Returns {text, language, language_probability, duration, segments,
    model, provider}."""
    if not audio_bytes:
        raise TranscribeError("empty audio")

    suffix = suffix_hint or ".wav"
    if not suffix.startswith("."):
        suffix = "." + suffix

    duration = _audio_duration(audio_bytes)

    # Pick provider/model. Legacy env override stays as ultimate fallback.
    legacy_model = os.environ.get("OPENAI_STT_MODEL", "whisper-1")
    provider, model, api_key = settings_store.resolve_for(
        "transcribe",
        env_provider_default="openai",
        env_model_default=legacy_model,
    )

    if not api_key:
        raise TranscribeError(
            f"{provider} api key not set. Add it in /settings or export "
            f"{settings_store.ENV_KEY_FOR.get(provider, 'API_KEY')}."
        )

    started = time.time()
    try:
        if provider == "openai":
            text, segments = _transcribe_openai(
                audio_bytes, suffix, hint_language, model, api_key
            )
        elif provider == "groq":
            text, segments = _transcribe_groq(
                audio_bytes, suffix, hint_language, model, api_key
            )
        elif provider == "gemini":
            text, segments = _transcribe_gemini(
                audio_bytes, suffix, hint_language, model, api_key
            )
        else:
            raise TranscribeError(
                f"provider {provider!r} doesn't support transcription"
            )
    except TranscribeError as e:
        cost = settings_store.estimate_cost(
            provider, model, audio_seconds=duration
        )
        settings_store.log_usage(
            provider=provider,
            model=model,
            task="transcribe",
            input_units=duration,
            cost_usd=cost,
            status="error",
            error_message=str(e),
        )
        raise

    elapsed = time.time() - started

    cost = settings_store.estimate_cost(
        provider, model, audio_seconds=duration
    )
    settings_store.log_usage(
        provider=provider,
        model=model,
        task="transcribe",
        input_units=duration,
        cost_usd=cost,
        status="ok",
    )

    return {
        "text": text,
        "language": hint_language or "",
        "language_probability": 1.0 if hint_language else 0.0,
        "duration": duration,
        "segments": segments,
        "model": model,
        "provider": provider,
        "cost_usd": cost,
        "elapsed_s": elapsed,
    }


# --- Provider adapters ---------------------------------------------------


def _openai_client(api_key: str, base_url: Optional[str] = None):
    try:
        from openai import OpenAI  # type: ignore[import-untyped]
    except ImportError as e:
        raise TranscribeError(
            "openai package not installed. Run: pip install openai"
        ) from e
    if base_url:
        return OpenAI(api_key=api_key, base_url=base_url)
    return OpenAI(api_key=api_key)


def _seg_to_dict(s) -> dict:
    if isinstance(s, dict):
        return {"start": s.get("start"), "end": s.get("end"), "text": s.get("text")}
    return {
        "start": getattr(s, "start", None),
        "end": getattr(s, "end", None),
        "text": getattr(s, "text", None),
    }


def _transcribe_openai(
    audio_bytes: bytes,
    suffix: str,
    hint_language: Optional[str],
    model: str,
    api_key: str,
) -> tuple[str, list[dict]]:
    client = _openai_client(api_key)
    kwargs: dict = {
        "model": model,
        "file": (f"audio{suffix}", audio_bytes),
    }
    if hint_language:
        kwargs["language"] = hint_language
    if model == "whisper-1":
        kwargs["response_format"] = "verbose_json"

    try:
        resp = client.audio.transcriptions.create(**kwargs)
    except Exception as e:
        raise TranscribeError(f"openai: {e}") from e

    raw_segs = getattr(resp, "segments", None) or []
    seg_dicts = [_seg_to_dict(s) for s in raw_segs]
    if seg_dicts:
        text = _format_with_pauses(seg_dicts)
    else:
        text = (getattr(resp, "text", None) or "").strip()
    return text, seg_dicts


def _transcribe_groq(
    audio_bytes: bytes,
    suffix: str,
    hint_language: Optional[str],
    model: str,
    api_key: str,
) -> tuple[str, list[dict]]:
    # Groq exposes an OpenAI-compatible audio endpoint.
    client = _openai_client(api_key, base_url="https://api.groq.com/openai/v1")
    kwargs: dict = {
        "model": model,
        "file": (f"audio{suffix}", audio_bytes),
        "response_format": "verbose_json",
    }
    if hint_language:
        kwargs["language"] = hint_language

    try:
        resp = client.audio.transcriptions.create(**kwargs)
    except Exception as e:
        raise TranscribeError(f"groq: {e}") from e

    raw_segs = getattr(resp, "segments", None) or []
    seg_dicts = [_seg_to_dict(s) for s in raw_segs]
    if seg_dicts:
        text = _format_with_pauses(seg_dicts)
    else:
        text = (getattr(resp, "text", None) or "").strip()
    return text, seg_dicts


def _transcribe_gemini(
    audio_bytes: bytes,
    suffix: str,
    hint_language: Optional[str],
    model: str,
    api_key: str,
) -> tuple[str, list[dict]]:
    """Gemini transcription via inline audio bytes + a transcription prompt.

    Note: Gemini doesn't return per-segment timing, so segments will be empty.
    """
    import base64
    import json
    import urllib.error
    import urllib.request

    mime = {
        ".wav": "audio/wav",
        ".mp3": "audio/mpeg",
        ".m4a": "audio/mp4",
        ".webm": "audio/webm",
        ".ogg": "audio/ogg",
        ".flac": "audio/flac",
    }.get(suffix.lower(), "audio/wav")

    lang_hint = ""
    if hint_language:
        lang_hint = (
            f" The audio is in {hint_language}; transcribe verbatim in the "
            f"same language. "
        )
    prompt = (
        "Transcribe the spoken audio verbatim. Preserve punctuation and "
        "natural sentence breaks." + lang_hint +
        " Return ONLY the transcript — no commentary."
    )

    body = {
        "contents": [
            {
                "parts": [
                    {"text": prompt},
                    {
                        "inline_data": {
                            "mime_type": mime,
                            "data": base64.b64encode(audio_bytes).decode("ascii"),
                        }
                    },
                ]
            }
        ],
        "generationConfig": {"temperature": 0.0, "maxOutputTokens": 8192},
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
        with urllib.request.urlopen(req, timeout=120) as r:
            payload = json.loads(r.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        try:
            body_s = e.read().decode("utf-8")
        except Exception:
            body_s = str(e)
        raise TranscribeError(f"gemini http {e.code}: {body_s[:300]}") from e
    except Exception as e:
        raise TranscribeError(f"gemini request failed: {e}") from e

    try:
        text = payload["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError, TypeError) as e:
        raise TranscribeError(f"gemini malformed response: {payload}") from e

    return text.strip(), []
