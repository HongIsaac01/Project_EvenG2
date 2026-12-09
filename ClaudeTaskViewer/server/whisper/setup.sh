#!/usr/bin/env bash
# Optional add-on: installs local speech-to-text (Whisper large-v3-turbo). Linux.
# Creates server/whisper/.venv, installs faster-whisper, adds CUDA libs if an NVIDIA GPU is present,
# downloads the model (~1.6 GB) once, then enables STT in server/.env.
set -euo pipefail
cd "$(dirname "$0")"
# Packaged app: venv and settings live in the user folder (set by ctv).
VENV="${CTV_VENV:-.venv}"
ENV_FILE="${CTV_HOME:-..}/.env"
PY="${PYTHON:-python3}"

py_ok() { command -v "$PY" >/dev/null && "$PY" -c "import sys, venv, ensurepip; sys.exit(sys.version_info < (3, 9))" 2>/dev/null; }
if ! py_ok; then
  echo "Installing Python 3 (needs sudo)..."
  if command -v apt-get >/dev/null; then sudo apt-get update -q && sudo apt-get install -y python3 python3-venv python3-pip
  elif command -v dnf >/dev/null; then sudo dnf install -y python3 python3-pip
  else echo "Install Python 3.9+ manually: https://www.python.org/downloads/ , then re-run." >&2; exit 1
  fi
  py_ok || { echo "Python 3.9+ with venv still not found." >&2; exit 1; }
fi

"$PY" -m venv "$VENV"
"$VENV/bin/pip" install -q --upgrade pip
echo "== Installing packages (several minutes; progress below)"
"$VENV/bin/pip" install -r requirements.txt
if command -v nvidia-smi >/dev/null && nvidia-smi >/dev/null 2>&1; then
  echo "NVIDIA GPU found: installing CUDA libraries for GPU speed."
  echo "This download is large (about 1-2 GB) and can take 5-20 minutes. Do not close this window."
  "$VENV/bin/pip" install nvidia-cublas-cu12 "nvidia-cudnn-cu12==9.*"
else
  echo "No NVIDIA GPU found: will run on CPU (slower)."
fi

echo "== Downloading the model (~1.6 GB, first time only)"
"$VENV/bin/python" fetch_model.py

ENV="$ENV_FILE"
touch "$ENV"
grep -q '^CTV_STT=' "$ENV" && sed -i 's/^CTV_STT=.*/CTV_STT=1/' "$ENV" || echo 'CTV_STT=1' >> "$ENV"
echo
echo "Speech-to-text installed. Restart the server (scripts/stop.sh && scripts/start.sh)."
