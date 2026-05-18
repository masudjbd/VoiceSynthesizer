"""Server-side voice registry for Professional Voice Cloning (PVC).

A voice is a directory under data/voices/{voice_id}/ containing:
  - voice.json        metadata: name, mode, samples list, status, transcript
  - sample-N.wav      individual cleaned samples (after preprocess)
  - trained.wav       concatenated reference audio (PVC stub training output)

IVC voices don't need server-side storage — the mobile app sends the sample
inline on every /synthesize call. PVC voices are tracked here so multi-sample
accumulation and the training step can persist across app restarts.

PVC training runs on a background thread so the API call returns immediately;
clients poll GET /voices/{id} until status leaves 'training'.
"""

from __future__ import annotations

import json
import os
import time
import uuid
from dataclasses import dataclass, asdict, field
from pathlib import Path
from threading import Lock, Thread
from typing import Literal

import numpy as np
import soundfile as sf

from preprocess import clean_sample, PreprocessError


VOICES_ROOT = Path(os.environ.get("VOICES_ROOT", "data/voices"))
VOICES_ROOT.mkdir(parents=True, exist_ok=True)

VoiceMode = Literal["ivc", "pvc"]
VoiceStatus = Literal["draft", "training", "ready", "failed"]

# 20 minutes per the spec; configurable via env.
PVC_MIN_SECONDS = float(os.environ.get("PVC_MIN_SECONDS", 20 * 60))
TARGET_SR = 24_000


@dataclass
class Sample:
    id: str
    filename: str
    duration_s: float
    created_at: float


@dataclass
class Voice:
    id: str
    name: str
    mode: VoiceMode
    status: VoiceStatus
    samples: list[Sample] = field(default_factory=list)
    transcript: str | None = None
    language_hint: str | None = None
    trained_path: str | None = None
    error: str | None = None
    created_at: float = 0.0
    updated_at: float = 0.0


_lock = Lock()


def _voice_dir(voice_id: str) -> Path:
    return VOICES_ROOT / voice_id


def _meta_path(voice_id: str) -> Path:
    return _voice_dir(voice_id) / "voice.json"


def _trained_path(voice_id: str) -> Path:
    return _voice_dir(voice_id) / "trained.wav"


def _save(v: Voice) -> Voice:
    v.updated_at = time.time()
    p = _meta_path(v.id)
    p.parent.mkdir(parents=True, exist_ok=True)
    raw = asdict(v)
    p.write_text(json.dumps(raw, indent=2, ensure_ascii=False))
    return v


def _load(voice_id: str) -> Voice | None:
    p = _meta_path(voice_id)
    if not p.exists():
        return None
    raw = json.loads(p.read_text())
    samples = [Sample(**s) for s in raw.pop("samples", [])]
    return Voice(samples=samples, **raw)


def list_voices() -> list[Voice]:
    out: list[Voice] = []
    for d in VOICES_ROOT.iterdir():
        if not d.is_dir():
            continue
        v = _load(d.name)
        if v:
            out.append(v)
    out.sort(key=lambda v: v.updated_at, reverse=True)
    return out


def get_voice(voice_id: str) -> Voice | None:
    return _load(voice_id)


def create_voice(
    name: str,
    mode: VoiceMode,
    *,
    transcript: str | None = None,
    language_hint: str | None = None,
) -> Voice:
    with _lock:
        vid = uuid.uuid4().hex[:12]
        v = Voice(
            id=vid,
            name=name.strip(),
            mode=mode,
            status="draft",
            transcript=transcript,
            language_hint=language_hint,
            created_at=time.time(),
            updated_at=time.time(),
        )
        _voice_dir(vid).mkdir(parents=True, exist_ok=True)
        return _save(v)


def add_sample(voice_id: str, audio_bytes: bytes, suffix: str | None) -> Voice:
    """Clean the incoming audio (mono 24k, peak-normalized) and append to the voice."""
    with _lock:
        v = _load(voice_id)
        if not v:
            raise FileNotFoundError(f"voice not found: {voice_id}")

        try:
            wav_bytes, info = clean_sample(audio_bytes, suffix_hint=suffix)
        except PreprocessError as e:
            raise ValueError(f"preprocess failed: {e}") from e

        idx = len(v.samples)
        sid = f"s{idx:03d}-{uuid.uuid4().hex[:6]}"
        fname = f"sample-{sid}.wav"
        (_voice_dir(voice_id) / fname).write_bytes(wav_bytes)

        s = Sample(
            id=sid,
            filename=fname,
            duration_s=float(info.get("duration_s", 0.0)),
            created_at=time.time(),
        )
        v.samples.append(s)
        # Adding samples invalidates a previous training.
        if v.status == "ready":
            v.status = "draft"
            v.trained_path = None
        return _save(v)


def update_voice(
    voice_id: str,
    *,
    name: str | None = None,
    transcript: str | None | object = ...,
    language_hint: str | None | object = ...,
) -> Voice:
    """Update name/transcript/language_hint. `...` sentinel = leave unchanged."""
    with _lock:
        v = _load(voice_id)
        if not v:
            raise FileNotFoundError(f"voice not found: {voice_id}")
        if name is not None:
            n = name.strip()
            if not n:
                raise ValueError("name cannot be empty")
            v.name = n
        if transcript is not ...:
            t = transcript  # type: ignore[assignment]
            v.transcript = (t.strip() or None) if isinstance(t, str) else None
        if language_hint is not ...:
            l = language_hint  # type: ignore[assignment]
            v.language_hint = l if isinstance(l, str) and l.strip() else None
        return _save(v)


def remove_sample(voice_id: str, sample_id: str) -> Voice:
    with _lock:
        v = _load(voice_id)
        if not v:
            raise FileNotFoundError(f"voice not found: {voice_id}")
        keep = []
        removed: list[Sample] = []
        for s in v.samples:
            if s.id == sample_id:
                removed.append(s)
            else:
                keep.append(s)
        for s in removed:
            try:
                (_voice_dir(voice_id) / s.filename).unlink()
            except FileNotFoundError:
                pass
        v.samples = keep
        if removed and v.status == "ready":
            v.status = "draft"
            v.trained_path = None
        return _save(v)


def total_duration(v: Voice) -> float:
    return float(sum(s.duration_s for s in v.samples))


def can_train(v: Voice) -> bool:
    return v.mode == "pvc" and total_duration(v) >= PVC_MIN_SECONDS


# Minimum wall time for the stub trainer so the UI gets a chance to render the
# "training" state. Real Coqui fine-tunes run for hours; we artificially pace the
# stub so users can see the polling work.
STUB_TRAIN_MIN_SECONDS = float(os.environ.get("STUB_TRAIN_MIN_SECONDS", 4.0))


def request_train(voice_id: str) -> Voice:
    """Validate the request, mark the voice as training, and kick off a worker
    thread. Returns immediately. Clients should poll GET /voices/{id}."""
    with _lock:
        v = _load(voice_id)
        if not v:
            raise FileNotFoundError(f"voice not found: {voice_id}")
        if v.mode != "pvc":
            raise ValueError("only pvc voices can be trained")
        if total_duration(v) < PVC_MIN_SECONDS:
            raise ValueError(
                f"need at least {PVC_MIN_SECONDS:.0f}s of audio, "
                f"have {total_duration(v):.0f}s"
            )
        if v.status == "training":
            raise ValueError("training is already in progress for this voice")
        if not v.samples:
            raise ValueError("no samples to train on")

        v.status = "training"
        v.error = None
        v.trained_path = None
        _save(v)

    Thread(target=_train_worker, args=(voice_id,), daemon=True).start()
    # Re-read to return the freshly-saved snapshot.
    with _lock:
        return _load(voice_id) or v


def _train_worker(voice_id: str) -> None:
    """Background trainer. Catches everything so a crash flips status to failed
    instead of leaking the exception."""
    started = time.time()
    try:
        with _lock:
            v = _load(voice_id)
        if not v:
            return

        # Concatenate all samples (already mono 24k after preprocess).
        chunks: list[np.ndarray] = []
        for s in v.samples:
            data, sr = sf.read(_voice_dir(voice_id) / s.filename, always_2d=False)
            arr = np.asarray(data, dtype=np.float32)
            if arr.ndim > 1:
                arr = arr.mean(axis=1)
            if sr != TARGET_SR:
                from scipy.signal import resample_poly
                import math
                g = math.gcd(int(sr), TARGET_SR)
                arr = resample_poly(arr, TARGET_SR // g, int(sr) // g).astype(np.float32)
            chunks.append(arr)
            chunks.append(np.zeros(int(TARGET_SR * 0.4), dtype=np.float32))
        combined = np.concatenate(chunks) if chunks else np.zeros(0, dtype=np.float32)
        peak = float(np.max(np.abs(combined))) if combined.size else 0.0
        if peak > 0:
            combined = (combined * (10 ** (-1.0 / 20) / peak)).astype(np.float32)

        out_path = _trained_path(voice_id)
        sf.write(out_path, combined, TARGET_SR, subtype="PCM_16")

        # Pace the stub so the client polling has something to show.
        elapsed = time.time() - started
        if elapsed < STUB_TRAIN_MIN_SECONDS:
            time.sleep(STUB_TRAIN_MIN_SECONDS - elapsed)

        with _lock:
            v2 = _load(voice_id)
            if not v2:
                return
            v2.trained_path = str(out_path)
            v2.status = "ready"
            v2.error = None
            _save(v2)
    except Exception as e:  # pragma: no cover
        with _lock:
            v2 = _load(voice_id)
            if v2:
                v2.status = "failed"
                v2.error = str(e)
                _save(v2)


# Backwards-compat alias so existing import sites still work synchronously
# (used only internally now).
def train(voice_id: str) -> Voice:
    """Synchronous train (waits for completion). Prefer request_train + polling."""
    request_train(voice_id)
    # Poll our own DB state because the worker is in another thread.
    deadline = time.time() + 600
    while time.time() < deadline:
        time.sleep(0.25)
        with _lock:
            v = _load(voice_id)
        if v and v.status in ("ready", "failed"):
            if v.status == "failed":
                raise RuntimeError(v.error or "training failed")
            return v
    raise TimeoutError("training timed out")


def reference_path_for_synth(v: Voice) -> Path:
    """Pick the audio file to use as the speaker reference at synth time."""
    if v.mode == "pvc" and v.status == "ready" and v.trained_path:
        p = Path(v.trained_path)
        if p.exists():
            return p
    # Fallback: use the longest sample we have. (Empty voices fail at the caller.)
    if not v.samples:
        raise FileNotFoundError(f"voice {v.id} has no samples")
    longest = max(v.samples, key=lambda s: s.duration_s)
    return _voice_dir(v.id) / longest.filename


def delete_voice(voice_id: str) -> bool:
    with _lock:
        v = _load(voice_id)
        if not v:
            return False
        d = _voice_dir(voice_id)
        if d.exists():
            for f in d.iterdir():
                try:
                    f.unlink()
                except OSError:
                    pass
            try:
                d.rmdir()
            except OSError:
                pass
        return True


def voice_to_json(v: Voice) -> dict:
    raw = asdict(v)
    raw["total_duration_s"] = total_duration(v)
    raw["min_required_s"] = PVC_MIN_SECONDS
    raw["can_train"] = can_train(v)
    return raw
