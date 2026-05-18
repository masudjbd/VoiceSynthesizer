"""Compose audio + still background → vertical mp4 via the bundled ffmpeg."""

from __future__ import annotations

import subprocess
import tempfile
from pathlib import Path

import imageio_ffmpeg


class ComposeError(Exception):
    pass


def _ffmpeg_path() -> str:
    return imageio_ffmpeg.get_ffmpeg_exe()


def compose(
    *,
    background_png: Path,
    audio_wav: Path,
    width: int = 1080,
    height: int = 1920,
) -> Path:
    """Build a 720p / 1080p vertical mp4 with the bg as a still image and audio
    as the soundtrack. Length equals the audio length."""
    out = Path(tempfile.mkstemp(prefix="compose-", suffix=".mp4")[1])
    cmd = [
        _ffmpeg_path(),
        "-y",
        "-loop", "1",
        "-i", str(background_png),
        "-i", str(audio_wav),
        "-c:v", "libx264",
        "-preset", "veryfast",
        "-tune", "stillimage",
        "-pix_fmt", "yuv420p",
        # Resize to target, keeping aspect; pad with black if needed; force square pixels.
        "-vf",
        (
            f"scale={width}:{height}:force_original_aspect_ratio=decrease,"
            f"pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,"
            "setsar=1:1"
        ),
        "-c:a", "aac",
        "-b:a", "192k",
        "-shortest",
        "-movflags", "+faststart",
        str(out),
    ]
    proc = subprocess.run(cmd, capture_output=True, text=True)
    if proc.returncode != 0:
        raise ComposeError(
            f"ffmpeg failed (exit {proc.returncode}): {proc.stderr[-500:]}"
        )
    return out
