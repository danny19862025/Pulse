const { app, BrowserWindow, WebContentsView, ipcMain, globalShortcut, shell, session, nativeTheme } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const { CHROME_SEC_CH_UA } = require('./userAgent');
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
if (process.platform === 'win32') {
  app.setAppUserModelId('com.dannyrudd.pulse');
}
// Use clean Chrome UA across all windows and Google sign-in popups
app.userAgentFallback = CHROME_UA;
// Use dark native window chrome (ensures dark titlebar on Windows 10/11)
nativeTheme.themeSource = 'dark';
// Allow seamless autoplay when clicking tracks or advancing queue
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

// Keep a single running instance so relaunching focuses the existing window
const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });
}

function getAppIconPath() {
  const icoIcon = path.join(__dirname, '..', 'assets', 'pulse.ico');
  const pngIcon = path.join(__dirname, '..', 'assets', 'pulse.png');
  const svgIcon = path.join(__dirname, '..', 'assets', 'pulse.svg');
  if (process.platform === 'win32' && fs.existsSync(icoIcon)) return icoIcon;
  if (fs.existsSync(pngIcon)) return pngIcon;
  if (fs.existsSync(icoIcon)) return icoIcon;
  if (fs.existsSync(svgIcon)) return svgIcon;
  return undefined;
}

const PREFERRED_PORT = 43821;
let mainWindow = null;
let splashWindow = null;
let ytmWebView = null;
let lastEqConfig = null;
let ytmWebState = {
  open: false,
  visible: false,
  playing: false,
  muted: false,
  signedIn: false,
  url: 'https://music.youtube.com/',
  canGoBack: false,
  canGoForward: false,
};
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
                'You can close this browser tab and return to Pulse.'
              );
            } else {
              sendCallbackPage(
                400,
                'Could not complete Google sign-in',
                String((outcome && outcome.error) || 'Please return to Pulse and try again.').replace(/</g, '&lt;'),
                true
              );
            }
          })
          .catch((err) => {
            sendCallbackPage(
              500,
              'Could not complete Google sign-in',
              String((err && err.message) || err || 'Unknown error').replace(/</g, '&lt;'),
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

      const relPath = (urlPath === '/' ? 'index.html' : urlPath).replace(/^[/\\]+/, '');
      const filePath = path.resolve(rendererDir, relPath);
      const relative = path.relative(rendererDir, filePath);

      if (relative.startsWith('..') || path.isAbsolute(relative)) {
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
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf-8');
    return true;
  } catch (err) {
    console.warn('Could not save state:', err.message);
    return false;
  }
}

function configureSessionHeaders() {
  // Use standard Chrome UA so YouTube embeds work cleanly inside Electron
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

/* ==================== Embedded Official YouTube Music Web App ==================== */
function isGoogleCountryDomain(host) {
  const labels = host.split('.');
  const idx = labels.indexOf('google');
  if (idx === -1) return false;
  const tail = labels.slice(idx + 1);
  if (tail.length === 1 && tail[0].length === 2) return true; // google.de
  if (tail.length === 2 && (tail[0] === 'com' || tail[0] === 'co') && tail[1].length === 2) {
    return true; // google.com.au, google.co.uk
  }
  return false;
}

function isAllowedYtmWebUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  try {
    const u = new URL(rawUrl);
    if (u.protocol === 'about:' || u.protocol === 'blob:' || u.protocol === 'data:') return true;
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    const allowed = [
      'youtube.com',
      'google.com',
      'gstatic.com',
      'googleapis.com',
      'googleusercontent.com',
      'youtube-nocookie.com',
      'ytimg.com',
    ];
    if (allowed.some((d) => host === d || host.endsWith(`.${d}`))) return true;
    return isGoogleCountryDomain(host);
  } catch {
    return false;
  }
}

async function isYtmWebSignedIn() {
  try {
    const cookies = await session.defaultSession.cookies.get({ url: 'https://music.youtube.com' });
    return cookies.some(
      (c) =>
        (c.name === 'SAPISID' || c.name === '__Secure-3PAPISID' || c.name === 'SID') &&
        Boolean(c.value)
    );
  } catch {
    return false;
  }
}

function broadcastYtmWebState() {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('ytmWeb:state', { ...ytmWebState });
  }
}

async function readYtmWebProfileFromDom() {
  if (!ytmWebView || ytmWebView.webContents.isDestroyed()) return null;
  try {
    const url = ytmWebView.webContents.getURL() || '';
    if (!url.startsWith('https://music.youtube.com')) return null;
    const info = await ytmWebView.webContents.executeJavaScript(
      `(() => {
        const avatarImg =
          document.querySelector('ytmusic-settings-button img#img') ||
          document.querySelector('ytmusic-nav-bar img.yt-img-shadow') ||
          document.querySelector('button[aria-label*="Account"] img');
        const avatar = avatarImg && avatarImg.src ? avatarImg.src : '';
        const cfg = window.ytcfg && typeof window.ytcfg.get === 'function' ? window.ytcfg : null;
        const name = (cfg && (cfg.get('DELEGATED_SESSION_ID') ? '' : '')) || '';
        return { avatar, name };
      })()`,
      true
    );
    return info || null;
  } catch {
    return null;
  }
}

async function syncYtmWebAuthState() {
  const signedIn = await isYtmWebSignedIn();
  const prevSignedIn = ytmWebState.signedIn;
  ytmWebState.signedIn = signedIn;
  broadcastYtmWebState();

  const saved = loadGoogleAuth();
  const hasSavedAuth = Boolean(
    saved && ((saved.mode === 'channel' && saved.profile) || (saved.accessToken && saved.clientId))
  );
  if (!hasSavedAuth && signedIn !== prevSignedIn) {
    if (signedIn) {
      const domProfile = await readYtmWebProfileFromDom();
      const info = {
        signedIn: true,
        mode: 'web',
        name: (domProfile && domProfile.name) || 'YouTube Music',
        handle: 'Signed in via YouTube Music Web',
        avatar: (domProfile && domProfile.avatar) || '',
        clientId: (saved && saved.clientId) || '',
        clientSecret: (saved && saved.clientSecret) || '',
        redirectUri: getGoogleRedirectUri(),
      };
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('auth:updated', info);
      }
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('auth:updated', {
        signedIn: false,
        clientId: (saved && saved.clientId) || '',
        clientSecret: (saved && saved.clientSecret) || '',
        redirectUri: getGoogleRedirectUri(),
      });
    }
  }
}

function updateYtmWebNavState() {
  if (!ytmWebView || ytmWebView.webContents.isDestroyed()) return;
  const wc = ytmWebView.webContents;
  ytmWebState.url = wc.getURL() || ytmWebState.url;
  ytmWebState.canGoBack = wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack();
  ytmWebState.canGoForward = wc.navigationHistory
    ? wc.navigationHistory.canGoForward()
    : wc.canGoForward();
  broadcastYtmWebState();
}

function ensureYtmWebView() {
  if (ytmWebView && !ytmWebView.webContents.isDestroyed()) {
    return ytmWebView;
  }
  if (!mainWindow || mainWindow.isDestroyed()) {
    return null;
  }

  ytmWebView = new WebContentsView({
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  ytmWebView.setBackgroundColor('#030303');
  mainWindow.contentView.addChildView(ytmWebView);

  const wc = ytmWebView.webContents;
  wc.setUserAgent(CHROME_UA);

  wc.on('will-navigate', (event, url) => {
    if (!isAllowedYtmWebUrl(url)) {
      event.preventDefault();
      if (url.startsWith('https://') || url.startsWith('http://')) {
        shell.openExternal(url);
      }
    }
  });

  wc.setWindowOpenHandler(({ url }) => {
    if (isAllowedYtmWebUrl(url)) {
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          width: 520,
          height: 680,
          parent: mainWindow || undefined,
          autoHideMenuBar: true,
          icon: getAppIconPath(),
          backgroundColor: '#121212',
          webPreferences: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
          },
        },
      };
    }
    if (url.startsWith('https://') || url.startsWith('http://')) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  wc.on('media-started-playing', () => {
    ytmWebState.playing = true;
    broadcastYtmWebState();
    if (lastEqConfig && lastEqConfig.enabled) {
      applyEQToWebContents(wc, lastEqConfig).catch(() => {});
    }
  });

  wc.on('media-paused', () => {
    ytmWebState.playing = false;
    broadcastYtmWebState();
  });

  wc.on('did-navigate', () => {
    updateYtmWebNavState();
    syncYtmWebAuthState().catch(() => {});
  });

  wc.on('did-navigate-in-page', () => {
    updateYtmWebNavState();
  });

  wc.on('did-finish-load', () => {
    updateYtmWebNavState();
    syncYtmWebAuthState().catch(() => {});
    if (lastEqConfig && lastEqConfig.enabled) {
      applyEQToWebContents(wc, lastEqConfig).catch(() => {});
    }
  });

  ytmWebState.open = true;
  ytmWebState.muted = false;
  ytmWebState.playing = false;
  wc.loadURL('https://music.youtube.com/', { userAgent: CHROME_UA });
  return ytmWebView;
}

function clampViewBounds(bounds) {
  if (!bounds || typeof bounds !== 'object') return null;
  const x = Math.max(0, Math.round(Number(bounds.x) || 0));
  const y = Math.max(0, Math.round(Number(bounds.y) || 0));
  const width = Math.max(1, Math.round(Number(bounds.width) || 1));
  const height = Math.max(1, Math.round(Number(bounds.height) || 1));
  return { x, y, width, height };
}

function destroyYtmWebView() {
  if (ytmWebView) {
    try {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.contentView.removeChildView(ytmWebView);
      }
      if (!ytmWebView.webContents.isDestroyed()) {
        ytmWebView.webContents.close({ waitForBeforeUnload: false });
      }
    } catch {
      // ignore teardown error
    }
    ytmWebView = null;
  }
  ytmWebState = {
    ...ytmWebState,
    open: false,
    visible: false,
    playing: false,
    muted: false,
    canGoBack: false,
    canGoForward: false,
  };
  broadcastYtmWebState();
}

async function clearYouTubeSessionCookies() {
  const targets = [
    'https://music.youtube.com',
    'https://www.youtube.com',
    'https://youtube.com',
    'https://accounts.google.com',
  ];
  const seen = new Set();
  for (const url of targets) {
    try {
      const cookies = await session.defaultSession.cookies.get({ url });
      for (const c of cookies) {
        const domain = (c.domain || '').replace(/^\./, '');
        if (!domain) continue;
        const cookieUrl = `https://${domain}${c.path || '/'}`;
        const key = `${cookieUrl}|${c.name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        await session.defaultSession.cookies.remove(cookieUrl, c.name).catch(() => {});
      }
    } catch {
      // continue clearing other domains
    }
  }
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

  const appIcon = getAppIconPath();

  // Frameless, transparent floating logo + dancing "Pulse" splash window
  splashWindow = new BrowserWindow({
    width: 320,
    height: 250,
    frame: false,
    transparent: true,
    resizable: false,
    movable: false,
    focusable: false,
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

  splashWindow.setIgnoreMouseEvents(true);
  splashWindow.once('ready-to-show', () => {
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.showInactive();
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
    },
  });

  if (process.platform === 'win32') {
    mainWindow.setMenuBarVisibility(false);
  }

  mainWindow.on('closed', () => {
    destroyYtmWebView();
    if (splashWindow && !splashWindow.isDestroyed()) {
      splashWindow.close();
      splashWindow = null;
    }
    mainWindow = null;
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
    fs.mkdirSync(path.dirname(file), { recursive: true });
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
      icon: getAppIconPath(),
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
  if (token) {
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
      // fall through to web session check
    }
  }

  const webSignedIn = await isYtmWebSignedIn();
  ytmWebState.signedIn = webSignedIn;
  if (webSignedIn) {
    const domProfile = await readYtmWebProfileFromDom();
    return {
      signedIn: true,
      mode: 'web',
      name: (domProfile && domProfile.name) || 'YouTube Music',
      handle: 'Signed in via YouTube Music Web',
      avatar: (domProfile && domProfile.avatar) || '',
      clientId: (saved && saved.clientId) || '',
      clientSecret: (saved && saved.clientSecret) || '',
      redirectUri,
    };
  }

  return {
    signedIn: false,
    clientId: (saved && saved.clientId) || '',
    clientSecret: (saved && saved.clientSecret) || '',
    redirectUri,
  };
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
  if (await isYtmWebSignedIn()) {
    await clearYouTubeSessionCookies();
    ytmWebState.signedIn = false;
    if (ytmWebView && !ytmWebView.webContents.isDestroyed()) {
      ytmWebView.webContents.loadURL('https://music.youtube.com/', { userAgent: CHROME_UA });
    }
    broadcastYtmWebState();
  }
  return {
    signedIn: false,
    clientId: (saved && saved.clientId) || '',
    redirectUri: getGoogleRedirectUri(),
  };
});

/* ==================== Embedded YouTube Music Web IPC ==================== */
ipcMain.handle('ytmWeb:show', async (_event, bounds, opts = {}) => {
  const view = ensureYtmWebView();
  if (!view) return { ...ytmWebState };
  const rect = clampViewBounds(bounds);
  if (rect) {
    view.setBounds(rect);
  }
  view.setVisible(true);
  ytmWebState.visible = true;
  if (opts && opts.openSignIn) {
    const currentUrl = view.webContents.getURL() || '';
    if (!currentUrl.includes('accounts.google.com')) {
      view.webContents.loadURL(
        'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F',
        { userAgent: CHROME_UA }
      );
    }
  }
  if (ytmWebState.muted && (!opts || opts.unmute !== false)) {
    view.webContents.setAudioMuted(false);
    ytmWebState.muted = false;
  }
  ytmWebState.signedIn = await isYtmWebSignedIn();
  broadcastYtmWebState();
  return { ...ytmWebState };
});

ipcMain.handle('ytmWeb:setBounds', (_event, bounds) => {
  if (!ytmWebView || ytmWebView.webContents.isDestroyed() || !ytmWebState.visible) {
    return false;
  }
  const rect = clampViewBounds(bounds);
  if (rect) {
    ytmWebView.setBounds(rect);
    return true;
  }
  return false;
});

ipcMain.handle('ytmWeb:hide', () => {
  if (ytmWebView && !ytmWebView.webContents.isDestroyed()) {
    ytmWebView.setVisible(false);
  }
  ytmWebState.visible = false;
  broadcastYtmWebState();
  return { ...ytmWebState };
});

ipcMain.handle('ytmWeb:close', () => {
  destroyYtmWebView();
  return { ...ytmWebState };
});

ipcMain.handle('ytmWeb:setMuted', (_event, muted) => {
  const flag = Boolean(muted);
  if (ytmWebView && !ytmWebView.webContents.isDestroyed()) {
    ytmWebView.webContents.setAudioMuted(flag);
  }
  ytmWebState.muted = flag;
  broadcastYtmWebState();
  return { ...ytmWebState };
});

ipcMain.handle('ytmWeb:pause', async () => {
  if (!ytmWebView || ytmWebView.webContents.isDestroyed()) return false;
  try {
    await ytmWebView.webContents.executeJavaScript(
      `(() => {
        const v = document.querySelector('video');
        if (v && !v.paused) { v.pause(); return true; }
        return false;
      })()`,
      true
    );
    return true;
  } catch {
    return false;
  }
});

ipcMain.handle('ytmWeb:control', async (_event, cmd) => {
  if (!ytmWebView || ytmWebView.webContents.isDestroyed()) return false;
  const safeCmd = String(cmd || '');
  try {
    return await ytmWebView.webContents.executeJavaScript(
      `(() => {
        const cmd = ${JSON.stringify(safeCmd)};
        if (cmd === 'toggle') {
          const btn = document.querySelector('#play-pause-button, button.play-pause-button');
          if (btn) { btn.click(); return true; }
          const v = document.querySelector('video');
          if (v) { if (v.paused) v.play(); else v.pause(); return true; }
        } else if (cmd === 'next') {
          const btn = document.querySelector('.next-button');
          if (btn) { btn.click(); return true; }
        } else if (cmd === 'prev') {
          const btn = document.querySelector('.previous-button');
          if (btn) { btn.click(); return true; }
        }
        return false;
      })()`,
      true
    );
  } catch {
    return false;
  }
});

ipcMain.handle('ytmWeb:nav', (_event, action) => {
  if (!ytmWebView || ytmWebView.webContents.isDestroyed()) return { ...ytmWebState };
  const wc = ytmWebView.webContents;
  if (action === 'back') {
    if (wc.navigationHistory ? wc.navigationHistory.canGoBack() : wc.canGoBack()) {
      if (wc.navigationHistory) wc.navigationHistory.goBack();
      else wc.goBack();
    }
  } else if (action === 'forward') {
    if (wc.navigationHistory ? wc.navigationHistory.canGoForward() : wc.canGoForward()) {
      if (wc.navigationHistory) wc.navigationHistory.goForward();
      else wc.goForward();
    }
  } else if (action === 'reload') {
    wc.reload();
  } else if (action === 'home') {
    wc.loadURL('https://music.youtube.com/', { userAgent: CHROME_UA });
  } else if (action === 'signin') {
    wc.loadURL(
      'https://accounts.google.com/ServiceLogin?service=youtube&continue=https%3A%2F%2Fmusic.youtube.com%2F',
      { userAgent: CHROME_UA }
    );
  }
  updateYtmWebNavState();
  return { ...ytmWebState };
});

ipcMain.handle('ytmWeb:signOut', async () => {
  await clearYouTubeSessionCookies();
  ytmWebState.signedIn = false;
  if (ytmWebView && !ytmWebView.webContents.isDestroyed()) {
    ytmWebView.webContents.loadURL('https://music.youtube.com/', { userAgent: CHROME_UA });
  }
  broadcastYtmWebState();
  const saved = loadGoogleAuth();
  if (!saved || (saved.mode !== 'channel' && !saved.accessToken)) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('auth:updated', {
        signedIn: false,
        clientId: (saved && saved.clientId) || '',
        clientSecret: (saved && saved.clientSecret) || '',
        redirectUri: getGoogleRedirectUri(),
      });
    }
  }
  return { ...ytmWebState };
});

ipcMain.handle('ytmWeb:getState', async () => {
  ytmWebState.signedIn = await isYtmWebSignedIn();
  return { ...ytmWebState };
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
  fs.mkdirSync(dir, { recursive: true });
  await shell.openPath(dir);
  return dir;
});

function buildEQScript(safeConfig) {
  return `(() => {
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
}

async function applyEQToWebContents(wc, safeConfig) {
  if (!wc || wc.isDestroyed()) return { applied: false, reason: 'no-target' };
  try {
    return await wc.executeJavaScript(buildEQScript(safeConfig), true);
  } catch (err) {
    return { applied: false, reason: err.message };
  }
}

ipcMain.handle('eq:apply', async (_event, eqConfig) => {
  if (!mainWindow || mainWindow.isDestroyed()) {
    return { applied: false, reason: 'no-window' };
  }

  const safeConfig = {
    enabled: Boolean(eqConfig && eqConfig.enabled),
    preamp: Number(eqConfig && eqConfig.preamp) || 0,
    gains: Array.isArray(eqConfig && eqConfig.gains)
      ? eqConfig.gains.slice(0, 10).map((g) => Math.max(-12, Math.min(12, Number(g) || 0)))
      : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
  lastEqConfig = safeConfig;

  let webResult = null;
  if (ytmWebView && !ytmWebView.webContents.isDestroyed()) {
    webResult = await applyEQToWebContents(ytmWebView.webContents, safeConfig);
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
    return webResult || { applied: false, reason: 'no-yt-frame' };
  }

  try {
    return await ytFrame.executeJavaScript(buildEQScript(safeConfig), true);
  } catch (err) {
    return webResult || { applied: false, reason: err.message };
  }
});

ipcMain.handle('audio:setVolume', async (_event, volume) => {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const vol = Math.max(0, Math.min(100, Number(volume) || 0));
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
  if (!ytFrame) return false;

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

  try {
    return await ytFrame.executeJavaScript(script, true);
  } catch {
    return false;
  }
});

ipcMain.handle('shell:openExternal', (_event, url) => {
  if (typeof url === 'string' && (url.startsWith('https://') || url.startsWith('http://'))) {
    return shell.openExternal(url);
  }
  return false;
});

if (gotSingleInstanceLock) {
  app.whenReady().then(async () => {
    await createWindow();
    registerMediaShortcuts();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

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
