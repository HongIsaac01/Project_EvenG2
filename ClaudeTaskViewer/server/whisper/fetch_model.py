"""Downloads the Whisper model into a plain folder and checks it loads.
Plain files, not the Hugging Face cache: the cache's symlinks/partial blobs gave
"Unable to open file 'model.bin'" on Windows even after deleting the cache."""
import os
from huggingface_hub import snapshot_download
from faster_whisper import WhisperModel

REPO = "mobiuslabsgmbh/faster-whisper-large-v3-turbo"  # what faster-whisper's "large-v3-turbo" resolves to
DIR = os.path.join(os.environ.get("CTV_HOME") or "..", "whisper-model")

def fetch(force=False):
    snapshot_download(REPO, local_dir=DIR, force_download=force)  # resumes an interrupted download
    WhisperModel(DIR, device="cpu", compute_type="int8")

try:
    fetch()
except Exception as e:
    print(f"모델 파일이 손상돼 있어요 ({e}). 처음부터 다시 받는 중...", flush=True)
    fetch(force=True)
print(f"모델 준비 완료: {os.path.abspath(DIR)}", flush=True)
