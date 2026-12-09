"""Local speech-to-text for VoiceDeck: Whisper large-v3-turbo via faster-whisper.

GPU (CUDA) first, CPU fallback. Listens on 127.0.0.1 only; the relay proxies to it.
  GET  /health      -> {"ok": true, "device": "cuda"|"cpu"}
  POST /transcribe  body: raw PCM 16 kHz, signed 16-bit LE, mono -> {"text": "..."}
Run via server/whisper/run.sh or run.bat (after setup).
"""
import json
import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock

import numpy as np
from faster_whisper import WhisperModel

# Folder written by fetch_model.py; falls back to the name (Hugging Face cache) for older installs.
_DIR = os.path.join(os.environ.get("CTV_HOME") or os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."), "whisper-model")
MODEL = os.environ.get("CTV_WHISPER_MODEL") or (_DIR if os.path.isfile(os.path.join(_DIR, "model.bin")) else "large-v3-turbo")
PORT = int(os.environ.get("CTV_WHISPER_PORT", "8789"))
LANGUAGE = os.environ.get("CTV_WHISPER_LANGUAGE") or None  # e.g. "ko"; None = auto-detect
MAX_BYTES = 8_000_000


def load_model():
    forced = os.environ.get("CTV_WHISPER_DEVICE")  # "cuda" or "cpu" to skip auto-detection
    attempts = [(forced, "float16" if forced == "cuda" else "int8")] if forced else [("cuda", "float16"), ("cpu", "int8")]
    last = None
    for device, compute in attempts:
        try:
            model = WhisperModel(MODEL, device=device, compute_type=compute)
            # A tiny warm-up surfaces missing CUDA libraries now instead of on the first request.
            list(model.transcribe(np.zeros(16000, dtype=np.float32))[0])
            print(f"whisper: {MODEL} on {device} ({compute})", flush=True)
            return model, device
        except Exception as e:  # noqa: BLE001 - any CUDA/driver failure means "try CPU"
            print(f"whisper: {device} unavailable ({e.__class__.__name__}: {e})", file=sys.stderr, flush=True)
            last = e
    raise SystemExit(f"whisper: could not load model: {last}")


model, device = load_model()
lock = Lock()  # one transcription at a time; the model is not shared safely across threads


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, body):
        data = json.dumps(body, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/health":
            return self._json(200, {"ok": True, "device": device, "model": MODEL})
        self._json(404, {"error": "not found"})

    def do_POST(self):
        if self.path != "/transcribe":
            return self._json(404, {"error": "not found"})
        size = int(self.headers.get("Content-Length") or 0)
        if size <= 0 or size > MAX_BYTES:
            return self._json(413, {"error": "bad size"})
        pcm = self.rfile.read(size)
        audio = np.frombuffer(pcm[: len(pcm) // 2 * 2], dtype="<i2").astype(np.float32) / 32768.0
        with lock:
            segments, _ = model.transcribe(audio, language=LANGUAGE, vad_filter=True, beam_size=5)
            text = "".join(s.text for s in segments).strip()
        self._json(200, {"text": text})

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    print(f"whisper: listening on 127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
