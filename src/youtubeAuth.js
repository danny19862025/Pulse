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
  try {
    const info = await googleApiFetch(GOOGLE_USERINFO_URL, accessToken);
    if (info && (info.name || info.email)) {
      return {
        signedIn: true,
        name: info.name || info.email || 'Google Account',
        handle: info.email || '',
        avatar: info.picture || '',
      };
    }
  } catch (err) {
    console.warn('Google userinfo fallback to YouTube channel:', err.message);
  }

  // Fallback to YouTube Data API channels?mine=true
  try {
    const ch = await googleApiFetch(`${YT_API_BASE}/channels?part=snippet&mine=true`, accessToken);
    const snippet = ch?.items?.[0]?.snippet;
    if (snippet) {
      return {
        signedIn: true,
        name: snippet.title || 'YouTube Account',
        handle: snippet.customUrl || '',
        avatar: pickYtThumb(snippet.thumbnails),
      };
    }
  } catch (err) {
    console.warn('YouTube channel profile fallback failed:', err.message);
  }

  return {
    signedIn: true,
    name: 'Google Account',
    handle: 'Signed in',
    avatar: '',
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

function parseYoutubeChannelHandle(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^@[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').replace(/^music\./, '');
    if (host === 'youtube.com') {
      const first = u.pathname.split('/').filter(Boolean)[0];
      if (first && first.startsWith('@')) return first;
      if (first === 'channel') {
        const cid = u.pathname.split('/').filter(Boolean)[1];
        if (cid) return `channel/${cid}`;
      }
    }
  } catch {
    // Allow plain username without @ if alphanumeric
    if (/^[a-zA-Z0-9._-]{2,60}$/.test(trimmed)) {
      return `@${trimmed}`;
    }
  }
  return null;
}

function extractYtInitialData(html) {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = '];
  for (const marker of markers) {
    const idx = html.indexOf(marker);
    if (idx === -1) continue;
    const start = idx + marker.length;
    const end = html.indexOf(';</script>', start);
    if (end !== -1) {
      try {
        return JSON.parse(html.slice(start, end));
      } catch {
        // try next
      }
    }
  }
  return null;
}

function collectChannelPlaylists(obj, results = [], seen = new Set()) {
  if (!obj || typeof obj !== 'object') return results;
  // Handle both gridPlaylistRenderer and lockupViewModel
  if (obj.gridPlaylistRenderer) {
    const p = obj.gridPlaylistRenderer;
    const id = p.playlistId;
    if (id && !seen.has(id)) {
      seen.add(id);
      const title =
        p.title?.simpleText ||
        (Array.isArray(p.title?.runs) ? p.title.runs.map((r) => r.text).join('') : '') ||
        'Untitled Playlist';
      const count =
        p.videoCountShortText?.simpleText ||
        (Array.isArray(p.videoCountText?.runs)
          ? p.videoCountText.runs.map((r) => r.text).join('')
          : '') ||
        'Playlist';
      const thumbs = p.thumbnail?.thumbnails || [];
      const thumb = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : '';
      results.push({
        browseId: id,
        title,
        subtitle: count,
        thumbnail: thumb,
        isPublicList: true,
      });
    }
    return results;
  }
  if (obj.lockupViewModel && obj.lockupViewModel.contentType === 'LOCKUP_CONTENT_TYPE_PLAYLIST') {
    const m = obj.lockupViewModel;
    const id = m.contentId;
    if (id && !seen.has(id)) {
      seen.add(id);
      const title = m.metadata?.lockupMetadataViewModel?.title?.content || 'Untitled Playlist';
      const thumbs =
        m.contentImage?.collectionThumbnailViewModel?.primaryThumbnail?.thumbnailViewModel?.image
          ?.sources || [];
      const thumb = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : '';
      results.push({
        browseId: id,
        title,
        subtitle: 'Public Playlist',
        thumbnail: thumb,
        isPublicList: true,
      });
    }
    return results;
  }
  if (Array.isArray(obj)) {
    for (const el of obj) collectChannelPlaylists(el, results, seen);
  } else {
    for (const k of Object.keys(obj)) collectChannelPlaylists(obj[k], results, seen);
  }
  return results;
}

async function fetchPublicYoutubeChannel(handleOrUrl) {
  const pathSeg = parseYoutubeChannelHandle(handleOrUrl);
  if (!pathSeg) {
    throw new Error('Enter a valid YouTube @handle (e.g. @yourname) or channel URL.');
  }
  const url = `https://www.youtube.com/${pathSeg}/playlists`;
  const res = await fetch(url, {
    headers: {
      'User-Agent': CHROME_UA,
      'Accept-Language': 'en-US,en;q=0.9',
    },
  });
  if (!res.ok) {
    throw new Error(`Could not find YouTube channel "${pathSeg}" (HTTP ${res.status}).`);
  }
  const html = await res.text();
  const data = extractYtInitialData(html);
  if (!data) {
    throw new Error('Could not read channel data from YouTube.');
  }

  const meta = data.metadata?.channelMetadataRenderer || {};
  const header = data.header?.pageHeaderRenderer || data.header?.c4TabbedHeaderRenderer || {};
  const name = meta.title || header.pageTitle || header.title || pathSeg;
  const avatarThumbs = meta.avatar?.thumbnails || [];
  const avatar = avatarThumbs.length > 0 ? avatarThumbs[avatarThumbs.length - 1].url : '';
  const playlists = collectChannelPlaylists(data);

  return {
    profile: {
      signedIn: true,
      mode: 'channel',
      name,
      handle: pathSeg.startsWith('@') ? pathSeg : meta.vanityChannelUrl || pathSeg,
      avatar,
      channelPath: pathSeg,
    },
    playlists,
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
  parseYoutubeChannelHandle,
  fetchPublicYoutubeChannel,
};
