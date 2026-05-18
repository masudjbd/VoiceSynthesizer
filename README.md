# VoiceSynthesizer

Clone your voice from a 1–10 minute sample and synthesize speech in six languages.
Open-source, runs locally on Apple Silicon (MPS), NVIDIA (CUDA), or CPU.

```
voice sample  ─►  XTTS-v2 + IndicF5 (multilingual cloning)  ─►  audio in en|es|ar|hi|ru|bn
```

## Repo layout

```
mobile/ Expo (React Native) iOS + Android app — primary client
infer/  FastAPI inference service (Python, Coqui XTTS-v2 + IndicF5)
web/    Next.js 16 web app (TypeScript, Tailwind, drizzle + SQLite) — parallel,
        feature-frozen. Use it from a desktop browser if you want a richer
        editing surface (library, A/B compare, trim, transcript editor).
```

The mobile app talks to the inference service directly over HTTP. The web app does the same, plus persists voices/clips in SQLite and runs an in-process job queue.

## Quickstart

```bash
git clone https://github.com/masudjbd/VoiceSynthesizer.git
cd VoiceSynthesizer
cp .env.example .env.local        # fill in any optional API keys
./start.sh                        # boots infer (:7860) + web (:8899)
```

Then open <http://localhost:8899>.

## Mobile (Expo)

```bash
cd infer && SYNTH_BACKEND=stub .venv/bin/uvicorn main:app --port 7860 &
cd ../mobile && npm install && npm start
```

Scan the QR with Expo Go, or press `i` / `a` for iOS / Android simulator. On a physical device, open Settings in the app and point it at your Mac's LAN IP.

## First run (step-by-step)

```bash
# 1. Web app
cd web
pnpm install
cp .env.local.example .env.local
pnpm db:migrate && pnpm db:seed
pnpm dev                    # http://localhost:3000

# 2. Inference service (in another terminal)
cd infer
./setup.sh                  # installs stub deps only (instant)
source .venv/bin/activate
SYNTH_BACKEND=stub uvicorn main:app --port 7860 --reload
```

The stub backend returns a short sine tone for any request — enough to validate the end-to-end flow without ML deps.

## Enable real voice cloning

```bash
# Python 3.11 is the safest choice for the ML deps.
brew install python@3.11

cd infer
PYTHON=python3.11 ./setup.sh --with-all   # XTTS-v2 + IndicF5
source .venv/bin/activate
SYNTH_BACKEND=xtts uvicorn main:app --port 7860
```

`--with-all` installs torch, coqui-tts, transformers, and the Indic deps. Use `--with-tts` (XTTS only) or `--with-indic` (IndicF5 only) if you want to skip one.

First call to a backend downloads its weights (~2 GB for XTTS, ~1.5 GB for IndicF5), then runs at roughly 1–3× real-time on M-series Macs.

The `xtts` backend automatically routes Bengali (`bn`) requests to IndicF5 if it's installed. Without IndicF5, Bengali requests return a clear error.

## Languages

| Code | Language | Status |
|---|---|---|
| en | English | full |
| es | Spanish | full |
| ar | Arabic | full (RTL) |
| hi | Hindi | full |
| ru | Russian | full |
| bn | Bengali | via IndicF5 (AI4Bharat). Needs the **transcript** of your voice sample — automatically captured when you record using a preset script. Marked experimental in the UI. |

## Two ways to give the model your voice

1. **Upload** — drop in a 1–10 minute audio file (wav / mp3 / m4a / webm / ogg / flac).
2. **Read a script** — pick a language, read the curated 5-minute passage aloud through your microphone. The app records, lets you re-take, and saves.

Then on the voice detail page: pick a language, type any text, tweak temperature/speed, and generate clips. Every clip gets its own player with seek, speed control, download, share link, and delete.

## Sample preprocessing

Every uploaded sample (and recorded blob) goes through `infer /preprocess` before being saved:

- Decode any format (`audioread` + `ffmpeg` for compressed inputs)
- Downmix to mono
- Resample to 24 kHz (`scipy.signal.resample_poly`)
- Trim leading/trailing silence (-45 dBFS gate)
- Peak-normalize to -1 dBFS

If the inference service is down, the upload still succeeds — the raw file is saved as-is and a warning is logged. You can re-trigger preprocessing later by re-uploading.

## Async jobs

Synthesis runs through an in-process queue (one job at a time, configurable in `web/src/lib/jobs.ts`). The HTTP request returns a `jobId` immediately; the UI polls `/api/jobs/[id]` until `status` is `done`, `failed`, or `cancelled`.

The voice detail page shows in-flight jobs with a Cancel button. On dev-server restart, any orphaned `running`/`queued` jobs are marked `failed` so they don't appear stuck.

## Storage

- SQLite at `web/data/voicesynth.db`
- Audio blobs at `web/data/blobs/{samples,clips}/<uuid>.<ext>`
- Both directories are gitignored

## Where things live

| Concern | File |
|---|---|
| DB schema | `web/src/lib/db/schema.ts` |
| Storage adapter | `web/src/lib/storage.ts` |
| Inference HTTP client | `web/src/lib/infer.ts` |
| Job queue | `web/src/lib/jobs.ts` |
| Audio preprocess | `infer/preprocess.py` |
| Languages | `web/src/lib/languages.ts` |
| Read-along scripts | `web/src/lib/scripts.ts` |
| FastAPI app | `infer/main.py` |
| Backend router | `infer/synth.py` |
| XTTS-v2 backend (+ bn → indic) | `infer/synth_xtts.py` |
| IndicF5 backend | `infer/synth_indic.py` |
| Stub backend | `infer/synth_stub.py` |

## License

MIT — see [LICENSE](LICENSE).

