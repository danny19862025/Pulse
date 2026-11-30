const { app, BrowserWindow, ipcMain, globalShortcut, shell, session } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const {
  searchTracks,
  getRelatedTracks,
  findEmbeddableAlternative,
} = require('./youtubeSearch');
const {
  CHROME_UA,
  getAuthHeaders,
  getAccountInfo,
  getUserPlaylists,
  getPlaylistTracks,
  signOut,
} = require('./youtubeAuth');

// Allow seamless autoplay when clicking tracks or advancing queue
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let mainWindow = null;
let authWindow = null;
let staticServer = null;
let serverOrigin = '';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function startRendererServer() {
  const rendererDir = path.join(__dirname, 'renderer');
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const urlPath = (req.url || '/').split('?')[0];
      const safePath = path.normalize(urlPath === '/' ? '/index.html' : urlPath).replace(/^(\.\.[/\\])+/, '');
      const filePath = path.join(rendererDir, safePath);

      if (!filePath.startsWith(rendererDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }

      fs.readFile(filePath, (err, content) => {
        if (err) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Referrer-Policy': 'origin',
        });
        res.end(content);
      });
    });

    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      serverOrigin = `http://127.0.0.1:${addr.port}`;
      staticServer = server;
      resolve(serverOrigin);
    });
  });
}

function getStateFilePath() {
  return path.join(app.getPath('userData'), 'yt-music-state.json');
}

function loadPersistedState() {
  try {
    const file = getStateFilePath();
    if (fs.existsSync(file)) {
      const raw = fs.readFileSync(file, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn('Could not load saved state:', err.message);
  }
  return null;
}

function savePersistedState(state) {
  try {
    const file = getStateFilePath();
    fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.warn('Could not save state:', err.message);
    return false;
  }
}

function configureSessionHeaders() {
  // Use standard Chrome UA so Google Sign-In works cleanly inside Electron
  session.defaultSession.setUserAgent(CHROME_UA);

  // Ensure YouTube embed requests always receive a valid HTTP Referer
  session.defaultSession.webRequest.onBeforeSendHeaders(
    {
      urls: [
        'https://*.youtube.com/*',
        'https://*.youtube-nocookie.com/*',
        'https://*.googlevideo.com/*',
      ],
    },
    (details, callback) => {
      const headers = { ...details.requestHeaders };
      if (!headers.Referer && !headers.referer && serverOrigin) {
        headers.Referer = `${serverOrigin}/`;
      }
      callback({ requestHeaders: headers });
    }
  );
}

function registerMediaShortcuts() {
  const bindings = [
    ['MediaPlayPause', 'toggle'],
    ['MediaNextTrack', 'next'],
    ['MediaPreviousTrack', 'prev'],
  ];
  for (const [accel, cmd] of bindings) {
    try {
      globalShortcut.register(accel, () => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('media:command', cmd);
        }
      });
    } catch {
      // Ignore if shortcut cannot be registered on this desktop environment
    }
  }
}

function openSignInWindow() {
  return new Promise((resolve) => {
    if (authWindow && !authWindow.isDestroyed()) {
      authWindow.focus();
      resolve({ signedIn: false, busy: true });
      return;
    }

    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    authWindow = new BrowserWindow({
      width: 520,
      height: 680,
      parent: mainWindow || undefined,
      title: 'Sign in to YouTube Music',
      backgroundColor: '#ffffff',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    authWindow.webContents.setUserAgent(CHROME_UA);

    const checkLoginComplete = async (url) => {
      if (settled || !url) return;
      if (url.startsWith('https://music.youtube.com')) {
        // Give cookies a moment to settle, then verify account
        setTimeout(async () => {
          if (settled) return;
          const info = await getAccountInfo(session.defaultSession);
          if (info.signedIn) {
            if (authWindow && !authWindow.isDestroyed()) {
              authWindow.close();
            }
            finish(info);
          }
        }, 700);
      }
    };

    authWindow.webContents.on('did-navigate', (_e, url) => checkLoginComplete(url));
    authWindow.webContents.on('did-finish-load', () => {
      if (authWindow && !authWindow.isDestroyed()) {
        checkLoginComplete(authWindow.webContents.getURL());
      }
    });

    authWindow.on('closed', async () => {
      authWindow = null;
      if (!settled) {
        const info = await getAccountInfo(session.defaultSession);
        finish(info.signedIn ? info : { signedIn: false, cancelled: true });
      }
    });

    const loginUrl =
      'https://accounts.google.com/ServiceLogin?service=youtube&uilel=3&passive=true&continue=' +
      encodeURIComponent(
        'https://www.youtube.com/signin?action_handle_signin=true&app=desktop&next=' +
          encodeURIComponent('https://music.youtube.com/')
      );

    authWindow.loadURL(loginUrl, { userAgent: CHROME_UA });
  });
}

async function createWindow() {
  const origin = await startRendererServer();
  configureSessionHeaders();

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    title: 'Pulse — YouTube Music Player',
    backgroundColor: '#0b0b0f',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  await mainWindow.loadURL(origin);
}

ipcMain.handle('yt:search', async (_event, query, mode) => {
  const authHeaders = await getAuthHeaders(session.defaultSession);
  return searchTracks(query, mode, authHeaders);
});

ipcMain.handle('yt:related', async (_event, videoId, fallbackQuery) => {
  const authHeaders = await getAuthHeaders(session.defaultSession);
  return getRelatedTracks(videoId, fallbackQuery, authHeaders);
});

ipcMain.handle('yt:alternative', async (_event, title, artist, excludeIds) => {
  return findEmbeddableAlternative(title, artist, excludeIds);
});

ipcMain.handle('auth:status', async () => {
  return getAccountInfo(session.defaultSession);
});

ipcMain.handle('auth:signIn', async () => {
  return openSignInWindow();
});

ipcMain.handle('auth:signOut', async () => {
  await signOut(session.defaultSession);
  return { signedIn: false };
});

ipcMain.handle('yt:playlists', async () => {
  return getUserPlaylists(session.defaultSession);
});

ipcMain.handle('yt:playlistTracks', async (_event, browseId) => {
  return getPlaylistTracks(session.defaultSession, browseId);
});

ipcMain.handle('store:load', () => loadPersistedState());
ipcMain.handle('store:save', (_event, state) => savePersistedState(state));

ipcMain.handle('app:info', () => ({
  name: 'Pulse',
  version: app.getVersion(),
  electron: process.versions.electron,
  chrome: process.versions.chrome,
  node: process.versions.node,
  platform: process.platform,
  arch: process.arch,
}));

ipcMain.handle('shell:openSettingsFolder', async () => {
  const dir = app.getPath('userData');
  await shell.openPath(dir);
  return dir;
});

ipcMain.handle('eq:apply', async (_event, eqConfig) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { applied: false, reason: 'no-window' };
  }
  const frames = mainWindow.webContents.mainFrame?.frames || [];
  const ytFrame = frames.find((f) => {
    try {
      return (
        f.url &&
        (f.url.includes('youtube.com/embed') || f.url.includes('youtube-nocookie.com/embed'))
      );
    } catch {
      return false;
    }
  });

  if (!ytFrame) {
    return { applied: false, reason: 'no-yt-frame' };
  }

  const safeConfig = {
    enabled: Boolean(eqConfig && eqConfig.enabled),
    preamp: Number(eqConfig && eqConfig.preamp) || 0,
    gains: Array.isArray(eqConfig && eqConfig.gains)
      ? eqConfig.gains.slice(0, 10).map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))
      : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };

  const script = `(() => {
    const cfg = ${JSON.stringify(safeConfig)};
    const FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
    const video = document.querySelector('video');
    if (!video) return { applied: false, reason: 'no-video' };

    // Do not tap audio graph until EQ is enabled at least once
    if (!window.__pulseEQ && !cfg.enabled) {
      return { applied: true, bypassed: true };
    }

    try {
      if (!window.__pulseEQ || window.__pulseEQ.video !== video) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const ctx = window.__pulseEQ ? window.__pulseEQ.ctx : new AudioCtx();
        const source = ctx.createMediaElementSource(video);
        const preamp = ctx.createGain();
        const filters = FREQS.map((freq, idx) => {
          const f = ctx.createBiquadFilter();
          f.type = idx === 0 ? 'lowshelf' : idx === FREQS.length - 1 ? 'highshelf' : 'peaking';
          f.frequency.value = freq;
          f.Q.value = 1.4;
          f.gain.value = 0;
          return f;
        });
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -1.5;
        limiter.knee.value = 12;
        limiter.ratio.value = 8;
        limiter.attack.value = 0.003;
        limiter.release.value = 0.15;

        let node = source;
        node.connect(preamp);
        node = preamp;
        for (const f of filters) {
          node.connect(f);
          node = f;
        }
        node.connect(limiter);
        limiter.connect(ctx.destination);

        window.__pulseEQ = { ctx, video, source, preamp, filters, limiter };
      }

      const eq = window.__pulseEQ;
      if (eq.ctx.state === 'suspended') {
        eq.ctx.resume().catch(() => {});
      }

      const now = eq.ctx.currentTime;
      const linearPreamp = cfg.enabled ? Math.pow(10, Math.max(-12, Math.min(12, cfg.preamp)) / 20) : 1;
      eq.preamp.gain.setTargetAtTime(linearPreamp, now, 0.02);

      eq.filters.forEach((f, i) => {
        const g = cfg.enabled ? (cfg.gains[i] || 0) : 0;
        f.gain.setTargetAtTime(g, now, 0.02);
      });

      return { applied: true, active: cfg.enabled };
    } catch (err) {
      return { applied: false, reason: String(err && err.message || err) };
    }
  })()`;

  try {
    return await ytFrame.executeJavaScript(script, true);
  } catch (err) {
    return { applied: false, reason: err.message };
  }
});

ipcMain.handle('shell:openExternal', (_event, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    return shell.openExternal(url);
  }
  return false;
});

app.whenReady().then(async () => {
  await createWindow();
  registerMediaShortcuts();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  if (staticServer) {
    staticServer.close();
  }
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
