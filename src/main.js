const { app, BrowserWindow, ipcMain, globalShortcut, shell, session, webContents } = require('electron');
const { spawn } = require('child_process');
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
  generateGooglePKCE,
  buildGoogleAuthorizeUrl,
  exchangeGoogleCode,
  refreshGoogleToken,
  getGoogleProfile,
  getGoogleYouTubePlaylists,
  getGoogleYouTubePlaylistTracks,
  parseYoutubePlaylistId,
  importPublicYoutubePlaylist,
  fetchPublicYoutubeChannel,
} = require('./youtubeAuth');
const {
  parseSpotifyInput,
  importSpotifyPublic,
  importSpotifyAuthenticated,
  generatePKCE,
  buildAuthorizeUrl,
  exchangeCodeForToken,
  refreshAccessToken,
  getSpotifyProfile,
  getSpotifyUserPlaylists,
  getSpotifyPlaylistTracks,
  searchSpotifyCatalog,
} = require('./spotify');
const {
  parseAppleMusicInput,
  searchAppleMusic,
  getAppleMusicCharts,
  importAppleMusicUrl,
} = require('./appleMusic');
const {
  parseSoundCloudInput,
  importSoundCloudUrl,
  searchSoundCloud,
} = require('./soundcloud');

// Set clean application name for desktop integration & userData
app.setName('Pulse');
// Allow seamless autoplay when clicking tracks or advancing queue
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

const PREFERRED_PORT = 43821;
let mainWindow = null;
let splashWindow = null;
let pendingGoogleAuth = null;
let spotifyAuthWindow = null;
let pendingSpotifyAuth = null;
let staticServer = null;
let serverOrigin = '';
const spotifyResolveCache = new Map();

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
      const fullUrl = new URL(req.url || '/', 'http://127.0.0.1');
      const urlPath = fullUrl.pathname;

      // Official Google OAuth 2.0 loopback callback (opened in system browser)
      if (urlPath === '/google-callback') {
        const code = fullUrl.searchParams.get('code');
        const state = fullUrl.searchParams.get('state');
        const error = fullUrl.searchParams.get('error');

        const sendCallbackPage = (statusCode, heading, detail, isError = false) => {
          const color = isError ? '#ff6b86' : '#4ade80';
          res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            `<!doctype html><html><body style="background:#0b0b0f;color:#f4f4f7;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0;padding:24px"><div style="text-align:center;max-width:460px"><h2 style="color:${color};margin-bottom:10px">${heading}</h2><p style="color:#a1a1b2;line-height:1.5">${detail}</p></div></body></html>`
          );
        };

        if (!pendingGoogleAuth) {
          sendCallbackPage(
            400,
            'Sign-in session expired',
            'Pulse was restarted or this sign-in link timed out. Please return to Pulse and click "Sign in with Google (Browser)" again.',
            true
          );
          return;
        }

        const handler = pendingGoogleAuth;
        pendingGoogleAuth = null;
        Promise.resolve(handler({ code, state, error }))
          .then((outcome) => {
            if (outcome && outcome.ok) {
              sendCallbackPage(
                200,
                `Signed in to Pulse as ${String(outcome.name || 'Google Account').replace(/</g, '&lt;')}!`,
                'Your account is now connected inside Pulse. You can close this browser tab.'
              );
            } else {
              const errMsg = String(
                (outcome && outcome.error) || 'Please return to Pulse and try again.'
              );
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send('auth:error', errMsg);
              }
              sendCallbackPage(
                400,
                'Could not complete Google sign-in',
                errMsg.replace(/</g, '&lt;'),
                true
              );
            }
          })
          .catch((err) => {
            const errMsg = String((err && err.message) || err || 'Unknown error');
            if (mainWindow && !mainWindow.isDestroyed()) {
              mainWindow.webContents.send('auth:error', errMsg);
            }
            sendCallbackPage(
              500,
              'Could not complete Google sign-in',
              errMsg.replace(/</g, '&lt;'),
              true
            );
          });
        return;
      }

      // Official Spotify PKCE OAuth callback endpoint
      if (urlPath === '/spotify-callback') {
        const code = fullUrl.searchParams.get('code');
        const state = fullUrl.searchParams.get('state');
        const error = fullUrl.searchParams.get('error');

        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          '<!doctype html><html><body style="background:#0b0b0f;color:#f4f4f7;font-family:sans-serif;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>' +
            (error ? 'Spotify sign-in cancelled' : 'Connected to Pulse!') +
            '</h2><p style="color:#a1a1b2">You can close this window.</p></div></body></html>'
        );

        if (pendingSpotifyAuth) {
          const handler = pendingSpotifyAuth;
          pendingSpotifyAuth = null;
          handler({ code, state, error });
        }
        return;
      }

      const safePath = path
        .normalize(urlPath === '/' ? '/index.html' : urlPath)
        .replace(/^(\.\.[/\\])+/, '');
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

    const onListening = () => {
      const addr = server.address();
      serverOrigin = `http://127.0.0.1:${addr.port}`;
      staticServer = server;
      resolve(serverOrigin);
    };

    server.once('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        server.listen(0, '127.0.0.1', onListening);
      } else {
        reject(err);
      }
    });

    server.listen(PREFERRED_PORT, '127.0.0.1', onListening);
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

function findRealChromiumBrowser() {
  const candidates = [
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/brave',
    '/usr/bin/brave-browser',
    '/usr/bin/vivaldi',
  ];
  for (const bin of candidates) {
    if (fs.existsSync(bin)) return bin;
  }
  return null;
}

function openInRealBrowserAppWindow(url) {
  if (typeof url !== 'string' || (!url.startsWith('https://') && !url.startsWith('http://'))) {
    return { launched: false };
  }
  const browserBin = findRealChromiumBrowser();
  if (browserBin) {
    try {
      const child = spawn(browserBin, [`--app=${url}`], {
        detached: true,
        stdio: 'ignore',
      });
      child.unref();
      return { launched: true, mode: 'app-window', browser: path.basename(browserBin) };
    } catch {
      // Fallback to default system browser below
    }
  }
  shell.openExternal(url);
  return { launched: true, mode: 'browser', browser: 'system' };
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

function getGoogleAuthFilePath() {
  return path.join(app.getPath('userData'), 'google-auth.json');
}

function loadGoogleAuth() {
  try {
    const file = getGoogleAuthFilePath();
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    }
  } catch (err) {
    console.warn('Could not load Google auth:', err.message);
  }
  return null;
}

function saveGoogleAuth(data) {
  try {
    const file = getGoogleAuthFilePath();
    if (!data) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return true;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.warn('Could not save Google auth:', err.message);
    return false;
  }
}

function getGoogleRedirectUri() {
  return `${serverOrigin || `http://127.0.0.1:${PREFERRED_PORT}`}/google-callback`;
}

async function getValidGoogleToken() {
  const saved = loadGoogleAuth();
  if (!saved || !saved.accessToken || !saved.clientId) return null;

  if (saved.expiresAt && Date.now() < saved.expiresAt) {
    return saved.accessToken;
  }
  if (!saved.refreshToken) return null;

  try {
    const refreshed = await refreshGoogleToken(
      saved.clientId,
      saved.clientSecret || '',
      saved.refreshToken
    );
    const updated = { ...saved, ...refreshed };
    saveGoogleAuth(updated);
    return updated.accessToken;
  } catch (err) {
    console.warn('Google token refresh failed:', err.message);
    return null;
  }
}

function startGoogleSystemBrowserSignIn({ clientId, clientSecret } = {}) {
  const cleanId = (clientId || '').trim();
  const cleanSecret = (clientSecret || '').trim();
  if (!cleanId) {
    return Promise.reject(new Error('Please enter your Google OAuth Desktop Client ID first.'));
  }
  if (!cleanSecret) {
    return Promise.reject(
      new Error(
        'Please also enter your Google OAuth Client Secret (Google requires it for Desktop app OAuth token exchange).'
      )
    );
  }

  return new Promise((resolve, reject) => {
    const redirectUri = getGoogleRedirectUri();
    const { verifier, challenge, state } = generateGooglePKCE();
    const authUrl = buildGoogleAuthorizeUrl(cleanId, redirectUri, challenge, state);

    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        pendingGoogleAuth = null;
        resolve({ signedIn: false, cancelled: true });
      }
    }, 300000);

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      pendingGoogleAuth = null;
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.focus();
      }
      if (err) reject(err);
      else resolve(val);
    };

    pendingGoogleAuth = async ({ code, state: returnedState, error }) => {
      if (error) {
        finish(null, { signedIn: false, cancelled: true });
        return { ok: false, error: `Google sign-in was cancelled (${error}).` };
      }
      if (!code || returnedState !== state) {
        const msg = 'Google sign-in state mismatch. Please click Sign in again from Pulse.';
        finish(new Error(msg));
        return { ok: false, error: msg };
      }
      try {
        const tokens = await exchangeGoogleCode(
          cleanId,
          cleanSecret,
          redirectUri,
          code,
          verifier
        );
        const profile = await getGoogleProfile(tokens.accessToken);
        saveGoogleAuth({
          clientId: cleanId,
          clientSecret: cleanSecret,
          mode: 'oauth',
          ...tokens,
          profile,
        });
        const result = {
          ...profile,
          signedIn: true,
          mode: 'oauth',
          clientId: cleanId,
          clientSecret: cleanSecret,
          redirectUri,
        };
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('auth:updated', result);
        }
        finish(null, result);
        return { ok: true, name: profile.name || profile.handle };
      } catch (err) {
        const msg = (err && err.message) || 'Token exchange failed.';
        finish(err);
        return { ok: false, error: msg };
      }
    };

    // Open in the user's real system browser (RFC 8252 compliant — never blocked by Google)
    shell.openExternal(authUrl).catch((err) => {
      finish(new Error(`Could not open system browser: ${err.message || err}`));
    });
  });
}

async function createWindow() {
  const origin = await startRendererServer();
  configureSessionHeaders();

  const pngIcon = path.join(__dirname, '..', 'assets', 'pulse.png');
  const svgIcon = path.join(__dirname, '..', 'assets', 'pulse.svg');
  const appIcon = fs.existsSync(pngIcon) ? pngIcon : fs.existsSync(svgIcon) ? svgIcon : undefined;

  // Frameless, transparent floating logo + dancing "Pulse" splash window
  splashWindow = new BrowserWindow({
    width: 320,
    height: 250,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    icon: appIcon,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.show();
    }
  });

  splashWindow.loadURL(`${origin}/splash.html`);

  mainWindow = new BrowserWindow({
    width: 1180,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    title: 'Pulse',
    icon: appIcon,
    backgroundColor: '#0b0b0f',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webviewTag: true,
    },
  });

  let mainReady = false;
  let splashElapsed = false;
  const revealMainWindow = () => {
    if (!mainReady || !splashElapsed) return;
    if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
      mainWindow.show();
      mainWindow.focus();
    }
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
  };

  setTimeout(() => {
    splashElapsed = true;
    revealMainWindow();
  }, 1450);

  mainWindow.once('ready-to-show', () => {
    mainReady = true;
    revealMainWindow();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  // Ensure the embedded YouTube Music Web <webview> stays secure and uses standard Chrome UA
  mainWindow.webContents.on('will-attach-webview', (_event, webPreferences) => {
    webPreferences.nodeIntegration = false;
    webPreferences.contextIsolation = true;
    webPreferences.sandbox = true;
  });

  mainWindow.webContents.on('did-attach-webview', (_event, guestWebContents) => {
    guestWebContents.setUserAgent(CHROME_UA);

    // Google blocks sign-in inside embedded Electron webviews; route sign-in cleanly to Pulse's in-app API sign-in page
    const handleGoogleAuthAttempt = (event, url) => {
      if (
        typeof url === 'string' &&
        (url.startsWith('https://accounts.google.com/') ||
          url.includes('youtube.com/signin'))
      ) {
        event.preventDefault();
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('webview:needsInAppSignIn');
        }
      }
    };

    guestWebContents.on('will-navigate', handleGoogleAuthAttempt);
    guestWebContents.on('will-redirect', handleGoogleAuthAttempt);

    guestWebContents.setWindowOpenHandler(({ url }) => {
      if (url.startsWith('https://') || url.startsWith('http://')) {
        shell.openExternal(url);
      }
      return { action: 'deny' };
    });
  });

  await mainWindow.loadURL(origin);
}

function getSpotifyAuthFilePath() {
  return path.join(app.getPath('userData'), 'spotify-auth.json');
}

function loadSpotifyAuth() {
  try {
    const file = getSpotifyAuthFilePath();
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    }
  } catch (err) {
    console.warn('Could not load Spotify auth:', err.message);
  }
  return null;
}

function saveSpotifyAuth(data) {
  try {
    const file = getSpotifyAuthFilePath();
    if (!data) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return true;
    }
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.warn('Could not save Spotify auth:', err.message);
    return false;
  }
}

function getSpotifyRedirectUri() {
  return `${serverOrigin || `http://127.0.0.1:${PREFERRED_PORT}`}/spotify-callback`;
}

async function getValidSpotifyToken() {
  const saved = loadSpotifyAuth();
  if (!saved || !saved.accessToken || !saved.clientId) return null;

  if (saved.expiresAt && Date.now() < saved.expiresAt) {
    return saved.accessToken;
  }

  if (!saved.refreshToken) return null;

  try {
    const refreshed = await refreshAccessToken(saved.clientId, saved.refreshToken);
    const updated = { ...saved, ...refreshed };
    saveSpotifyAuth(updated);
    return updated.accessToken;
  } catch (err) {
    console.warn('Spotify token refresh failed:', err.message);
    return null;
  }
}

function openSpotifySignIn(clientId) {
  const cleanId = (clientId || '').trim();
  if (!cleanId) {
    return Promise.reject(new Error('Please enter your Spotify Client ID first.'));
  }

  return new Promise((resolve, reject) => {
    if (spotifyAuthWindow && !spotifyAuthWindow.isDestroyed()) {
      spotifyAuthWindow.focus();
      resolve({ connected: false, busy: true });
      return;
    }

    const redirectUri = getSpotifyRedirectUri();
    const { verifier, challenge, state } = generatePKCE();
    const authUrl = buildAuthorizeUrl(cleanId, redirectUri, challenge, state);

    let settled = false;
    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      pendingSpotifyAuth = null;
      if (spotifyAuthWindow && !spotifyAuthWindow.isDestroyed()) {
        spotifyAuthWindow.close();
      }
      if (err) reject(err);
      else resolve(val);
    };

    pendingSpotifyAuth = async ({ code, state: returnedState, error }) => {
      if (error) {
        finish(null, { connected: false, cancelled: true });
        return;
      }
      if (!code || returnedState !== state) {
        finish(new Error('Spotify authorization state mismatch. Please try again.'));
        return;
      }
      try {
        const tokens = await exchangeCodeForToken(cleanId, redirectUri, code, verifier);
        const user = await getSpotifyProfile(tokens.accessToken);
        saveSpotifyAuth({ clientId: cleanId, ...tokens, user });
        finish(null, {
          connected: true,
          clientId: cleanId,
          redirectUri,
          user,
        });
      } catch (err) {
        finish(err);
      }
    };

    spotifyAuthWindow = new BrowserWindow({
      width: 500,
      height: 680,
      parent: mainWindow || undefined,
      title: 'Sign in with Spotify',
      backgroundColor: '#121212',
      autoHideMenuBar: true,
      webPreferences: {
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
      },
    });

    spotifyAuthWindow.on('closed', () => {
      spotifyAuthWindow = null;
      if (!settled) {
        finish(null, { connected: false, cancelled: true });
      }
    });

    spotifyAuthWindow.loadURL(authUrl, { userAgent: CHROME_UA });
  });
}

async function resolveExternalTrackToYT(track) {
  if (!track) throw new Error('Missing track');
  if (track.videoId) return track;

  const cacheKey =
    track.spotifyId ||
    (track.appleId ? `apple:${track.appleId}` : null) ||
    (track.scId ? `sc:${track.scId}` : null) ||
    `${track.title}::${track.artist}`.toLowerCase();

  if (spotifyResolveCache.has(cacheKey)) {
    const cached = spotifyResolveCache.get(cacheKey);
    return { ...track, ...cached };
  }

  const query = `${track.title} ${track.artist}`.trim();
  let candidates = await searchTracks(query, 'songs');
  // For SoundCloud mixes/remixes/indie tracks, also fall back to general videos if Songs returns nothing
  if ((!candidates || candidates.length === 0) && track.source === 'soundcloud') {
    candidates = await searchTracks(query, 'videos');
  }
  if (!candidates || candidates.length === 0) {
    throw new Error(`Could not find playable audio for "${track.title}"`);
  }

  const targetTitle = (track.title || '').toLowerCase();
  const targetArtist = (track.artist || '').toLowerCase().split(',')[0].trim();
  const targetDur = Number(track.durationSeconds) || 0;

  let best = candidates[0];
  let bestScore = -Infinity;

  for (const c of candidates.slice(0, 8)) {
    let score = 0;
    const cTitle = (c.title || '').toLowerCase();
    const cArtist = (c.artist || '').toLowerCase();

    if (cTitle === targetTitle) score += 40;
    else if (cTitle.includes(targetTitle) || targetTitle.includes(cTitle)) score += 22;

    if (targetArtist && cArtist.includes(targetArtist)) score += 25;

    if (targetDur > 0 && c.durationSeconds > 0) {
      const diff = Math.abs(c.durationSeconds - targetDur);
      if (diff <= 5) score += 35;
      else if (diff <= 15) score += 22;
      else if (diff <= 30) score += 8;
      else if (diff > 90) score -= 25;
    }

    if (
      /\b(live|remix|cover|karaoke|slowed|reverb|8d)\b/i.test(cTitle) &&
      !/\b(live|remix|cover|karaoke|slowed|reverb|8d)\b/i.test(targetTitle)
    ) {
      score -= 18;
    }

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  const resolved = {
    videoId: best.videoId,
    duration: track.duration && track.duration !== '0:00' ? track.duration : best.duration,
    durationSeconds: track.durationSeconds || best.durationSeconds,
    thumbnail: track.thumbnail || best.thumbnail,
  };
  spotifyResolveCache.set(cacheKey, resolved);
  return { ...track, ...resolved };
}

ipcMain.handle('yt:search', async (_event, query, mode) => {
  // Automatically handle pasted Spotify, Apple Music, or SoundCloud URLs right in the search bar
  const spParsed = parseSpotifyInput(query);
  if (spParsed) {
    const token = await getValidSpotifyToken();
    const imported = token
      ? await importSpotifyAuthenticated(token, spParsed).catch(() => importSpotifyPublic(spParsed))
      : await importSpotifyPublic(spParsed);
    return imported.tracks;
  }

  const appleParsed = parseAppleMusicInput(query);
  if (appleParsed) {
    const imported = await importAppleMusicUrl(appleParsed);
    return imported.tracks;
  }

  const scParsed = parseSoundCloudInput(query);
  if (scParsed) {
    const imported = await importSoundCloudUrl(scParsed);
    return imported.tracks;
  }

  const ytPlaylistId = parseYoutubePlaylistId(query);
  if (ytPlaylistId) {
    const imported = await importPublicYoutubePlaylist(query);
    return imported.tracks;
  }

  return searchTracks(query, mode);
});

ipcMain.handle('spotify:status', async () => {
  const saved = loadSpotifyAuth();
  const redirectUri = getSpotifyRedirectUri();
  const token = await getValidSpotifyToken();
  if (!token) {
    return {
      connected: false,
      clientId: (saved && saved.clientId) || '',
      redirectUri,
    };
  }
  try {
    const user = (saved && saved.user) || (await getSpotifyProfile(token));
    return {
      connected: true,
      clientId: saved.clientId,
      redirectUri,
      user,
    };
  } catch {
    return {
      connected: false,
      clientId: (saved && saved.clientId) || '',
      redirectUri,
    };
  }
});

ipcMain.handle('spotify:connect', async (_event, clientId) => {
  return openSpotifySignIn(clientId);
});

ipcMain.handle('spotify:disconnect', async () => {
  const saved = loadSpotifyAuth();
  if (saved && saved.clientId) {
    // Keep clientId so reconnecting later is one click, clear tokens & profile
    saveSpotifyAuth({ clientId: saved.clientId });
  } else {
    saveSpotifyAuth(null);
  }
  return {
    connected: false,
    clientId: (saved && saved.clientId) || '',
    redirectUri: getSpotifyRedirectUri(),
  };
});

ipcMain.handle('spotify:import', async (_event, input) => {
  const parsed = parseSpotifyInput(input);
  if (!parsed) {
    throw new Error('Paste a valid Spotify track, album, playlist, or artist URL.');
  }
  const token = await getValidSpotifyToken();
  if (token) {
    try {
      return await importSpotifyAuthenticated(token, parsed);
    } catch (err) {
      console.warn('Authenticated Spotify import failed, falling back to public embed:', err.message);
    }
  }
  return importSpotifyPublic(parsed);
});

ipcMain.handle('spotify:playlists', async () => {
  const token = await getValidSpotifyToken();
  if (!token) throw new Error('Spotify account not connected');
  return getSpotifyUserPlaylists(token);
});

ipcMain.handle('spotify:playlistTracks', async (_event, playlistId) => {
  const token = await getValidSpotifyToken();
  if (!token) throw new Error('Spotify account not connected');
  return getSpotifyPlaylistTracks(token, playlistId);
});

ipcMain.handle('spotify:search', async (_event, query) => {
  const spParsed = parseSpotifyInput(query);
  if (spParsed) {
    const token = await getValidSpotifyToken();
    const imported = token
      ? await importSpotifyAuthenticated(token, spParsed).catch(() => importSpotifyPublic(spParsed))
      : await importSpotifyPublic(spParsed);
    return imported.tracks;
  }
  const token = await getValidSpotifyToken();
  if (!token) {
    throw new Error('Connect your Spotify account to search Spotify directly, or paste any Spotify URL.');
  }
  return searchSpotifyCatalog(token, query);
});

ipcMain.handle('spotify:resolveTrack', async (_event, track) => {
  return resolveExternalTrackToYT(track);
});

ipcMain.handle('track:resolve', async (_event, track) => {
  return resolveExternalTrackToYT(track);
});

ipcMain.handle('apple:search', async (_event, query) => {
  return searchAppleMusic(query);
});

ipcMain.handle('apple:charts', async () => {
  return getAppleMusicCharts();
});

ipcMain.handle('apple:import', async (_event, input) => {
  return importAppleMusicUrl(input);
});

ipcMain.handle('sc:search', async (_event, query) => {
  return searchSoundCloud(query);
});

ipcMain.handle('sc:import', async (_event, input) => {
  return importSoundCloudUrl(input);
});

ipcMain.handle('yt:related', async (_event, videoId, fallbackQuery) => {
  return getRelatedTracks(videoId, fallbackQuery);
});

ipcMain.handle('yt:alternative', async (_event, title, artist, excludeIds) => {
  return findEmbeddableAlternative(title, artist, excludeIds);
});

ipcMain.handle('auth:status', async () => {
  const saved = loadGoogleAuth();
  const redirectUri = getGoogleRedirectUri();

  // Quick zero-setup YouTube @handle channel connection
  if (saved && saved.mode === 'channel' && saved.profile) {
    return {
      ...saved.profile,
      signedIn: true,
      mode: 'channel',
      clientId: saved.clientId || '',
      redirectUri,
    };
  }

  const token = await getValidGoogleToken();
  if (!token) {
    return {
      signedIn: false,
      clientId: (saved && saved.clientId) || '',
      clientSecret: (saved && saved.clientSecret) || '',
      redirectUri,
    };
  }
  try {
    const profile = (saved && saved.profile) || (await getGoogleProfile(token));
    return {
      ...profile,
      signedIn: true,
      mode: 'oauth',
      clientId: saved.clientId,
      clientSecret: saved.clientSecret || '',
      redirectUri,
    };
  } catch {
    return {
      signedIn: false,
      clientId: (saved && saved.clientId) || '',
      clientSecret: (saved && saved.clientSecret) || '',
      redirectUri,
    };
  }
});

ipcMain.handle('auth:connectChannel', async (_event, handleOrUrl) => {
  const { profile, playlists } = await fetchPublicYoutubeChannel(handleOrUrl);
  const existing = loadGoogleAuth() || {};
  saveGoogleAuth({
    clientId: existing.clientId || '',
    clientSecret: existing.clientSecret || '',
    mode: 'channel',
    profile,
  });
  return {
    ...profile,
    redirectUri: getGoogleRedirectUri(),
    playlists,
  };
});

ipcMain.handle('auth:signIn', async (_event, creds) => {
  return startGoogleSystemBrowserSignIn(creds);
});

ipcMain.handle('auth:signOut', async () => {
  const saved = loadGoogleAuth();
  if (saved && saved.clientId) {
    saveGoogleAuth({ clientId: saved.clientId, clientSecret: saved.clientSecret || '' });
  } else {
    saveGoogleAuth(null);
  }
  return {
    signedIn: false,
    clientId: (saved && saved.clientId) || '',
    redirectUri: getGoogleRedirectUri(),
  };
});

ipcMain.handle('yt:playlists', async () => {
  const saved = loadGoogleAuth();
  if (saved && saved.mode === 'channel' && saved.profile?.channelPath) {
    const { playlists } = await fetchPublicYoutubeChannel(saved.profile.channelPath);
    return playlists;
  }
  const token = await getValidGoogleToken();
  if (!token) throw new Error('Not signed in to Google');
  return getGoogleYouTubePlaylists(token);
});

ipcMain.handle('yt:playlistTracks', async (_event, playlistId) => {
  const saved = loadGoogleAuth();
  if (saved && saved.mode === 'channel') {
    const imported = await importPublicYoutubePlaylist(playlistId);
    return imported.tracks;
  }
  const token = await getValidGoogleToken();
  if (!token) throw new Error('Not signed in to Google');
  return getGoogleYouTubePlaylistTracks(token, playlistId);
});

ipcMain.handle('yt:importPlaylist', async (_event, input) => {
  return importPublicYoutubePlaylist(input);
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

function getAudioTargets() {
  const targets = [];
  if (mainWindow && !mainWindow.isDestroyed()) {
    const frames = mainWindow.webContents.mainFrame?.frames || [];
    for (const f of frames) {
      try {
        if (
          f.url &&
          (f.url.includes('youtube.com/embed') || f.url.includes('youtube-nocookie.com/embed'))
        ) {
          targets.push(f);
        }
      } catch {
        // ignore detached frame
      }
    }
  }
  // Also include the YouTube Music Web <webview> guest webContents so 10-band EQ works there too!
  for (const wc of webContents.getAllWebContents()) {
    try {
      if (
        !wc.isDestroyed() &&
        wc.getType() === 'webview' &&
        wc.getURL().includes('music.youtube.com')
      ) {
        targets.push(wc);
      }
    } catch {
      // ignore
    }
  }
  return targets;
}

ipcMain.handle('eq:apply', async (_event, eqConfig) => {
  const targets = getAudioTargets();
  if (targets.length === 0) {
    return { applied: false, reason: 'no-audio-target' };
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

        const masterGain = ctx.createGain();
        const curVol = typeof window.__pulseVolume === 'number' ? window.__pulseVolume : Math.round((video.volume || 0.85) * 100);
        masterGain.gain.value = curVol <= 0 ? 0 : Math.pow(curVol / 100, 1.4);
        video.volume = 1;
        video.muted = curVol <= 0;

        let node = source;
        node.connect(preamp);
        node = preamp;
        for (const f of filters) {
          node.connect(f);
          node = f;
        }
        node.connect(limiter);
        limiter.connect(masterGain);
        masterGain.connect(ctx.destination);

        window.__pulseEQ = { ctx, video, source, preamp, filters, limiter, masterGain };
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

  let lastResult = { applied: false };
  for (const target of targets) {
    try {
      const res = await target.executeJavaScript(script, true);
      if (res && res.applied) lastResult = res;
    } catch (err) {
      lastResult = { applied: false, reason: err.message };
    }
  }
  return lastResult;
});

ipcMain.handle('audio:setVolume', async (_event, volume) => {
  const targets = getAudioTargets();
  if (targets.length === 0) return false;
  const vol = Math.max(0, Math.min(100, Number(volume) || 0));

  const script = `(() => {
    const vol = ${vol};
    window.__pulseVolume = vol;
    const video = document.querySelector('video');
    if (window.__pulseEQ && window.__pulseEQ.masterGain) {
      const eq = window.__pulseEQ;
      if (eq.ctx.state === 'suspended') eq.ctx.resume().catch(() => {});
      const linear = vol <= 0 ? 0 : Math.pow(vol / 100, 1.4);
      eq.masterGain.gain.setTargetAtTime(linear, eq.ctx.currentTime, 0.015);
      if (video) {
        video.volume = 1;
        video.muted = vol <= 0;
      }
      return true;
    }
    if (video) {
      video.muted = vol <= 0;
      video.volume = vol / 100;
      return true;
    }
    return false;
  })()`;

  let ok = false;
  for (const target of targets) {
    try {
      const res = await target.executeJavaScript(script, true);
      if (res) ok = true;
    } catch {
      // ignore
    }
  }
  return ok;
});

ipcMain.handle('shell:openExternal', (_event, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    return shell.openExternal(url);
  }
  return false;
});

ipcMain.handle('shell:openBrowserApp', (_event, url) => {
  return openInRealBrowserAppWindow(url);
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
