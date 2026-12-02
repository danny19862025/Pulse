(() => {
  const BANDS = ['32', '64', '125', '250', '500', '1k', '2k', '4k', '8k', '16k'];
  const PRESETS = {
    bass: [7, 6, 4.5, 2, 0, 0, 1, 2, 2.5, 2],
    electronic: [5, 4, 1, 0, -1, 1.5, 3, 4.5, 5, 4],
    vocal: [-2, -1, 0, 2, 4.5, 5, 4, 2, 0, -1],
    rock: [4.5, 3, 1, -1, -0.5, 1.5, 3.5, 4.5, 4, 3],
    late: [3, 2, 1, 0, -1, -1, -1.5, -2.5, -3.5, -4],
    flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };

  const MODES = {
    'yt-api': {
      badge: 'Default In-App Sign-In',
      title: 'YouTube Music · Pulse API Mode',
      desc: 'Fast native search, zero-setup @handle channel connect, Guest YouTube playlist import, hardened system-browser Google OAuth 2.0, and direct masterGain volume control.',
      highlights: [
        'Zero-setup YouTube @handle channel connect',
        'Official system browser Google OAuth 2.0 (awaited token exchange)',
        'Seamless Album Art ↔ YouTube Video toggle + automatic embed fallback',
      ],
      track: 'Midnight Signal (Live Mix)',
      artist: 'Pulse API Mode · 10-Band DSP Active',
    },
    'yt-web': {
      badge: 'Full Web + Embedded Sign-In',
      title: 'YouTube Music · Web Mode',
      desc: 'Use the complete YouTube Music web experience right inside Pulse with live 10-band EQ — featuring direct embedded Google sign-in on Windows (Tauri 2 WebView2) and real Chrome app window sign-in on Linux.',
      highlights: [
        'Direct embedded Google sign-in on Windows (saved between launches)',
        'Full YouTube Music library, Liked Music & Premium wired through Pulse EQ',
        'Keeps playing in the background when switching tabs or workspaces',
      ],
      track: 'Neon Horizon (YouTube Music Web)',
      artist: 'YouTube Music Web · Live EQ Engaged',
    },
    spotify: {
      badge: 'Guest Import & OAuth PKCE',
      title: 'Spotify Workspace',
      desc: 'Paste any Spotify track, album, playlist, or artist URL in Guest Mode with zero login, or connect via OAuth 2.0 PKCE to sync playlists and Liked Songs.',
      highlights: [
        'Guest Mode track, album & playlist import (no account required)',
        'Official OAuth 2.0 PKCE sync for playlists & Liked Songs',
        'Unified bottom player with live 10-band equalizer',
      ],
      track: 'Synthwave Late Drive',
      artist: 'Spotify Workspace · Guest Playlist Synced',
    },
    apple: {
      badge: 'Official Catalog & Charts',
      title: 'Apple Music Workspace',
      desc: 'Search Apple Music’s official catalog, browse live Top 25 Charts, and import songs, albums, artists, or public playlists seamlessly.',
      highlights: [
        'Browse live Apple Music Top 25 Charts',
        'Import public Apple Music albums & playlists by URL',
        'Instant playback routed through Pulse’s DSP chain',
      ],
      track: 'Solar Echoes (Top 25)',
      artist: 'Apple Music · Catalog Preview',
    },
    soundcloud: {
      badge: 'Tracks, Remixes & Sets',
      title: 'SoundCloud Workspace',
      desc: 'Search SoundCloud tracks and remixes, explore quick vibes, and import full SoundCloud sets and playlists.',
      highlights: [
        'Search independent tracks, edits & live DJ sets',
        'Paste any SoundCloud track or set URL to import',
        'Local Liked Songs & Recently Played persistence',
      ],
      track: 'Deep House Afterhours (Set)',
      artist: 'SoundCloud · Live 10-Band EQ',
    },
  };

  let values = [...PRESETS.bass];
  const slidersWrap = document.getElementById('eq-sliders');
  const eqLine = document.getElementById('eq-line');
  const eqArea = document.getElementById('eq-area');

  function renderCurve() {
    const pts = values.map((db, i) => {
      const x = 20 + (i * 560) / (BANDS.length - 1);
      const y = 60 - (db / 12) * 46;
      return [x, y];
    });
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 1; i < pts.length; i++) {
      const prev = pts[i - 1];
      const curr = pts[i];
      const cx = ((prev[0] + curr[0]) / 2).toFixed(1);
      d += ` Q ${prev[0].toFixed(1)} ${prev[1].toFixed(1)}, ${cx} ${((prev[1] + curr[1]) / 2).toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` T ${last[0].toFixed(1)} ${last[1].toFixed(1)}`;
    eqLine.setAttribute('d', d);
    eqArea.setAttribute('d', `${d} L ${last[0].toFixed(1)} 120 L ${pts[0][0].toFixed(1)} 120 Z`);
  }

  function buildSliders() {
    slidersWrap.innerHTML = '';
    BANDS.forEach((label, idx) => {
      const col = document.createElement('div');
      col.className = 'eq-band';

      const dbEl = document.createElement('span');
      dbEl.className = 'eq-db';
      dbEl.textContent = `${values[idx] > 0 ? '+' : ''}${values[idx].toFixed(1)}`;

      const input = document.createElement('input');
      input.type = 'range';
      input.min = '-12';
      input.max = '12';
      input.step = '0.5';
      input.value = String(values[idx]);
      input.ariaLabel = `${label} Hz gain`;
      input.addEventListener('input', () => {
        values[idx] = parseFloat(input.value);
        dbEl.textContent = `${values[idx] > 0 ? '+' : ''}${values[idx].toFixed(1)}`;
        document.querySelectorAll('.preset-btn').forEach((b) => b.classList.remove('active'));
        renderCurve();
      });

      const freq = document.createElement('span');
      freq.textContent = label;

      col.append(dbEl, input, freq);
      slidersWrap.appendChild(col);
    });
    renderCurve();
  }

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.preset;
      if (!PRESETS[key]) return;
      values = [...PRESETS[key]];
      document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
      buildSliders();
    });
  });

  document.querySelectorAll('.mode-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const m = MODES[tab.dataset.mode];
      if (!m) return;
      document.querySelectorAll('.mode-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.getElementById('ws-badge').textContent = m.badge;
      document.getElementById('ws-title').textContent = m.title;
      document.getElementById('ws-desc').textContent = m.desc;
      document.getElementById('ws-track').textContent = m.track;
      document.getElementById('ws-artist').textContent = m.artist;
      const ul = document.getElementById('ws-highlights');
      ul.innerHTML = m.highlights.map((h) => `<li>${h}</li>`).join('');
    });
  });

  const vol = document.getElementById('demo-vol');
  const volVal = document.getElementById('demo-vol-val');
  if (vol && volVal) {
    vol.addEventListener('input', () => {
      volVal.textContent = `${vol.value}%`;
    });
  }

  document.querySelectorAll('.install-tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      const os = tab.dataset.os;
      document.querySelectorAll('.install-tab').forEach((t) => t.classList.toggle('active', t === tab));
      document.querySelectorAll('.install-panel').forEach((p) => p.classList.toggle('active', p.id === `panel-${os}`));
    });
  });

  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const txt = btn.dataset.copy || '';
      navigator.clipboard?.writeText(txt).catch(() => {});
      const old = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => { btn.textContent = old; }, 1600);
    });
  });

  buildSliders();
})();
