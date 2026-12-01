const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');
const {
  searchTracks,
  getRelatedTracks,
  findEmbeddableAlternative,
} = require('./youtubeSearch');
const {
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

function parseArgs(argv) {
  const out = {};
  for (let i = 2; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith('--') && i + 1 < argv.length) {
      out[arg.slice(2)] = argv[++i];
    }
  }
  return out;
}

const cli = parseArgs(process.argv);
const PREFERRED_PORT = Number(cli.port) || 43821;
const API_TOKEN = cli.token || crypto.randomBytes(24).toString('hex');
const DATA_DIR =
  cli['data-dir'] ||
  path.join(
    process.env.APPDATA || process.env.LOCALAPPDATA || process.cwd(),
    'Pulse'
  );

fs.mkdirSync(DATA_DIR, { recursive: true });

let serverOrigin = `http://127.0.0.1:${PREFERRED_PORT}`;
let pendingGoogleAuth = null;
let pendingSpotifyAuth = null;
const spotifyResolveCache = new Map();

function openExternalUrl(url) {
  return new Promise((resolve, reject) => {
    if (process.platform === 'win32') {
      execFile('cmd.exe', ['/c', 'start', '', url], { windowsHide: true }, (err) => {
        if (err) reject(err);
        else resolve();
      });
    } else if (process.platform === 'darwin') {
      execFile('open', [url], (err) => (err ? reject(err) : resolve()));
    } else {
      execFile('xdg-open', [url], (err) => (err ? reject(err) : resolve()));
    }
  });
}

function readJsonFile(file) {
  try {
    if (fs.existsSync(file)) {
      return JSON.parse(fs.readFileSync(file, 'utf-8'));
    }
  } catch {
    // ignore corrupt state
  }
  return null;
}

function writeJsonFile(file, data) {
  try {
    if (data === null) {
      if (fs.existsSync(file)) fs.unlinkSync(file);
      return true;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
    return true;
  } catch {
    return false;
  }
}

const getStateFile = () => path.join(DATA_DIR, 'yt-music-state.json');
const getGoogleAuthFile = () => path.join(DATA_DIR, 'google-auth.json');
const getSpotifyAuthFile = () => path.join(DATA_DIR, 'spotify-auth.json');

const loadPersistedState = () => readJsonFile(getStateFile());
const savePersistedState = (state) => writeJsonFile(getStateFile(), state);
const loadGoogleAuth = () => readJsonFile(getGoogleAuthFile());
const saveGoogleAuth = (data) => writeJsonFile(getGoogleAuthFile(), data);
const loadSpotifyAuth = () => readJsonFile(getSpotifyAuthFile());
const saveSpotifyAuth = (data) => writeJsonFile(getSpotifyAuthFile(), data);

const getGoogleRedirectUri = () => `${serverOrigin}/google-callback`;
const getSpotifyRedirectUri = () => `${serverOrigin}/spotify-callback`;

async function getValidGoogleToken() {
  const saved = loadGoogleAuth();
  if (!saved || !saved.accessToken || !saved.clientId) return null;
  if (saved.expiresAt && Date.now() < saved.expiresAt) return saved.accessToken;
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
  } catch {
    return null;
  }
}

async function getValidSpotifyToken() {
  const saved = loadSpotifyAuth();
  if (!saved || !saved.accessToken || !saved.clientId) return null;
  if (saved.expiresAt && Date.now() < saved.expiresAt) return saved.accessToken;
  if (!saved.refreshToken) return null;
  try {
    const refreshed = await refreshAccessToken(saved.clientId, saved.refreshToken);
    const updated = { ...saved, ...refreshed };
    saveSpotifyAuth(updated);
    return updated.accessToken;
  } catch {
    return null;
  }
}

function startGoogleSignIn({ clientId, clientSecret } = {}) {
  const cleanId = (clientId || '').trim();
  const cleanSecret = (clientSecret || '').trim();
  if (!cleanId) {
    return Promise.reject(new Error('Please enter your Google OAuth Desktop Client ID first.'));
  }
  if (!cleanSecret) {
    return Promise.reject(
      new Error('Please also enter your Google OAuth Client Secret.')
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
        finish(null, result);
        return { ok: true, name: profile.name || profile.handle };
      } catch (err) {
        const msg = (err && err.message) || 'Token exchange failed.';
        finish(err);
        return { ok: false, error: msg };
      }
    };

    openExternalUrl(authUrl).catch((err) => {
      finish(new Error(`Could not open system browser: ${err.message || err}`));
    });
  });
}

function startSpotifySignIn(clientId) {
  const cleanId = (clientId || '').trim();
  if (!cleanId) {
    return Promise.reject(new Error('Please enter your Spotify Client ID first.'));
  }
  return new Promise((resolve, reject) => {
    const redirectUri = getSpotifyRedirectUri();
    const { verifier, challenge, state } = generatePKCE();
    const authUrl = buildAuthorizeUrl(cleanId, redirectUri, challenge, state);

    let settled = false;
    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        pendingSpotifyAuth = null;
        resolve({ connected: false, cancelled: true });
      }
    }, 300000);

    const finish = (err, val) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      pendingSpotifyAuth = null;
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
        finish(null, { connected: true, clientId: cleanId, redirectUri, user });
      } catch (err) {
        finish(err);
      }
    };

    openExternalUrl(authUrl).catch((err) => {
      finish(new Error(`Could not open system browser: ${err.message || err}`));
    });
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
    return { ...track, ...spotifyResolveCache.get(cacheKey) };
  }

  const query = `${track.title} ${track.artist}`.trim();
  let candidates = await searchTracks(query, 'songs');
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

const handlers = {
  'yt:search': async ([query, mode]) => {
    const spParsed = parseSpotifyInput(query);
    if (spParsed) {
      const token = await getValidSpotifyToken();
      const imported = token
        ? await importSpotifyAuthenticated(token, spParsed).catch(() => importSpotifyPublic(spParsed))
        : await importSpotifyPublic(spParsed);
      return imported.tracks;
    }
    const appleParsed = parseAppleMusicInput(query);
    if (appleParsed) return (await importAppleMusicUrl(appleParsed)).tracks;
    const scParsed = parseSoundCloudInput(query);
    if (scParsed) return (await importSoundCloudUrl(scParsed)).tracks;
    if (parseYoutubePlaylistId(query)) return (await importPublicYoutubePlaylist(query)).tracks;
    return searchTracks(query, mode);
  },
  'yt:related': async ([videoId, fallbackQuery]) => getRelatedTracks(videoId, fallbackQuery),
  'yt:alternative': async ([title, artist, excludeIds]) =>
    findEmbeddableAlternative(title, artist, excludeIds),
  'yt:playlists': async () => {
    const saved = loadGoogleAuth();
    if (saved && saved.mode === 'channel' && saved.profile?.channelPath) {
      const { playlists } = await fetchPublicYoutubeChannel(saved.profile.channelPath);
      return playlists;
    }
    const token = await getValidGoogleToken();
    if (!token) throw new Error('Not signed in to Google');
    return getGoogleYouTubePlaylists(token);
  },
  'yt:playlistTracks': async ([playlistId]) => {
    const saved = loadGoogleAuth();
    if (saved && saved.mode === 'channel') {
      return (await importPublicYoutubePlaylist(playlistId)).tracks;
    }
    const token = await getValidGoogleToken();
    if (!token) throw new Error('Not signed in to Google');
    return getGoogleYouTubePlaylistTracks(token, playlistId);
  },
  'yt:importPlaylist': async ([input]) => importPublicYoutubePlaylist(input),
  'auth:status': async () => {
    const saved = loadGoogleAuth();
    const redirectUri = getGoogleRedirectUri();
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
        // fall through
      }
    }
    return {
      signedIn: false,
      clientId: (saved && saved.clientId) || '',
      clientSecret: (saved && saved.clientSecret) || '',
      redirectUri,
    };
  },
  'auth:connectChannel': async ([handleOrUrl]) => {
    const { profile, playlists } = await fetchPublicYoutubeChannel(handleOrUrl);
    const existing = loadGoogleAuth() || {};
    saveGoogleAuth({
      clientId: existing.clientId || '',
      clientSecret: existing.clientSecret || '',
      mode: 'channel',
      profile,
    });
    return { ...profile, redirectUri: getGoogleRedirectUri(), playlists };
  },
  'auth:signIn': async ([creds]) => startGoogleSignIn(creds),
  'auth:signOut': async () => {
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
  },
  'spotify:status': async () => {
    const saved = loadSpotifyAuth();
    const redirectUri = getSpotifyRedirectUri();
    const token = await getValidSpotifyToken();
    if (!token) {
      return { connected: false, clientId: (saved && saved.clientId) || '', redirectUri };
    }
    try {
      const user = (saved && saved.user) || (await getSpotifyProfile(token));
      return { connected: true, clientId: saved.clientId, redirectUri, user };
    } catch {
      return { connected: false, clientId: (saved && saved.clientId) || '', redirectUri };
    }
  },
  'spotify:connect': async ([clientId]) => startSpotifySignIn(clientId),
  'spotify:disconnect': async () => {
    const saved = loadSpotifyAuth();
    if (saved && saved.clientId) saveSpotifyAuth({ clientId: saved.clientId });
    else saveSpotifyAuth(null);
    return {
      connected: false,
      clientId: (saved && saved.clientId) || '',
      redirectUri: getSpotifyRedirectUri(),
    };
  },
  'spotify:import': async ([input]) => {
    const parsed = parseSpotifyInput(input);
    if (!parsed) throw new Error('Paste a valid Spotify track, album, playlist, or artist URL.');
    const token = await getValidSpotifyToken();
    if (token) {
      try {
        return await importSpotifyAuthenticated(token, parsed);
      } catch {
        // fallback to public
      }
    }
    return importSpotifyPublic(parsed);
  },
  'spotify:playlists': async () => {
    const token = await getValidSpotifyToken();
    if (!token) throw new Error('Spotify account not connected');
    return getSpotifyUserPlaylists(token);
  },
  'spotify:playlistTracks': async ([playlistId]) => {
    const token = await getValidSpotifyToken();
    if (!token) throw new Error('Spotify account not connected');
    return getSpotifyPlaylistTracks(token, playlistId);
  },
  'spotify:search': async ([query]) => {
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
  },
  'spotify:resolveTrack': async ([track]) => resolveExternalTrackToYT(track),
  'track:resolve': async ([track]) => resolveExternalTrackToYT(track),
  'apple:search': async ([query]) => searchAppleMusic(query),
  'apple:charts': async () => getAppleMusicCharts(),
  'apple:import': async ([input]) => importAppleMusicUrl(input),
  'sc:search': async ([query]) => searchSoundCloud(query),
  'sc:import': async ([input]) => importSoundCloudUrl(input),
  'store:load': async () => loadPersistedState(),
  'store:save': async ([state]) => savePersistedState(state),
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf-8');
      if (!raw) return resolve([]);
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendCorsHeaders(req, res) {
  const origin = req.headers.origin || '*';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Pulse-Token');
}

const server = http.createServer(async (req, res) => {
  sendCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  const fullUrl = new URL(req.url || '/', 'http://127.0.0.1');
  const urlPath = fullUrl.pathname;

  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    return;
  }

  if (urlPath === '/google-callback') {
    const code = fullUrl.searchParams.get('code');
    const state = fullUrl.searchParams.get('state');
    const error = fullUrl.searchParams.get('error');
    const sendPage = (statusCode, heading, detail, isError = false) => {
      const color = isError ? '#ff6b86' : '#4ade80';
      res.writeHead(statusCode, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<!doctype html><html><body style="background:#0b0b0f;color:#f4f4f7;font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0;padding:24px"><div style="text-align:center;max-width:460px"><h2 style="color:${color};margin-bottom:10px">${heading}</h2><p style="color:#a1a1b2;line-height:1.5">${detail}</p></div></body></html>`
      );
    };
    if (!pendingGoogleAuth) {
      sendPage(400, 'Sign-in session expired', 'Please return to Pulse and try again.', true);
      return;
    }
    const handler = pendingGoogleAuth;
    pendingGoogleAuth = null;
    try {
      const outcome = await handler({ code, state, error });
      if (outcome && outcome.ok) {
        sendPage(
          200,
          `Signed in to Pulse as ${String(outcome.name || 'Google Account').replace(/</g, '&lt;')}!`,
          'You can close this browser tab and return to Pulse.'
        );
      } else {
        sendPage(
          400,
          'Could not complete Google sign-in',
          String((outcome && outcome.error) || 'Please return to Pulse and try again.').replace(/</g, '&lt;'),
          true
        );
      }
    } catch (err) {
      sendPage(500, 'Could not complete Google sign-in', String(err.message || err).replace(/</g, '&lt;'), true);
    }
    return;
  }

  if (urlPath === '/spotify-callback') {
    const code = fullUrl.searchParams.get('code');
    const state = fullUrl.searchParams.get('state');
    const error = fullUrl.searchParams.get('error');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(
      `<!doctype html><html><body style="background:#0b0b0f;color:#f4f4f7;font-family:Segoe UI,sans-serif;display:grid;place-items:center;height:100vh;margin:0"><div style="text-align:center"><h2>${
        error ? 'Spotify sign-in cancelled' : 'Connected to Pulse!'
      }</h2><p style="color:#a1a1b2">You can close this window and return to Pulse.</p></div></body></html>`
    );
    if (pendingSpotifyAuth) {
      const handler = pendingSpotifyAuth;
      pendingSpotifyAuth = null;
      handler({ code, state, error });
    }
    return;
  }

  if (urlPath.startsWith('/api/') && req.method === 'POST') {
    if (req.headers['x-pulse-token'] !== API_TOKEN) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Forbidden' }));
      return;
    }
    const action = decodeURIComponent(urlPath.slice('/api/'.length));
    const fn = handlers[action];
    if (!fn) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: `Unknown action: ${action}` }));
      return;
    }
    try {
      const body = await readBody(req);
      const args = Array.isArray(body) ? body : [body];
      const result = await fn(args);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, result }));
    } catch (err) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: (err && err.message) || String(err) }));
    }
    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

const onListening = () => {
  const addr = server.address();
  serverOrigin = `http://127.0.0.1:${addr.port}`;
  process.stdout.write(`PULSE_BACKEND_READY ${serverOrigin}\n`);
};

server.once('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    server.listen(0, '127.0.0.1', onListening);
  } else {
    process.stderr.write(`Backend failed to start: ${err.message}\n`);
    process.exit(1);
  }
});

server.listen(PREFERRED_PORT, '127.0.0.1', onListening);

process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
