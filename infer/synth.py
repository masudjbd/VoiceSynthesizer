"""Synthesizer abstraction. Selects backend at process start."""

from __future__ import annotations

import os
from functools import lru_cache
from typing import Optional, Protocol


class SynthesisError(Exception):
    """Raised when the user input cannot produce audio."""


class Synthesizer(Protocol):
    name: str
    device: str
    loaded: bool
    warming: bool
    warm_error: Optional[str]
    supported_languages: tuple[str, ...]

    def synthesize(
        self,
        *,
        sample_path: str,
        language: str,
        text: str,
        reference_text: Optional[str],
        temperature: float,
        speed: float,
        repetition_penalty: float,
    ) -> tuple[bytes, int, float]:
        """Return (wav_bytes, sample_rate, duration_seconds)."""
        ...

    def warmup(self) -> None:
        """Eagerly load weights and warm any caches. Safe to call from a
        background thread before the first /synthesize hits."""
        ...


@lru_cache(maxsize=1)
def get_synthesizer() -> Synthesizer:
    backend = os.environ.get("SYNTH_BACKEND", "stub").lower()
    if backend == "stub":
        from synth_stub import StubSynthesizer

        return StubSynthesizer()
    if backend == "xtts":
        # XttsSynthesizer auto-routes bn -> IndicF5 if installed.
        from synth_xtts import XttsSynthesizer

        return XttsSynthesizer()
    if backend == "indic":
        from synth_indic import IndicSynthesizer

        return IndicSynthesizer()
    raise RuntimeError(f"unknown SYNTH_BACKEND={backend!r}")
