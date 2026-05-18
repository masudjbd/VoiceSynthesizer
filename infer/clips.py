"""Server-side clip history.

Every generated synthesis (IVC inline + PVC voice-id) gets persisted here so
the user can come back to old generations, replay or download them, without
the mobile app having to re-synth.

Layout on disk:
  data/clips/clips.json     - metadata index (one JSON file, list of records)
  data/clips/{id}.wav       - audio
"""

from __future__ import annotations

import json
import os
import time
import uuid
from dataclasses import asdict, dataclass, field
from pathlib import Path
from threading import Lock
from typing import Optional


CLIPS_ROOT = Path(os.environ.get("CLIPS_ROOT", "data/clips"))
CLIPS_ROOT.mkdir(parents=True, exist_ok=True)
INDEX_PATH = CLIPS_ROOT / "clips.json"

# Cap so the index doesn't grow forever; oldest beyond this are evicted.
MAX_CLIPS = int(os.environ.get("CLIPS_MAX", "500"))

_lock = Lock()


@dataclass
class Clip:
    id: str
    target_language: str
    source_text: str
    spoken_text: str
    duration_s: float
    backend: str
    audio_filename: str
    created_at: float
    source_language: Optional[str] = None
    voice_id: Optional[str] = None
    voice_name: Optional[str] = None
    voice_mode: Optional[str] = None  # "ivc" | "pvc"


def _load_index() -> list[Clip]:
    if not INDEX_PATH.exists():
        return []
    try:
        raw = json.loads(INDEX_PATH.read_text())
    except json.JSONDecodeError:
        return []
    out: list[Clip] = []
    for r in raw:
        try:
            out.append(Clip(**r))
        except TypeError:
            # Schema mismatch from older versions — skip silently.
            continue
    return out


def _save_index(rows: list[Clip]) -> None:
    INDEX_PATH.write_text(
        json.dumps([asdict(c) for c in rows], indent=2, ensure_ascii=False)
    )


def list_clips(limit: int = 200) -> list[Clip]:
    with _lock:
        rows = _load_index()
    rows.sort(key=lambda c: c.created_at, reverse=True)
    return rows[:limit]


def get_clip(clip_id: str) -> Optional[Clip]:
    with _lock:
        rows = _load_index()
    return next((c for c in rows if c.id == clip_id), None)


def audio_path(clip_id: str) -> Optional[Path]:
    c = get_clip(clip_id)
    if not c:
        return None
    p = CLIPS_ROOT / c.audio_filename
    return p if p.exists() else None


def add_clip(
    *,
    audio_bytes: bytes,
    target_language: str,
    source_text: str,
    spoken_text: str,
    duration_s: float,
    backend: str,
    source_language: Optional[str] = None,
    voice_id: Optional[str] = None,
    voice_name: Optional[str] = None,
    voice_mode: Optional[str] = None,
) -> Clip:
    """Persist a generated clip's audio + metadata. Returns the Clip record."""
    cid = uuid.uuid4().hex[:12]
    fname = f"{cid}.wav"
    (CLIPS_ROOT / fname).write_bytes(audio_bytes)

    clip = Clip(
        id=cid,
        target_language=target_language,
        source_text=source_text,
        spoken_text=spoken_text,
        duration_s=float(duration_s),
        backend=backend,
        audio_filename=fname,
        created_at=time.time(),
        source_language=source_language,
        voice_id=voice_id,
        voice_name=voice_name,
        voice_mode=voice_mode,
    )

    with _lock:
        rows = _load_index()
        rows.append(clip)
        # Evict oldest beyond the cap so disk doesn't bloat indefinitely.
        if len(rows) > MAX_CLIPS:
            rows.sort(key=lambda c: c.created_at)
            for old in rows[: len(rows) - MAX_CLIPS]:
                try:
                    (CLIPS_ROOT / old.audio_filename).unlink()
                except OSError:
                    pass
            rows = rows[-MAX_CLIPS:]
        _save_index(rows)

    return clip


def delete_clip(clip_id: str) -> bool:
    with _lock:
        rows = _load_index()
        kept = [c for c in rows if c.id != clip_id]
        if len(kept) == len(rows):
            return False
        # Find the removed row to delete its audio file.
        removed = next(c for c in rows if c.id == clip_id)
        try:
            (CLIPS_ROOT / removed.audio_filename).unlink()
        except OSError:
            pass
        _save_index(kept)
    return True


def delete_all() -> int:
    with _lock:
        rows = _load_index()
        for c in rows:
            try:
                (CLIPS_ROOT / c.audio_filename).unlink()
            except OSError:
                pass
        _save_index([])
    return len(rows)


def clip_to_json(c: Clip) -> dict:
    out = asdict(c)
    out["audio_url"] = f"/clips/{c.id}/audio"
    return out
