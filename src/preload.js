const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ytMusicAPI', {
  search: (query, mode = 'songs') => ipcRenderer.invoke('yt:search', query, mode),
  getRelated: (videoId, fallbackQuery = '') =>
    ipcRenderer.invoke('yt:related', videoId, fallbackQuery),
  findAlternative: (title, artist, excludeIds = []) =>
    ipcRenderer.invoke('yt:alternative', title, artist, excludeIds),
  getAccountStatus: () => ipcRenderer.invoke('auth:status'),
  signIn: (creds) => ipcRenderer.invoke('auth:signIn', creds),
  connectChannel: (handle) => ipcRenderer.invoke('auth:connectChannel', handle),
  signOut: () => ipcRenderer.invoke('auth:signOut'),
  getUserPlaylists: () => ipcRenderer.invoke('yt:playlists'),
  getPlaylistTracks: (browseId) => ipcRenderer.invoke('yt:playlistTracks', browseId),
  importYtPlaylist: (input) => ipcRenderer.invoke('yt:importPlaylist', input),

  // Spotify integration
  spotifyStatus: () => ipcRenderer.invoke('spotify:status'),
  spotifyConnect: (clientId) => ipcRenderer.invoke('spotify:connect', clientId),
  spotifyDisconnect: () => ipcRenderer.invoke('spotify:disconnect'),
  spotifyImport: (input) => ipcRenderer.invoke('spotify:import', input),
  spotifyPlaylists: () => ipcRenderer.invoke('spotify:playlists'),
  spotifyPlaylistTracks: (id) => ipcRenderer.invoke('spotify:playlistTracks', id),
  spotifySearch: (query) => ipcRenderer.invoke('spotify:search', query),
  spotifyResolveTrack: (track) => ipcRenderer.invoke('spotify:resolveTrack', track),

  // Apple Music integration
  appleSearch: (query) => ipcRenderer.invoke('apple:search', query),
  appleCharts: () => ipcRenderer.invoke('apple:charts'),
  appleImport: (input) => ipcRenderer.invoke('apple:import', input),

  // SoundCloud integration
  scSearch: (query) => ipcRenderer.invoke('sc:search', query),
  scImport: (input) => ipcRenderer.invoke('sc:import', input),

  // Unified full-audio track resolver (Spotify / Apple Music / SoundCloud)
  resolveTrack: (track) => ipcRenderer.invoke('track:resolve', track),

  applyEQ: (eqConfig) => ipcRenderer.invoke('eq:apply', eqConfig),
  setVolume: (volume) => ipcRenderer.invoke('audio:setVolume', volume),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openSettingsFolder: () => ipcRenderer.invoke('shell:openSettingsFolder'),
  loadState: () => ipcRenderer.invoke('store:load'),
  saveState: (state) => ipcRenderer.invoke('store:save', state),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  openBrowserApp: (url) => ipcRenderer.invoke('shell:openBrowserApp', url),
  onMediaCommand: (callback) => {
    const handler = (_event, command) => callback(command);
    ipcRenderer.on('media:command', handler);
    return () => ipcRenderer.removeListener('media:command', handler);
  },
  onAuthUpdated: (callback) => {
    const handler = (_event, info) => callback(info);
    ipcRenderer.on('auth:updated', handler);
    return () => ipcRenderer.removeListener('auth:updated', handler);
  },
  onAuthError: (callback) => {
    const handler = (_event, msg) => callback(msg);
    ipcRenderer.on('auth:error', handler);
    return () => ipcRenderer.removeListener('auth:error', handler);
  },
  onWebviewNeedsInAppSignIn: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('webview:needsInAppSignIn', handler);
    return () => ipcRenderer.removeListener('webview:needsInAppSignIn', handler);
  },
});
