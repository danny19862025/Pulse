const CHROME_UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36';

function formatMs(ms) {
  if (!ms || !Number.isFinite(ms) || ms < 0) return '0:00';
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sStr}` : `${m}:${sStr}`;
}

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function upgradeScArt(url) {
  if (!url) return '';
  return url.replace(/-large\.(jpg|png)/i, '-t500x500.$1');
}

function parseSoundCloudInput(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '').replace(/^m\./, '');
    if (host !== 'soundcloud.com' && host !== 'on.soundcloud.com') return null;
    const parts = u.pathname.split('/').filter(Boolean);
    if (host === 'on.soundcloud.com' && parts.length >= 1) {
      return { type: 'short', url: trimmed };
    }
    if (parts.length >= 3 && parts[1] === 'sets') {
      return { type: 'playlist', user: parts[0], slug: parts[2], url: `https://soundcloud.com/${parts[0]}/sets/${parts[2]}` };
    }
    if (parts.length >= 2 && !['search', 'discover', 'stream', 'you', 'charts'].includes(parts[0])) {
      return { type: 'track', user: parts[0], slug: parts[1], url: `https://soundcloud.com/${parts[0]}/${parts[1]}` };
    }
  } catch {
    return null;
  }
  return null;
}

async function fetchOEmbed(scUrl) {
  const res = await fetch(
    `https://soundcloud.com/oembed?format=json&url=${encodeURIComponent(scUrl)}`,
    { headers: { 'User-Agent': CHROME_UA } }
  );
  if (!res.ok) return null;
  return res.json();
}

function cleanOEmbedTitle(rawTitle, author) {
  if (!rawTitle) return 'Untitled';
  if (author) {
    const suffix = ` by ${author}`;
    if (rawTitle.toLowerCase().endsWith(suffix.toLowerCase())) {
      return rawTitle.slice(0, -suffix.length).trim();
    }
  }
  return rawTitle.trim();
}

async function importSoundCloudUrl(input) {
  const parsed = typeof input === 'string' ? parseSoundCloudInput(input) : input;
  if (!parsed) {
    throw new Error('Paste a valid SoundCloud track or playlist (sets) URL.');
  }

  let targetUrl = parsed.url;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  let hydration = null;

  try {
    const res = await fetch(targetUrl, {
      headers: { 'User-Agent': CHROME_UA, Accept: 'text/html' },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (res.url) targetUrl = res.url.split('?')[0];
    if (res.ok) {
      const html = await res.text();
      const m = html.match(/window\.__sc_hydration\s*=\s*(\[[\s\S]*?\]);/);
      if (m) {
        hydration = JSON.parse(m[1]);
      }
    }
  } catch (err) {
    console.warn('SoundCloud page fetch warning:', err.message);
  } finally {
    clearTimeout(timeout);
  }

  // Check hydrated playlist or single track
  if (Array.isArray(hydration)) {
    const plEntry = hydration.find((h) => h.hydratable === 'playlist' && h.data);
    if (plEntry && plEntry.data) {
      const pl = plEntry.data;
      const plCover = upgradeScArt(pl.artwork_url || pl.user?.avatar_url || '');
      const rawTracks = Array.isArray(pl.tracks) ? pl.tracks : [];
      const tracks = rawTracks
        .filter((t) => t && t.title)
        .map((t) => ({
          scId: String(t.id || t.permalink_url || t.title),
          scUrl: t.permalink_url || targetUrl,
          videoId: null,
          title: t.title,
          artist: t.user?.username || pl.user?.username || 'SoundCloud',
          album: pl.title || 'SoundCloud Set',
          duration: formatMs(t.duration || 0),
          durationSeconds: Math.round((t.duration || 0) / 1000),
          thumbnail: upgradeScArt(t.artwork_url || plCover),
          source: 'soundcloud',
        }));

      if (tracks.length > 0) {
        return {
          entity: {
            id: String(pl.id || targetUrl),
            type: 'playlist',
            title: pl.title || 'SoundCloud Playlist',
            subtitle: `${pl.user?.username || 'SoundCloud'} · ${tracks.length} tracks`,
            thumbnail: plCover,
            url: pl.permalink_url || targetUrl,
          },
          tracks,
        };
      }
    }

    const soundEntry = hydration.find((h) => h.hydratable === 'sound' && h.data);
    if (soundEntry && soundEntry.data && soundEntry.data.title) {
      const s = soundEntry.data;
      const thumb = upgradeScArt(s.artwork_url || s.user?.avatar_url || '');
      const track = {
        scId: String(s.id || targetUrl),
        scUrl: s.permalink_url || targetUrl,
        videoId: null,
        title: s.title,
        artist: s.user?.username || 'SoundCloud',
        album: s.genre || 'SoundCloud',
        duration: formatMs(s.duration || 0),
        durationSeconds: Math.round((s.duration || 0) / 1000),
        thumbnail: thumb,
        source: 'soundcloud',
      };
      return {
        entity: {
          id: track.scId,
          type: 'track',
          title: track.title,
          subtitle: track.artist,
          thumbnail: thumb,
          url: track.scUrl,
        },
        tracks: [track],
      };
    }
  }

  // Fallback to official SoundCloud oEmbed API
  const oembed = await fetchOEmbed(targetUrl);
  if (oembed) {
    const author = oembed.author_name || 'SoundCloud';
    const title = cleanOEmbedTitle(oembed.title, author);
    const thumb = upgradeScArt(oembed.thumbnail_url || '');
    const track = {
      scId: targetUrl,
      scUrl: targetUrl,
      videoId: null,
      title,
      artist: author,
      album: 'SoundCloud',
      duration: '0:00',
      durationSeconds: 0,
      thumbnail: thumb,
      source: 'soundcloud',
    };
    return {
      entity: {
        id: targetUrl,
        type: targetUrl.includes('/sets/') ? 'playlist' : 'track',
        title,
        subtitle: author,
        thumbnail: thumb,
        url: targetUrl,
      },
      tracks: [track],
    };
  }

  throw new Error('Could not load this SoundCloud link. Make sure the track or playlist is public.');
}

async function searchSoundCloud(query) {
  const q = (query || '').trim();
  if (!q) return [];

  const parsed = parseSoundCloudInput(q);
  if (parsed) {
    const imported = await importSoundCloudUrl(parsed);
    return imported.tracks;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  let html = '';
  try {
    const res = await fetch(
      `https://soundcloud.com/search/sounds?q=${encodeURIComponent(q)}`,
      { headers: { 'User-Agent': CHROME_UA }, signal: controller.signal }
    );
    if (!res.ok) {
      throw new Error(`SoundCloud search failed (${res.status})`);
    }
    html = await res.text();
  } finally {
    clearTimeout(timeout);
  }

  const matches = [...html.matchAll(/<h2><a href="(\/[^"/]+\/[^"/]+)">([^<]+)<\/a><\/h2>/g)];
  const seen = new Set();
  const candidates = [];

  for (const m of matches) {
    const pathPart = m[1];
    if (
      pathPart.startsWith('/search') ||
      pathPart.startsWith('/discover') ||
      pathPart.includes('/sets/')
    ) {
      continue;
    }
    const url = `https://soundcloud.com${pathPart}`;
    if (seen.has(url)) continue;
    seen.add(url);
    const userSlug = pathPart.split('/')[1] || 'SoundCloud';
    candidates.push({
      url,
      title: decodeHtmlEntities(m[2]).trim(),
      userSlug,
    });
    if (candidates.length >= 12) break;
  }

  if (candidates.length === 0) return [];

  // Enrich top results in parallel via official SoundCloud oEmbed API
  const enriched = await Promise.all(
    candidates.map(async (c) => {
      try {
        const oe = await fetchOEmbed(c.url);
        const artist = (oe && oe.author_name) || c.userSlug;
        const title = oe ? cleanOEmbedTitle(oe.title, artist) : c.title;
        return {
          scId: c.url,
          scUrl: c.url,
          videoId: null,
          title,
          artist,
          album: 'SoundCloud',
          duration: '0:00',
          durationSeconds: 0,
          thumbnail: upgradeScArt((oe && oe.thumbnail_url) || ''),
          source: 'soundcloud',
        };
      } catch {
        return {
          scId: c.url,
          scUrl: c.url,
          videoId: null,
          title: c.title,
          artist: c.userSlug,
          album: 'SoundCloud',
          duration: '0:00',
          durationSeconds: 0,
          thumbnail: '',
          source: 'soundcloud',
        };
      }
    })
  );

  return enriched;
}

module.exports = {
  parseSoundCloudInput,
  importSoundCloudUrl,
  searchSoundCloud,
};
