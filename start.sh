#!/usr/bin/env bash
# Convenience launcher: starts both web and infer (stub backend) and tails them.
set -euo pipefail

cd "$(dirname "$0")"

if [ -f .env.local ]; then
  set -a
  . ./.env.local
  set +a
fi

# --- NEW: Kill existing processes on these ports to avoid [Errno 48] ---
lsof -ti:7860,8899 | xargs kill -9 2>/dev/null || true

if [ ! -d infer/.venv ]; then
  echo "first run — setting up infer venv"
  (cd infer && ./setup.sh)
fi

if [ ! -f web/data/voicesynth.db ]; then
  echo "first run — migrating + seeding db"
  (cd web && pnpm db:migrate && pnpm db:seed)
fi

BACKEND="${SYNTH_BACKEND:-stub}"
INFER_LOG="$(mktemp -t infer.XXXX)"
WEB_LOG="$(mktemp -t web.XXXX)"

if [ "$BACKEND" = "xtts" ] || [ "$BACKEND" = "indic" ]; then
  VENV="infer/.venv-tts"
  if [ ! -d "$VENV" ]; then
    echo "error: $VENV not found. Run: cd infer && ./setup.sh --with-tts"
    exit 1
  fi
else
  VENV="infer/.venv"
fi

cleanup() {
  echo
  echo "shutting down..."
  jobs -p | xargs -I{} kill {} 2>/dev/null || true
  wait 2>/dev/null || true
}
trap cleanup INT TERM EXIT

echo "starting infer ($BACKEND) on :7860 — log: $INFER_LOG"
( cd infer && COQUI_TOS_AGREED=1 SYNTH_BACKEND="$BACKEND" "../$VENV/bin/uvicorn" main:app --host 127.0.0.1 --port 7860 ) > "$INFER_LOG" 2>&1 &

echo "starting web on :8899 — log: $WEB_LOG"
# Simplified pnpm call because port is now in package.json
( cd web && pnpm dev ) > "$WEB_LOG" 2>&1 &

echo
echo "▼  open http://localhost:8899"
echo "   tailing both logs (Ctrl-C to stop)"
echo

tail -f "$WEB_LOG" "$INFER_LOG"
