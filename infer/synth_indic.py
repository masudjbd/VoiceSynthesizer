"""IndicF5 backend (AI4Bharat). Voice cloning for 11 Indic languages including Bengali.

Reference: https://huggingface.co/ai4bharat/IndicF5

The model is a F5-TTS variant fine-tuned for Indic languages. It needs a
reference audio AND the transcript spoken in that audio (alignment is
text-conditioned). If `reference_text` is missing for a request, we raise a
clear error so the web layer can ask the user to capture one.
"""

from __future__ import annotations

import io
import os
from threading import Lock
from typing import Optional

from synth import SynthesisError


# IndicF5 supports these natively. We expose the subset our app cares about.
INDIC_LANGUAGES = (
    "as",  # Assamese
    "bn",  # Bengali
    "gu",  # Gujarati
    "hi",  # Hindi
    "kn",  # Kannada
    "ml",  # Malayalam
    "mr",  # Marathi
    "or",  # Odia
    "pa",  # Punjabi
    "ta",  # Tamil
    "te",  # Telugu
)


_F5_PATCHED = False
_PRELOADED_VOCOS = None


def _load_indicf5_manually(repo: str, token: str | None):
    """Build INF5Model + load safetensors directly. Avoids transformers'
    meta-init wrapping that leaves CFM weights as meta tensors."""
    from huggingface_hub import hf_hub_download, snapshot_download
    from safetensors.torch import load_file
    import torch
    import importlib.util
    import sys

    # Pre-load vocos and patch f5_tts before importing IndicF5's model.py.
    _preload_vocos()
    _patch_f5_load_vocoder()

    # Snapshot the repo so model.py + config + safetensors are local.
    local_dir = snapshot_download(repo, token=token)
    model_py = f"{local_dir}/model.py"

    # Evict any cached IndicF5 module so the next import binds to our patched f5_tts.
    for k in [k for k in list(sys.modules) if "IndicF5" in k or "transformers_modules" in k]:
        del sys.modules[k]

    # Import the trust_remote_code module fresh.
    spec = importlib.util.spec_from_file_location("inf5_model", model_py)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"can't import {model_py}")
    inf5_mod = importlib.util.module_from_spec(spec)
    sys.modules["inf5_model"] = inf5_mod
    spec.loader.exec_module(inf5_mod)

    # Build the config and the model directly (no meta-init context).
    config = inf5_mod.INF5Config(name_or_path=repo)
    config.name_or_path = repo  # used inside __init__ to download vocab.txt
    model = inf5_mod.INF5Model(config)

    # Load weights with assign=True so meta sub-tensors get replaced.
    sf_path = f"{local_dir}/model.safetensors"
    state = load_file(sf_path)
    missing, unexpected = model.load_state_dict(state, strict=False, assign=True)
    if missing:
        print(f"   indic load missing keys: {len(missing)} (first: {missing[:3]})", flush=True)
    if unexpected:
        print(f"   indic load unexpected keys: {len(unexpected)} (first: {unexpected[:3]})", flush=True)

    return model


def _preload_vocos():
    """Load vocos *before* IndicF5 instantiation so we have a real, concrete
    instance. Then our patched load_vocoder returns it, sidestepping any
    init_empty_weights / meta-tensor pitfalls inside transformers' from_pretrained."""
    global _PRELOADED_VOCOS
    if _PRELOADED_VOCOS is not None:
        return _PRELOADED_VOCOS
    from vocos import Vocos  # type: ignore[import-untyped]
    v = Vocos.from_pretrained("charactr/vocos-mel-24khz")
    v = v.eval()
    _PRELOADED_VOCOS = v
    return v


def _patch_f5_load_vocoder() -> None:
    """Monkey-patch f5_tts:
      - load_vocoder → return our pre-loaded vocos instance
      - load_model   → make ckpt_path optional (IndicF5's __init__ omits it,
                       relying on transformers' state-dict load that follows)
    Both bypass meta-tensor / API-drift issues with f5-tts 1.1.x and
    transformers 4.57.x.
    """
    global _F5_PATCHED
    if _F5_PATCHED:
        return
    try:
        import f5_tts.infer.utils_infer as utils_infer  # type: ignore[import-untyped]
        from f5_tts.model import CFM  # type: ignore[import-untyped]
        from f5_tts.model.utils import get_tokenizer  # type: ignore[import-untyped]
        from importlib.resources import files
        import torch as _torch
    except Exception:
        return

    def _patched_vocoder(vocoder_name="vocos", is_local=False, local_path="", device=None, hf_cache_dir=None):
        # IndicF5 calls this from inside transformers' from_pretrained meta-init
        # context, so we MUST NOT .to(device) — the caller (or transformers'
        # post-init dispatch) will move/materialize tensors.
        return _preload_vocos()

    _orig_load_model = utils_infer.load_model

    def _patched_load_model(
        model_cls,
        model_cfg,
        ckpt_path=None,
        mel_spec_type=utils_infer.mel_spec_type,
        vocab_file="",
        ode_method=utils_infer.ode_method,
        use_ema=True,
        device=utils_infer.device,
    ):
        if ckpt_path:
            return _orig_load_model(
                model_cls, model_cfg, ckpt_path,
                mel_spec_type=mel_spec_type, vocab_file=vocab_file,
                ode_method=ode_method, use_ema=use_ema, device=device,
            )
        # No checkpoint: build the architecture only. transformers'
        # post-init weight loading fills the parameters.
        if not vocab_file:
            vocab_file = str(files("f5_tts").joinpath("infer/examples/vocab.txt"))
        vocab_char_map, vocab_size = get_tokenizer(vocab_file, "custom")
        # Escape transformers' init_empty_weights context so CFM is built with
        # real CPU tensors. accelerate.big_modeling monkey-patches
        # nn.Module.register_parameter; we save the originals and restore them
        # for the duration of this construction.
        import torch.nn as _nn
        import accelerate.big_modeling as _bm  # type: ignore[import-untyped]

        _orig_reg_param = getattr(_nn.Module, "_orig_register_parameter", _nn.Module.register_parameter)
        _orig_reg_buf = getattr(_nn.Module, "_orig_register_buffer", _nn.Module.register_buffer)
        try:
            # If accelerate cached originals, use those; else use the current.
            real_reg_param = getattr(_bm, "_original_register_parameter", _orig_reg_param)
            real_reg_buf = getattr(_bm, "_original_register_buffer", _orig_reg_buf)
            _nn.Module.register_parameter = real_reg_param
            _nn.Module.register_buffer = real_reg_buf
            model = CFM(
                transformer=model_cls(
                    **model_cfg,
                    text_num_embeds=vocab_size,
                    mel_dim=utils_infer.n_mel_channels,
                ),
                mel_spec_kwargs=dict(
                    n_fft=utils_infer.n_fft,
                    hop_length=utils_infer.hop_length,
                    win_length=utils_infer.win_length,
                    n_mel_channels=utils_infer.n_mel_channels,
                    target_sample_rate=utils_infer.target_sample_rate,
                    mel_spec_type=mel_spec_type,
                ),
                odeint_kwargs=dict(method=ode_method),
                vocab_char_map=vocab_char_map,
            )
        finally:
            _nn.Module.register_parameter = _orig_reg_param
            _nn.Module.register_buffer = _orig_reg_buf
        return model

    utils_infer.load_vocoder = _patched_vocoder
    utils_infer.load_model = _patched_load_model
    _F5_PATCHED = True


# IndicF5 / F5-TTS performs best with a reference clip ~10-20s long whose
# transcript matches it tightly. Long references collapse short prompts into
# 1–3s of rushed audio (duration prediction is ratio-based). Trim once on
# first use, cache next to the source.
INDIC_REF_TARGET_S = float(os.environ.get("INDIC_REF_TARGET_S", "13"))
INDIC_REF_MAX_S = float(os.environ.get("INDIC_REF_MAX_S", "18"))


def _prep_reference(sample_path: str, reference_text: str) -> tuple[str, str]:
    """Return a (path, text) pair where audio is in the IndicF5 sweet spot.

    Strategy:
      1. Load the WAV. If duration <= INDIC_REF_MAX_S, return inputs unchanged.
      2. Otherwise, slice the first INDIC_REF_TARGET_S seconds (extending to the
         next short silence within 1.5s for a cleaner cut).
      3. Truncate the reference transcript to the same character ratio,
         rounding to the nearest sentence/clause boundary so we don't end
         mid-word.
      4. Cache the trimmed WAV next to the original as `<stem>.indicref.wav`
         and reuse on subsequent calls.
    """
    import numpy as np
    import soundfile as sf
    from pathlib import Path

    src = Path(sample_path)
    info = sf.info(str(src))
    dur = info.frames / float(info.samplerate)
    if dur <= INDIC_REF_MAX_S:
        return sample_path, reference_text

    cached = src.with_suffix(".indicref.wav")
    cached_txt = src.with_suffix(".indicref.txt")
    if cached.exists() and cached_txt.exists():
        return str(cached), cached_txt.read_text(encoding="utf-8")

    audio, sr = sf.read(str(src), always_2d=False)
    if audio.ndim > 1:
        audio = audio.mean(axis=1)
    audio = audio.astype(np.float32, copy=False)

    target_n = int(INDIC_REF_TARGET_S * sr)
    if target_n >= audio.shape[0]:
        target_n = audio.shape[0]
    else:
        # Try to extend the cut to the next quiet sample within 1.5s so we
        # don't slice mid-syllable.
        window = max(1, int(0.02 * sr))  # 20 ms RMS window
        search_end = min(audio.shape[0], target_n + int(1.5 * sr))
        # Compute coarse RMS over the search range.
        best_n = target_n
        best_rms = float("inf")
        for n in range(target_n, search_end - window, window):
            chunk = audio[n : n + window]
            rms = float(np.sqrt(np.mean(chunk * chunk)))
            if rms < best_rms:
                best_rms = rms
                best_n = n + window
        target_n = best_n

    clipped = audio[:target_n]
    sf.write(str(cached), clipped, sr, subtype="PCM_16")
    new_dur = target_n / float(sr)

    # Proportional transcript truncation, snapped to a sentence/clause break.
    ratio = new_dur / dur
    txt = reference_text.strip()
    cut_chars = max(1, int(len(txt) * ratio))
    truncated = _snap_to_boundary(txt, cut_chars)
    cached_txt.write_text(truncated, encoding="utf-8")
    return str(cached), truncated


# Sentence terminators we recognize, including Indic daṇḍa. The F5-TTS
# chunker only handles Latin/Chinese punctuation (see chunk_text in
# f5_tts/infer/utils_infer.py), so on raw Bangla input it can't split and
# the whole paragraph becomes a single overlong batch.
_SENT_TERMINATORS = "।॥.!?"


def _split_into_sentences(text: str, max_chars: int = 180) -> list[str]:
    """Split target text into chunks small enough for F5-TTS to handle.

    Splits at sentence terminators first (Bengali daṇḍa, Western .!?), then
    glues short sentences back together until each chunk approaches
    `max_chars`. Falls back to a hard cut at the nearest space if a single
    sentence is longer than the limit.
    """
    import re

    text = text.strip()
    if not text:
        return []

    # Split keeping the terminator attached: "(.|।|!|?)" group.
    parts = re.split(r"([" + _SENT_TERMINATORS + r"])", text)
    pieces: list[str] = []
    buf = ""
    for p in parts:
        if not p:
            continue
        if p in _SENT_TERMINATORS:
            buf = (buf + p).strip()
            if buf:
                pieces.append(buf)
            buf = ""
        else:
            buf += p
    if buf.strip():
        pieces.append(buf.strip())

    # Re-pack: glue short pieces together up to max_chars, hard-cut any
    # single oversize piece at the nearest space.
    out: list[str] = []
    cur = ""
    for piece in pieces:
        if len(piece) > max_chars:
            # Split the long piece on spaces around max_chars.
            remaining = piece
            while len(remaining) > max_chars:
                cut = remaining.rfind(" ", 0, max_chars)
                if cut <= 0:
                    cut = max_chars
                out.append(remaining[:cut].strip())
                remaining = remaining[cut:].strip()
            if remaining:
                if cur and len(cur) + 1 + len(remaining) <= max_chars:
                    cur = (cur + " " + remaining).strip()
                else:
                    if cur:
                        out.append(cur)
                    cur = remaining
            continue
        if cur and len(cur) + 1 + len(piece) <= max_chars:
            cur = (cur + " " + piece).strip()
        else:
            if cur:
                out.append(cur)
            cur = piece
    if cur:
        out.append(cur)
    return out


def _snap_to_boundary(text: str, target_chars: int) -> str:
    """Truncate text near target_chars, preferring sentence > clause > word."""
    if target_chars >= len(text):
        return text
    # Search a window around the target for the best break.
    lo = max(1, target_chars - 30)
    hi = min(len(text), target_chars + 30)
    window = text[:hi]
    # Sentence breaks first.
    for marker in (". ", "? ", "! ", "।", "॥"):
        idx = window.rfind(marker, lo)
        if idx != -1:
            return window[: idx + len(marker)].strip()
    # Then clause breaks.
    for marker in (", ", "; ", ": "):
        idx = window.rfind(marker, lo)
        if idx != -1:
            return window[: idx + len(marker)].strip()
    # Fall back to last word boundary before target_chars.
    idx = text.rfind(" ", lo, target_chars)
    if idx != -1:
        return text[:idx].strip()
    return text[:target_chars].strip()


def _select_device() -> str:
    # IndicF5's vocoder (vocos via f5-tts) hits "meta tensor" errors when
    # moved to MPS on torch 2.7. Force CPU unless the user explicitly
    # overrides via DEVICE_INDIC.
    forced = os.environ.get("DEVICE_INDIC") or os.environ.get("DEVICE")
    if forced:
        return forced
    try:
        import torch
        if torch.cuda.is_available():
            return "cuda"
    except Exception:
        pass
    return "cpu"


class IndicSynthesizer:
    name = "indic-f5"
    supported_languages = INDIC_LANGUAGES

    def __init__(self) -> None:
        self.device = _select_device()
        self._model = None
        self._lock = Lock()
        self.loaded = False
        self.warming = False
        self.warm_error: str | None = None

    def warmup(self) -> None:
        try:
            self._load()
        except Exception as e:
            self.warm_error = f"{e.__class__.__name__}: {e}"
            self.warming = False
            raise

    def _load(self) -> None:
        if self._model is not None:
            return
        with self._lock:
            if self._model is not None:
                return
            self.warming = True
            try:
                try:
                    import torch
                    # Import directly from the submodule. coqui-tts's lazy
                    # import setup leaves `transformers.AutoModel` undefined at
                    # the top level after XTTS warms up.
                    from transformers.models.auto.modeling_auto import AutoModel  # type: ignore[import-untyped]
                    from huggingface_hub.errors import GatedRepoError
                except ImportError as e:
                    raise SynthesisError(
                        f"indic backend imports failed: {e}. "
                        f"In .venv-tts run: pip install accelerate sentencepiece"
                    ) from e

                # Pre-load vocos BEFORE entering transformers' from_pretrained
                # (which wraps construction in init_empty_weights → meta tensors).
                # Patch f5_tts.load_vocoder so IndicF5 uses our pre-loaded instance.
                _preload_vocos()
                _patch_f5_load_vocoder()
                # F5-TTS default nfe_step is 32. Keep at 32 for quality —
                # lowering it caused hallucination / rambling on long Bangla
                # text. Configurable via INDIC_NFE_STEP if needed.
                try:
                    import f5_tts.infer.utils_infer as _uinf  # type: ignore[import-untyped]
                    _nfe = int(os.environ.get("INDIC_NFE_STEP", "32"))
                    _uinf.nfe_step = _nfe
                    print(f">> indic: nfe_step={_nfe}", flush=True)
                except Exception:
                    pass
                # Evict any cached IndicF5 trust_remote_code module so the
                # next from_pretrained re-imports it and binds to our patched
                # f5_tts.load_vocoder / load_model.
                import sys as _sys
                for _k in [k for k in _sys.modules if "IndicF5" in k]:
                    del _sys.modules[_k]

                repo = os.environ.get("INDIC_MODEL_ID", "ai4bharat/IndicF5")
                token = (
                    os.environ.get("HF_TOKEN")
                    or os.environ.get("HUGGING_FACE_HUB_TOKEN")
                    or os.environ.get("HUGGINGFACE_HUB_TOKEN")
                )
                try:
                    # Bypass transformers.from_pretrained entirely — its
                    # meta-init wrapping leaves CFM/vocoder params on meta and
                    # state_dict load becomes a no-op (silent audio).
                    # Construct INF5Model manually + load safetensors with
                    # assign=True (which actually replaces the meta params).
                    model = _load_indicf5_manually(repo, token)
                except GatedRepoError as e:
                    msg = str(e)
                    has_token = bool(token)
                    not_authorized = "not in the authorized list" in msg
                    if has_token and not_authorized:
                        raise SynthesisError(
                            f"{repo} requires manual approval from AI4Bharat. "
                            f"Your HF token is valid but your account hasn't been "
                            f"approved yet. Visit https://huggingface.co/{repo} and "
                            f"submit an access request form, then wait for approval "
                            f"(usually hours to days). Detail: {e}"
                        ) from e
                    if not has_token:
                        raise SynthesisError(
                            f"{repo} is gated. Set HF_TOKEN env var. Steps:\n"
                            f"  1. https://huggingface.co/{repo} → request access\n"
                            f"  2. https://huggingface.co/settings/tokens → create token\n"
                            f"  3. Restart with HF_TOKEN=hf_xxx in env"
                        ) from e
                    raise SynthesisError(
                        f"Cannot access {repo}. Detail: {e}"
                    ) from e
                except Exception as e:
                    msg = str(e)
                    if "not in the authorized list" in msg:
                        raise SynthesisError(
                            f"{repo} requires AI4Bharat approval. Submit access "
                            f"request at https://huggingface.co/{repo}"
                        ) from e
                    if "gated" in msg.lower() or "401" in msg or "403" in msg:
                        raise SynthesisError(
                            f"Cannot access {repo} (gated). "
                            f"See https://huggingface.co/{repo}"
                        ) from e
                    raise

                model = model.to(self.device)
                self._model = model
                self.loaded = True
                self.warm_error = None
            finally:
                self.warming = False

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
        if language not in INDIC_LANGUAGES:
            raise SynthesisError(
                f"indic backend doesn't support language={language!r}"
            )
        if not reference_text or not reference_text.strip():
            raise SynthesisError(
                "Bengali / Indic synthesis requires a reference transcript "
                "(the text spoken in your voice sample). Re-record using a "
                "preset script — we save the script body automatically — or "
                "re-upload the sample with a transcript."
            )

        self._load()
        assert self._model is not None

        import numpy as np
        import soundfile as sf

        # F5-TTS predicts target duration as ref_dur * (tgt_chars / ref_chars).
        # If the reference is much longer than ~15s, short prompts collapse
        # into 1–3s of rushed audio. Clip the reference (and proportionally
        # the ref_text) when it's outside the sweet spot.
        ref_path, ref_text = _prep_reference(sample_path, reference_text)

        # F5-TTS' built-in chunker only recognizes Latin/Chinese punctuation,
        # so Bangla paragraphs (terminated with ।) get sent as one giant
        # batch and the model rambles. Pre-split on Indic sentence
        # terminators and synthesize each piece, concatenating with short
        # silences.
        max_chunk_chars = int(os.environ.get("INDIC_MAX_CHUNK_CHARS", "180"))
        chunks = _split_into_sentences(text, max_chars=max_chunk_chars)
        if not chunks:
            chunks = [text]

        gap_ms = int(os.environ.get("INDIC_GAP_MS", "180"))
        gap_samples = int(24000 * gap_ms / 1000)
        pieces: list[np.ndarray] = []
        for i, chunk in enumerate(chunks):
            print(f">> indic chunk {i+1}/{len(chunks)} ({len(chunk)} chars)", flush=True)
            piece_out = self._model(
                chunk,
                ref_audio_path=ref_path,
                ref_text=ref_text,
            )
            piece = np.asarray(piece_out)
            pieces.append(piece)
            if i < len(chunks) - 1 and gap_samples > 0:
                gap = np.zeros(gap_samples, dtype=piece.dtype)
                pieces.append(gap)

        raw = np.concatenate(pieces) if len(pieces) > 1 else pieces[0]
        # IndicF5's forward returns int16 samples (pydub default). Normalize
        # to float in [-1, 1] before writing as PCM_16 to avoid clipping.
        if raw.dtype == np.int16:
            arr = raw.astype(np.float32) / 32768.0
        elif raw.dtype == np.int32:
            arr = raw.astype(np.float32) / 2147483648.0
        else:
            arr = raw.astype(np.float32)
            mx = float(np.max(np.abs(arr))) if arr.size else 0.0
            if mx > 1.5:  # heuristic: not normalized
                arr = arr / mx
        # IndicF5 outputs at 24 kHz.
        sample_rate = 24000

        # Apply speed via simple resampling-by-step (cheap, decent quality
        # for small adjustments). If speed != 1.0 and librosa is available,
        # use it for higher-quality time-stretch.
        if abs(speed - 1.0) > 0.01:
            try:
                import librosa  # type: ignore[import-untyped]
                arr = librosa.effects.time_stretch(arr, rate=speed)
            except Exception:
                # Fallback: cheap linear resample
                step = max(1, int(round(1.0 / speed)))
                arr = arr[::step].astype(np.float32, copy=False)

        buf = io.BytesIO()
        sf.write(buf, arr, sample_rate, format="WAV", subtype="PCM_16")
        duration_s = float(arr.shape[-1]) / float(sample_rate)
        return buf.getvalue(), int(sample_rate), duration_s
