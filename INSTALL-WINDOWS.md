# Installing Pulse on Windows

Welcome to **Pulse** — a fast, lightweight Windows desktop music player for **YouTube Music**, **Spotify**, **Apple Music**, and **SoundCloud** with a built-in 10-band equalizer.

No coding, command line, or extra accounts are required. Just follow the steps below!

---

## Step 1: Download the Windows Installer

Download the official installer file:

👉 **[Download Pulse_1.1.0_x64-setup.exe](https://github.com/danny19862025/Pulse/releases/download/v1.1.0-windows/Pulse_1.1.0_x64-setup.exe)** *(Windows 10 / 11, 64-bit · ~27 MB)*

> You can also find all Windows downloads on the [GitHub Releases page](https://github.com/danny19862025/Pulse/releases/tag/v1.1.0-windows).

---

## Step 2: Run the Installer

1. Open your **Downloads** folder and double-click **`Pulse_1.1.0_x64-setup.exe`**.
2. **If Windows SmartScreen shows a blue "Windows protected your PC" popup:**
   - Because Pulse is a free independent app without a paid Microsoft signing certificate, Windows may show this prompt the first time.
   - Click **More info**, then click **Run anyway**.
3. Follow the short setup wizard:
   - Click **Next** to choose the install location (the default folder works great and does not require Administrator rights).
   - Click **Install**.
   - Click **Finish** — Pulse is now installed!

---

## Step 3: Launch Pulse

Open **Pulse** anytime from:
- **Start Menu:** Press the Windows key, type **Pulse**, and press Enter.
- **Desktop:** Double-click the **Pulse** shortcut icon (if created).

---

## Step 4: Pick Your Music Platform

When Pulse opens, choose the service you want to listen to:
- **YouTube Music** — Search songs & videos, play Autoplay Radio, or sign in to your full YouTube Music account.
- **Spotify** — Paste any Spotify song, album, playlist, or artist link immediately (no login needed), or connect your Spotify account.
- **Apple Music** — Search the Apple Music catalog, browse Top 25 Charts, or paste Apple Music links.
- **SoundCloud** — Search tracks & remixes or paste SoundCloud links.

You can switch platforms anytime by clicking **Switch Platform** in the top-left sidebar — your music keeps playing smoothly.

---

## Step 5: Sign In to Your YouTube Music Account (Optional)

Want your own **YouTube Music library, Liked Music, private playlists, mixes, and YouTube Premium**?

1. Open the **YouTube Music** workspace in Pulse.
2. Click **Sign in** (bottom-left or top-right) — or click **YT Music Web** in the left sidebar.
3. Sign in with your normal Google account right inside Pulse.
4. That's it! Your login stays saved between launches.
   - Leaving the **YT Music Web** tab keeps your music playing in the background.
   - To sign out anytime, click **Sign out** in the top bar of **YT Music Web** (or next to your name in the sidebar).

---

## Helpful Tips & Shortcuts

- **10-Band Equalizer:** Click **Settings & EQ** in the sidebar (or the EQ button on the bottom bar) to turn on presets like *Bass Boost*, *Rock*, *Pop*, *Electronic*, *Vocal Boost*, or *Late Night*.
- **Keyboard Shortcuts:**
  - `/` or `Ctrl+K` — Jump to Search
  - `Space` or `K` — Play / Pause
  - `←` / `→` — Rewind / Fast-forward 5 seconds
  - `Shift+N` / `Shift+P` — Next / Previous track
  - `M` — Mute / Unmute

---

## Requirements

- **Windows 10** (version 1809+) or **Windows 11** (64-bit).
- **Microsoft Edge WebView2 Runtime** — already built into Windows 11 and most Windows 10 PCs. If prompted, the installer handles it automatically.

---

## How to Uninstall

Pulse uninstalls cleanly like any standard Windows app:
1. Open **Windows Settings → Apps → Installed apps** (or *Apps & features*).
2. Search for **Pulse**.
3. Click the **⋯** menu and choose **Uninstall**.

---

## For Developers: Building from Source on Windows

If you prefer to build the installer yourself (requires Node.js, Rust, and Visual Studio 2022 C++ Build Tools):

```powershell
git clone -b windows https://github.com/danny19862025/Pulse.git
cd Pulse
npm install
npm run build:win:tauri
```

The installer will be created at:
`src-tauri\target\release\bundle\nsis\Pulse_1.1.0_x64-setup.exe`
