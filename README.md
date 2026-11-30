# Pulse — YouTube Music Desktop Player

A fast, standalone Electron desktop app for searching and playing YouTube Music immediately.

## Features
- **Instant YouTube Music Search**: Search official YouTube Music songs (with HD square album art & artist/album metadata), switch to Videos mode, or paste any YouTube / YouTube Music URL directly into the search bar.
- **One-Click Playback & Autoplay Radio**: Click any track to play immediately. Autoplay fetches related YouTube Music tracks into your Up Next queue.
- **Optional Google / YouTube Music Sign-In**: Use immediately in Guest Mode (no login required), or optionally sign in to browse your synced YouTube Music playlists, personalize search/radio, and enjoy YouTube Premium ad-free playback.
- **Live 10-Band Audio Equalizer (EQ)**: Real-time Web Audio API DSP chain (`32 Hz` – `16 kHz` biquad filters + preamp + dynamics limiter), live SVG frequency curve, and 11 built-in presets (*Bass Boost, Pop, Rock, Electronic, Hip-Hop, Jazz, Acoustic, Vocal Boost, Treble Boost, Late Night, Flat*).
- **Album Art & Video Modes**: Switch seamlessly between high-res Album Art and live YouTube Video without interrupting playback.
- **Automatic Embed Fallback**: If an uploader restricts embedding on a track, Pulse automatically locates an embeddable audio version.
- **Animated Pulse Logo & About Page**: Orbiting dashed ring, pulsing halo, and playback-reactive wave bars with reduced-motion support.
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
