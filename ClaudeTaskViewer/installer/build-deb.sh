#!/usr/bin/env bash
# Builds release/voicedeck_<version>_amd64.deb from release/app/ (run server/build-app.mjs first).
# Layout: /opt/voicedeck/{ctv,worker,whisper,node}, /usr/bin/ctv, systemd user unit.
# Per-user settings stay in ~/.config/voicedeck. Usage: installer/build-deb.sh <version>
set -euo pipefail
cd "$(dirname "$0")/.."
VERSION="${1:?version}"
ROOT=release/deb
rm -rf "$ROOT"
mkdir -p "$ROOT/DEBIAN" "$ROOT/opt" "$ROOT/usr/bin" "$ROOT/usr/lib/systemd/user" "$ROOT/usr/share/applications"
cp -r release/app "$ROOT/opt/voicedeck"
ln -s /opt/voicedeck/ctv "$ROOT/usr/bin/ctv"

cat > "$ROOT/usr/lib/systemd/user/voicedeck.service" <<'EOF'
[Unit]
Description=VoiceDeck relay
After=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=/usr/bin/ctv start --no-qr
ExecStop=/usr/bin/ctv stop

[Install]
WantedBy=default.target
EOF

# App menu entry: the management window.
cat > "$ROOT/usr/share/applications/voicedeck.desktop" <<'EOF'
[Desktop Entry]
Type=Application
Name=VoiceDeck
Comment=Claude Code on your Even G2 glasses
Exec=/usr/bin/ctv app
Terminal=false
Categories=Development;
EOF

cat > "$ROOT/DEBIAN/control" <<EOF
Package: voicedeck
Version: $VERSION
Architecture: amd64
Maintainer: VoiceDeck maintainers
Description: PC server for VoiceDeck (Even G2 glasses)
 Relays Claude Code sessions to the Even G2 glasses and phone through your own Cloudflare Worker.
 First run: ctv deploy && ctv start. Autostart: systemctl --user enable --now voicedeck
EOF

cat > "$ROOT/DEBIAN/postinst" <<'EOF'
#!/bin/sh
echo "VoiceDeck installed. Next (as your user, not root):"
echo "  ctv deploy        # Cloudflare login + relay Worker (once)"
echo "  ctv start         # start + pairing QR"
echo "  Then open VoiceDeck from the app menu (or: ctv app) to manage it."
echo "  ctv stt-setup     # optional: voice input (Whisper)"
echo "  systemctl --user enable --now voicedeck   # optional: start at login"
EOF
chmod 755 "$ROOT/DEBIAN/postinst"

dpkg-deb --root-owner-group --build "$ROOT" "release/voicedeck_${VERSION}_amd64.deb"
