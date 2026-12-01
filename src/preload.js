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

  // Embedded official YouTube Music Web App (zero-setup Google sign-in)
  ytmWebShow: (bounds, opts) => ipcRenderer.invoke('ytmWeb:show', bounds, opts),
  ytmWebSetBounds: (bounds) => ipcRenderer.invoke('ytmWeb:setBounds', bounds),
  ytmWebHide: () => ipcRenderer.invoke('ytmWeb:hide'),
  ytmWebClose: () => ipcRenderer.invoke('ytmWeb:close'),
  ytmWebSetMuted: (muted) => ipcRenderer.invoke('ytmWeb:setMuted', muted),
  ytmWebPause: () => ipcRenderer.invoke('ytmWeb:pause'),
  ytmWebControl: (cmd) => ipcRenderer.invoke('ytmWeb:control', cmd),
  ytmWebNav: (action) => ipcRenderer.invoke('ytmWeb:nav', action),
  ytmWebSignOut: () => ipcRenderer.invoke('ytmWeb:signOut'),
  ytmWebGetState: () => ipcRenderer.invoke('ytmWeb:getState'),
  onYtmWebState: (callback) => {
    const handler = (_event, st) => callback(st);
    ipcRenderer.on('ytmWeb:state', handler);
    return () => ipcRenderer.removeListener('ytmWeb:state', handler);
  },

  applyEQ: (eqConfig) => ipcRenderer.invoke('eq:apply', eqConfig),
  setVolume: (volume) => ipcRenderer.invoke('audio:setVolume', volume),
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openSettingsFolder: () => ipcRenderer.invoke('shell:openSettingsFolder'),
  loadState: () => ipcRenderer.invoke('store:load'),
  saveState: (state) => ipcRenderer.invoke('store:save', state),
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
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
});
