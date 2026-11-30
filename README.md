# Pulse

A fast, standalone Electron desktop music player for **YouTube Music**, **Spotify**, **Apple Music**, and **SoundCloud** in dedicated, conflict-free workspaces with a unified player and live 10-band equalizer.

## Features
- **Platform Picker First Page**: Choose **YouTube Music**, **Spotify**, **Apple Music**, or **SoundCloud** when launching Pulse (or click **Switch Platform** anytime) while your music keeps playing uninterrupted in the bottom bar.
- **YouTube Music Workspace**: Search official YouTube Music songs & videos, paste YouTube URLs, enjoy Autoplay Radio, and optionally sign in with Google to sync YouTube playlists and enjoy Premium ad-free playback.
- **Spotify Workspace**: Paste any Spotify track, album, playlist, or artist URL in Guest Mode (zero login required) to import & save full tracklists, or optionally connect your Spotify account via official OAuth 2.0 PKCE to sync your Spotify playlists, Liked Songs, and catalog search.
- **Apple Music Workspace**: Search Apple Music's official catalog, browse live **Top 25 Charts**, and import Apple Music songs, albums, artists, or public playlists.
- **SoundCloud Workspace**: Search SoundCloud tracks & remixes, explore quick SoundCloud vibes, and import SoundCloud track or set (playlist) URLs.
- **Live 10-Band Audio Equalizer (EQ)**: Real-time Web Audio API DSP chain (`32 Hz` – `16 kHz` biquad filters + preamp + dynamics limiter), live SVG frequency curve, and 11 built-in presets (*Bass Boost, Pop, Rock, Electronic, Hip-Hop, Jazz, Acoustic, Vocal Boost, Treble Boost, Late Night, Flat*).
- **Album Art & Video Modes**: Switch seamlessly between high-res Album Art and live YouTube Video without interrupting playback.
- **Automatic Embed Fallback**: If an uploader restricts embedding on a track, Pulse automatically locates an embeddable audio version.
- **Animated Pulse Logo & Dancing Text**: Pulsing glow halo, animated equalizer wave bars, and rhythmic dancing `"Pulse"` lettering while music is playing (with reduced-motion support).
- **Library Persistence**: Local Liked Songs, Recently Played history, EQ settings, volume, and preferences are saved automatically.
- **Keyboard & Media Key Support**:
  - `/` or `Ctrl+K` — Focus search bar
  - `Space` or `K` — Play / Pause
  - `←` / `→` — Seek -5s / +5s
  - `Shift+N` / `Shift+P` — Next / Previous track
  - `M` — Mute / Unmute
  - Hardware media keys (`MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`)

## Running & Installing on Arch Linux
```bash
npm install
npm start
```

To install **Pulse** as a desktop app (`pulse` command + app launcher icon):
```bash
chmod +x install-linux.sh
./install-linux.sh
```

> Note: On npm 11+, if Electron's postinstall script is blocked, run `node node_modules/electron/install.js` once to download the Electron runtime.
