"""Sample preprocessing: any-format-in -> clean mono 24kHz WAV.

Steps:
  1. decode (soundfile for wav/flac/ogg, audioread fallback for mp3/m4a/webm)
  2. downmix to mono
  3. resample to 24 kHz (scipy.signal.resample_poly)
  4. trim leading/trailing silence (RMS threshold)
  5. peak-normalize to -1 dBFS

Returns (wav_bytes, info_dict).
"""

from __future__ import annotations

import io
import math
import os
import subprocess
import tempfile
from dataclasses import asdict, dataclass

import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

import imageio_ffmpeg


TARGET_SR = 24_000
TARGET_PEAK_DBFS = -1.0
SILENCE_DBFS = -45.0
WINDOW_MS = 30
MIN_SAMPLE_S = 0.5
MAX_SAMPLE_S = 60 * 15  # cap at 15 minutes


@dataclass
class CleanInfo:
    sample_rate: int
    duration_s: float
    channels_in: int
    sample_rate_in: int
    duration_in_s: float
    trimmed_leading_ms: int
    trimmed_trailing_ms: int
    peak_dbfs_before: float
    peak_dbfs_after: float


class PreprocessError(Exception):
    """Raised when the input audio can't be cleaned (corrupt, too short, etc)."""


def _decode(audio_bytes: bytes, suffix_hint: str | None) -> tuple[np.ndarray, int]:
    """Try soundfile first (wav/flac/ogg-vorbis); for everything else (webm,
    mp3, m4a, opus, …) decode via the ffmpeg binary bundled by
    imageio-ffmpeg — no system ffmpeg required.
    """
    try:
        data, sr = sf.read(io.BytesIO(audio_bytes), always_2d=True)
        return data.astype(np.float32, copy=False), int(sr)
    except Exception:
        pass
    return _decode_via_ffmpeg(audio_bytes, suffix_hint)


def _decode_via_ffmpeg(
    audio_bytes: bytes, suffix_hint: str | None
) -> tuple[np.ndarray, int]:
    """Pipe arbitrary audio bytes through ffmpeg → mono float32 PCM at the
    source sample rate."""
    suffix = suffix_hint or ".bin"
    if not suffix.startswith("."):
        suffix = "." + suffix
    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(audio_bytes)
        in_path = tmp.name

    try:
        ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()
        # Probe the source sample rate so resampling decisions downstream still apply.
        probe = subprocess.run(
            [ffmpeg, "-i", in_path],
            capture_output=True,
            text=True,
        )
        sr_in = _parse_sample_rate(probe.stderr) or 48_000

        # Decode to raw float32 PCM at source rate, mono mixdown.
        decoded = subprocess.run(
            [
                ffmpeg, "-y",
                "-i", in_path,
                "-vn",
                "-ac", "1",
                "-ar", str(sr_in),
                "-f", "f32le",
                "-acodec", "pcm_f32le",
                "-loglevel", "error",
                "pipe:1",
            ],
            capture_output=True,
        )
        if decoded.returncode != 0:
            raise PreprocessError(
                f"ffmpeg decode failed (exit {decoded.returncode}): "
                f"{decoded.stderr.decode('utf-8', errors='ignore')[-300:]}"
            )
        if not decoded.stdout:
            raise PreprocessError("ffmpeg produced no audio output")

        arr = np.frombuffer(decoded.stdout, dtype=np.float32)
        return arr.reshape(-1, 1), sr_in
    finally:
        try:
            os.unlink(in_path)
        except OSError:
            pass


def _parse_sample_rate(ffmpeg_stderr: str) -> int | None:
    """Pull e.g. '48000 Hz' out of ffmpeg's stderr probe output."""
    import re
    m = re.search(r"(\d{4,6})\s*Hz", ffmpeg_stderr)
    return int(m.group(1)) if m else None


def _to_mono(x: np.ndarray) -> np.ndarray:
    if x.ndim == 1:
        return x
    return x.mean(axis=1)


def _resample(x: np.ndarray, sr_in: int, sr_out: int) -> np.ndarray:
    if sr_in == sr_out:
        return x
    g = math.gcd(sr_in, sr_out)
    return resample_poly(x, sr_out // g, sr_in // g).astype(np.float32, copy=False)


def _peak_dbfs(x: np.ndarray) -> float:
    peak = float(np.max(np.abs(x))) if x.size else 0.0
    return 20 * math.log10(peak) if peak > 0 else -120.0


def _trim_silence(
    x: np.ndarray, sr: int, threshold_dbfs: float = SILENCE_DBFS
) -> tuple[np.ndarray, int, int]:
    """Trim leading/trailing windows below threshold. Returns (trimmed, lead_ms, trail_ms)."""
    win = max(1, int(sr * WINDOW_MS / 1000))
    if x.shape[0] < 2 * win:
        return x, 0, 0
    n_windows = x.shape[0] // win
    rms = np.sqrt(
        np.mean(x[: n_windows * win].reshape(n_windows, win) ** 2, axis=1) + 1e-12
    )
    floor = 10 ** (threshold_dbfs / 20)
    voiced = rms > floor
    if not voiced.any():
        # Audio is below silence threshold throughout — keep as-is to surface the issue.
        return x, 0, 0
    first = int(np.argmax(voiced))
    last = n_windows - int(np.argmax(voiced[::-1])) - 1
    start = first * win
    end = (last + 1) * win
    return x[start:end], int(first * WINDOW_MS), int((n_windows - 1 - last) * WINDOW_MS)


def _peak_normalize(x: np.ndarray, target_dbfs: float = TARGET_PEAK_DBFS) -> np.ndarray:
    peak = float(np.max(np.abs(x))) if x.size else 0.0
    if peak <= 1e-9:
        return x
    target = 10 ** (target_dbfs / 20)
    return (x * (target / peak)).astype(np.float32, copy=False)


def clean_sample(
    audio_bytes: bytes,
    *,
    suffix_hint: str | None = None,
    start_s: float | None = None,
    end_s: float | None = None,
) -> tuple[bytes, dict]:
    if not audio_bytes:
        raise PreprocessError("empty input")

    raw, sr_in = _decode(audio_bytes, suffix_hint)
    channels_in = raw.shape[1] if raw.ndim == 2 else 1
    duration_in_s = float(raw.shape[0]) / float(sr_in)
    if duration_in_s < MIN_SAMPLE_S:
        raise PreprocessError(
            f"sample too short: {duration_in_s:.2f}s (need >= {MIN_SAMPLE_S}s)"
        )

    # User-specified crop happens before the silence trim and length cap so
    # the rest of the pipeline operates on exactly the window they picked.
    if start_s is not None or end_s is not None:
        s = max(0.0, float(start_s or 0.0))
        e = float(end_s) if end_s is not None else duration_in_s
        e = min(duration_in_s, max(s + MIN_SAMPLE_S, e))
        s_idx = int(s * sr_in)
        e_idx = int(e * sr_in)
        raw = raw[s_idx:e_idx]
        cropped_duration = float(raw.shape[0]) / float(sr_in)
        if cropped_duration < MIN_SAMPLE_S:
            raise PreprocessError(
                f"crop window too short: {cropped_duration:.2f}s (need >= {MIN_SAMPLE_S}s)"
            )

    if (float(raw.shape[0]) / float(sr_in)) > MAX_SAMPLE_S:
        # Cap rather than reject so 30-min uploads still go through.
        raw = raw[: int(MAX_SAMPLE_S * sr_in)]

    mono = _to_mono(raw)
    peak_before = _peak_dbfs(mono)
    resampled = _resample(mono, sr_in, TARGET_SR)
    trimmed, lead_ms, trail_ms = _trim_silence(resampled, TARGET_SR)
    normalized = _peak_normalize(trimmed)
    peak_after = _peak_dbfs(normalized)

    out = io.BytesIO()
    sf.write(out, normalized, TARGET_SR, format="WAV", subtype="PCM_16")

    info = CleanInfo(
        sample_rate=TARGET_SR,
        duration_s=float(normalized.shape[0]) / float(TARGET_SR),
        channels_in=int(channels_in),
        sample_rate_in=int(sr_in),
        duration_in_s=duration_in_s,
        trimmed_leading_ms=lead_ms,
        trimmed_trailing_ms=trail_ms,
        peak_dbfs_before=peak_before,
        peak_dbfs_after=peak_after,
    )
    return out.getvalue(), asdict(info)
