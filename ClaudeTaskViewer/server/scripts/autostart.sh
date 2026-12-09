#!/usr/bin/env bash
# Run start.sh automatically at boot via a systemd user service. Linux.
# Usage: ./scripts/autostart.sh [install|uninstall]
set -euo pipefail
DIR="$(cd "$(dirname "$0")/.." && pwd)"
UNIT="$HOME/.config/systemd/user/voicedeck.service"

if ! command -v systemctl >/dev/null || ! systemctl --user show-environment >/dev/null 2>&1; then
  echo "systemd user session not available (WSL users: use scripts\\autostart.bat on Windows)." >&2
  exit 1
fi

case "${1:-install}" in
  install)
    mkdir -p "$(dirname "$UNIT")"
    cat > "$UNIT" <<EOF
[Unit]
Description=VoiceDeck relay
After=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
Environment=PATH=$(dirname "$(command -v node)"):/usr/local/bin:/usr/bin:/bin
ExecStart=$DIR/scripts/start.sh --no-qr
ExecStop=$DIR/scripts/stop.sh

[Install]
WantedBy=default.target
EOF
    systemctl --user daemon-reload
    systemctl --user enable --now voicedeck.service
    loginctl enable-linger "$USER" 2>/dev/null || true   # start at boot, not only at login
    echo "Autostart installed. Status: systemctl --user status voicedeck"
    echo
    node "$DIR/relay/qr.mjs" || true
    ;;
  uninstall)
    systemctl --user disable --now voicedeck.service 2>/dev/null || true
    rm -f "$UNIT"
    systemctl --user daemon-reload
    echo "Autostart removed."
    ;;
  *) echo "usage: $0 [install|uninstall]" >&2; exit 1 ;;
esac
