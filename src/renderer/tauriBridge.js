(() => {
  // When running in Electron, preload.js already exposes window.ytMusicAPI.
  if (window.ytMusicAPI) return;

  const tauri = window.__TAURI__;
  if (!tauri || !tauri.core || typeof tauri.core.invoke !== 'function') {
    return;
  }

  const invoke = tauri.core.invoke;
  const listen = tauri.event && typeof tauri.event.listen === 'function' ? tauri.event.listen : null;

  let backendPromise = null;
  function getBackend() {
    if (!backendPromise) {
      backendPromise = invoke('backend_info').catch((err) => {
        backendPromise = null;
        throw err;
      });
    }
    return backendPromise;
  }

  async function apiCall(action, ...args) {
    const { origin, token } = await getBackend();
    const res = await fetch(`${origin}/api/${encodeURIComponent(action)}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Pulse-Token': token,
      },
      body: JSON.stringify(args),
    });
    const data = await res.json();
    if (!data.ok) {
      throw new Error(data.error || `Request failed (${action})`);
    }
    return data.result;
  }

  function makeEventSub(eventName) {
    return (callback) => {
      if (!listen) return () => {};
      let unlistenFn = null;
      let cancelled = false;
      listen(eventName, (event) => {
        if (!cancelled) callback(event.payload);
      }).then((fn) => {
        if (cancelled) fn();
        else unlistenFn = fn;
      });
      return () => {
        cancelled = true;
        if (unlistenFn) unlistenFn();
      };
    };
  }

  window.ytMusicAPI = {
    search: (query, mode = 'songs') => apiCall('yt:search', query, mode),
    getRelated: (videoId, fallbackQuery = '') => apiCall('yt:related', videoId, fallbackQuery),
    findAlternative: (title, artist, excludeIds = []) =>
      apiCall('yt:alternative', title, artist, excludeIds),
    getAccountStatus: async () => {
      const status = await apiCall('auth:status');
      if (status && status.signedIn) return status;
      try {
        const webState = await invoke('ytm_web_get_state');
        if (webState && webState.signedIn) {
          return {
            ...(status || {}),
            signedIn: true,
            mode: 'web',
            name: 'YouTube Music',
            handle: 'Signed in via YouTube Music Web',
            avatar: '',
          };
        }
      } catch {
        // ignore
      }
      return status;
    },
    signIn: (creds) => apiCall('auth:signIn', creds),
    connectChannel: (handle) => apiCall('auth:connectChannel', handle),
    signOut: async () => {
      const res = await apiCall('auth:signOut');
      await invoke('ytm_web_sign_out').catch(() => {});
      return res;
    },
    getUserPlaylists: () => apiCall('yt:playlists'),
    getPlaylistTracks: (browseId) => apiCall('yt:playlistTracks', browseId),
    importYtPlaylist: (input) => apiCall('yt:importPlaylist', input),

    // Spotify integration
    spotifyStatus: () => apiCall('spotify:status'),
    spotifyConnect: (clientId) => apiCall('spotify:connect', clientId),
    spotifyDisconnect: () => apiCall('spotify:disconnect'),
    spotifyImport: (input) => apiCall('spotify:import', input),
    spotifyPlaylists: () => apiCall('spotify:playlists'),
    spotifyPlaylistTracks: (id) => apiCall('spotify:playlistTracks', id),
    spotifySearch: (query) => apiCall('spotify:search', query),
    spotifyResolveTrack: (track) => apiCall('spotify:resolveTrack', track),

    // Apple Music integration
    appleSearch: (query) => apiCall('apple:search', query),
    appleCharts: () => apiCall('apple:charts'),
    appleImport: (input) => apiCall('apple:import', input),

    // SoundCloud integration
    scSearch: (query) => apiCall('sc:search', query),
    scImport: (input) => apiCall('sc:import', input),

    // Unified full-audio track resolver
    resolveTrack: (track) => apiCall('track:resolve', track),

    // Embedded official YouTube Music Web App (native Windows WebView2)
    ytmWebShow: (bounds, opts = {}) =>
      invoke('ytm_web_show', {
        bounds,
        openSignIn: Boolean(opts && opts.openSignIn),
      }),
    ytmWebSetBounds: (bounds) => invoke('ytm_web_set_bounds', { bounds }),
    ytmWebHide: () => invoke('ytm_web_hide'),
    ytmWebClose: () => invoke('ytm_web_close'),
    ytmWebSetMuted: (muted) => invoke('ytm_web_set_muted', { muted: Boolean(muted) }),
    ytmWebPause: () => invoke('ytm_web_pause'),
    ytmWebControl: (cmd) => invoke('ytm_web_control', { cmd }),
    ytmWebNav: (action) => invoke('ytm_web_nav', { action }),
    ytmWebSignOut: () => invoke('ytm_web_sign_out'),
    ytmWebGetState: () => invoke('ytm_web_get_state'),
    onYtmWebState: makeEventSub('ytmWeb://state'),

    // Audio / EQ (handled gracefully under WebView2)
    applyEQ: (eqConfig) => invoke('apply_eq', { eqConfig }).catch(() => ({ applied: false })),
    setVolume: () => Promise.resolve(false),

    // App / Shell / Storage
    getAppInfo: () => invoke('app_info'),
    openSettingsFolder: () => invoke('open_settings_folder'),
    loadState: () => apiCall('store:load'),
    saveState: (state) => apiCall('store:save', state),
    openExternal: (url) => invoke('open_external', { url }),
    onMediaCommand: makeEventSub('media://command'),
    onAuthUpdated: makeEventSub('auth://updated'),
  };
})();
