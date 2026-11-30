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

function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/i);
  if (!m) return 0;
  return (Number(m[1]) || 0) * 3600 + (Number(m[2]) || 0) * 60 + (Number(m[3]) || 0);
}

function upgradeAppleArt(url) {
  if (!url) return '';
  return url.replace(/\d+x\d+bb\.(jpg|png|webp)/i, '600x600bb.$1');
}

function parseAppleMusicInput(input) {
  if (!input || typeof input !== 'string') return null;
  const trimmed = input.trim();
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^www\./, '');
    if (host !== 'music.apple.com' && host !== 'itunes.apple.com') return null;

    const parts = u.pathname.split('/').filter(Boolean);
    // Pattern: /{country}/{type}/{slug?}/{id}
    const trackParam = u.searchParams.get('i');
    const types = ['album', 'song', 'playlist', 'artist'];
    const typeIdx = parts.findIndex((p) => types.includes(p));
    if (typeIdx === -1) return null;

    const type = parts[typeIdx];
    const lastSegment = parts[parts.length - 1];
    if (!lastSegment) return null;

    if (type === 'album' && trackParam && /^\d+$/.test(trackParam)) {
      return { type: 'song', id: trackParam, albumId: lastSegment, url: trimmed };
    }
    if ((type === 'album' || type === 'song' || type === 'artist') && /^\d+$/.test(lastSegment)) {
      return { type, id: lastSegment, url: trimmed };
    }
    if (type === 'playlist' && lastSegment.startsWith('pl.')) {
      return { type: 'playlist', id: lastSegment, url: trimmed };
    }
  } catch {
    return null;
  }
  return null;
}

function mapItunesTrack(t) {
  if (!t || !t.trackId) return null;
  const ms = t.trackTimeMillis || 0;
  return {
    appleId: String(t.trackId),
    appleUrl: t.trackViewUrl || `https://music.apple.com/song/${t.trackId}`,
    videoId: null,
    title: t.trackName || 'Untitled',
    artist: t.artistName || 'Apple Music',
    album: t.collectionName || '',
    duration: formatMs(ms),
    durationSeconds: Math.round(ms / 1000),
    thumbnail: upgradeAppleArt(t.artworkUrl100 || t.artworkUrl60 || ''),
    source: 'apple',
  };
}

async function searchAppleMusic(query) {
  const q = (query || '').trim();
  if (!q) return [];

  const parsed = parseAppleMusicInput(q);
  if (parsed) {
    const imported = await importAppleMusicUrl(parsed);
    return imported.tracks;
  }

  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(q)}&entity=song&limit=25`;
  const res = await fetch(url, { headers: { 'User-Agent': CHROME_UA } });
  if (!res.ok) {
    throw new Error(`Apple Music search failed (${res.status})`);
  }
  const data = await res.json();
  const items = Array.isArray(data.results) ? data.results : [];
  return items.map(mapItunesTrack).filter(Boolean);
}

async function getAppleMusicCharts() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 7000);
  try {
    const url = 'https://rss.applemarketingtools.com/api/v2/us/music/most-played/25/songs.json';
    const res = await fetch(url, { headers: { 'User-Agent': CHROME_UA }, signal: controller.signal });
    if (res.ok) {
      const data = await res.json();
      const items = data?.feed?.results || [];
      if (items.length > 0) {
        return items.map((item) => ({
          appleId: String(item.id || ''),
          appleUrl: item.url || 'https://music.apple.com/',
          videoId: null,
          title: item.name || 'Untitled',
          artist: item.artistName || 'Apple Music',
          album: item.genres?.[0]?.name || 'Top Charts',
          duration: '0:00',
          durationSeconds: 0,
          thumbnail: upgradeAppleArt(item.artworkUrl100 || ''),
          source: 'apple',
        }));
      }
    }
  } catch (err) {
    console.warn('Apple Music RSS charts timed out, falling back to iTunes catalog:', err.message);
  } finally {
    clearTimeout(timeout);
  }

  // Reliable fallback if Apple RSS returns 504
  return searchAppleMusic('top hits 2026');
}

async function importAppleMusicUrl(input) {
  const parsed = typeof input === 'string' ? parseAppleMusicInput(input) : input;
  if (!parsed) {
    throw new Error('Paste a valid Apple Music song, album, artist, or playlist URL.');
  }

  if (parsed.type === 'song' || parsed.type === 'album' || parsed.type === 'artist') {
    const entityParam = parsed.type === 'song' ? '' : '&entity=song&limit=50';
    const res = await fetch(
      `https://itunes.apple.com/lookup?id=${encodeURIComponent(parsed.id)}${entityParam}`,
      { headers: { 'User-Agent': CHROME_UA } }
    );
    if (!res.ok) {
      throw new Error(`Apple Music lookup failed (${res.status})`);
    }
    const data = await res.json();
    const results = Array.isArray(data.results) ? data.results : [];
    const header = results.find((r) => r.wrapperType === 'collection' || r.wrapperType === 'artist');
    const tracks = results.filter((r) => r.wrapperType === 'track' && r.trackId).map(mapItunesTrack);

    if (tracks.length === 0) {
      throw new Error('No playable tracks found for this Apple Music link.');
    }

    const cover =
      upgradeAppleArt(header?.artworkUrl100 || '') || tracks[0].thumbnail || '';
    const title =
      header?.collectionName ||
      header?.artistName ||
      tracks[0].title ||
      'Apple Music';
    const subtitle =
      parsed.type === 'song'
        ? tracks[0].artist
        : `${header?.artistName || tracks[0].artist} · ${tracks.length} tracks`;

    return {
      entity: {
        id: parsed.id,
        type: parsed.type,
        title,
        subtitle,
        thumbnail: cover,
        url: parsed.url,
      },
      tracks,
    };
  }

  // Public Apple Music Playlist via JSON-LD MusicPlaylist schema
  const res = await fetch(parsed.url, {
    headers: { 'User-Agent': CHROME_UA, Accept: 'text/html' },
  });
  if (!res.ok) {
    throw new Error('Could not load this Apple Music playlist. Make sure it is public.');
  }
  const html = await res.text();
  const ldMatches = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)];

  for (const m of ldMatches) {
    try {
      const json = JSON.parse(m[1]);
      const playlistObj =
        json['@type'] === 'MusicPlaylist'
          ? json
          : Array.isArray(json['@graph'])
            ? json['@graph'].find((g) => g['@type'] === 'MusicPlaylist')
            : null;
      if (playlistObj && Array.isArray(playlistObj.track) && playlistObj.track.length > 0) {
        const cover =
          typeof playlistObj.image === 'string'
            ? upgradeAppleArt(playlistObj.image)
            : upgradeAppleArt(playlistObj.image?.url || '');
        const tracks = playlistObj.track.map((t, idx) => {
          const secs = parseIsoDuration(t.duration);
          const artist =
            Array.isArray(t.byArtist)
              ? t.byArtist.map((a) => a.name).filter(Boolean).join(', ')
              : t.byArtist?.name || 'Apple Music';
          return {
            appleId: `${parsed.id}-${idx}`,
            appleUrl: t.url || parsed.url,
            videoId: null,
            title: t.name || 'Untitled',
            artist,
            album: playlistObj.name || '',
            duration: formatMs(secs * 1000),
            durationSeconds: secs,
            thumbnail: cover,
            source: 'apple',
          };
        });

        return {
          entity: {
            id: parsed.id,
            type: 'playlist',
            title: playlistObj.name || 'Apple Music Playlist',
            subtitle: `Apple Music Playlist · ${tracks.length} tracks`,
            thumbnail: cover,
            url: parsed.url,
          },
          tracks,
        };
      }
    } catch {
      // Try next JSON-LD block
    }
  }

  throw new Error('Could not extract tracks from this Apple Music playlist link.');
}

module.exports = {
  parseAppleMusicInput,
  searchAppleMusic,
  getAppleMusicCharts,
  importAppleMusicUrl,
};
