const yts = require('yt-search');

const YTM_BASE = 'https://music.youtube.com/youtubei/v1';
const YTM_CONTEXT = {
  client: {
    clientName: 'WEB_REMIX',
    clientVersion: '1.20250101.01.00',
    hl: 'en',
    gl: 'US',
  },
};

const YTM_HEADERS = {
  'Content-Type': 'application/json',
  'User-Agent':
    'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36',
  Origin: 'https://music.youtube.com',
  Referer: 'https://music.youtube.com/',
};

function upgradeThumbnail(url) {
  if (!url) return '';
  if (url.includes('googleusercontent.com') || url.includes('yt3.ggpht.com')) {
    return url.replace(/=w\d+-h\d+[^&]*/, '=w544-h544-l90-rj');
  }
  return url;
}

function extractVideoId(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) {
    return trimmed;
  }
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '').replace(/^music\./, '');
    if (host === 'youtu.be') {
      const id = u.pathname.slice(1).split('/')[0];
      if (/^[a-zA-Z0-9_-]{11}$/.test(id)) return id;
    }
    if (host === 'youtube.com') {
      const v = u.searchParams.get('v');
      if (v && /^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = u.pathname.split('/').filter(Boolean);
      if ((parts[0] === 'embed' || parts[0] === 'shorts' || parts[0] === 'live') && parts[1]) {
        if (/^[a-zA-Z0-9_-]{11}$/.test(parts[1])) return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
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

function formatDuration(seconds) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = String(s).padStart(2, '0');
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${sStr}`;
  }
  return `${m}:${sStr}`;
}

function getRunsText(runs) {
  if (!Array.isArray(runs)) return '';
  return runs.map((r) => r.text || '').join('').trim();
}

function parseResponsiveItem(renderer) {
  if (!renderer) return null;

  let videoId =
    renderer.playlistItemData?.videoId ||
    renderer.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer
      ?.playNavigationEndpoint?.watchEndpoint?.videoId ||
    null;

  const flexColumns = renderer.flexColumns || [];
  const titleCol = flexColumns[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  if (!videoId) {
    for (const run of titleCol) {
      const id = run.navigationEndpoint?.watchEndpoint?.videoId;
      if (id) {
        videoId = id;
        break;
      }
    }
  }
  if (!videoId) return null;

  const title = getRunsText(titleCol) || 'Untitled';
  const subtitleRuns = flexColumns[1]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];

  const subtitleParts = [];
  let current = '';
  for (const r of subtitleRuns) {
    const t = (r.text || '').trim();
    if (t === '•' || t === '·' || t === '• ') {
      if (current.trim()) subtitleParts.push(current.trim());
      current = '';
    } else {
      current += r.text || '';
    }
  }
  if (current.trim()) subtitleParts.push(current.trim());

  let duration = '';
  const cleanedParts = [];
  for (const part of subtitleParts) {
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(part)) {
      duration = part;
    } else if (!/^(Song|Video|Single|EP|Album|Podcast|Episode|\d+(\.\d+)?[KMB]?\s+(plays|views))$/i.test(part)) {
      cleanedParts.push(part);
    }
  }

  const fixedCols = renderer.fixedColumns || [];
  if (!duration && fixedCols.length > 0) {
    const durText = getRunsText(fixedCols[0]?.musicResponsiveListItemFixedColumnRenderer?.text?.runs);
    if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(durText)) {
      duration = durText;
    }
  }

  const artist = cleanedParts[0] || 'YouTube Music';
  const album = cleanedParts[1] || '';

  const thumbs =
    renderer.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
  const rawThumb = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;

  return {
    videoId,
    title,
    artist,
    album,
    duration: duration || '0:00',
    durationSeconds: parseDurationToSeconds(duration),
    thumbnail: upgradeThumbnail(rawThumb),
    source: 'ytmusic',
  };
}

function collectResponsiveItems(obj, results = []) {
  if (!obj || typeof obj !== 'object') return results;
  if (obj.musicResponsiveListItemRenderer) {
    const item = parseResponsiveItem(obj.musicResponsiveListItemRenderer);
    if (item) results.push(item);
    return results;
  }
  if (Array.isArray(obj)) {
    for (const el of obj) collectResponsiveItems(el, results);
  } else {
    for (const key of Object.keys(obj)) {
      collectResponsiveItems(obj[key], results);
    }
  }
  return results;
}

async function searchYTMusic(query, mode = 'songs', authHeaders = null) {
  const body = {
    context: YTM_CONTEXT,
    query,
  };
  // Filter to Songs on YouTube Music for clean audio tracks & square album art
  if (mode === 'songs') {
    body.params = 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D';
  } else if (mode === 'videos') {
    body.params = 'EgWKAQIQAWoKEAkQBRAKEAMQBA%3D%3D';
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(`${YTM_BASE}/search?prettyPrint=false`, {
      method: 'POST',
      headers: authHeaders || YTM_HEADERS,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`YTM search HTTP ${res.status}`);
    }
    const data = await res.json();
    const items = collectResponsiveItems(data);
    // Deduplicate by videoId
    const seen = new Set();
    return items.filter((item) => {
      if (seen.has(item.videoId)) return false;
      seen.add(item.videoId);
      return true;
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function searchYouTubeFallback(query) {
  const res = await yts(query);
  const videos = (res && res.videos) || [];
  return videos.slice(0, 20).map((v) => ({
    videoId: v.videoId,
    title: v.title || 'Untitled',
    artist: (v.author && v.author.name) || 'YouTube',
    album: '',
    duration: v.timestamp || formatDuration(v.seconds),
    durationSeconds: v.seconds || 0,
    thumbnail: v.thumbnail || v.image || `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    source: 'youtube',
  }));
}

async function lookupByVideoId(videoId) {
  try {
    const v = await yts({ videoId });
    if (v && v.videoId) {
      return {
        videoId: v.videoId,
        title: v.title || `YouTube Track (${videoId})`,
        artist: (v.author && v.author.name) || 'YouTube',
        album: '',
        duration: v.timestamp || formatDuration(v.seconds),
        durationSeconds: v.seconds || 0,
        thumbnail: v.thumbnail || v.image || `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
        source: 'direct',
      };
    }
  } catch {
    // fallback minimal track
  }
  return {
    videoId,
    title: `YouTube Track (${videoId})`,
    artist: 'YouTube',
    album: '',
    duration: '0:00',
    durationSeconds: 0,
    thumbnail: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    source: 'direct',
  };
}

async function searchTracks(query, mode = 'songs', authHeaders = null) {
  const trimmed = (query || '').trim();
  if (!trimmed) return [];

  // Direct URL or 11-char video ID support
  const directId = extractVideoId(trimmed);
  if (directId) {
    const track = await lookupByVideoId(directId);
    return [track];
  }

  try {
    const ytmResults = await searchYTMusic(trimmed, mode, authHeaders);
    if (ytmResults.length > 0) {
      return ytmResults.slice(0, 24);
    }
  } catch (err) {
    console.warn('YTMusic search failed, falling back to yt-search:', err.message);
  }

  try {
    return await searchYouTubeFallback(trimmed);
  } catch (err) {
    console.error('Fallback search failed:', err.message);
    throw new Error('Could not search YouTube. Check your internet connection.');
  }
}

async function getRelatedTracks(videoId, fallbackQuery = '', authHeaders = null) {
  if (videoId) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${YTM_BASE}/next?prettyPrint=false`, {
        method: 'POST',
        headers: authHeaders || YTM_HEADERS,
        body: JSON.stringify({
          context: YTM_CONTEXT,
          videoId,
          playlistId: `RDAMVM${videoId}`,
          isAudioOnly: true,
        }),
        signal: controller.signal,
      });
      if (res.ok) {
        const data = await res.json();
        const tracks = [];
        const seen = new Set([videoId]);

        function walkPanel(obj) {
          if (!obj || typeof obj !== 'object') return;
          if (obj.playlistPanelVideoRenderer) {
            const p = obj.playlistPanelVideoRenderer;
            const id = p.videoId;
            if (id && !seen.has(id)) {
              seen.add(id);
              const title = getRunsText(p.title?.runs) || 'Untitled';
              const byline = getRunsText(p.shortBylineText?.runs || p.longBylineText?.runs) || 'YouTube Music';
              const dur = getRunsText(p.lengthText?.runs) || '0:00';
              const thumbs = p.thumbnail?.thumbnails || [];
              const rawThumb = thumbs.length > 0 ? thumbs[thumbs.length - 1].url : `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
              tracks.push({
                videoId: id,
                title,
                artist: byline.split('•')[0].trim(),
                album: '',
                duration: dur,
                durationSeconds: parseDurationToSeconds(dur),
                thumbnail: upgradeThumbnail(rawThumb),
                source: 'radio',
              });
            }
            return;
          }
          if (Array.isArray(obj)) {
            for (const el of obj) walkPanel(el);
          } else {
            for (const k of Object.keys(obj)) walkPanel(obj[k]);
          }
        }

        walkPanel(data);
        if (tracks.length > 0) {
          return tracks.slice(0, 15);
        }
      }
    } catch (err) {
      console.warn('YTM radio fetch failed:', err.message);
    } finally {
      clearTimeout(timeout);
    }
  }

  if (fallbackQuery) {
    try {
      const results = await searchTracks(fallbackQuery, 'songs');
      return results.filter((t) => t.videoId !== videoId).slice(0, 12);
    } catch {
      return [];
    }
  }
  return [];
}

async function findEmbeddableAlternative(title, artist, excludeIds = []) {
  const excluded = new Set(excludeIds);
  const query = `${title} ${artist} audio`.trim();
  try {
    const results = await searchYouTubeFallback(query);
    return results.find((r) => !excluded.has(r.videoId)) || null;
  } catch {
    return null;
  }
}

module.exports = {
  searchTracks,
  getRelatedTracks,
  findEmbeddableAlternative,
  extractVideoId,
};
