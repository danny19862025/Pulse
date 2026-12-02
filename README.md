# Pulse (`v1.1.0`)

**Website & Interactive EQ Showcase:** [danny19862025.github.io/Pulse](https://danny19862025.github.io/Pulse/)

A fast, standalone desktop music player for **Windows** (native Tauri 2 + WebView2) and **Linux** (Electron) supporting **YouTube Music**, **Spotify**, **Apple Music**, and **SoundCloud** in dedicated, conflict-free workspaces with a unified player, **dual YouTube Music modes**, and a **live 10-band Web Audio equalizer**.

---

## What’s New in v1.1.0

- **Native Windows Edition (`v1.1.0-windows`)**: Lightweight Tauri 2 + WebView2 shell (~27 MB NSIS installer, no Admin rights required) with direct embedded Google sign-in for YouTube Music that persists between launches and keeps playing in the background.
- **Dual YouTube Music Modes**:
  1. **Pulse API Mode *(Default for in-app sign-in)*** — fast native search, live 10-band EQ, zero-setup YouTube `@handle` channel connect, Guest YouTube playlist import, and hardened official system browser Google OAuth 2.0 (with Client Secret validation and awaited token exchange).
  2. **YouTube Music Web Mode** — browse the full YouTube Music web experience with Pulse’s live 10-band EQ, and launch a real Chrome app window whenever signing in with Google (or route sign-in straight to Pulse API Mode).
- **Direct Volume Control (`masterGain`)**: Smooth volume slider combining direct video audio and Web Audio `masterGain` with a live percentage readout.
- **Frameless Floating Startup Splash**: Transparent animated Pulse logo splash window and rhythmic dancing `"Pulse"` lettering while music plays.

## Features

- **Platform Picker Home**: Choose **YouTube Music**, **Spotify**, **Apple Music**, or **SoundCloud** on launch (or click **Switch Platform** anytime) while your music keeps playing uninterrupted in the bottom bar.
- **YouTube Music Workspace (Dual Mode)**: Instant official song & video search, paste YouTube URLs, Autoplay Radio, zero-setup `@handle` channel connect, Guest YouTube playlist import, or hardened Google OAuth 2.0 in your system browser.
- **Spotify Workspace**: Paste any Spotify track, album, playlist, or artist URL in Guest Mode (zero login required) to import & save full tracklists, or connect via official OAuth 2.0 PKCE to sync playlists, Liked Songs, and catalog search.
- **Apple Music Workspace**: Search Apple Music’s official catalog, browse live **Top 25 Charts**, and import Apple Music songs, albums, artists, or public playlists.
- **SoundCloud Workspace**: Search SoundCloud tracks & remixes, explore quick SoundCloud vibes, and import SoundCloud track or set (playlist) URLs.
- **Live 10-Band Audio Equalizer (EQ)**: Real-time Web Audio API DSP chain (`32 Hz` – `16 kHz` biquad filters + preamp + dynamics limiter), live SVG frequency curve, and 11 built-in presets (*Bass Boost, Pop, Rock, Electronic, Hip-Hop, Jazz, Acoustic, Vocal Boost, Treble Boost, Late Night, Flat*).
- **Album Art & Video Modes**: Switch seamlessly between high-res Album Art and live YouTube Video without interrupting playback.
- **Automatic Embed Fallback**: If an uploader restricts embedding on a track, Pulse automatically locates an embeddable audio version.
- **Library Persistence**: Local Liked Songs, Recently Played history, EQ settings, volume, and preferences are saved automatically.
- **Keyboard & Media Key Support**:
  - `/` or `Ctrl+K` — Focus search bar
  - `Space` or `K` — Play / Pause
  - `←` / `→` — Seek -5s / +5s
  - `Shift+N` / `Shift+P` — Next / Previous track
  - `M` — Mute / Unmute
  - Hardware media keys (`MediaPlayPause`, `MediaNextTrack`, `MediaPreviousTrack`)

## Running & Installing on Windows

### Quick Install (Recommended)
👉 **[Download Pulse_1.1.0_x64-setup.exe](https://github.com/danny19862025/Pulse/releases/download/v1.1.0-windows/Pulse_1.1.0_x64-setup.exe)** *(Windows 10/11 64-bit · ~27 MB · No Admin required)*

Full step-by-step guide & screenshots: **[INSTALL-WINDOWS.md](https://github.com/danny19862025/Pulse/blob/windows/INSTALL-WINDOWS.md)** · **[v1.1.0-windows Release](https://github.com/danny19862025/Pulse/releases/tag/v1.1.0-windows)**

### Building from Source on Windows (`windows` branch)
Requires Node.js, Rust, and Visual Studio 2022 C++ Build Tools:

```powershell
git clone -b windows https://github.com/danny19862025/Pulse.git
cd Pulse
npm install
npm run build:win:tauri
```

## Running & Installing on Linux

```bash
git clone https://github.com/danny19862025/Pulse.git
cd Pulse
npm install
npm start
```

To install **Pulse** as a desktop app (`pulse` command + app launcher icon):

```bash
chmod +x install-linux.sh
./install-linux.sh
```

> Note: On npm 11+, if Electron’s postinstall script is blocked, run `node node_modules/electron/install.js` once to download the Electron runtime.
