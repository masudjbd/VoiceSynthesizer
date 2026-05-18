"""Stub backend: returns silence. Use for UI dev with no ML deps installed."""

from __future__ import annotations

import io
import math
import struct
import wave
from typing import Optional

from synth import SynthesisError


SUPPORTED = ("en", "es", "ar", "hi", "ru", "bn")


class StubSynthesizer:
    name = "stub"
    device = "cpu"
    loaded = True
    warming = False
    warm_error: str | None = None
    supported_languages = SUPPORTED

    def warmup(self) -> None:
        return None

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
        if language not in SUPPORTED:
            raise SynthesisError(f"unsupported language: {language}")

        words = max(1, len(text.split()))
        duration_s = max(0.5, words * 0.35) / max(0.1, speed)
        sample_rate = 24000
        n_samples = int(sample_rate * duration_s)

        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(sample_rate)
            frames = bytearray()
            for i in range(n_samples):
                t = i / sample_rate
                freq = 220 + 110 * math.sin(2 * math.pi * t / max(duration_s, 0.001))
                amp = int(0.05 * 32767)
                val = int(amp * math.sin(2 * math.pi * freq * t))
                frames += struct.pack("<h", val)
            w.writeframes(bytes(frames))

        return buf.getvalue(), sample_rate, duration_s
