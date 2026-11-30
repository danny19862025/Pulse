const crypto = require('crypto');

const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';
const SPOTIFY_ACCOUNTS_BASE = 'https://accounts.spotify.com';
const CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

const SPOTIFY_SCOPES = [
  'user-read-private',
  'user-read-email',
  'user-library-read',
  'playlist-read-private',
  'playlist-read-collaborative',
].join(' ');

function formatMs(ms) {
  if (!ms || !Number.isFinite(ms) || ms < 0) return '0:00';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sStr}` : `${m}:${sStr}`;
}

/**
 * Parse a Spotify URL or URI into { type, id, url }.
 * Supports track, album, playlist, artist (including /intl-xx/ paths).
 */
function parseSpotifyInput(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();

  const uriMatch = trimmed.match(/^spotify:(track|album|playlist|artist):([a-zA-Z0-9]{22})$/);
  if (uriMatch) {
    const [, type, id] = uriMatch;
    return { type, id, url: `https://open.spotify.com/${type}/${id}` };
  }

  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '');
    if (host !== 'open.spotify.com' && host !== 'play.spotify.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    // Strip optional locale prefix like intl-en, intl-es, embed
    const filtered = parts.filter((p) => !/^intl-[a-z-]+$/i.test(p) && p !== 'embed');
    const [type, id] = filtered;
    if (
      (type === 'track' || type === 'album' || type === 'playlist' || type === 'artist') &&
      id &&
      /^[a-zA-Z0-9]{22}$/.test(id)
    ) {
      return { type, id, url: `https://open.spotify.com/${type}/${id}` };
    }
  } catch {
    return null;
  }
  return null;
}

function pickBestCover(images) {
  if (!Array.isArray(images) || images.length === 0) return '';
  const sorted = [...images].sort((a, b) => (b.width || b.maxWidth || 0) - (a.width || a.maxWidth || 0));
  return sorted[0]?.url || images[0]?.url || '';
}

function extractSpotifyIdFromUri(uri) {
  if (!uri || typeof uri !== 'string') return '';
  const parts = uri.split(':');
  return parts[parts.length - 1] || '';
}

/**
 * Import public Spotify track, album, playlist, or artist metadata without login
 * using Spotify's official public embed & oEmbed endpoints.
 */
async function importSpotifyPublic(input) {
  const parsed = typeof input === 'string' ? parseSpotifyInput(input) : input;
  if (!parsed) {
    throw new Error('Invalid Spotify link. Paste a Spotify track, album, playlist, or artist URL.');
  }

  const embedUrl = `https://open.spotify.com/embed/${parsed.type}/${parsed.id}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);

  let entity = null;
  try {
    const res = await fetch(embedUrl, {
      headers: { 'User-Agent': CHROME_UA, Accept: 'text/html' },
      signal: controller.signal,
    });
    if (res.ok) {
      const html = await res.text();
      const match = html.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
      if (match) {
        const data = JSON.parse(match[1]);
        entity = data?.props?.pageProps?.state?.data?.entity || null;
      }
    }
  } catch (err) {
    console.warn('Spotify embed fetch failed:', err.message);
  } finally {
    clearTimeout(timeout);
  }

  if (entity) {
    const cover = pickBestCover(entity.visualIdentity?.image || entity.coverArt?.sources || []);
    const entityTitle = entity.name || entity.title || 'Spotify Collection';
    const entitySubtitle =
      entity.subtitle ||
      (Array.isArray(entity.artists) ? entity.artists.map((a) => a.name).join(', ') : '') ||
      parsed.type.charAt(0).toUpperCase() + parsed.type.slice(1);

    let tracks = [];
    if (parsed.type === 'track') {
      const artist =
        (Array.isArray(entity.artists) && entity.artists.map((a) => a.name).join(', ')) ||
        entity.subtitle ||
        'Spotify';
      const durationMs = entity.duration || 0;
      tracks = [
        {
          spotifyId: parsed.id,
          spotifyUrl: parsed.url,
          videoId: null,
          title: entityTitle,
          artist,
          album: entity.albumOfTrack?.name || '',
          duration: formatMs(durationMs),
          durationSeconds: Math.round(durationMs / 1000),
          thumbnail: cover,
          source: 'spotify',
        },
      ];
    } else if (Array.isArray(entity.trackList)) {
      tracks = entity.trackList.map((t) => {
        const spId = extractSpotifyIdFromUri(t.uri) || t.uid || '';
        const durationMs = t.duration || 0;
        return {
          spotifyId: spId,
          spotifyUrl: spId ? `https://open.spotify.com/track/${spId}` : parsed.url,
          videoId: null,
          title: t.title || 'Untitled',
          artist: (t.subtitle || 'Spotify').replace(/\u00a0/g, ' '),
          album: parsed.type === 'album' ? entityTitle : '',
          duration: formatMs(durationMs),
          durationSeconds: Math.round(durationMs / 1000),
          thumbnail: cover,
          source: 'spotify',
        };
      });
    }

    if (tracks.length > 0) {
      return {
        entity: {
          id: parsed.id,
          type: parsed.type,
          title: entityTitle,
          subtitle: `${entitySubtitle} · ${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`,
          thumbnail: cover,
          url: parsed.url,
        },
        tracks,
      };
    }
  }

  // Fallback to oEmbed for single tracks if embed state was unavailable
  const oRes = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(parsed.url)}`,
    { headers: { 'User-Agent': CHROME_UA } }
  );
  if (!oRes.ok) {
    throw new Error('Could not load this Spotify link. Make sure it is public or sign in to Spotify.');
  }
  const oData = await oRes.json();
  if (parsed.type === 'track') {
    const title = oData.title || 'Spotify Track';
    return {
      entity: {
        id: parsed.id,
        type: 'track',
        title,
        subtitle: 'Spotify Track',
        thumbnail: oData.thumbnail_url || '',
        url: parsed.url,
      },
      tracks: [
        {
          spotifyId: parsed.id,
          spotifyUrl: parsed.url,
          videoId: null,
          title,
          artist: 'Spotify',
          album: '',
          duration: '0:00',
          durationSeconds: 0,
          thumbnail: oData.thumbnail_url || '',
          source: 'spotify',
        },
      ],
    };
  }

  throw new Error(
    'This Spotify playlist appears private or restricted. Connect your Spotify account to load private playlists.'
  );
}

/* ==================== Official Spotify OAuth 2.0 PKCE ==================== */
function base64UrlEncode(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generatePKCE() {
  const verifier = base64UrlEncode(crypto.randomBytes(64));
  const challenge = base64UrlEncode(crypto.createHash('sha256').update(verifier).digest());
  const state = base64UrlEncode(crypto.randomBytes(16));
  return { verifier, challenge, state };
}

function buildAuthorizeUrl(clientId, redirectUri, challenge, state) {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    scope: SPOTIFY_SCOPES,
    code_challenge_method: 'S256',
    code_challenge: challenge,
    redirect_uri: redirectUri,
    state,
  });
  return `${SPOTIFY_ACCOUNTS_BASE}/authorize?${params.toString()}`;
}

async function exchangeCodeForToken(clientId, redirectUri, code, codeVerifier) {
  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || `Spotify token error (${res.status})`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000 - 60000,
  };
}

async function refreshAccessToken(clientId, refreshToken) {
  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });

  const res = await fetch(`${SPOTIFY_ACCOUNTS_BASE}/api/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });

  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || 'Could not refresh Spotify token');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000 - 60000,
  };
}

async function spotifyApiFetch(endpointPath, accessToken) {
  const url = endpointPath.startsWith('http')
    ? endpointPath
    : `${SPOTIFY_API_BASE}${endpointPath}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Spotify API ${res.status}: ${errText.slice(0, 140)}`);
  }
  return res.json();
}

function mapApiTrack(item, fallbackCover = '', fallbackAlbum = '') {
  if (!item || !item.id) return null;
  const artists = Array.isArray(item.artists)
    ? item.artists.map((a) => a.name).filter(Boolean).join(', ')
    : 'Spotify';
  const cover = pickBestCover(item.album?.images) || fallbackCover;
  const durationMs = item.duration_ms || 0;
  return {
    spotifyId: item.id,
    spotifyUrl: item.external_urls?.spotify || `https://open.spotify.com/track/${item.id}`,
    videoId: null,
    title: item.name || 'Untitled',
    artist: artists || 'Spotify',
    album: item.album?.name || fallbackAlbum,
    duration: formatMs(durationMs),
    durationSeconds: Math.round(durationMs / 1000),
    thumbnail: cover,
    source: 'spotify',
  };
}

async function getSpotifyProfile(accessToken) {
  const me = await spotifyApiFetch('/me', accessToken);
  return {
    id: me.id,
    name: me.display_name || me.id || 'Spotify User',
    email: me.email || '',
    product: me.product || 'free',
    avatar: pickBestCover(me.images),
  };
}

async function getSpotifyUserPlaylists(accessToken) {
  const data = await spotifyApiFetch('/me/playlists?limit=50', accessToken);
  const items = Array.isArray(data.items) ? data.items : [];
  const playlists = items.map((pl) => ({
    id: pl.id,
    type: 'playlist',
    title: pl.name || 'Untitled Playlist',
    subtitle: `${pl.tracks?.total ?? 0} tracks · ${pl.owner?.display_name || 'Spotify'}`,
    thumbnail: pickBestCover(pl.images),
    url: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${pl.id}`,
  }));

  playlists.unshift({
    id: '__liked__',
    type: 'liked',
    title: 'Liked Songs (Spotify)',
    subtitle: 'Your saved Spotify library',
    thumbnail: '',
    url: 'https://open.spotify.com/collection/tracks',
  });

  return playlists;
}

async function getSpotifyLikedTracks(accessToken) {
  const data = await spotifyApiFetch('/me/tracks?limit=50', accessToken);
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((entry) => mapApiTrack(entry.track)).filter(Boolean);
}

async function getSpotifyPlaylistTracks(accessToken, playlistId) {
  if (playlistId === '__liked__') {
    return getSpotifyLikedTracks(accessToken);
  }
  const data = await spotifyApiFetch(
    `/playlists/${encodeURIComponent(playlistId)}/tracks?limit=100`,
    accessToken
  );
  const items = Array.isArray(data.items) ? data.items : [];
  return items.map((entry) => mapApiTrack(entry.track)).filter(Boolean);
}

async function getSpotifyAlbumTracks(accessToken, albumId) {
  const album = await spotifyApiFetch(`/albums/${encodeURIComponent(albumId)}`, accessToken);
  const cover = pickBestCover(album.images);
  const items = Array.isArray(album.tracks?.items) ? album.tracks.items : [];
  return {
    entity: {
      id: album.id,
      type: 'album',
      title: album.name || 'Spotify Album',
      subtitle: `${(album.artists || []).map((a) => a.name).join(', ')} · ${items.length} tracks`,
      thumbnail: cover,
      url: album.external_urls?.spotify || `https://open.spotify.com/album/${album.id}`,
    },
    tracks: items.map((t) => mapApiTrack(t, cover, album.name || '')).filter(Boolean),
  };
}

async function importSpotifyAuthenticated(accessToken, parsed) {
  if (parsed.type === 'track') {
    const t = await spotifyApiFetch(`/tracks/${encodeURIComponent(parsed.id)}`, accessToken);
    const mapped = mapApiTrack(t);
    return {
      entity: {
        id: parsed.id,
        type: 'track',
        title: mapped.title,
        subtitle: mapped.artist,
        thumbnail: mapped.thumbnail,
        url: mapped.spotifyUrl,
      },
      tracks: [mapped],
    };
  }
  if (parsed.type === 'album') {
    return getSpotifyAlbumTracks(accessToken, parsed.id);
  }
  if (parsed.type === 'playlist') {
    const pl = await spotifyApiFetch(`/playlists/${encodeURIComponent(parsed.id)}`, accessToken);
    const cover = pickBestCover(pl.images);
    const items = Array.isArray(pl.tracks?.items) ? pl.tracks.items : [];
    const tracks = items.map((entry) => mapApiTrack(entry.track, cover)).filter(Boolean);
    return {
      entity: {
        id: pl.id,
        type: 'playlist',
        title: pl.name || 'Spotify Playlist',
        subtitle: `${pl.owner?.display_name || 'Spotify'} · ${tracks.length} tracks`,
        thumbnail: cover,
        url: pl.external_urls?.spotify || parsed.url,
      },
      tracks,
    };
  }
  if (parsed.type === 'artist') {
    const [artist, top] = await Promise.all([
      spotifyApiFetch(`/artists/${encodeURIComponent(parsed.id)}`, accessToken),
      spotifyApiFetch(`/artists/${encodeURIComponent(parsed.id)}/top-tracks`, accessToken),
    ]);
    const cover = pickBestCover(artist.images);
    const tracks = (top.tracks || []).map((t) => mapApiTrack(t, cover)).filter(Boolean);
    return {
      entity: {
        id: artist.id,
        type: 'artist',
        title: artist.name || 'Spotify Artist',
        subtitle: `Top Tracks · ${tracks.length} tracks`,
        thumbnail: cover,
        url: artist.external_urls?.spotify || parsed.url,
      },
      tracks,
    };
  }
  return importSpotifyPublic(parsed);
}

async function searchSpotifyCatalog(accessToken, query) {
  const q = (query || '').trim();
  if (!q) return [];
  const params = new URLSearchParams({
    q,
    type: 'track',
    limit: '24',
  });
  const data = await spotifyApiFetch(`/search?${params.toString()}`, accessToken);
  const items = data?.tracks?.items || [];
  return items.map((t) => mapApiTrack(t)).filter(Boolean);
}

module.exports = {
  parseSpotifyInput,
  importSpotifyPublic,
  importSpotifyAuthenticated,
  generatePKCE,
  buildAuthorizeUrl,
  exchangeCodeForToken,
  refreshAccessToken,
  getSpotifyProfile,
  getSpotifyUserPlaylists,
  getSpotifyLikedTracks,
  getSpotifyPlaylistTracks,
  getSpotifyAlbumTracks,
  searchSpotifyCatalog,
};
