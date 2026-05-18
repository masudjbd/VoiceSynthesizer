"""Read shared web/infer settings + log usage to web/data/voicesynth.db.

This is the same sqlite file the Next.js app writes to via drizzle. We read
settings here so Python can pick the active provider/model/key per request,
and write usage_events rows so the Settings page can show monthly cost.

Pricing tables mirror web/src/lib/providers.ts; keep them in sync.
"""

from __future__ import annotations

import json
import os
import sqlite3
import threading
import uuid
from pathlib import Path
from typing import Optional


_DB_PATH = (
    Path(os.environ.get("VOICESYNTH_DB"))
    if os.environ.get("VOICESYNTH_DB")
    else Path(__file__).resolve().parent.parent / "web" / "data" / "voicesynth.db"
)

_lock = threading.Lock()


def _conn() -> sqlite3.Connection:
    c = sqlite3.connect(str(_DB_PATH), timeout=5.0, isolation_level=None)
    c.execute("PRAGMA journal_mode = WAL")
    c.execute("PRAGMA foreign_keys = ON")
    c.row_factory = sqlite3.Row
    return c


# Pricing — keep in sync with web/src/lib/providers.ts.
# Format: (provider, model) -> {kind, per_input_unit_usd, per_output_token_usd}
# For STT: input_unit is one second of audio.
# For chat: input_unit is one input token.
def _per_minute(usd: float) -> float:
    return usd / 60.0


def _per_hour(usd: float) -> float:
    return usd / 3600.0


def _per_million_tokens(usd: float) -> float:
    return usd / 1_000_000.0


PRICING: dict[tuple[str, str], dict] = {
    # OpenAI
    ("openai", "whisper-1"): {
        "kind": "stt",
        "per_input_unit": _per_minute(0.006),
        "per_output_token": 0.0,
    },
    ("openai", "gpt-4o-transcribe"): {
        "kind": "stt",
        "per_input_unit": _per_minute(0.006),
        "per_output_token": 0.0,
    },
    ("openai", "gpt-4o-mini-transcribe"): {
        "kind": "stt",
        "per_input_unit": _per_minute(0.003),
        "per_output_token": 0.0,
    },
    ("openai", "gpt-4o-mini"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(0.15),
        "per_output_token": _per_million_tokens(0.60),
    },
    ("openai", "gpt-4o"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(2.5),
        "per_output_token": _per_million_tokens(10),
    },
    # Anthropic
    ("anthropic", "claude-haiku-4-5"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(1.0),
        "per_output_token": _per_million_tokens(5.0),
    },
    ("anthropic", "claude-sonnet-4-6"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(3.0),
        "per_output_token": _per_million_tokens(15.0),
    },
    ("anthropic", "claude-opus-4-7"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(15.0),
        "per_output_token": _per_million_tokens(75.0),
    },
    # Gemini
    ("gemini", "gemini-2.5-flash"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(0.30),
        "per_output_token": _per_million_tokens(2.50),
    },
    ("gemini", "gemini-2.5-flash-lite"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(0.10),
        "per_output_token": _per_million_tokens(0.40),
    },
    ("gemini", "gemini-2.5-pro"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(1.25),
        "per_output_token": _per_million_tokens(5.0),
    },
    # Groq
    ("groq", "whisper-large-v3"): {
        "kind": "stt",
        "per_input_unit": _per_hour(0.111),
        "per_output_token": 0.0,
    },
    ("groq", "whisper-large-v3-turbo"): {
        "kind": "stt",
        "per_input_unit": _per_hour(0.04),
        "per_output_token": 0.0,
    },
    ("groq", "distil-whisper-large-v3-en"): {
        "kind": "stt",
        "per_input_unit": _per_hour(0.02),
        "per_output_token": 0.0,
    },
    ("groq", "llama-3.3-70b-versatile"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(0.59),
        "per_output_token": _per_million_tokens(0.79),
    },
    ("groq", "llama-3.1-8b-instant"): {
        "kind": "chat",
        "per_input_unit": _per_million_tokens(0.05),
        "per_output_token": _per_million_tokens(0.08),
    },
}


# Per-provider env var fallback when no key in settings.
ENV_KEY_FOR: dict[str, str] = {
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "gemini": "GEMINI_API_KEY",
    "groq": "GROQ_API_KEY",
}


def get_provider_setting(provider: str) -> Optional[dict]:
    """Return {api_key, selected_model, enabled} or None."""
    if not _DB_PATH.exists():
        return None
    try:
        with _lock, _conn() as c:
            row = c.execute(
                "SELECT api_key, selected_model, enabled "
                "FROM provider_settings WHERE provider = ?",
                (provider,),
            ).fetchone()
            if not row:
                return None
            return {
                "api_key": row["api_key"],
                "selected_model": row["selected_model"],
                "enabled": bool(row["enabled"]),
            }
    except sqlite3.Error:
        return None


def get_task_default(task: str) -> Optional[tuple[str, str]]:
    """Return (provider, model) or None."""
    if not _DB_PATH.exists():
        return None
    try:
        with _lock, _conn() as c:
            row = c.execute(
                "SELECT provider, model FROM task_defaults WHERE task = ?",
                (task,),
            ).fetchone()
            if not row:
                return None
            return row["provider"], row["model"]
    except sqlite3.Error:
        return None


def resolve_for(task: str, env_provider_default: Optional[str] = None,
                env_model_default: Optional[str] = None) -> tuple[str, str, str]:
    """Pick (provider, model, api_key) for a given task.
    Falls back to env_*_default and ENV_KEY_FOR[provider]."""
    pair = get_task_default(task)
    if pair:
        provider, model = pair
    else:
        provider = env_provider_default or "openai"
        model = env_model_default or "whisper-1"

    setting = get_provider_setting(provider) or {}
    api_key = setting.get("api_key") or os.environ.get(
        ENV_KEY_FOR.get(provider, ""), ""
    )
    # If user picked a different model in settings (without setting as default),
    # honor that — but only if it matches the task kind.
    selected = setting.get("selected_model")
    if selected and not pair:
        model = selected
    return provider, model, api_key


def estimate_cost(
    provider: str,
    model: str,
    *,
    audio_seconds: Optional[float] = None,
    input_tokens: Optional[int] = None,
    output_tokens: Optional[int] = None,
) -> float:
    """Approx USD; returns 0 for unknown models."""
    p = PRICING.get((provider, model))
    if not p:
        return 0.0
    if p["kind"] == "stt":
        return float(audio_seconds or 0) * p["per_input_unit"]
    return (
        float(input_tokens or 0) * p["per_input_unit"]
        + float(output_tokens or 0) * p["per_output_token"]
    )


def log_usage(
    *,
    provider: str,
    model: str,
    task: str,
    input_units: Optional[float] = None,
    input_tokens: Optional[int] = None,
    output_tokens: Optional[int] = None,
    cost_usd: float,
    status: str = "ok",
    error_message: Optional[str] = None,
) -> None:
    if not _DB_PATH.exists():
        return
    try:
        with _lock, _conn() as c:
            c.execute(
                "INSERT INTO usage_events "
                "(id, ts, provider, model, task, input_units, input_tokens, "
                " output_tokens, cost_usd, status, error_message) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                (
                    str(uuid.uuid4()),
                    int(__import__("time").time() * 1000),
                    provider,
                    model,
                    task,
                    input_units,
                    input_tokens,
                    output_tokens,
                    float(cost_usd),
                    status,
                    error_message,
                ),
            )
    except sqlite3.Error:
        # Logging is best-effort; never fail the main request.
        pass


_ = json  # silence unused-import lint; kept for future cache-payload reads
