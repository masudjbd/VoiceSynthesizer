"""Coqui XTTS-v2 backend, with optional IndicF5 routing for Bengali."""

from __future__ import annotations

import io
import os
from threading import Lock
from typing import Optional

from synth import SynthesisError


XTTS_LANGUAGES = (
    "en", "es", "fr", "de", "it", "pt", "pl", "tr", "ru", "nl",
    "cs", "ar", "zh-cn", "ja", "hu", "ko", "hi",
)
SUPPORTED_BY_US = ("en", "es", "ar", "hi", "ru", "bn")


def _select_device() -> str:
    forced = os.environ.get("DEVICE")
    if forced:
        return forced
    try:
        import torch
        if torch.cuda.is_available():
            return "cuda"
        if hasattr(torch.backends, "mps") and torch.backends.mps.is_available():
            return "mps"
    except Exception:
        pass
    return "cpu"


class XttsSynthesizer:
    name = "xtts-v2 (+indic for bn)"
    supported_languages = SUPPORTED_BY_US

    def __init__(self) -> None:
        self.device = _select_device()
        self._tts = None
        self._indic = None  # lazy-loaded IndicSynthesizer for bn
        self._lock = Lock()
        self.loaded = False
        self.warming = False
        self.warm_error: str | None = None

    def warmup(self) -> None:
        """Eagerly load XTTS weights. Called once from the app startup hook
        in a background thread so the first user request doesn't pay the
        ~15-60 s cold-start cost."""
        try:
            self._load_xtts()
        except Exception as e:
            self.warm_error = f"{e.__class__.__name__}: {e}"
            self.warming = False
            raise

    def _load_xtts(self) -> None:
        if self._tts is not None:
            return
        with self._lock:
            if self._tts is not None:
                return
            self.warming = True
            try:
                from TTS.api import TTS  # type: ignore[import-untyped]

                os.environ.setdefault("COQUI_TOS_AGREED", "1")
                tts = TTS("tts_models/multilingual/multi-dataset/xtts_v2")
                tts.to(self.device)
                self._tts = tts
                self.loaded = True
                self.warm_error = None
            finally:
                self.warming = False

    def _load_indic(self):
        if self._indic is not None:
            return self._indic
        try:
            from synth_indic import IndicSynthesizer

            self._indic = IndicSynthesizer()
            return self._indic
        except Exception as e:
            raise SynthesisError(
                f"Bengali requires the indic backend (IndicF5). "
                f"Install it with: pip install -r requirements-indic.txt — {e}"
            ) from e

    @property
    def indic_loaded(self) -> bool:
        return bool(self._indic and self._indic.loaded)

    @property
    def indic_warming(self) -> bool:
        return bool(self._indic and self._indic.warming)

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
        if language == "bn":
            indic = self._load_indic()
            return indic.synthesize(
                sample_path=sample_path,
                language=language,
                text=text,
                reference_text=reference_text,
                temperature=temperature,
                speed=speed,
                repetition_penalty=repetition_penalty,
            )

        if language not in XTTS_LANGUAGES:
            raise SynthesisError(f"unsupported language: {language}")

        self._load_xtts()
        assert self._tts is not None

        import numpy as np
        import soundfile as sf

        wav = self._tts.tts(
            text=text,
            speaker_wav=sample_path,
            language=language,
            speed=speed,
            temperature=temperature,
            repetition_penalty=repetition_penalty,
        )
        arr = np.asarray(wav, dtype=np.float32)
        sample_rate = (
            getattr(self._tts.synthesizer, "output_sample_rate", 24000) or 24000
        )

        buf = io.BytesIO()
        sf.write(buf, arr, sample_rate, format="WAV", subtype="PCM_16")
        duration_s = float(arr.shape[-1]) / float(sample_rate)
        return buf.getvalue(), int(sample_rate), duration_s
