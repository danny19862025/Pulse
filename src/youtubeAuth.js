const crypto = require('crypto');
const yts = require('yt-search');

const CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v3/userinfo';
const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

const GOOGLE_SCOPES = [
  'openid',
  'profile',
  'email',
  'https://www.googleapis.com/auth/youtube.readonly',
].join(' ');

function base64UrlEncode(buf) {
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function generateGooglePKCE() {
  const verifier = base64UrlEncode(crypto.randomBytes(64));
  const challenge = base64UrlEncode(crypto.createHash('sha256').update(verifier).digest());
  const state = base64UrlEncode(crypto.randomBytes(16));
  return { verifier, challenge, state };
}

function buildGoogleAuthorizeUrl(clientId, redirectUri, challenge, state) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: GOOGLE_SCOPES,
    code_challenge: challenge,
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
    state,
  });
  return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

async function exchangeGoogleCode(clientId, clientSecret, redirectUri, code, codeVerifier) {
  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    code_verifier: codeVerifier,
  });
  if (clientSecret && clientSecret.trim()) {
    body.set('client_secret', clientSecret.trim());
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || `Google OAuth error (${res.status})`);
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000 - 60000,
  };
}

async function refreshGoogleToken(clientId, clientSecret, refreshToken) {
  const body = new URLSearchParams({
    client_id: clientId,
    grant_type: 'refresh_token',
    refresh_token: refreshToken,
  });
  if (clientSecret && clientSecret.trim()) {
    body.set('client_secret', clientSecret.trim());
  }

  const res = await fetch(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error_description || data.error || 'Could not refresh Google token');
  }
  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token || refreshToken,
    expiresAt: Date.now() + (data.expires_in || 3600) * 1000 - 60000,
  };
}

async function googleApiFetch(url, accessToken) {
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      data?.error?.message ||
      data?.error_description ||
      `Google API error (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

async function getGoogleProfile(accessToken) {
  const info = await googleApiFetch(GOOGLE_USERINFO_URL, accessToken);
  return {
    signedIn: true,
    name: info.name || info.email || 'Google Account',
    handle: info.email || '',
    avatar: info.picture || '',
  };
}

function formatSeconds(seconds) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sStr}` : `${m}:${sStr}`;
}

function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!m) return 0;
  return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
}

function pickYtThumb(thumbs, videoId = '') {
  if (thumbs) {
    return (
      thumbs.maxres?.url ||
      thumbs.standard?.url ||
      thumbs.high?.url ||
      thumbs.medium?.url ||
      thumbs.default?.url ||
      ''
    );
  }
  return videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : '';
}

async function getGoogleYouTubePlaylists(accessToken) {
  const url = `${YT_API_BASE}/playlists?part=snippet,contentDetails&mine=true&maxResults=50`;
  const data = await googleApiFetch(url, accessToken);
  const items = Array.isArray(data.items) ? data.items : [];

  const playlists = items.map((pl) => ({
    browseId: pl.id,
    title: pl.snippet?.title || 'Untitled Playlist',
    subtitle: `${pl.contentDetails?.itemCount ?? 0} tracks`,
    thumbnail: pickYtThumb(pl.snippet?.thumbnails),
  }));

  playlists.unshift({
    browseId: '__liked__',
    title: 'Liked Music & Videos (YouTube)',
    subtitle: 'Your YouTube liked items',
    thumbnail: '',
  });

  return playlists;
}

async function getGoogleYouTubePlaylistTracks(accessToken, playlistId) {
  if (playlistId === '__liked__') {
    const url = `${YT_API_BASE}/videos?part=snippet,contentDetails&myRating=like&maxResults=50`;
    const data = await googleApiFetch(url, accessToken);
    const items = Array.isArray(data.items) ? data.items : [];
    return items.map((v) => {
      const secs = parseIsoDuration(v.contentDetails?.duration);
      return {
        videoId: v.id,
        title: v.snippet?.title || 'Untitled',
        artist: (v.snippet?.channelTitle || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
        album: '',
        duration: formatSeconds(secs),
        durationSeconds: secs,
        thumbnail: pickYtThumb(v.snippet?.thumbnails, v.id),
        source: 'library',
      };
    });
  }

  const url = `${YT_API_BASE}/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(
    playlistId
  )}&maxResults=50`;
  const data = await googleApiFetch(url, accessToken);
  const items = Array.isArray(data.items) ? data.items : [];

  return items
    .map((item) => {
      const videoId = item.contentDetails?.videoId || item.snippet?.resourceId?.videoId;
      if (!videoId) return null;
      const title = item.snippet?.title || 'Untitled';
      if (title === 'Deleted video' || title === 'Private video') return null;
      return {
        videoId,
        title,
        artist: (
          item.snippet?.videoOwnerChannelTitle ||
          item.snippet?.channelTitle ||
          'YouTube'
        ).replace(/\s*-\s*Topic$/i, ''),
        album: '',
        duration: '0:00',
        durationSeconds: 0,
        thumbnail: pickYtThumb(item.snippet?.thumbnails, videoId),
        source: 'library',
      };
    })
    .filter(Boolean);
}

/* ==================== Public YouTube / YTMusic Playlist Importer (Guest Mode) ==================== */
function parseYoutubePlaylistId(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^(PL|OLAK5uy_|RDCLAK5uy_|UU|FL)[a-zA-Z0-9_-]{10,}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').replace(/^music\./, '');
    if (host === 'youtube.com' || host === 'youtu.be') {
      const list = u.searchParams.get('list');
      if (list && list.length >= 10) return list;
    }
  } catch {
    return null;
  }
  return null;
}

async function importPublicYoutubePlaylist(input) {
  const listId = parseYoutubePlaylistId(input);
  if (!listId) {
    throw new Error('Paste a valid YouTube or YouTube Music playlist URL (containing ?list=...).');
  }
  const list = await yts({ listId });
  if (!list || !Array.isArray(list.videos) || list.videos.length === 0) {
    throw new Error('Could not load tracks from this playlist. Make sure it is Public or Unlisted.');
  }
  const tracks = list.videos.map((v) => ({
    videoId: v.videoId,
    title: v.title || 'Untitled',
    artist: ((v.author && v.author.name) || 'YouTube').replace(/\s*-\s*Topic$/i, ''),
    album: list.title || '',
    duration: v.duration?.timestamp || formatSeconds(v.duration?.seconds || 0),
    durationSeconds: v.duration?.seconds || 0,
    thumbnail: v.thumbnail || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    source: 'ytmusic',
  }));
  return {
    entity: {
      id: listId,
      title: list.title || 'YouTube Playlist',
      subtitle: `${(list.author && list.author.name) || 'YouTube'} · ${tracks.length} tracks`,
      thumbnail: list.thumbnail || tracks[0].thumbnail || '',
      url: `https://music.youtube.com/playlist?list=${listId}`,
    },
    tracks,
  };
}

module.exports = {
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
};
