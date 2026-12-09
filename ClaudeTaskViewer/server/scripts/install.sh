#!/usr/bin/env bash
# One-time setup. Linux.
# Installs Node.js 22+ if missing, server packages and tokens, then deploys your cloud relay
# (Cloudflare Worker, free plan) to your own Cloudflare account.
# Usage: ./scripts/install.sh
set -euo pipefail
cd "$(dirname "$0")/.."
chmod +x scripts/*.sh whisper/*.sh 2>/dev/null || true

node_ok() { command -v node >/dev/null && node -e "process.exit(+process.versions.node.split('.')[0] < 22)"; }

echo "== 1/3 Node.js 22+"
if node_ok; then
  echo "ok: node $(node -v)"
else
  # Official NodeSource repos (needs sudo). Other distros: https://nodejs.org/en/download
  if command -v apt-get >/dev/null; then
    curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
    sudo apt-get install -y nodejs
  elif command -v dnf >/dev/null; then
    curl -fsSL https://rpm.nodesource.com/setup_22.x | sudo bash -
    sudo dnf install -y nodejs
  else
    echo "Install Node.js 22+ manually: https://nodejs.org/en/download , then re-run this script." >&2
    exit 1
  fi
  node_ok || { echo "Node.js 22+ still not found." >&2; exit 1; }
fi

echo "== 2/3 server packages + tokens"
npm install --omit=dev --no-audit --no-fund
node relay/token.mjs
node relay/hooks-install.mjs

echo "== 3/3 cloud relay on your Cloudflare account (a browser window opens once to log in)"
node worker/deploy.mjs

if [ -t 0 ]; then
  read -r -p "Install voice input too? (about 2-4 GB, 5-20 min) [y/N] > " voice || voice=
  case "$voice" in [yY]*) ./whisper/setup.sh ;; esac
fi

cat <<'EOF2'

Setup done. Next:
  1. Start everything:       ./scripts/start.sh        (prints the pairing QR)
  2. Start at every boot:    ./scripts/autostart.sh install   (optional)
  3. Voice input:            ./whisper/setup.sh        (optional)
  4. Build the plugin: in ClaudeTaskViewer run  npm run pack.
EOF2
