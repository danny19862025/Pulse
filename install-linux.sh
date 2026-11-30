#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="${HOME}/.local/bin"
APPS_DIR="${HOME}/.local/share/applications"
ICON_SCALABLE_DIR="${HOME}/.local/share/icons/hicolor/scalable/apps"
ICON_PNG_DIR="${HOME}/.local/share/icons/hicolor/256x256/apps"

mkdir -p "$BIN_DIR" "$APPS_DIR" "$ICON_SCALABLE_DIR" "$ICON_PNG_DIR"

# Install icons
cp "$APP_DIR/assets/pulse.svg" "$ICON_SCALABLE_DIR/pulse.svg"
if [ -f "$APP_DIR/assets/pulse.png" ]; then
  cp "$APP_DIR/assets/pulse.png" "$ICON_PNG_DIR/pulse.png"
fi

# Install executable launcher
cat > "$BIN_DIR/pulse" <<EOF
#!/usr/bin/env bash
exec "$APP_DIR/node_modules/.bin/electron" "$APP_DIR" "\$@"
EOF
chmod +x "$BIN_DIR/pulse"

# Install XDG desktop entry
cat > "$APPS_DIR/pulse.desktop" <<EOF
[Desktop Entry]
Name=Pulse
GenericName=Music Player
Comment=Multi-platform desktop music player for YouTube Music, Spotify, Apple Music, and SoundCloud
Exec=$BIN_DIR/pulse %U
Icon=pulse
Terminal=false
Type=Application
Categories=AudioVideo;Audio;Music;Player;
Keywords=music;youtube;spotify;apple;soundcloud;audio;player;eq;
StartupWMClass=Pulse
EOF

if command -v update-desktop-database >/dev/null 2>&1; then
  update-desktop-database "$APPS_DIR" || true
fi
if command -v gtk-update-icon-cache >/dev/null 2>&1; then
  gtk-update-icon-cache -f -t "${HOME}/.local/share/icons/hicolor" 2>/dev/null || true
fi

echo "Pulse installed successfully!"
echo "  Command: pulse ($BIN_DIR/pulse)"
echo "  Desktop entry: $APPS_DIR/pulse.desktop"
