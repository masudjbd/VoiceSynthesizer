# infer — voice cloning service

FastAPI service that exposes `/synthesize` to the Next.js web app.

Two backends:

| Backend | When to use | Deps |
|---|---|---|
| `stub` | UI development, smoke tests | none beyond `requirements.txt` |
| `xtts` | Real cloning (5 of 6 languages) | `requirements-tts.txt` (torch, coqui-tts) |

## First-time setup

```bash
cd infer
./setup.sh                # stub backend only, ~50 MB
./setup.sh --with-tts     # adds torch + coqui-tts, ~3 GB
```

Setup uses Python 3.11 if available (best XTTS compatibility); falls back to system `python3` for stub mode.

## Run

```bash
source .venv/bin/activate

# stub mode — instant, returns silence
SYNTH_BACKEND=stub uvicorn main:app --port 7860 --reload

# real model — first call downloads weights (~2 GB) and warms up ~10s
SYNTH_BACKEND=xtts uvicorn main:app --port 7860
```

Set `DEVICE=mps|cuda|cpu` to override auto-selection.

## API

```
GET  /health
POST /synthesize  multipart: sample (file), language, text, temperature, speed, repetition_penalty
POST /embed       multipart: sample (file)  -> placeholder for cached speaker embedding
```

## Bengali

XTTS-v2 doesn't support Bengali. Two options when you're ready:

1. Plug in IndicF5 or Indic-Parler-TTS as a second backend in `synth.py` and route on `language == "bn"`.
2. Fine-tune XTTS on Bengali audio (multi-day GPU job).

For now the XTTS backend rejects `bn` requests with an error, and the UI marks Bengali as experimental.
