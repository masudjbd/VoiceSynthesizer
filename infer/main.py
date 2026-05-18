"""FastAPI inference service for VoiceSynthesizer.

Backend selection (env):
  SYNTH_BACKEND=stub          -> always silence (UI dev mode, no ML deps)
  SYNTH_BACKEND=xtts          -> Coqui XTTS-v2 for 5 langs, IndicF5 for bn (if installed)
  SYNTH_BACKEND=indic         -> IndicF5 only (bn + other indic langs)

Run:
  uvicorn main:app --host 127.0.0.1 --port 7860 --reload
"""

from __future__ import annotations

import os
import tempfile
import time
from pathlib import Path as _Path
from typing import Annotated

# Load env from <repo-root>/.env.local (and infer/.env.local if present) so
# secrets like GEMINI_API_KEY don't have to be exported in the shell.
try:
    from dotenv import load_dotenv as _load_dotenv
    for _envpath in (
        _Path(__file__).resolve().parent.parent / ".env.local",
        _Path(__file__).resolve().parent / ".env.local",
    ):
        if _envpath.exists():
            _load_dotenv(_envpath, override=False)
except ImportError:
    pass

from fastapi import FastAPI, Form, HTTPException, Request, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.exceptions import HTTPException as StarletteHTTPException

from synth import get_synthesizer, SynthesisError
from preprocess import clean_sample, PreprocessError
from templates import (
    list_templates,
    get_full_path,
    get_preview_path,
    get_template,
    render_with_label,
    fit_uploaded_background,
)
from compose_video import compose, ComposeError
import voices as voices_mod
import clips as clips_mod
from translate import translate as _translate, TranslateError
from transcribe import transcribe as _transcribe, TranscribeError

app = FastAPI(title="VoiceSynthesizer infer", version="0.3.0")


def _safe_header(s: str) -> str:
    """HTTP headers must be ISO-8859-1 safe; URL-encode anything else
    (Bangla / Hindi / Russian / Arabic text from translations)."""
    from urllib.parse import quote
    return quote(s or "", safe="")

# Permissive CORS for local dev: Expo web (8081), Next.js (3000), and any
# device on the LAN need to reach this service. Tighten in production.
_origins_env = os.environ.get("CORS_ORIGINS", "*")
_origins = ["*"] if _origins_env.strip() == "*" else [
    o.strip() for o in _origins_env.split(",") if o.strip()
]
def _cors_headers(origin: str | None) -> dict[str, str]:
    """Headers we attach manually so error responses also satisfy CORS."""
    allow = "*" if "*" in _origins else (origin or "*")
    return {
        "access-control-allow-origin": allow,
        "vary": "origin",
    }


@app.exception_handler(StarletteHTTPException)
async def _http_exc_with_cors(request: Request, exc: StarletteHTTPException):
    return JSONResponse(
        {"detail": exc.detail},
        status_code=exc.status_code,
        headers=_cors_headers(request.headers.get("origin")),
    )


@app.exception_handler(Exception)
async def _unhandled_exc_with_cors(request: Request, exc: Exception):
    # Last-resort handler: ensure 500s carry CORS headers so the browser
    # surfaces the real status (and detail) instead of a confusing CORS error.
    import traceback
    tb = "".join(traceback.format_exception(exc))[-1500:]
    print(f"!!! unhandled exception in {request.url.path}\n{tb}", flush=True)
    return JSONResponse(
        {"detail": f"server error: {exc.__class__.__name__}: {exc}"},
        status_code=500,
        headers=_cors_headers(request.headers.get("origin")),
    )


app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=[
        "x-duration-s",
        "x-sample-rate",
        "x-elapsed-s",
        "x-backend",
        "x-channels-in",
        "x-sample-rate-in",
        "x-duration-in-s",
        "x-trimmed-lead-ms",
        "x-trimmed-trail-ms",
        "x-peak-dbfs-before",
        "x-peak-dbfs-after",
        "x-translated-text",
        "x-source-language",
        "x-clip-id",
        "x-voice-mode",
        "x-voice-status",
    ],
)


@app.get("/clips")
def clips_list(limit: int = 200) -> JSONResponse:
    rows = clips_mod.list_clips(limit=limit)
    return JSONResponse({"clips": [clips_mod.clip_to_json(c) for c in rows]})


@app.get("/clips/{clip_id}/audio")
def clips_audio(clip_id: str) -> FileResponse:
    p = clips_mod.audio_path(clip_id)
    if not p:
        raise HTTPException(status_code=404, detail="clip not found")
    return FileResponse(p, media_type="audio/wav", filename=f"{clip_id}.wav")


@app.delete("/clips/{clip_id}")
def clips_delete(clip_id: str) -> Response:
    ok = clips_mod.delete_clip(clip_id)
    if not ok:
        raise HTTPException(status_code=404, detail="clip not found")
    return Response(status_code=204)


@app.delete("/clips")
def clips_delete_all() -> JSONResponse:
    n = clips_mod.delete_all()
    return JSONResponse({"removed": n})


@app.post("/transcribe")
async def transcribe_endpoint(
    audio: Annotated[UploadFile, File(...)],
    hint_language: Annotated[str | None, Form()] = None,
) -> JSONResponse:
    raw = await audio.read()
    if not raw:
        raise HTTPException(status_code=400, detail="empty audio")
    suffix = os.path.splitext(audio.filename or "audio.wav")[1] or ".wav"
    try:
        result = _transcribe(raw, suffix_hint=suffix, hint_language=hint_language)
    except TranscribeError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return JSONResponse(result)


@app.post("/translate")
async def translate_endpoint(
    text: Annotated[str, Form(...)],
    src: Annotated[str, Form()] = "auto",
    tgt: Annotated[str, Form(...)] = "",
) -> JSONResponse:
    if not tgt:
        raise HTTPException(status_code=400, detail="tgt required")
    try:
        out = _translate(text, src, tgt)
    except TranslateError as e:
        raise HTTPException(status_code=502, detail=str(e)) from e
    return JSONResponse({"src": src, "tgt": tgt, "in": text, "out": out})


@app.get("/voices")
def voices_list() -> JSONResponse:
    return JSONResponse(
        {"voices": [voices_mod.voice_to_json(v) for v in voices_mod.list_voices()]}
    )


@app.post("/voices")
async def voices_create(
    name: Annotated[str, Form()],
    mode: Annotated[str, Form()],
    transcript: Annotated[str | None, Form()] = None,
    language_hint: Annotated[str | None, Form()] = None,
) -> JSONResponse:
    if mode not in ("ivc", "pvc"):
        raise HTTPException(status_code=400, detail="mode must be 'ivc' or 'pvc'")
    if not name.strip():
        raise HTTPException(status_code=400, detail="name required")
    v = voices_mod.create_voice(
        name=name,
        mode=mode,  # type: ignore[arg-type]
        transcript=transcript,
        language_hint=language_hint,
    )
    return JSONResponse(voices_mod.voice_to_json(v))


@app.get("/voices/{voice_id}")
def voices_get(voice_id: str) -> JSONResponse:
    v = voices_mod.get_voice(voice_id)
    if not v:
        raise HTTPException(status_code=404, detail="voice not found")
    return JSONResponse(voices_mod.voice_to_json(v))


@app.delete("/voices/{voice_id}")
def voices_delete(voice_id: str) -> Response:
    ok = voices_mod.delete_voice(voice_id)
    if not ok:
        raise HTTPException(status_code=404, detail="voice not found")
    return Response(status_code=204)


@app.patch("/voices/{voice_id}")
async def voices_update(
    voice_id: str,
    name: Annotated[str | None, Form()] = None,
    transcript: Annotated[str | None, Form()] = None,
    language_hint: Annotated[str | None, Form()] = None,
    clear_transcript: Annotated[bool, Form()] = False,
) -> JSONResponse:
    try:
        v = voices_mod.update_voice(
            voice_id,
            name=name,
            transcript=("" if clear_transcript else transcript)
            if (clear_transcript or transcript is not None)
            else ...,
            language_hint=language_hint if language_hint is not None else ...,
        )
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return JSONResponse(voices_mod.voice_to_json(v))


@app.post("/voices/{voice_id}/samples")
async def voices_add_sample(
    voice_id: str,
    sample: Annotated[UploadFile, File(...)],
) -> JSONResponse:
    raw = await sample.read()
    if not raw:
        raise HTTPException(status_code=400, detail="empty sample")
    suffix = os.path.splitext(sample.filename or "sample.wav")[1] or ".wav"
    try:
        v = voices_mod.add_sample(voice_id, raw, suffix=suffix)
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return JSONResponse(voices_mod.voice_to_json(v))


@app.get("/voices/{voice_id}/samples/{sample_id}/audio")
def voices_sample_audio(voice_id: str, sample_id: str) -> FileResponse:
    v = voices_mod.get_voice(voice_id)
    if not v:
        raise HTTPException(status_code=404, detail="voice not found")
    s = next((x for x in v.samples if x.id == sample_id), None)
    if not s:
        raise HTTPException(status_code=404, detail="sample not found")
    p = voices_mod.VOICES_ROOT / voice_id / s.filename
    if not p.exists():
        raise HTTPException(status_code=404, detail="sample file missing")
    return FileResponse(p, media_type="audio/wav", filename=s.filename)


@app.get("/voices/{voice_id}/trained/audio")
def voices_trained_audio(voice_id: str) -> FileResponse:
    v = voices_mod.get_voice(voice_id)
    if not v:
        raise HTTPException(status_code=404, detail="voice not found")
    if not v.trained_path:
        raise HTTPException(status_code=404, detail="voice not trained yet")
    from pathlib import Path
    p = Path(v.trained_path)
    if not p.exists():
        raise HTTPException(status_code=404, detail="trained file missing")
    return FileResponse(p, media_type="audio/wav", filename=f"{voice_id}-trained.wav")


@app.delete("/voices/{voice_id}/samples/{sample_id}")
def voices_remove_sample(voice_id: str, sample_id: str) -> JSONResponse:
    try:
        v = voices_mod.remove_sample(voice_id, sample_id)
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    return JSONResponse(voices_mod.voice_to_json(v))


@app.post("/voices/{voice_id}/train", status_code=202)
def voices_train(voice_id: str) -> JSONResponse:
    try:
        v = voices_mod.request_train(voice_id)
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e)) from e
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    return JSONResponse(voices_mod.voice_to_json(v), status_code=202)


@app.post("/voices/{voice_id}/synthesize")
async def voices_synthesize(
    voice_id: str,
    language: Annotated[str, Form(...)],
    text: Annotated[str, Form(...)],
    reference_text: Annotated[str | None, Form()] = None,
    source_language: Annotated[str | None, Form()] = None,
    translate: Annotated[bool, Form()] = True,
    temperature: Annotated[float, Form()] = 0.75,
    speed: Annotated[float, Form()] = 1.0,
    repetition_penalty: Annotated[float, Form()] = 5.0,
) -> Response:
    v = voices_mod.get_voice(voice_id)
    if not v:
        raise HTTPException(status_code=404, detail="voice not found")
    if not text.strip():
        raise HTTPException(status_code=400, detail="text required")

    # Auto-translate when source != target so XTTS isn't reading e.g. English
    # text with Spanish phonetics.
    src = (source_language or "").lower().strip() or None
    translated_text = text
    if translate and src and src != language:
        try:
            translated_text = _translate(text, src, language)
        except TranslateError as e:
            raise HTTPException(status_code=502, detail=str(e)) from e

    eff_ref = (reference_text or v.transcript or "").strip()
    if language == "bn" and not eff_ref:
        raise HTTPException(
            status_code=400,
            detail=(
                "Bangla synthesis needs a reference transcript. Set it on the "
                "voice profile (transcript field) or pass reference_text."
            ),
        )

    try:
        ref_path = voices_mod.reference_path_for_synth(v)
    except FileNotFoundError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    syn = get_synthesizer()
    t0 = time.time()
    try:
        wav_bytes, sample_rate, duration_s = syn.synthesize(
            sample_path=str(ref_path),
            language=language,
            text=translated_text,
            reference_text=eff_ref or None,
            temperature=temperature,
            speed=speed,
            repetition_penalty=repetition_penalty,
        )
    except SynthesisError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e

    elapsed = time.time() - t0

    # Persist to history.
    saved = clips_mod.add_clip(
        audio_bytes=wav_bytes,
        target_language=language,
        source_text=text,
        spoken_text=translated_text,
        duration_s=duration_s,
        backend=syn.name,
        source_language=src,
        voice_id=v.id,
        voice_name=v.name,
        voice_mode=v.mode,
    )

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "x-duration-s": f"{duration_s:.3f}",
            "x-sample-rate": str(sample_rate),
            "x-elapsed-s": f"{elapsed:.3f}",
            "x-backend": syn.name,
            "x-translated-text": _safe_header(translated_text),
            "x-source-language": src or language,
            "x-clip-id": saved.id,
            "x-voice-mode": v.mode,
            "x-voice-status": v.status,
        },
    )


@app.get("/templates")
def templates_index() -> JSONResponse:
    return JSONResponse({"templates": list_templates()})


@app.get("/templates/{template_id}/preview")
def template_preview(template_id: str) -> FileResponse:
    p = get_preview_path(template_id)
    if not p:
        raise HTTPException(status_code=404, detail="template not found")
    return FileResponse(p, media_type="image/png")


@app.get("/templates/{template_id}/full")
def template_full(template_id: str) -> FileResponse:
    p = get_full_path(template_id)
    if not p:
        raise HTTPException(status_code=404, detail="template not found")
    return FileResponse(p, media_type="image/png")


@app.post("/compose-video")
async def compose_video(
    audio: Annotated[UploadFile, File(...)],
    template_id: Annotated[str | None, Form()] = None,
    background: Annotated[UploadFile | None, File()] = None,
    label: Annotated[str | None, Form()] = None,
    sublabel: Annotated[str | None, Form()] = None,
) -> FileResponse:
    if not template_id and not background:
        raise HTTPException(status_code=400, detail="provide template_id or background")

    audio_bytes = await audio.read()
    if not audio_bytes:
        raise HTTPException(status_code=400, detail="empty audio")
    suffix_a = os.path.splitext(audio.filename or "audio.wav")[1] or ".wav"
    with tempfile.NamedTemporaryFile(suffix=suffix_a, delete=False) as tmp_a:
        tmp_a.write(audio_bytes)
        audio_path = tmp_a.name

    if background:
        bg_bytes = await background.read()
        if not bg_bytes:
            raise HTTPException(status_code=400, detail="empty background")
        bg_path = fit_uploaded_background(bg_bytes)
    else:
        if not get_template(template_id or ""):
            raise HTTPException(status_code=404, detail="template not found")
        if label:
            bg_path = render_with_label(template_id or "", label, sublabel)
        else:
            bg_path = get_full_path(template_id or "")
            if not bg_path:
                raise HTTPException(status_code=500, detail="template render failed")

    try:
        mp4 = compose(background_png=bg_path, audio_wav=audio_path)
    except ComposeError as e:
        raise HTTPException(status_code=500, detail=str(e)) from e
    finally:
        try:
            os.unlink(audio_path)
        except OSError:
            pass

    return FileResponse(
        mp4,
        media_type="video/mp4",
        filename="voicesynth.mp4",
        headers={"x-template": template_id or "uploaded"},
    )


@app.post("/preprocess")
async def preprocess(
    sample: Annotated[UploadFile, File(...)],
    start_s: Annotated[float | None, Form()] = None,
    end_s: Annotated[float | None, Form()] = None,
) -> Response:
    raw = await sample.read()
    if not raw:
        raise HTTPException(status_code=400, detail="empty sample")
    suffix = os.path.splitext(sample.filename or "sample.wav")[1] or ".wav"
    try:
        wav_bytes, info = clean_sample(
            raw,
            suffix_hint=suffix,
            start_s=start_s,
            end_s=end_s,
        )
    except PreprocessError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    headers = {
        "x-sample-rate": str(info["sample_rate"]),
        "x-duration-s": f"{info['duration_s']:.3f}",
        "x-channels-in": str(info["channels_in"]),
        "x-sample-rate-in": str(info["sample_rate_in"]),
        "x-duration-in-s": f"{info['duration_in_s']:.3f}",
        "x-trimmed-lead-ms": str(info["trimmed_leading_ms"]),
        "x-trimmed-trail-ms": str(info["trimmed_trailing_ms"]),
        "x-peak-dbfs-before": f"{info['peak_dbfs_before']:.2f}",
        "x-peak-dbfs-after": f"{info['peak_dbfs_after']:.2f}",
    }
    return Response(content=wav_bytes, media_type="audio/wav", headers=headers)


@app.get("/health")
def health() -> JSONResponse:
    syn = get_synthesizer()
    return JSONResponse(
        {
            "status": "ok",
            "backend": syn.name,
            "device": syn.device,
            "loaded": syn.loaded,
            "warming": getattr(syn, "warming", False),
            "warm_error": getattr(syn, "warm_error", None),
            "indic_loaded": getattr(syn, "indic_loaded", False),
            "indic_warming": getattr(syn, "indic_warming", False),
            "supported_languages": list(syn.supported_languages),
        }
    )


@app.on_event("startup")
def _eager_warmup() -> None:
    """Kick off model loading the moment uvicorn boots so the first user
    /synthesize doesn't pay the cold-start tax. Runs in a daemon thread so
    the API is reachable immediately; /health reports `warming` until done.
    """
    if os.environ.get("EAGER_WARMUP", "1").lower() in ("0", "false", "no"):
        return
    import threading

    syn = get_synthesizer()
    if not hasattr(syn, "warmup"):
        return

    def _go():
        try:
            syn.warmup()
            print(f">> warmup complete: {syn.name} on {syn.device}", flush=True)
        except Exception as e:  # pragma: no cover
            print(f"!!! warmup failed: {e}", flush=True)

    threading.Thread(target=_go, name="model-warmup", daemon=True).start()


@app.post("/synthesize")
async def synthesize(
    sample: Annotated[UploadFile, File(...)],
    language: Annotated[str, Form(...)],
    text: Annotated[str, Form(...)],
    reference_text: Annotated[str | None, Form()] = None,
    source_language: Annotated[str | None, Form()] = None,
    translate: Annotated[bool, Form()] = True,
    temperature: Annotated[float, Form()] = 0.75,
    speed: Annotated[float, Form()] = 1.0,
    repetition_penalty: Annotated[float, Form()] = 5.0,
) -> Response:
    if not text.strip():
        raise HTTPException(status_code=400, detail="text required")

    src = (source_language or "").lower().strip() or None
    translated_text = text
    if translate and src and src != language:
        try:
            translated_text = _translate(text, src, language)
        except TranslateError as e:
            raise HTTPException(status_code=502, detail=str(e)) from e

    # Bangla / Indic always need a reference transcript for alignment.
    if language == "bn" and not (reference_text and reference_text.strip()):
        raise HTTPException(
            status_code=400,
            detail=(
                "Bangla synthesis needs a reference_text — the transcript of "
                "your voice sample. Set it in mobile Settings or pass via the "
                "form field."
            ),
        )

    syn = get_synthesizer()

    suffix = os.path.splitext(sample.filename or "sample.wav")[1] or ".wav"
    sample_bytes = await sample.read()
    if not sample_bytes:
        raise HTTPException(status_code=400, detail="empty sample")

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp:
        tmp.write(sample_bytes)
        sample_path = tmp.name

    t0 = time.time()
    try:
        wav_bytes, sample_rate, duration_s = syn.synthesize(
            sample_path=sample_path,
            language=language,
            text=translated_text,
            reference_text=reference_text,
            temperature=temperature,
            speed=speed,
            repetition_penalty=repetition_penalty,
        )
    except SynthesisError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e
    except Exception as e:  # pragma: no cover
        raise HTTPException(status_code=500, detail=f"infer failed: {e}") from e
    finally:
        try:
            os.unlink(sample_path)
        except OSError:
            pass

    elapsed = time.time() - t0

    saved = clips_mod.add_clip(
        audio_bytes=wav_bytes,
        target_language=language,
        source_text=text,
        spoken_text=translated_text,
        duration_s=duration_s,
        backend=syn.name,
        source_language=src,
    )

    return Response(
        content=wav_bytes,
        media_type="audio/wav",
        headers={
            "x-duration-s": f"{duration_s:.3f}",
            "x-sample-rate": str(sample_rate),
            "x-elapsed-s": f"{elapsed:.3f}",
            "x-backend": syn.name,
            "x-translated-text": _safe_header(translated_text),
            "x-source-language": src or language,
            "x-clip-id": saved.id,
        },
    )
