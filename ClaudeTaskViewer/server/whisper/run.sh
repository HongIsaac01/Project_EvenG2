#!/usr/bin/env bash
# Runs the local STT service (started automatically by scripts/start.sh when CTV_STT=1).
set -euo pipefail
cd "$(dirname "$0")"
# Packaged app: venv and settings live in the user folder (set by ctv).
VENV="${CTV_VENV:-.venv}"
ENV_FILE="${CTV_HOME:-..}/.env"
[ -x "$VENV/bin/python" ] || { echo "STT not installed. Run server/whisper/setup.sh" >&2; exit 1; }
# pip-installed CUDA libs live inside the venv; expose them to CTranslate2.
LIBS=$("$VENV/bin/python" -c "import os,glob,nvidia; print(':'.join(glob.glob(os.path.join(list(nvidia.__path__)[0],'*','lib'))))" 2>/dev/null || true)
export LD_LIBRARY_PATH="${LIBS:+$LIBS:}${LD_LIBRARY_PATH:-}"
set -a; [ -f "$ENV_FILE" ] && . "$ENV_FILE"; set +a
exec "$VENV/bin/python" stt_server.py
