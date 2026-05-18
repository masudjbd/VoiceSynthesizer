#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

# Stub backend uses any Python 3.10+ — the host's `python3` is fine.
# The real XTTS backend goes into a SEPARATE venv (.venv-tts) because it
# needs Python 3.10–3.13 (coqui-tts isn't ready for 3.14 yet).
PY_STUB="${PYTHON_STUB:-python3}"
PY_TTS="${PYTHON_TTS:-}"
for c in python3.12 python3.11 python3.13 python3.10; do
  [ -z "$PY_TTS" ] && command -v "$c" >/dev/null 2>&1 && PY_TTS="$c"
done

if [ ! -d ".venv" ]; then
  "$PY_STUB" -m venv .venv
fi

# shellcheck disable=SC1091
source .venv/bin/activate

python -m pip install --upgrade pip
pip install -r requirements.txt

for arg in "$@"; do
  case "$arg" in
    --with-tts)
      if [ -z "$PY_TTS" ]; then
        echo "error: no Python 3.10–3.13 found. Install with:"
        echo "  brew install python@3.12"
        exit 1
      fi
      if [ ! -d ".venv-tts" ]; then
        echo ">> creating .venv-tts with $PY_TTS"
        "$PY_TTS" -m venv .venv-tts
      fi
      .venv-tts/bin/pip install --upgrade pip
      .venv-tts/bin/pip install -r requirements.txt -r requirements-tts.txt
      ;;
    --with-indic)
      if [ -z "$PY_TTS" ] || [ ! -d ".venv-tts" ]; then
        echo "error: .venv-tts not found. Run --with-tts first."
        exit 1
      fi
      echo ">> installing IndicF5 helper deps into .venv-tts..."
      .venv-tts/bin/pip install -r requirements-indic.txt
      cat <<'EOF'

  IndicF5 is a gated model. Before running:
    1. Visit https://huggingface.co/ai4bharat/IndicF5 and accept the license.
    2. Create a token at https://huggingface.co/settings/tokens
    3. Run:  huggingface-cli login   (one-time)
       or:   export HF_TOKEN=hf_xxx  (per-session)
EOF
      ;;
    --with-all)
      if [ -z "$PY_TTS" ]; then
        echo "error: no Python 3.10–3.13 found for --with-all"
        exit 1
      fi
      [ -d ".venv-tts" ] || "$PY_TTS" -m venv .venv-tts
      .venv-tts/bin/pip install --upgrade pip
      .venv-tts/bin/pip install -r requirements.txt -r requirements-tts.txt -r requirements-indic.txt
      ;;
  esac
done

echo
echo "venv ready. Activate with: source infer/.venv/bin/activate"
echo "Run (stub):  SYNTH_BACKEND=stub .venv/bin/uvicorn main:app --port 7860 --reload"
echo "Run (xtts):  COQUI_TOS_AGREED=1 SYNTH_BACKEND=xtts .venv-tts/bin/uvicorn main:app --port 7860"
echo "Run (indic): SYNTH_BACKEND=indic .venv-tts/bin/uvicorn main:app --port 7860"
