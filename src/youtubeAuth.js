const crypto = require('crypto');

const YTM_BASE = 'https://music.youtube.com/youtubei/v1';
const YTM_ORIGIN = 'https://music.youtube.com';
const CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

const YTM_CONTEXT = {
  client: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20250101.01.00',
    hl: 'en',
    gl: 'US',
  },
};

function upgradeThumbnail(url) {
  if (!url) return '';
  if (url.includes('googleusercontent.com') || url.includes('yt3.ggpht.com')) {
    return url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj');
  }
  return url;
}

function getRunsText(runs) {
  if (!Array.isArray(runs)) return '';
  return runs.map((r) => r.text || '').join('').trim();
}

function parseDurationToSeconds(text) {
  if (!text || typeof text !== 'string') return 0;
  const parts = text
    .trim()
    .split(':')
    .map((p) => Number(p));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

/**
 * Build authenticated YouTube Music headers from Electron's session cookies.
 * Returns null if the user is not signed in.
 */
async function getAuthHeaders(electronSession) {
  if (!electronSession) return null;
  try {
    const cookies = await electronSession.cookies.get({ url: YTM_ORIGIN });
    if (!cookies || cookies.length === 0) return null;

    const sapisidCookie =
      cookies.find((c) => c.name === 'SAPISID') ||
      cookies.find((c) => c.name === '__Secure-3PAPISID') ||
      cookies.find((c) => c.name === '__Secure-1PAPISID');

    if (!sapisidCookie || !sapisidCookie.value) return null;

    const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
    const ts = Math.floor(Date.now() / 1000);
    const hash = crypto
      .createHash('sha1')
      .update(`${ts} ${sapisidCookie.value} ${YTM_ORIGIN}`)
      .digest('hex');

    return {
      'Content-Type': 'application/json',
      'User-Agent': CHROME_UA,
      Origin: YTM_ORIGIN,
      Referer: `${YTM_ORIGIN}/`,
      'X-Origin': YTM_ORIGIN,
      'X-Goog-AuthUser': '0',
      Authorization: `SAPISIDHASH ${ts}_${hash}`,
      Cookie: cookieHeader,
    };
  } catch (err) {
    console.warn('Could not read session cookies:', err.message);
    return null;
  }
}

async function ytmPost(endpoint, payload, authHeaders) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(`${YTM_BASE}/${endpoint}?prettyPrint=false`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        context: YTM_CONTEXT,
        ...payload,
      }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`YTM ${endpoint} HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timeout);
  }
}

function findObjectByKey(obj, targetKey) {
  if (!obj || typeof obj !== 'object') return null;
  if (Object.prototype.hasOwnProperty.call(obj, targetKey)) {
    return obj[targetKey];
  }
  if (Array.isArray(obj)) {
    for (const el of obj) {
      const found = findObjectByKey(el, targetKey);
      if (found) return found;
    }
  } else {
    for (const key of Object.keys(obj)) {
      const found = findObjectByKey(obj[key], targetKey);
      if (found) return found;
    }
  }
  return null;
}

async function getAccountInfo(electronSession) {
  const authHeaders = await getAuthHeaders(electronSession);
  if (!authHeaders) {
    return { signedIn: false };
  }

  try {
    const data = await ytmPost('account/account_menu', { deviceTheme: 'DEVICE_THEME_SUPPORTED' }, authHeaders);
    const header = findObjectByKey(data, 'activeAccountHeaderRenderer');
    if (!header) {
      // Cookies exist but may be expired
      return { signedIn: false };
    }

    const name = getRunsText(header.accountName?.runs) || 'YouTube Account';
    const handle =
      getRunsText(header.channelHandle?.runs) ||
      getRunsText(header.email?.runs) ||
      '';
    const thumbs = header.accountPhoto?.thumbnails || [];
    const avatar = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : '';

    return {
      signedIn: true,
      name,
      handle,
      avatar,
    };
  } catch (err) {
    console.warn('Account menu check failed:', err.message);
    return { signedIn: false };
  }
}

function collectTwoRowPlaylists(obj, results = [], seen = new Set()) {
  if (!obj || typeof obj !== 'object') return results;
  if (obj.musicTwoRowItemRenderer) {
    const r = obj.musicTwoRowItemRenderer;
    const browseId = r.navigationEndpoint?.browseEndpoint?.browseId || '';
    if (browseId && (browseId.startsWith('VL') || browseId.startsWith('MPRE') || browseId === 'LM')) {
      const normalizedId = browseId === 'LM' ? 'VLLM' : browseId;
      if (!seen.has(normalizedId)) {
        seen.add(normalizedId);
        const title = getRunsText(r.title?.runs) || 'Untitled Playlist';
        const subtitle = getRunsText(r.subtitle?.runs) || 'Playlist';
        const thumbs = r.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        const rawThumb = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : '';
        results.push({
          browseId: normalizedId,
          title,
          subtitle,
          thumbnail: upgradeThumbnail(rawThumb),
        });
      }
    }
    return results;
  }
  if (Array.isArray(obj)) {
    for (const el of obj) collectTwoRowPlaylists(el, results, seen);
  } else {
    for (const key of Object.keys(obj)) {
      collectTwoRowPlaylists(obj[key], results, seen);
    }
  }
  return results;
}

async function getUserPlaylists(electronSession) {
  const authHeaders = await getAuthHeaders(electronSession);
  if (!authHeaders) {
    throw new Error('Not signed in');
  }

  const data = await ytmPost('browse', { browseId: 'FEmusic_liked_playlists' }, authHeaders);
  const playlists = collectTwoRowPlaylists(data);

  // Always ensure "Liked Music" (VLLM) is easy to access at the top if not already present
  if (!playlists.some((p) => p.browseId === 'VLLM')) {
    playlists.unshift({
      browseId: 'VLLM',
      title: 'Your Likes (YouTube Music)',
      subtitle: 'Auto playlist',
      thumbnail: '',
    });
  }

  return playlists;
}

function parsePlaylistTrack(renderer) {
  if (!renderer) return null;
  let videoId =
    renderer.playlistItemData?.videoId ||
    renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    null;

  const flexColumns = renderer.flexColumns || [];
  const titleRuns = flexColumns[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  if (!videoId) {
    for (const run of titleRuns) {
      const id = run.navigationEndpoint?.watchEndpoint?.videoId;
      if (id) {
        videoId = id;
        break;
      }
    }
  }
  if (!videoId) return null;

  const title = getRunsText(titleRuns) || 'Untitled';
  const col1Runs = flexColumns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const col2Runs = flexColumns[2]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  const artist = getRunsText(col1Runs).split('•')[0].trim() || 'YouTube Music';
  const album = getRunsText(col2Runs) || '';

  const fixedCols = renderer.fixedColumns || [];
  const durText = getRunsText(fixedCols[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs);
  const duration = /^\d{1,2}:\d{2}(:\d{2})?$/.test(durText) ? durText : '0:00';

  const thumbs = renderer.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
  const rawThumb =
    thumbs.length > 0
      ? thumbs[thumbs.length - 1].url
      : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    videoId,
    title,
    artist,
    album,
    duration,
    durationSeconds: parseDurationToSeconds(duration),
    thumbnail: upgradeThumbnail(rawThumb),
    source: 'library',
  };
}

function collectPlaylistTracks(obj, results = [], seen = new Set()) {
  if (!obj || typeof obj !== 'object') return results;
  if (obj.musicResponsiveListItemRenderer) {
    const item = parsePlaylistTrack(obj.musicResponsiveListItemRenderer);
    if (item && !seen.has(item.videoId)) {
      seen.add(item.videoId);
      results.push(item);
    }
    return results;
  }
  if (Array.isArray(obj)) {
    for (const el of obj) collectPlaylistTracks(el, results, seen);
  } else {
    for (const key of Object.keys(obj)) {
      collectPlaylistTracks(obj[key], results, seen);
    }
  }
  return results;
}

async function getPlaylistTracks(electronSession, browseId) {
  const authHeaders = await getAuthHeaders(electronSession);
  if (!authHeaders) {
    throw new Error('Not signed in');
  }
  const normalizedId = browseId.startsWith('VL') ? browseId : `VL${browseId}`;
  const data = await ytmPost('browse', { browseId: normalizedId }, authHeaders);
  return collectPlaylistTracks(data);
}

async function signOut(electronSession) {
  if (!electronSession) return true;
  try {
    const allCookies = await electronSession.cookies.get({});
    const domains = ['google.com', 'youtube.com', 'googleapis.com', 'gstatic.com'];
    for (const cookie of allCookies) {
      const domain = (cookie.domain || '').replace(/^\./, '');
      if (domains.some((d) => domain === d || domain.endsWith(`.${d}`))) {
        const protocol = cookie.secure ? 'https://' : 'http://';
        const url = `${protocol}${domain}${cookie.path || '/'}`;
        try {
          await electronSession.cookies.remove(url, cookie.name);
        } catch {
          // Ignore individual removal failures
        }
      }
    }
    return true;
  } catch (err) {
    console.warn('Error clearing auth cookies:', err.message);
    return false;
  }
}

module.exports = {
  CHROME_UA,
  getAuthHeaders,
  getAccountInfo,
  getUserPlaylists,
  getPlaylistTracks,
  signOut,
};
