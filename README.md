# Pulse — YouTube Music & Spotify Desktop Player

A fast, standalone Electron desktop app for playing YouTube Music and Spotify in dedicated, conflict-free workspaces with a unified player and live 10-band equalizer.

## Features
- **Platform Picker First Page**: Choose **YouTube Music** or **Spotify** when launching Pulse (or click **Switch Platform** anytime) while your music keeps playing uninterrupted in the bottom bar.
- **YouTube Music Workspace**: Search official YouTube Music songs & videos, paste YouTube URLs, enjoy Autoplay Radio, and optionally sign in with Google to sync YouTube playlists and enjoy Premium ad-free playback.
- **Spotify Workspace**: Paste any Spotify track, album, playlist, or artist URL in Guest Mode (zero login required) to import & save full tracklists, or optionally connect your Spotify account via official OAuth 2.0 PKCE to sync your Spotify playlists, Liked Songs, and catalog search — playing full-length tracks through Pulse's unified engine with 10-band EQ.
- **Live 10-Band Audio Equalizer (EQ)**: Real-time Web Audio API DSP chain (`32 Hz` – `16 kHz` biquad filters + preamp + dynamics limiter), live SVG frequency curve, and 11 built-in presets (*Bass Boost, Pop, Rock, Electronic, Hip-Hop, Jazz, Acoustic, Vocal Boost, Treble Boost, Late Night, Flat*).
- **Album Art & Video Modes**: Switch seamlessly between high-res Album Art and live YouTube Video without interrupting playback.
- **Automatic Embed Fallback**: If an uploader restricts embedding on a track, Pulse automatically locates an embeddable audio version.
- **Animated Pulse Logo & Dancing Text**: Orbiting dashed ring, pulsing halo, wave bars, and rhythmic dancing `"Pulse"` lettering while music is playing (with reduced-motion support).
- **Library Persistence**: Local Liked Songs, Recently Played history, EQ settings, volume, and preferences are saved automatically.
- **Keyboard & Media Key Support**:
  - `/` or `Ctrl+K` — Focus search bar
  - `Space` or `K` — Play / Pause
  - `←` / `→` — Seek -5s / +5s
  - `Shift+N` / `Shift+P` — Next / Previous track
  - `M` — Mute / Unmute
  - Hardware media keys (`MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`)

## Running the App
```bash
npm install
npm start
```

> Note: On npm 11+, if Electron's postinstall script is blocked, run `node node_modules/electron/install.js` once to download the Electron runtime.
