#!/usr/bin/env bash
# Start relay (background; it connects to your cloud relay), then print the pairing QR. Linux.
# Usage: ./scripts/start.sh [--no-qr]
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8788}"
PID_FILE=.relay.pid

[ -d node_modules ] || npm install --omit=dev --no-audit --no-fund   # first run: QR dependency
[ -f .env ] || node relay/token.mjs >/dev/null   # first run: create token
node relay/hooks-install.mjs --if-missing || true   # Claude Code hooks (once)

if [ -f "$PID_FILE" ] && kill -0 "$(cat "$PID_FILE")" 2>/dev/null; then
  echo "Relay already running (pid $(cat "$PID_FILE"))."
else
  nohup node relay/server.mjs >> relay.log 2>&1 &
  echo $! > "$PID_FILE"
  sleep 1
  kill -0 "$(cat "$PID_FILE")" 2>/dev/null || { echo "Relay failed to start, see relay.log" >&2; tail -5 relay.log >&2; exit 1; }
  echo "Relay started (pid $(cat "$PID_FILE")), log: relay.log"
fi

# Optional speech-to-text add-on (installed by whisper/setup.sh, which sets CTV_STT=1).
if grep -q '^CTV_STT=1' .env 2>/dev/null; then
  if [ -f .whisper.pid ] && kill -0 "$(cat .whisper.pid)" 2>/dev/null; then
    echo "STT already running."
  elif [ -x whisper/.venv/bin/python ]; then
    nohup ./whisper/run.sh >> whisper.log 2>&1 &
    echo $! > .whisper.pid
    echo "STT starting (model load can take a minute), log: whisper.log"
  else
    echo "CTV_STT=1 but STT not installed — run whisper/setup.sh" >&2
  fi
fi


[ "${1:-}" = "--no-qr" ] || node relay/qr.mjs || true
