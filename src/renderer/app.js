/* Pulse — YouTube Music Desktop Player Renderer */

const EQ_BANDS = ['32', '64', '125', '250', '500', '1K', '2K', '4K', '8K', '16K'];
const EQ_PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 4.5, 2, 0, 0, 0, 0, 1, 1.5],
  Pop: [-1, 2, 4, 4.5, 2, 0, -1, 1, 2.5, 3],
  Rock: [4.5, 3.5, 1.5, -1, -1.5, 0.5, 2.5, 4, 4.5, 4],
  Electronic: [5.5, 4.5, 1.5, 0, -1.5, 1, 2, 3.5, 5, 5.5],
  'Hip-Hop': [6, 5, 3, 1, -1, -0.5, 1, 2, 3.5, 4],
  Jazz: [3, 2, 1, 2, -1.5, -1.5, 0, 2, 3, 3.5],
  Acoustic: [2.5, 2, 1, 0.5, 1.5, 2, 2.5, 2, 1.5, 1],
  'Vocal Boost': [-2.5, -2, -1, 1.5, 4, 5, 4, 2, 0, -1],
  'Treble Boost': [0, 0, 0, 0, 0.5, 1.5, 3.5, 5, 6.5, 7],
  'Late Night': [2.5, 2, 1, 0, -1, -1, -0.5, -1.5, -2.5, -3.5],
};

const state = {
  platform: null, // null (Platform Picker) | 'ytmusic' | 'spotify'
  view: 'discover', // 'discover' | 'liked' | 'history' | 'playlists' | 'spotify' | 'settings' | 'about'
  settingsTab: 'eq', // 'eq' | 'general' | 'about'
  searchMode: 'songs', // 'songs' | 'videos'
  lastQuery: '',
  searchResults: [],
  liked: [],
  history: [],
  queue: [],
  queueIndex: -1,
  currentTrack: null,
  isPlaying: false,
  isBuffering: false,
  shuffle: false,
  repeat: 'off', // 'off' | 'all' | 'one'
  autoplay: true,
  animateLogo: true,
  volume: 85,
  muted: false,
  videoMode: false,
  panelOpen: true,
  failedAlternativeAttempts: new Set(),
  account: { signedIn: false, clientId: '', redirectUri: 'http://127.0.0.1:43821/google-callback' },
  ytmWeb: {
    open: false,
    visible: false,
    playing: false,
    muted: false,
    signedIn: false,
    canGoBack: false,
    canGoForward: false,
  },
  userPlaylists: [],
  savedYtCollections: [],
  activePlaylist: null,
  activePlaylistTracks: [],
  spotify: {
    connected: false,
    clientId: '',
    redirectUri: 'http://127.0.0.1:43821/spotify-callback',
    user: null,
    playlists: [],
  },
  savedSpotifyCollections: [],
  activeSpotifyCollection: null,
  appleCharts: [],
  savedAppleCollections: [],
  activeAppleCollection: null,
  savedScCollections: [],
  activeScCollection: null,
  eq: {
    enabled: false,
    preset: 'Flat',
    preamp: 0,
    gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  },
};

let ytPlayer = null;
let ytReady = false;
let pendingVideoId = null;
let progressTimer = null;
let isSeeking = false;
let saveDebounce = null;
let loadSequenceId = 0;

// DOM Refs
const els = {
  platformHome: document.getElementById('platform-home'),
  appShell: document.getElementById('app-shell'),
  homeLogo: document.getElementById('home-logo'),
  homeBrandText: document.getElementById('home-brand-text'),
  sidebarBrandText: document.getElementById('sidebar-brand-text'),
  aboutBrandText: document.getElementById('about-brand-text'),
  sidebarPlatformSub: document.getElementById('sidebar-platform-sub'),
  switchPlatformBtn: document.getElementById('switch-platform-btn'),
  chooseYtmBtn: document.getElementById('choose-ytm-btn'),
  chooseSpotifyBtn: document.getElementById('choose-spotify-btn'),
  chooseAppleBtn: document.getElementById('choose-apple-btn'),
  chooseScBtn: document.getElementById('choose-sc-btn'),
  homeEqBtn: document.getElementById('home-eq-btn'),
  homeAboutBtn: document.getElementById('home-about-btn'),
  homeYtmStatus: document.getElementById('home-ytm-status'),
  homeSpotifyStatus: document.getElementById('home-spotify-status'),
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  modeSongs: document.getElementById('mode-songs'),
  modeVideos: document.getElementById('mode-videos'),
  modeSpotify: document.getElementById('mode-spotify'),
  modeApple: document.getElementById('mode-apple'),
  modeSoundcloud: document.getElementById('mode-soundcloud'),
  appleSection: document.getElementById('apple-section'),
  appleImportForm: document.getElementById('apple-import-form'),
  appleImportInput: document.getElementById('apple-import-input'),
  appleSavedHeader: document.getElementById('apple-saved-header'),
  appleSavedGrid: document.getElementById('apple-saved-grid'),
  appleChartsHeader: document.getElementById('apple-charts-header'),
  appleRefreshChartsBtn: document.getElementById('apple-refresh-charts-btn'),
  scSection: document.getElementById('soundcloud-section'),
  scImportForm: document.getElementById('sc-import-form'),
  scImportInput: document.getElementById('sc-import-input'),
  scSavedHeader: document.getElementById('sc-saved-header'),
  scSavedGrid: document.getElementById('sc-saved-grid'),
  spotifyConnectedDot: document.getElementById('spotify-connected-dot'),
  spotifySection: document.getElementById('spotify-section'),
  spotifyImportForm: document.getElementById('spotify-import-form'),
  spotifyImportInput: document.getElementById('spotify-import-input'),
  spotifyDisconnectedBox: document.getElementById('spotify-disconnected-box'),
  spotifyConnectedBox: document.getElementById('spotify-connected-box'),
  spotifyToggleSetupBtn: document.getElementById('spotify-toggle-setup-btn'),
  spotifySetupDrawer: document.getElementById('spotify-setup-drawer'),
  spotifyDashboardLink: document.getElementById('spotify-dashboard-link'),
  spotifyRedirectUri: document.getElementById('spotify-redirect-uri'),
  copyRedirectBtn: document.getElementById('copy-redirect-btn'),
  spotifyConnectForm: document.getElementById('spotify-connect-form'),
  spotifyClientIdInput: document.getElementById('spotify-client-id-input'),
  spotifyUserAvatar: document.getElementById('spotify-user-avatar'),
  spotifyUserName: document.getElementById('spotify-user-name'),
  spotifyUserPlan: document.getElementById('spotify-user-plan'),
  spotifyUserEmail: document.getElementById('spotify-user-email'),
  spotifyRefreshBtn: document.getElementById('spotify-refresh-btn'),
  spotifyDisconnectBtn: document.getElementById('spotify-disconnect-btn'),
  spotifyLibraryArea: document.getElementById('spotify-library-area'),
  spotifyAccountPlaylistsHeader: document.getElementById('spotify-account-playlists-header'),
  spotifyAccountPlaylistsGrid: document.getElementById('spotify-account-playlists-grid'),
  spotifySavedHeader: document.getElementById('spotify-saved-header'),
  spotifySavedGrid: document.getElementById('spotify-saved-grid'),
  navItems: document.querySelectorAll('.nav-item'),
  likedCount: document.getElementById('liked-count'),
  viewTitle: document.getElementById('view-title'),
  viewSubtitle: document.getElementById('view-subtitle'),
  viewActions: document.getElementById('view-actions'),
  stateBanner: document.getElementById('state-banner'),
  welcomeSection: document.getElementById('welcome-section'),
  recentShelf: document.getElementById('recent-shelf'),
  recentCards: document.getElementById('recent-cards'),
  playlistGrid: document.getElementById('playlist-grid'),
  settingsSection: document.getElementById('settings-section'),
  settingsTabs: document.querySelectorAll('.settings-tab'),
  panelEq: document.getElementById('settings-panel-eq'),
  panelGeneral: document.getElementById('settings-panel-general'),
  panelAbout: document.getElementById('settings-panel-about'),
  eqNavBadge: document.getElementById('eq-nav-badge'),
  eqEnableToggle: document.getElementById('eq-enable-toggle'),
  eqStatusText: document.getElementById('eq-status-text'),
  eqResetBtn: document.getElementById('eq-reset-btn'),
  eqPresets: document.getElementById('eq-presets'),
  eqCurveLine: document.getElementById('eq-curve-line'),
  eqCurveArea: document.getElementById('eq-curve-area'),
  eqSlidersGrid: document.getElementById('eq-sliders-grid'),
  settingAutoplay: document.getElementById('setting-autoplay'),
  settingAnimateLogo: document.getElementById('setting-animate-logo'),
  settingModeSongs: document.getElementById('setting-mode-songs'),
  settingModeVideos: document.getElementById('setting-mode-videos'),
  settingStageArt: document.getElementById('setting-stage-art'),
  settingStageVideo: document.getElementById('setting-stage-video'),
  sidebarLogo: document.getElementById('sidebar-logo'),
  aboutLogo: document.getElementById('about-logo'),
  brandHeader: document.getElementById('brand-header'),
  aboutVersionLine: document.getElementById('about-version-line'),
  aboutGithubBtn: document.getElementById('about-github-btn'),
  aboutCoffeeBtn: document.getElementById('about-coffee-btn'),
  aboutFolderBtn: document.getElementById('about-folder-btn'),
  barEqBtn: document.getElementById('bar-eq-btn'),
  trackList: document.getElementById('track-list'),
  contentArea: document.getElementById('content-area'),
  viewHeader: document.getElementById('view-header'),
  ytmWebSection: document.getElementById('ytm-web-section'),
  ytmWebHost: document.getElementById('ytm-web-host'),
  ytmWebDot: document.getElementById('ytm-web-dot'),
  ytmWebStatusDot: document.getElementById('ytm-web-status-dot'),
  ytmWebStatusText: document.getElementById('ytm-web-status-text'),
  ytmWebBack: document.getElementById('ytm-web-back'),
  ytmWebForward: document.getElementById('ytm-web-forward'),
  ytmWebReload: document.getElementById('ytm-web-reload'),
  ytmWebHome: document.getElementById('ytm-web-home'),
  ytmWebSignin: document.getElementById('ytm-web-signin'),
  ytmWebMute: document.getElementById('ytm-web-mute'),
  ytmWebStop: document.getElementById('ytm-web-stop'),
  ytmWebSignout: document.getElementById('ytm-web-signout'),
  accountGuest: document.getElementById('account-guest'),
  accountUser: document.getElementById('account-user'),
  accountAvatar: document.getElementById('account-avatar'),
  accountName: document.getElementById('account-name'),
  accountHandle: document.getElementById('account-handle'),
  sidebarSigninBtn: document.getElementById('sidebar-signin-btn'),
  topbarSigninBtn: document.getElementById('topbar-signin-btn'),
  signoutBtn: document.getElementById('signout-btn'),
  rightPanel: document.getElementById('right-panel'),
  playerStage: document.getElementById('player-stage'),
  stageArtBtn: document.getElementById('stage-art-btn'),
  stageVideoBtn: document.getElementById('stage-video-btn'),
  stageArt: document.getElementById('stage-art'),
  stagePlaceholder: document.getElementById('stage-placeholder'),
  stageTitle: document.getElementById('stage-title'),
  stageArtist: document.getElementById('stage-artist'),
  autoplayCheckbox: document.getElementById('autoplay-checkbox'),
  clearQueueBtn: document.getElementById('clear-queue-btn'),
  queueList: document.getElementById('queue-list'),
  progressWrapper: document.getElementById('progress-wrapper'),
  progressBuffered: document.getElementById('progress-buffered'),
  progressFill: document.getElementById('progress-fill'),
  progressThumb: document.getElementById('progress-thumb'),
  progressTooltip: document.getElementById('progress-tooltip'),
  barThumb: document.getElementById('bar-thumb'),
  barThumbPlaceholder: document.getElementById('bar-thumb-placeholder'),
  barTitle: document.getElementById('bar-title'),
  barArtist: document.getElementById('bar-artist'),
  barLikeBtn: document.getElementById('bar-like-btn'),
  shuffleBtn: document.getElementById('shuffle-btn'),
  prevBtn: document.getElementById('prev-btn'),
  playPauseBtn: document.getElementById('play-pause-btn'),
  iconPlay: document.getElementById('icon-play'),
  iconPause: document.getElementById('icon-pause'),
  iconSpinner: document.getElementById('icon-spinner'),
  nextBtn: document.getElementById('next-btn'),
  repeatBtn: document.getElementById('repeat-btn'),
  repeatOneDot: document.getElementById('repeat-one-dot'),
  timeCurrent: document.getElementById('time-current'),
  timeDuration: document.getElementById('time-duration'),
  openYtBtn: document.getElementById('open-yt-btn'),
  togglePanelBtn: document.getElementById('toggle-panel-btn'),
  muteBtn: document.getElementById('mute-btn'),
  volIconOn: document.getElementById('vol-icon-on'),
  volIconOff: document.getElementById('vol-icon-off'),
  volumeSlider: document.getElementById('volume-slider'),
  volumePercent: document.getElementById('volume-percent'),
  toastContainer: document.getElementById('toast-container'),
};

function formatTime(seconds) {
  if (!seconds || !Number.isFinite(seconds) || seconds < 0) return '0:00';
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const sStr = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sStr}` : `${m}:${sStr}`;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = message;
  els.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.25s ease';
    setTimeout(() => toast.remove(), 260);
  }, 2600);
}

function getTrackKey(track) {
  if (!track) return '';
  if (track.spotifyId) return `sp:${track.spotifyId}`;
  if (track.appleId) return `am:${track.appleId}`;
  if (track.scId) return `sc:${track.scId}`;
  return track.videoId || '';
}

function scheduleSave() {
  clearTimeout(saveDebounce);
  saveDebounce = setTimeout(() => {
    window.ytMusicAPI.saveState({
      liked: state.liked.slice(0, 300),
      history: state.history.slice(0, 100),
      volume: state.volume,
      autoplay: state.autoplay,
      animateLogo: state.animateLogo,
      searchMode: state.searchMode,
      videoMode: state.videoMode,
      eq: state.eq,
      savedSpotifyCollections: state.savedSpotifyCollections.slice(0, 50),
      savedAppleCollections: state.savedAppleCollections.slice(0, 50),
      savedScCollections: state.savedScCollections.slice(0, 50),
      savedYtCollections: state.savedYtCollections.slice(0, 50),
    });
  }, 400);
}

function isLiked(trackOrId) {
  if (!trackOrId) return false;
  if (typeof trackOrId === 'string') {
    return state.liked.some((t) => t.videoId === trackOrId || getTrackKey(t) === trackOrId);
  }
  const key = getTrackKey(trackOrId);
  return state.liked.some(
    (t) =>
      getTrackKey(t) === key ||
      (trackOrId.videoId && t.videoId === trackOrId.videoId) ||
      (trackOrId.spotifyId && t.spotifyId === trackOrId.spotifyId)
  );
}

function toggleLike(track) {
  if (!track || (!track.videoId && !track.spotifyId)) return;
  const key = getTrackKey(track);
  const idx = state.liked.findIndex(
    (t) =>
      getTrackKey(t) === key ||
      (track.videoId && t.videoId === track.videoId) ||
      (track.spotifyId && t.spotifyId === track.spotifyId)
  );
  if (idx >= 0) {
    state.liked.splice(idx, 1);
    showToast('Removed from Liked Songs');
  } else {
    state.liked.unshift({ ...track });
    showToast('Added to Liked Songs');
  }
  updateLikedBadge();
  updateBarLikeState();
  renderCurrentView();
  scheduleSave();
}

function recordHistory(track) {
  if (!track || (!track.videoId && !track.spotifyId)) return;
  const key = getTrackKey(track);
  state.history = [
    { ...track },
    ...state.history.filter(
      (t) =>
        getTrackKey(t) !== key &&
        !(track.videoId && t.videoId === track.videoId)
    ),
  ].slice(0, 100);
  renderRecentShelf();
  scheduleSave();
}

function updateLikedBadge() {
  els.likedCount.textContent = String(state.liked.length);
}

function updateBarLikeState() {
  const track = state.currentTrack;
  els.barLikeBtn.disabled = !track;
  els.openYtBtn.disabled = !track;
  if (track) {
    if (track.source === 'spotify' && track.spotifyUrl) {
      els.openYtBtn.title = 'Open on Spotify';
    } else if (track.source === 'apple' && track.appleUrl) {
      els.openYtBtn.title = 'Open on Apple Music';
    } else if (track.source === 'soundcloud' && track.scUrl) {
      els.openYtBtn.title = 'Open on SoundCloud';
    } else {
      els.openYtBtn.title = 'Open on YouTube Music';
    }
  }
  if (track && isLiked(track)) {
    els.barLikeBtn.classList.add('liked');
  } else {
    els.barLikeBtn.classList.remove('liked');
  }
}

/* ==================== YouTube IFrame API ==================== */
function loadYouTubeAPI() {
  const tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  tag.async = true;
  tag.onerror = () => {
    showToast('Could not load YouTube Player API. Check internet connection.');
  };
  document.head.appendChild(tag);
}

window.onYouTubeIframeAPIReady = function () {
  ytPlayer = new YT.Player('yt-player', {
    width: '100%',
    height: '100%',
    playerVars: {
      autoplay: 1,
      controls: 1,
      rel: 0,
      modestbranding: 1,
      playsinline: 1,
      enablejsapi: 1,
      origin: window.location.origin,
    },
    events: {
      onReady: onPlayerReady,
      onStateChange: onPlayerStateChange,
      onError: onPlayerError,
    },
  });
};

function onPlayerReady() {
  ytReady = true;
  applyVolume();
  if (pendingVideoId) {
    const id = pendingVideoId;
    pendingVideoId = null;
    ytPlayer.loadVideoById(id);
  }
  startProgressLoop();
}

function onPlayerStateChange(event) {
  const S = window.YT.PlayerState;
  if (event.data === S.PLAYING) {
    state.isPlaying = true;
    state.isBuffering = false;
    state.failedAlternativeAttempts.clear();
    updatePlayButtons();
    updateLogoPlaybackState();
    updateMediaSession();
    renderTrackPlayingHighlights();
    renderQueue();
    applyVolume();
    if (state.eq.enabled) {
      applyEQToPlayer();
    }
  } else if (event.data === S.PAUSED) {
    state.isPlaying = false;
    state.isBuffering = false;
    updatePlayButtons();
    updateLogoPlaybackState();
    renderTrackPlayingHighlights();
  } else if (event.data === S.BUFFERING) {
    state.isBuffering = true;
    updatePlayButtons();
  } else if (event.data === S.ENDED) {
    state.isPlaying = false;
    state.isBuffering = false;
    updatePlayButtons();
    updateLogoPlaybackState();
    handleTrackEnded();
  }
}

async function onPlayerError(event) {
  const code = event.data;
  console.warn('YouTube Player Error:', code);
  state.isBuffering = false;
  state.isPlaying = false;
  updatePlayButtons();

  // Errors 101 & 150 mean the uploader disabled embedding; auto-find playable audio version
  if ((code === 101 || code === 150) && state.currentTrack) {
    const current = state.currentTrack;
    state.failedAlternativeAttempts.add(current.videoId);
    if (state.failedAlternativeAttempts.size <= 2) {
      showToast('Embedding restricted — finding playable audio version...');
      const alt = await window.ytMusicAPI.findAlternative(
        current.title,
        current.artist,
        Array.from(state.failedAlternativeAttempts)
      );
      if (alt) {
        const merged = {
          ...current,
          videoId: alt.videoId,
          duration: alt.duration || current.duration,
        };
        if (state.queueIndex >= 0 && state.queue[state.queueIndex]) {
          state.queue[state.queueIndex] = merged;
        }
        loadAndPlayTrack(merged, { skipHistory: true, keepAttempts: true });
        return;
      }
    }
    showToast('Track unavailable for embedding — skipping to next');
    playNext(true);
    return;
  }

  showToast(`Playback error (${code}). Try another track.`);
}

function startProgressLoop() {
  if (progressTimer) clearInterval(progressTimer);
  progressTimer = setInterval(() => {
    if (!ytReady || !ytPlayer || isSeeking || !state.currentTrack) return;
    try {
      const duration = ytPlayer.getDuration() || state.currentTrack.durationSeconds || 0;
      const current = ytPlayer.getCurrentTime() || 0;
      const loaded = ytPlayer.getVideoLoadedFraction ? ytPlayer.getVideoLoadedFraction() : 0;

      if (duration > 0) {
        const pct = Math.min(100, Math.max(0, (current / duration) * 100));
        els.progressFill.style.width = `${pct}%`;
        els.progressThumb.style.left = `${pct}%`;
        els.progressWrapper.setAttribute('aria-valuenow', String(Math.round(pct)));
      }
      els.progressBuffered.style.width = `${Math.min(100, Math.round(loaded * 100))}%`;
      els.timeCurrent.textContent = formatTime(current);
      if (duration > 0) {
        els.timeDuration.textContent = formatTime(duration);
      }
    } catch {
      // ignore transient iframe read error
    }
  }, 300);
}

/* ==================== Playback Engine ==================== */
function playTrackFromList(tracks, index) {
  if (!tracks || !tracks[index]) return;
  state.queue = tracks.map((t) => ({ ...t }));
  state.queueIndex = index;
  const track = state.queue[index];
  loadAndPlayTrack(track);

  // If queue only has 1 item and autoplay is enabled, immediately fetch related radio tracks
  if (state.queue.length <= 1 && state.autoplay) {
    populateRadioQueue(track);
  }
}

function playSingleTrackNow(track) {
  if (!track) return;
  state.queue = [{ ...track }];
  state.queueIndex = 0;
  loadAndPlayTrack(track);
  if (state.autoplay) {
    populateRadioQueue(track);
  }
}

function addToQueue(track) {
  if (!track) return;
  if (state.queue.length === 0) {
    playSingleTrackNow(track);
    return;
  }
  state.queue.push({ ...track });
  renderQueue();
  showToast(`Added "${track.title}" to queue`);
}

async function loadAndPlayTrack(track, opts = {}) {
  // Pause embedded YouTube Music Web if active so two sources never overlap
  if (state.ytmWeb && (state.ytmWeb.open || state.ytmWeb.playing) && window.ytMusicAPI.ytmWebPause) {
    window.ytMusicAPI.ytmWebPause().catch(() => {});
  }
  const seq = ++loadSequenceId;
  if (!opts.keepAttempts) {
    state.failedAlternativeAttempts.clear();
  }
  state.currentTrack = track;
  state.isBuffering = true;

  // Update Stage & Bottom Bar immediately
  els.stageTitle.textContent = track.title;
  els.stageArtist.textContent = track.artist;
  els.barTitle.textContent = track.title;
  els.barArtist.textContent = track.artist;
  els.timeCurrent.textContent = '0:00';
  els.timeDuration.textContent = track.duration || '0:00';
  els.progressFill.style.width = '0%';
  els.progressThumb.style.left = '0%';
  document.title = `${track.title} — ${track.artist} · Pulse`;

  if (track.thumbnail) {
    els.stageArt.src = track.thumbnail;
    els.stageArt.classList.remove('hidden');
    els.stagePlaceholder.classList.add('hidden');
    els.barThumb.src = track.thumbnail;
    els.barThumb.classList.remove('hidden');
    els.barThumbPlaceholder.classList.add('hidden');
  }

  updateBarLikeState();
  updatePlayButtons();
  renderQueue();
  renderTrackPlayingHighlights();

  // Resolve Spotify, Apple Music, or SoundCloud tracks on-the-fly to full-length playable audio
  if (
    !track.videoId &&
    (track.source === 'spotify' || track.source === 'apple' || track.source === 'soundcloud')
  ) {
    try {
      const resolved = await window.ytMusicAPI.resolveTrack(track);
      if (seq !== loadSequenceId) return; // User switched track before resolve finished
      Object.assign(track, resolved);
      if (state.queueIndex >= 0 && state.queue[state.queueIndex]) {
        Object.assign(state.queue[state.queueIndex], resolved);
      }
      if (track.thumbnail) {
        els.stageArt.src = track.thumbnail;
        els.stageArt.classList.remove('hidden');
        els.stagePlaceholder.classList.add('hidden');
        els.barThumb.src = track.thumbnail;
        els.barThumb.classList.remove('hidden');
        els.barThumbPlaceholder.classList.add('hidden');
      }
      if (track.duration) {
        els.timeDuration.textContent = track.duration;
      }
    } catch (err) {
      if (seq !== loadSequenceId) return;
      state.isBuffering = false;
      updatePlayButtons();
      showToast(err.message || `Could not play "${track.title}"`);
      if (state.queueIndex + 1 < state.queue.length) {
        playNext(true);
      }
      return;
    }
  }

  if (seq !== loadSequenceId || !track.videoId) return;

  if (!opts.skipHistory) {
    recordHistory(track);
  }

  if (ytReady && ytPlayer) {
    ytPlayer.loadVideoById(track.videoId);
    applyVolume();
  } else {
    pendingVideoId = track.videoId;
  }

  // Pre-resolve the next queued external track in background for smooth transitions
  prefetchNextExternalTrack();
}

function prefetchNextExternalTrack() {
  const nextTrack = state.queue[state.queueIndex + 1];
  if (
    !nextTrack ||
    nextTrack.videoId ||
    (nextTrack.source !== 'spotify' &&
      nextTrack.source !== 'apple' &&
      nextTrack.source !== 'soundcloud')
  ) {
    return;
  }
  window.ytMusicAPI
    .resolveTrack(nextTrack)
    .then((resolved) => {
      if (resolved && resolved.videoId) {
        Object.assign(nextTrack, resolved);
      }
    })
    .catch(() => {});
}

async function populateRadioQueue(seedTrack) {
  try {
    const related = await window.ytMusicAPI.getRelated(
      seedTrack.videoId,
      `${seedTrack.artist} ${seedTrack.title}`
    );
    if (!related || related.length === 0) return;
    const existingIds = new Set(state.queue.map((t) => t.videoId));
    const fresh = related.filter((t) => !existingIds.has(t.videoId));
    if (fresh.length > 0) {
      state.queue.push(...fresh);
      renderQueue();
    }
  } catch (err) {
    console.warn('Radio queue populate failed:', err);
  }
}

function togglePlayPause() {
  if (!state.currentTrack) {
    if (state.searchResults.length > 0) {
      playTrackFromList(state.searchResults, 0);
    } else if (state.history.length > 0) {
      playTrackFromList(state.history, 0);
    }
    return;
  }
  if (!ytReady || !ytPlayer) return;
  if (state.isPlaying) {
    ytPlayer.pauseVideo();
  } else {
    ytPlayer.playVideo();
  }
}

async function handleTrackEnded() {
  if (state.repeat === 'one' && state.currentTrack) {
    ytPlayer.seekTo(0, true);
    ytPlayer.playVideo();
    return;
  }
  await playNext(true);
}

async function playNext(autoTriggered = false) {
  if (state.queue.length === 0) return;

  if (state.shuffle && state.queue.length > 1) {
    let nextIdx = state.queueIndex;
    while (nextIdx === state.queueIndex) {
      nextIdx = Math.floor(Math.random() * state.queue.length);
    }
    state.queueIndex = nextIdx;
    loadAndPlayTrack(state.queue[nextIdx]);
    return;
  }

  if (state.queueIndex + 1 < state.queue.length) {
    state.queueIndex += 1;
    loadAndPlayTrack(state.queue[state.queueIndex]);
    return;
  }

  if (state.repeat === 'all') {
    state.queueIndex = 0;
    loadAndPlayTrack(state.queue[0]);
    return;
  }

  if (state.autoplay && state.currentTrack) {
    showToast('Loading related tracks...');
    await populateRadioQueue(state.currentTrack);
    if (state.queueIndex + 1 < state.queue.length) {
      state.queueIndex += 1;
      loadAndPlayTrack(state.queue[state.queueIndex]);
      return;
    }
  }

  if (!autoTriggered) {
    showToast('End of queue');
  }
}

function playPrev() {
  if (!state.currentTrack) return;
  try {
    if (ytReady && ytPlayer && ytPlayer.getCurrentTime() > 3) {
      ytPlayer.seekTo(0, true);
      return;
    }
  } catch {
    // ignore
  }
  if (state.queueIndex > 0) {
    state.queueIndex -= 1;
    loadAndPlayTrack(state.queue[state.queueIndex]);
  } else if (ytReady && ytPlayer) {
    ytPlayer.seekTo(0, true);
  }
}

function updatePlayButtons() {
  if (state.isBuffering) {
    els.iconPlay.classList.add('hidden');
    els.iconPause.classList.add('hidden');
    els.iconSpinner.classList.remove('hidden');
  } else if (state.isPlaying) {
    els.iconPlay.classList.add('hidden');
    els.iconPause.classList.remove('hidden');
    els.iconSpinner.classList.add('hidden');
  } else {
    els.iconPlay.classList.remove('hidden');
    els.iconPause.classList.add('hidden');
    els.iconSpinner.classList.add('hidden');
  }
  if ('mediaSession' in navigator) {
    navigator.mediaSession.playbackState = state.isPlaying ? 'playing' : 'paused';
  }
}

function updateMediaSession() {
  if (!('mediaSession' in navigator) || !state.currentTrack) return;
  const t = state.currentTrack;
  navigator.mediaSession.metadata = new MediaMetadata({
    title: t.title,
    artist: t.artist,
    album: t.album || 'YouTube Music',
    artwork: t.thumbnail ? [{ src: t.thumbnail, sizes: '544x544', type: 'image/jpeg' }] : [],
  });
  navigator.mediaSession.setActionHandler('play', () => ytPlayer && ytPlayer.playVideo());
  navigator.mediaSession.setActionHandler('pause', () => ytPlayer && ytPlayer.pauseVideo());
  navigator.mediaSession.setActionHandler('previoustrack', playPrev);
  navigator.mediaSession.setActionHandler('nexttrack', () => playNext(false));
}

/* ==================== Search & Views ==================== */
async function performSearch(query, { autoPlayFirst = false } = {}) {
  const q = (query || '').trim();
  if (!q) return;

  state.view = 'discover';
  state.lastQuery = q;
  hideYtmWebView();
  els.searchInput.value = q;
  els.searchClear.classList.remove('hidden');
  updateNavActive();

  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.spotifySection.classList.add('hidden');
  els.appleSection.classList.add('hidden');
  els.scSection.classList.add('hidden');
  els.settingsSection.classList.add('hidden');
  els.viewTitle.textContent = `Results for "${q}"`;

  const isSpotifyUrl = /open\.spotify\.com\/|spotify:(track|album|playlist|artist):/i.test(q);
  const isAppleUrl = /music\.apple\.com\/|itunes\.apple\.com\//i.test(q);
  const isScUrl = /(?:www\.|m\.|on\.)?soundcloud\.com\//i.test(q);

  els.viewSubtitle.textContent = isSpotifyUrl
    ? 'Spotify Import · Full-length playback via Pulse'
    : isAppleUrl
      ? 'Apple Music Import · Full-length playback via Pulse'
      : isScUrl
        ? 'SoundCloud Import · Full-length playback via Pulse'
        : state.searchMode === 'apple'
          ? 'Apple Music Catalog · Full-song playback via Pulse'
          : state.searchMode === 'soundcloud'
            ? 'SoundCloud · Full-song playback via Pulse'
            : state.searchMode === 'spotify'
              ? 'Spotify Catalog · Full-song playback via Pulse'
              : state.searchMode === 'songs'
                ? 'YouTube Music · Songs'
                : 'YouTube · Videos';
  els.viewActions.innerHTML = '';
  els.trackList.innerHTML = '';

  showBanner(
    `<span class="spinner"></span><span>${
      isSpotifyUrl || isAppleUrl || isScUrl
        ? 'Importing link...'
        : `Searching for "${escapeHtml(q)}"...`
    }</span>`
  );

  try {
    let results = [];
    if (state.searchMode === 'apple' || isAppleUrl) {
      results = await window.ytMusicAPI.appleSearch(q);
    } else if (state.searchMode === 'soundcloud' || isScUrl) {
      results = await window.ytMusicAPI.scSearch(q);
    } else if (state.searchMode === 'spotify' && !isSpotifyUrl) {
      if (state.spotify.connected) {
        results = await window.ytMusicAPI.spotifySearch(q);
      } else {
        results = await window.ytMusicAPI.search(q, 'songs');
        showToast('Showing YouTube Music results — connect Spotify in the Spotify tab to search Spotify directly');
      }
    } else {
      results = await window.ytMusicAPI.search(q, state.searchMode === 'videos' ? 'videos' : 'songs');
    }
    state.searchResults = results || [];
    hideBanner();

    if (state.searchResults.length === 0) {
      showBanner('No tracks found. Try a different search term or paste a direct link.');
      return;
    }

    const src = state.searchResults[0].source;
    const labelMap = {
      spotify: 'Spotify tracks',
      apple: 'Apple Music tracks',
      soundcloud: 'SoundCloud tracks',
    };
    const label = labelMap[src] || (state.searchMode === 'videos' ? 'videos' : 'songs');
    els.viewSubtitle.textContent = `${state.searchResults.length} ${label} found · Click any track to play immediately`;

    renderTrackList(state.searchResults);

    if (
      autoPlayFirst ||
      src === 'direct' ||
      ((isSpotifyUrl || isAppleUrl || isScUrl) && state.searchResults.length === 1)
    ) {
      playTrackFromList(state.searchResults, 0);
    }
  } catch (err) {
    showBanner(escapeHtml(err.message || 'Search failed. Please check your connection.'), true);
  }
}

function showBanner(html, isError = false) {
  els.stateBanner.innerHTML = html;
  els.stateBanner.classList.remove('hidden');
  els.stateBanner.classList.toggle('error', isError);
}

function hideBanner() {
  els.stateBanner.classList.add('hidden');
  els.stateBanner.classList.remove('error');
}

function switchView(view) {
  state.view = view;
  updateNavActive();
  renderCurrentView();
}

function updateNavActive() {
  els.navItems.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === state.view);
  });
}

/* ==================== Optional Account & YouTube Playlists ==================== */
function renderAccountUI() {
  const signedIn = Boolean(state.account && state.account.signedIn);
  els.accountGuest.classList.toggle('hidden', signedIn);
  els.accountUser.classList.toggle('hidden', !signedIn);
  els.topbarSigninBtn.classList.toggle('hidden', signedIn);

  if (signedIn) {
    els.accountName.textContent = state.account.name || 'YouTube Account';
    els.accountHandle.textContent = state.account.handle || 'Signed in';
    if (state.account.avatar) {
      els.accountAvatar.src = state.account.avatar;
      els.accountAvatar.classList.remove('hidden');
    } else {
      els.accountAvatar.classList.add('hidden');
    }
  }
  updateHomeStatusPills();
}

function openSignInPage() {
  openYtmWebView({ openSignIn: !(state.ytmWeb && state.ytmWeb.signedIn) });
}

/* ==================== Embedded YouTube Music Web App ==================== */
let ytmWebResizeFrame = 0;

function getYtmWebHostRect() {
  if (!els.ytmWebHost) return null;
  const r = els.ytmWebHost.getBoundingClientRect();
  if (r.width < 10 || r.height < 10) return null;
  return { x: r.left, y: r.top, width: r.width, height: r.height };
}

function syncYtmWebBounds() {
  cancelAnimationFrame(ytmWebResizeFrame);
  ytmWebResizeFrame = requestAnimationFrame(() => {
    if (
      state.platform === 'ytmusic' &&
      state.view === 'ytm-web' &&
      state.ytmWeb &&
      state.ytmWeb.open &&
      window.ytMusicAPI.ytmWebSetBounds
    ) {
      const rect = getYtmWebHostRect();
      if (rect) {
        window.ytMusicAPI.ytmWebSetBounds(rect).catch(() => {});
      }
    }
  });
}

function hideYtmWebView() {
  if (els.contentArea) els.contentArea.classList.remove('ytm-web-active');
  if (els.viewHeader) els.viewHeader.classList.remove('hidden');
  if (els.ytmWebSection) els.ytmWebSection.classList.add('hidden');
  if (state.ytmWeb && state.ytmWeb.visible && window.ytMusicAPI.ytmWebHide) {
    window.ytMusicAPI.ytmWebHide().catch(() => {});
  }
}

function renderYtmWebToolbar() {
  const st = state.ytmWeb || {};
  if (els.ytmWebDot) {
    els.ytmWebDot.classList.toggle('hidden', !st.open);
  }
  if (els.ytmWebStatusDot) {
    els.ytmWebStatusDot.classList.toggle('live', Boolean(st.playing && !st.muted));
    els.ytmWebStatusDot.classList.toggle('signed-in', Boolean(st.signedIn && (!st.playing || st.muted)));
  }
  if (els.ytmWebStatusText) {
    if (st.playing && st.muted) els.ytmWebStatusText.textContent = 'Playing · Muted';
    else if (st.playing) els.ytmWebStatusText.textContent = st.signedIn ? 'Signed in · Playing' : 'Playing';
    else if (st.signedIn) els.ytmWebStatusText.textContent = 'Signed in · Full library & Premium';
    else els.ytmWebStatusText.textContent = 'Sign in with Google · No setup required';
  }
  if (els.ytmWebBack) els.ytmWebBack.disabled = !st.canGoBack;
  if (els.ytmWebForward) els.ytmWebForward.disabled = !st.canGoForward;
  if (els.ytmWebMute) els.ytmWebMute.textContent = st.muted ? 'Unmute' : 'Mute';
  if (els.ytmWebSignin) els.ytmWebSignin.classList.toggle('hidden', Boolean(st.signedIn));
  if (els.ytmWebSignout) els.ytmWebSignout.classList.toggle('hidden', !st.signedIn);
}

function showYtmWebView({ openSignIn = false } = {}) {
  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.spotifySection.classList.add('hidden');
  els.appleSection.classList.add('hidden');
  els.scSection.classList.add('hidden');
  els.settingsSection.classList.add('hidden');
  els.trackList.innerHTML = '';
  hideBanner();

  if (els.viewHeader) els.viewHeader.classList.add('hidden');
  if (els.contentArea) els.contentArea.classList.add('ytm-web-active');
  if (els.ytmWebSection) els.ytmWebSection.classList.remove('hidden');
  renderYtmWebToolbar();

  requestAnimationFrame(() => {
    const rect = getYtmWebHostRect();
    if (rect && window.ytMusicAPI.ytmWebShow) {
      window.ytMusicAPI
        .ytmWebShow(rect, { openSignIn })
        .then((st) => {
          if (st) {
            state.ytmWeb = { ...state.ytmWeb, ...st };
            renderYtmWebToolbar();
          }
        })
        .catch(() => {});
    }
  });
}

function openYtmWebView({ openSignIn = false } = {}) {
  if (state.platform !== 'ytmusic') {
    selectPlatform('ytmusic', 'ytm-web');
    if (openSignIn) {
      showYtmWebView({ openSignIn: true });
    }
    return;
  }
  state.view = 'ytm-web';
  updateNavActive();
  showYtmWebView({ openSignIn });
}

async function handleConnectChannel(handleInput, statusEl, submitBtn) {
  const handle = (handleInput || '').trim();
  if (!handle) {
    if (statusEl) {
      statusEl.textContent = 'Enter your YouTube @handle (for example: @yourname) or channel URL.';
      statusEl.classList.remove('hidden');
    }
    showToast('Enter a YouTube @handle first');
    return;
  }
  if (statusEl) statusEl.classList.add('hidden');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Connecting...';
  }
  try {
    const res = await window.ytMusicAPI.connectChannel(handle);
    state.account = res;
    state.userPlaylists = res.playlists || [];
    state.activePlaylist = null;
    renderAccountUI();
    showToast(`Connected ${res.name || handle}`);
    loadUserPlaylistsView(false);
  } catch (err) {
    const msg = err.message || 'Could not connect YouTube channel';
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.classList.remove('hidden');
    }
    showToast(msg);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Connect Channel';
    }
  }
}

async function handleSignIn(creds = null, statusEl = null, submitBtn = null) {
  // Called from sidebar/topbar Sign-in buttons (MouseEvent or null) -> open Sign-In page
  if (!creds || typeof creds.clientId !== 'string') {
    openSignInPage();
    return;
  }

  const cleanId = creds.clientId.trim();
  const cleanSecret = (creds.clientSecret || '').trim();
  if (!cleanId) {
    const msg =
      'Please paste your Google OAuth Desktop Client ID above first — or use the 1-click YouTube @handle connect right above with zero setup.';
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.classList.remove('hidden');
      statusEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const idField = document.getElementById('google-client-id-input');
    if (idField) idField.focus();
    showToast('Enter a Google OAuth Client ID first');
    return;
  }

  if (!cleanSecret) {
    const msg =
      'Please also paste your Google OAuth Client Secret (Google requires it for Desktop OAuth token exchange — you can find it right next to your Client ID in Google Cloud Console).';
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.classList.remove('hidden');
      statusEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    const secretField = document.getElementById('google-client-secret-input');
    if (secretField) secretField.focus();
    showToast('Paste your Google Client Secret too');
    return;
  }

  if (statusEl) {
    statusEl.classList.add('hidden');
  }
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Waiting for browser...';
  }

  try {
    showToast('Opening Google sign-in in your system browser...');
    const res = await window.ytMusicAPI.signIn({
      clientId: cleanId,
      clientSecret: cleanSecret,
    });
    if (res && res.signedIn) {
      state.account = res;
      state.userPlaylists = [];
      state.activePlaylist = null;
      renderAccountUI();
      showToast(`Signed in as ${res.name || 'Google Account'}`);
      if (state.view === 'playlists') {
        loadUserPlaylistsView(true);
      }
    } else if (res && res.cancelled) {
      showToast('Sign-in cancelled — continuing in Guest Mode');
    }
  } catch (err) {
    const msg = err.message || 'Sign-in did not complete';
    if (statusEl) {
      statusEl.textContent = msg;
      statusEl.classList.remove('hidden');
      statusEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    showBanner(escapeHtml(msg), true);
    showToast(msg);
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Sign in with Google (Browser)';
    }
  }
}

async function handleSignOut() {
  try {
    const res = await window.ytMusicAPI.signOut();
    state.account = { ...state.account, ...res, signedIn: false };
    state.userPlaylists = [];
    state.activePlaylist = null;
    state.activePlaylistTracks = [];
    renderAccountUI();
    showToast('Signed out — continuing in Guest Mode');
    if (state.view === 'playlists') {
      renderCurrentView();
    }
  } catch {
    showToast('Could not sign out');
  }
}

async function handleYtPublicPlaylistImport(input) {
  const val = (input || '').trim();
  if (!val) return;
  els.playlistGrid.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = 'Importing YouTube Playlist...';
  els.viewSubtitle.textContent = 'Fetching tracks from playlist URL';
  els.viewActions.innerHTML = `<button class="secondary-btn" id="back-playlists-btn">← Back</button>`;
  document.getElementById('back-playlists-btn').addEventListener('click', () => {
    state.activePlaylist = null;
    loadUserPlaylistsView(false);
  });
  showBanner('<span class="spinner"></span><span>Loading YouTube playlist...</span>');

  try {
    const imported = await window.ytMusicAPI.importYtPlaylist(val);
    hideBanner();
    const alreadySaved = state.savedYtCollections.some(
      (c) => c.entity.id === imported.entity.id
    );
    state.activePlaylist = {
      browseId: imported.entity.id,
      title: imported.entity.title,
      subtitle: imported.entity.subtitle,
      thumbnail: imported.entity.thumbnail,
      isImported: true,
      isSaved: alreadySaved,
      entity: imported.entity,
    };
    state.activePlaylistTracks = imported.tracks;
    renderOpenedPlaylist();
  } catch (err) {
    hideBanner();
    loadUserPlaylistsView(false);
    showBanner(escapeHtml(err.message || 'Could not import YouTube playlist.'), true);
  }
}

async function loadUserPlaylistsView(forceRefresh = false) {
  els.welcomeSection.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.playlistGrid.innerHTML = '';
  els.viewActions.innerHTML = '';
  hideBanner();

  if (state.activePlaylist) {
    renderOpenedPlaylist();
    return;
  }

  if (!state.account.signedIn) {
    els.playlistGrid.classList.add('hidden');
    els.viewTitle.textContent = 'YouTube Music Playlists';
    els.viewSubtitle.textContent = 'Import any public playlist in Guest Mode, or sign in via your system browser.';

    const savedCardsHtml =
      state.savedYtCollections.length > 0
        ? `
          <div class="shelf-header-row" style="margin-top:16px;margin-bottom:10px;">
            <h2 class="shelf-title">Saved YouTube Playlists</h2>
          </div>
          <div class="playlist-grid" id="yt-saved-grid">
            ${state.savedYtCollections
              .map(
                (col, idx) => `
              <div class="playlist-card" data-yt-saved-idx="${idx}">
                <div class="playlist-card-head">
                  <div class="playlist-cover">
                    ${
                      col.entity.thumbnail
                        ? `<img src="${escapeHtml(col.entity.thumbnail)}" alt="" loading="lazy" />`
                        : ''
                    }
                  </div>
                  <button class="playlist-delete-btn" data-yt-del-idx="${idx}" title="Remove saved playlist" aria-label="Remove">
                    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                </div>
                <div class="playlist-title">${escapeHtml(col.entity.title)}</div>
                <div class="playlist-sub">${escapeHtml(col.entity.subtitle || `${col.tracks.length} tracks`)}</div>
              </div>`
              )
              .join('')}
          </div>`
        : '';

    els.trackList.innerHTML = `
      <div class="ytm-web-hero-card">
        <div class="spotify-card-title">Sign in to YouTube Music <span class="optional-tag">Recommended · No Setup</span></div>
        <div class="spotify-card-sub">Open the official YouTube Music app directly inside Pulse and sign in with your Google account — access your private playlists, Liked Music, mixes, and YouTube Premium with zero Google Cloud setup.</div>
        <div class="ytm-web-hero-actions">
          <button type="button" class="search-submit" id="open-ytm-web-signin-btn">Sign in to YouTube Music</button>
          <button type="button" class="secondary-btn" id="open-ytm-web-browse-btn">Open YT Music Web</button>
        </div>
      </div>

      <div class="yt-import-card">
        <div class="spotify-card-title">Quick Connect with YouTube @handle <span class="optional-tag">Public Playlists</span></div>
        <div class="spotify-card-sub">Enter your YouTube @handle or channel URL to sign in instantly and load your public playlists (no Google Cloud setup needed).</div>
        <form class="spotify-import-form" id="yt-channel-form">
          <input
            type="text"
            id="yt-channel-input"
            class="spotify-text-input yt-input"
            placeholder="@yourhandle or https://youtube.com/@yourhandle"
            autocomplete="off"
            spellcheck="false"
          />
          <button type="submit" class="search-submit" id="yt-channel-submit">Connect Channel</button>
        </form>
        <div class="inline-error hidden" id="yt-channel-error"></div>
      </div>

      <div class="yt-import-card" style="margin-top:12px;">
        <div class="spotify-card-title">Import YouTube / YouTube Music Playlist URL</div>
        <div class="spotify-card-sub">Paste any public or unlisted playlist URL (?list=...) to load &amp; save its tracks.</div>
        <form class="spotify-import-form" id="yt-import-form">
          <input
            type="text"
            id="yt-import-input"
            class="spotify-text-input yt-input"
            placeholder="https://music.youtube.com/playlist?list=..."
            autocomplete="off"
            spellcheck="false"
          />
          <button type="submit" class="secondary-btn">Import &amp; Load</button>
        </form>
      </div>

      ${savedCardsHtml}

      <div class="auth-callout" style="margin-top:14px;max-width:100%;">
        <h3>Full Google Account OAuth (Private Playlists) <span class="optional-tag">Advanced · Optional</span></h3>
        <p>For private YouTube playlists &amp; Liked Music, Pulse uses Google's official Desktop OAuth 2.0 flow in your real system browser:</p>
        <div class="spotify-steps" style="width:100%;">
          <div>1. Open <button type="button" class="inline-link" id="google-cloud-link" style="color:#ff6b86;">Google Cloud Console</button>, enable <strong>YouTube Data API v3</strong>, and create an <strong>OAuth Client ID (Desktop app)</strong>.</div>
          <div class="redirect-uri-row">
            <code id="google-redirect-uri">${escapeHtml(state.account.redirectUri || 'http://127.0.0.1:43821/google-callback')}</code>
            <button type="button" class="secondary-btn small-btn" id="copy-google-redirect-btn">Copy</button>
          </div>
          <div>2. Paste your Client ID &amp; Client Secret below, then click Sign in:</div>
        </div>
        <form class="google-oauth-form" id="google-oauth-form">
          <input
            type="text"
            id="google-client-id-input"
            class="spotify-text-input yt-input"
            placeholder="Google OAuth Desktop Client ID (required for OAuth)"
            value="${escapeHtml(state.account.clientId || '')}"
            autocomplete="off"
            spellcheck="false"
          />
          <input
            type="password"
            id="google-client-secret-input"
            class="spotify-text-input yt-input"
            placeholder="Google OAuth Client Secret (required for Desktop OAuth)"
            value="${escapeHtml(state.account.clientSecret || '')}"
            autocomplete="off"
            spellcheck="false"
          />
          <div class="inline-error hidden" id="google-oauth-error"></div>
          <div class="auth-callout-actions">
            <button type="submit" class="search-submit" id="google-oauth-submit">Sign in with Google (Browser)</button>
            <button type="button" class="secondary-btn" id="callout-guest-btn">Continue as Guest</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById('open-ytm-web-signin-btn').addEventListener('click', () => {
      openYtmWebView({ openSignIn: true });
    });

    document.getElementById('open-ytm-web-browse-btn').addEventListener('click', () => {
      openYtmWebView({ openSignIn: false });
    });

    document.getElementById('yt-channel-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleConnectChannel(
        document.getElementById('yt-channel-input').value,
        document.getElementById('yt-channel-error'),
        document.getElementById('yt-channel-submit')
      );
    });

    document.getElementById('yt-import-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleYtPublicPlaylistImport(document.getElementById('yt-import-input').value);
    });

    document.getElementById('google-cloud-link').addEventListener('click', () => {
      window.ytMusicAPI.openExternal('https://console.cloud.google.com/apis/credentials');
    });

    document.getElementById('copy-google-redirect-btn').addEventListener('click', async () => {
      const uri = state.account.redirectUri || 'http://127.0.0.1:43821/google-callback';
      try {
        await navigator.clipboard.writeText(uri);
        showToast('Copied Google Redirect URI');
      } catch {
        showToast(uri);
      }
    });

    document.getElementById('google-oauth-form').addEventListener('submit', (e) => {
      e.preventDefault();
      handleSignIn(
        {
          clientId: document.getElementById('google-client-id-input').value,
          clientSecret: document.getElementById('google-client-secret-input').value,
        },
        document.getElementById('google-oauth-error'),
        document.getElementById('google-oauth-submit')
      );
    });

    document.getElementById('callout-guest-btn').addEventListener('click', () => {
      switchView('discover');
    });

    const savedGrid = document.getElementById('yt-saved-grid');
    if (savedGrid) {
      savedGrid.querySelectorAll('[data-yt-saved-idx]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('.playlist-delete-btn')) return;
          const idx = Number(card.dataset.ytSavedIdx);
          const col = state.savedYtCollections[idx];
          state.activePlaylist = {
            browseId: col.entity.id,
            title: col.entity.title,
            subtitle: col.entity.subtitle,
            thumbnail: col.entity.thumbnail,
            isImported: true,
            isSaved: true,
            entity: col.entity,
          };
          state.activePlaylistTracks = col.tracks;
          renderOpenedPlaylist();
        });
      });

      savedGrid.querySelectorAll('[data-yt-del-idx]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const idx = Number(btn.dataset.ytDelIdx);
          state.savedYtCollections.splice(idx, 1);
          scheduleSave();
          loadUserPlaylistsView(false);
          showToast('Removed saved YouTube playlist');
        });
      });
    }
    return;
  }

  if (state.account.mode === 'web') {
    els.playlistGrid.classList.add('hidden');
    els.viewTitle.textContent = 'YouTube Music Library';
    els.viewSubtitle.textContent = 'Signed in via YouTube Music Web — your full library, Liked Music & private playlists are ready.';
    els.viewActions.innerHTML = `<button class="search-submit" id="open-ytm-web-from-pl">Open YouTube Music</button>`;
    document.getElementById('open-ytm-web-from-pl').addEventListener('click', () => {
      openYtmWebView({ openSignIn: false });
    });
    els.trackList.innerHTML = `
      <div class="ytm-web-hero-card">
        <div class="spotify-card-title">Signed in to YouTube Music</div>
        <div class="spotify-card-sub">Open the embedded YouTube Music tab to browse your private playlists, Liked Music, Supermixes, and uploads with Pulse's 10-band EQ.</div>
        <div class="ytm-web-hero-actions">
          <button type="button" class="search-submit" id="ytm-web-library-open-btn">Open Your YouTube Music Library</button>
          <button type="button" class="secondary-btn" id="ytm-web-signout-inline-btn">Sign Out</button>
        </div>
      </div>
      <div class="yt-import-card">
        <div class="spotify-card-title">Import Public YouTube Playlist URL</div>
        <div class="spotify-card-sub">Or paste any public playlist URL (?list=...) to play it in Pulse's native track list.</div>
        <form class="spotify-import-form" id="yt-import-form-signed">
          <input
            type="text"
            id="yt-import-input-signed"
            class="spotify-text-input yt-input"
            placeholder="https://music.youtube.com/playlist?list=..."
            autocomplete="off"
            spellcheck="false"
          />
          <button type="submit" class="secondary-btn">Import &amp; Load</button>
        </form>
      </div>
    `;
    document.getElementById('ytm-web-library-open-btn').addEventListener('click', () => {
      openYtmWebView({ openSignIn: false });
    });
    document.getElementById('ytm-web-signout-inline-btn').addEventListener('click', () => {
      handleSignOut();
    });
    document.getElementById('yt-import-form-signed').addEventListener('submit', (e) => {
      e.preventDefault();
      handleYtPublicPlaylistImport(document.getElementById('yt-import-input-signed').value);
    });
    return;
  }

  els.viewTitle.textContent = 'Your YouTube Playlists';
  els.viewSubtitle.textContent = `Synced with ${state.account.name || 'your account'}`;
  els.viewActions.innerHTML = `<button class="secondary-btn" id="refresh-playlists-btn">Refresh</button>`;
  document.getElementById('refresh-playlists-btn').addEventListener('click', () => {
    loadUserPlaylistsView(true);
  });

  if (state.userPlaylists.length > 0 && !forceRefresh) {
    renderPlaylistsGrid();
    return;
  }

  els.playlistGrid.classList.add('hidden');
  showBanner('<span class="spinner"></span><span>Loading your YouTube playlists...</span>');

  try {
    const playlists = await window.ytMusicAPI.getUserPlaylists();
    state.userPlaylists = playlists || [];
    hideBanner();

    if (state.userPlaylists.length === 0) {
      showBanner('No playlists found on your YouTube account.');
      return;
    }

    renderPlaylistsGrid();
  } catch (err) {
    showBanner(escapeHtml(err.message || 'Could not load playlists.'), true);
  }
}

function renderPlaylistsGrid() {
  els.playlistGrid.classList.remove('hidden');
  els.playlistGrid.innerHTML = state.userPlaylists
    .map(
      (pl, idx) => `
      <div class="playlist-card" data-idx="${idx}">
        <div class="playlist-cover">
          ${
            pl.thumbnail
              ? `<img src="${escapeHtml(pl.thumbnail)}" alt="" loading="lazy" />`
              : `<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.8">
                   <path d="M12 21s-7-4.35-9.33-8.28C.95 9.84 2.4 6 6.2 6c2.04 0 3.45 1.12 4.3 2.34C11.35 7.12 12.76 6 14.8 6c3.8 0 5.25 3.84 3.53 6.72C19 16.65 12 21 12 21z" />
                 </svg>`
          }
        </div>
        <div class="playlist-title">${escapeHtml(pl.title)}</div>
        <div class="playlist-sub">${escapeHtml(pl.subtitle || 'Playlist')}</div>
      </div>
    `
    )
    .join('');

  els.playlistGrid.querySelectorAll('.playlist-card').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.idx);
      openPlaylist(state.userPlaylists[idx]);
    });
  });
}

async function openPlaylist(playlist) {
  if (!playlist) return;
  state.activePlaylist = playlist;
  state.activePlaylistTracks = [];
  els.playlistGrid.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = playlist.title;
  els.viewSubtitle.textContent = playlist.subtitle || 'YouTube Music Playlist';
  els.viewActions.innerHTML = `<button class="secondary-btn" id="back-playlists-btn">← Back</button>`;
  document.getElementById('back-playlists-btn').addEventListener('click', () => {
    state.activePlaylist = null;
    loadUserPlaylistsView(false);
  });

  showBanner(`<span class="spinner"></span><span>Loading tracks from "${escapeHtml(playlist.title)}"...</span>`);
  try {
    const tracks = await window.ytMusicAPI.getPlaylistTracks(playlist.browseId);
    state.activePlaylistTracks = tracks || [];
    hideBanner();
    renderOpenedPlaylist();
  } catch (err) {
    showBanner(escapeHtml(err.message || 'Could not load playlist tracks.'), true);
  }
}

function renderOpenedPlaylist() {
  const pl = state.activePlaylist;
  if (!pl) return;
  els.playlistGrid.classList.add('hidden');
  els.viewTitle.textContent = pl.title;
  els.viewSubtitle.textContent = `${state.activePlaylistTracks.length} tracks · YouTube Playlist`;
  const canSave = Boolean(pl.isImported && !pl.isSaved && state.activePlaylistTracks.length > 0);
  els.viewActions.innerHTML = `
    <button class="secondary-btn" id="back-playlists-btn">← Back</button>
    ${canSave ? '<button class="secondary-btn" id="save-yt-pl-btn">Save to Library</button>' : ''}
    ${state.activePlaylistTracks.length > 0 ? '<button class="search-submit" id="play-all-pl-btn">Play All</button>' : ''}
  `;
  document.getElementById('back-playlists-btn').addEventListener('click', () => {
    state.activePlaylist = null;
    loadUserPlaylistsView(false);
  });
  const saveBtn = document.getElementById('save-yt-pl-btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      state.savedYtCollections.unshift({
        entity: pl.entity,
        tracks: state.activePlaylistTracks,
      });
      pl.isSaved = true;
      scheduleSave();
      renderOpenedPlaylist();
      showToast(`Saved "${pl.title}" to YouTube Playlists`);
    });
  }
  const playAllBtn = document.getElementById('play-all-pl-btn');
  if (playAllBtn) {
    playAllBtn.addEventListener('click', () => {
      playTrackFromList(state.activePlaylistTracks, 0);
    });
  }

  if (state.activePlaylistTracks.length === 0) {
    els.trackList.innerHTML = '';
    showBanner('This playlist has no playable tracks.');
    return;
  }
  renderTrackList(state.activePlaylistTracks);
}

/* ==================== Platform Picker & Workspace Switching ==================== */
function showPlatformHome() {
  hideYtmWebView();
  state.platform = null;
  els.platformHome.classList.remove('hidden');
  updateHomeStatusPills();
}

function selectPlatform(platform, initialView = null) {
  state.platform = platform;
  els.appShell.dataset.platform = platform;
  els.platformHome.classList.add('hidden');

  // Reset active mode buttons
  [els.modeSongs, els.modeVideos, els.modeSpotify, els.modeApple, els.modeSoundcloud].forEach(
    (b) => b.classList.remove('active')
  );

  if (platform === 'spotify') {
    els.sidebarPlatformSub.textContent = 'Spotify';
    state.searchMode = 'spotify';
    els.searchInput.placeholder = 'Search Spotify or paste a Spotify track / album / playlist link...';
    els.modeSpotify.classList.add('active');
    state.activeSpotifyCollection = null;
    switchView(initialView || 'spotify');
  } else if (platform === 'apple') {
    els.sidebarPlatformSub.textContent = 'Apple Music';
    state.searchMode = 'apple';
    els.searchInput.placeholder = 'Search Apple Music catalog or paste a music.apple.com link...';
    els.modeApple.classList.add('active');
    state.activeAppleCollection = null;
    switchView(initialView || 'apple');
  } else if (platform === 'soundcloud') {
    els.sidebarPlatformSub.textContent = 'SoundCloud';
    state.searchMode = 'soundcloud';
    els.searchInput.placeholder = 'Search SoundCloud tracks & remixes or paste a soundcloud.com link...';
    els.modeSoundcloud.classList.add('active');
    state.activeScCollection = null;
    switchView(initialView || 'soundcloud');
  } else {
    els.sidebarPlatformSub.textContent = 'YouTube Music';
    if (state.searchMode !== 'songs' && state.searchMode !== 'videos') {
      state.searchMode = 'songs';
    }
    els.searchInput.placeholder = 'Search YouTube Music songs, artists, or paste a YouTube link...';
    els.modeSongs.classList.toggle('active', state.searchMode === 'songs');
    els.modeVideos.classList.toggle('active', state.searchMode === 'videos');
    switchView(initialView || 'discover');
    if (!initialView || initialView === 'discover') {
      els.searchInput.focus();
    }
  }
}

function updateHomeStatusPills() {
  if (state.account && state.account.signedIn) {
    els.homeYtmStatus.textContent = state.account.name || 'Signed In';
    els.homeYtmStatus.classList.add('signed-in');
  } else {
    els.homeYtmStatus.textContent = 'Guest Mode';
    els.homeYtmStatus.classList.remove('signed-in');
  }

  if (state.spotify && state.spotify.connected) {
    els.homeSpotifyStatus.textContent = state.spotify.user?.name || 'Connected';
    els.homeSpotifyStatus.classList.add('connected');
  } else {
    els.homeSpotifyStatus.textContent = 'Guest Mode';
    els.homeSpotifyStatus.classList.remove('connected');
  }
}

/* ==================== Equalizer (10-Band DSP) & Settings ==================== */
function updateLogoPlaybackState() {
  const playing = state.isPlaying;
  els.sidebarLogo.classList.toggle('is-playing', playing);
  els.aboutLogo.classList.toggle('is-playing', playing);
  els.homeLogo.classList.toggle('is-playing', playing);
  els.sidebarBrandText.classList.toggle('is-playing', playing);
  els.homeBrandText.classList.toggle('is-playing', playing);
  els.aboutBrandText.classList.toggle('is-playing', playing);
}

function applyLogoMotionPreference() {
  document.body.classList.toggle('reduce-logo-motion', !state.animateLogo);
  els.settingAnimateLogo.checked = state.animateLogo;
}

function formatDb(val) {
  const n = Number(val) || 0;
  if (n > 0) return `+${n.toFixed(1)}`;
  return n.toFixed(1);
}

function renderEQPresets() {
  const names = Object.keys(EQ_PRESETS);
  els.eqPresets.innerHTML = names
    .map(
      (name) =>
        `<button class="eq-preset-btn ${state.eq.preset === name ? 'active' : ''}" data-preset="${escapeHtml(name)}">${escapeHtml(name)}</button>`
    )
    .join('');

  els.eqPresets.querySelectorAll('.eq-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const presetName = btn.dataset.preset;
      const gains = EQ_PRESETS[presetName];
      if (!gains) return;
      state.eq.preset = presetName;
      state.eq.gains = [...gains];
      if (!state.eq.enabled && presetName !== 'Flat') {
        state.eq.enabled = true;
      }
      syncEQUI();
      applyEQToPlayer();
      scheduleSave();
    });
  });
}

function buildEQSliders() {
  const preampCol = `
    <div class="eq-band-col preamp-col">
      <div class="eq-db-val" id="eq-val-preamp">${formatDb(state.eq.preamp)}</div>
      <div class="eq-slider-slot">
        <input type="range" class="eq-slider" id="eq-slider-preamp" min="-12" max="12" step="0.5" value="${state.eq.preamp}" aria-label="Preamp dB" />
      </div>
      <div class="eq-freq-label">Pre</div>
    </div>
  `;

  const bandCols = EQ_BANDS.map(
    (label, idx) => `
      <div class="eq-band-col">
        <div class="eq-db-val" id="eq-val-${idx}">${formatDb(state.eq.gains[idx])}</div>
        <div class="eq-slider-slot">
          <input type="range" class="eq-slider" data-band="${idx}" id="eq-slider-${idx}" min="-12" max="12" step="0.5" value="${state.eq.gains[idx]}" aria-label="${label} Hz gain" />
        </div>
        <div class="eq-freq-label">${label}</div>
      </div>
    `
  ).join('');

  els.eqSlidersGrid.innerHTML = preampCol + bandCols;

  const preampInput = document.getElementById('eq-slider-preamp');
  preampInput.addEventListener('input', () => {
    state.eq.preamp = Number(preampInput.value);
    document.getElementById('eq-val-preamp').textContent = formatDb(state.eq.preamp);
    if (!state.eq.enabled) {
      state.eq.enabled = true;
      updateEQStatusUI();
    }
    renderEQCurve();
    applyEQToPlayer();
    scheduleSave();
  });

  els.eqSlidersGrid.querySelectorAll('[data-band]').forEach((slider) => {
    slider.addEventListener('input', () => {
      const idx = Number(slider.dataset.band);
      const val = Number(slider.value);
      state.eq.gains[idx] = val;
      state.eq.preset = 'Custom';
      document.getElementById(`eq-val-${idx}`).textContent = formatDb(val);
      if (!state.eq.enabled) {
        state.eq.enabled = true;
      }
      updateEQStatusUI();
      renderEQPresets();
      renderEQCurve();
      applyEQToPlayer();
      scheduleSave();
    });
  });
}

function renderEQCurve() {
  const width = 600;
  const height = 110;
  const padX = 24;
  const usableW = width - padX * 2;
  const midY = height / 2;
  const maxAmp = 42;

  const pts = state.eq.gains.map((g, i) => {
    const effective = state.eq.enabled ? Math.max(-12, Math.min(12, g + state.eq.preamp * 0.45)) : 0;
    const x = padX + (i / (EQ_BANDS.length - 1)) * usableW;
    const y = midY - (effective / 12) * maxAmp;
    return [x, y];
  });

  if (pts.length === 0) return;

  // Smooth Catmull-Rom-style cubic spline path
  let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1[0] + (p2[0] - p0[0]) / 6;
    const cp1y = p1[1] + (p2[1] - p0[1]) / 6;
    const cp2x = p2[0] - (p3[0] - p1[0]) / 6;
    const cp2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
  }

  const area = `${d} L ${pts[pts.length - 1][0].toFixed(1)} ${height} L ${pts[0][0].toFixed(1)} ${height} Z`;
  els.eqCurveLine.setAttribute('d', d);
  els.eqCurveArea.setAttribute('d', area);
  els.eqCurveLine.style.stroke = state.eq.enabled ? '#ff2d55' : 'rgba(255,255,255,0.28)';
}

function updateEQStatusUI() {
  els.eqEnableToggle.checked = state.eq.enabled;
  els.eqNavBadge.classList.toggle('hidden', !state.eq.enabled);
  els.barEqBtn.classList.toggle('active', state.eq.enabled);
  if (state.eq.enabled) {
    els.eqStatusText.textContent = `Active · Preset: ${state.eq.preset} · Live 10-band Web Audio DSP`;
    els.eqStatusText.classList.add('active');
  } else {
    els.eqStatusText.textContent = 'Bypassed · Enable to shape live YouTube Music audio';
    els.eqStatusText.classList.remove('active');
  }
}

function syncEQUI() {
  const preampEl = document.getElementById('eq-slider-preamp');
  if (preampEl) {
    preampEl.value = String(state.eq.preamp);
    document.getElementById('eq-val-preamp').textContent = formatDb(state.eq.preamp);
  }
  state.eq.gains.forEach((g, idx) => {
    const el = document.getElementById(`eq-slider-${idx}`);
    if (el) {
      el.value = String(g);
      document.getElementById(`eq-val-${idx}`).textContent = formatDb(g);
    }
  });
  renderEQPresets();
  updateEQStatusUI();
  renderEQCurve();
}

async function applyEQToPlayer() {
  try {
    await window.ytMusicAPI.applyEQ({
      enabled: state.eq.enabled,
      preamp: state.eq.preamp,
      gains: state.eq.gains,
    });
  } catch {
    // Player iframe may not be mounted yet; will auto-apply when playback starts
  }
}

function renderSettingsView(tabOverride = null) {
  if (tabOverride) {
    state.settingsTab = tabOverride;
  }
  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.settingsSection.classList.remove('hidden');

  const titles = {
    eq: ['Equalizer & Audio Settings', 'Shape live YouTube Music audio with a 10-band equalizer and presets.'],
    general: ['General Settings', 'Customize playback, search defaults, and visual preferences.'],
    about: ['About Pulse', 'App version, project links, and open-source credits.'],
  };
  const [title, sub] = titles[state.settingsTab] || titles.eq;
  els.viewTitle.textContent = title;
  els.viewSubtitle.textContent = sub;

  els.settingsTabs.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === state.settingsTab);
  });

  els.panelEq.classList.toggle('hidden', state.settingsTab !== 'eq');
  els.panelGeneral.classList.toggle('hidden', state.settingsTab !== 'general');
  els.panelAbout.classList.toggle('hidden', state.settingsTab !== 'about');

  // Sync general setting controls
  els.settingAutoplay.checked = state.autoplay;
  els.settingAnimateLogo.checked = state.animateLogo;
  els.settingModeSongs.classList.toggle('active', state.searchMode === 'songs');
  els.settingModeVideos.classList.toggle('active', state.searchMode === 'videos');
  els.settingStageArt.classList.toggle('active', !state.videoMode);
  els.settingStageVideo.classList.toggle('active', state.videoMode);

  if (state.settingsTab === 'eq') {
    syncEQUI();
  }
}

/* ==================== Spotify Hub, Import & Optional PKCE Auth ==================== */
function renderSpotifyAccountUI() {
  const connected = Boolean(state.spotify && state.spotify.connected);
  els.spotifyConnectedDot.classList.toggle('hidden', !connected);
  els.spotifyDisconnectedBox.classList.toggle('hidden', connected);
  els.spotifyConnectedBox.classList.toggle('hidden', !connected);
  els.spotifyRedirectUri.textContent =
    state.spotify.redirectUri || 'http://127.0.0.1:43821/spotify-callback';

  if (state.spotify.clientId && !els.spotifyClientIdInput.value) {
    els.spotifyClientIdInput.value = state.spotify.clientId;
  }

  if (connected && state.spotify.user) {
    els.spotifyUserName.textContent = state.spotify.user.name || 'Spotify User';
    els.spotifyUserPlan.textContent = state.spotify.user.product || 'Connected';
    els.spotifyUserEmail.textContent = state.spotify.user.email || 'Synced with Spotify Web API';
    if (state.spotify.user.avatar) {
      els.spotifyUserAvatar.src = state.spotify.user.avatar;
      els.spotifyUserAvatar.classList.remove('hidden');
    } else {
      els.spotifyUserAvatar.classList.add('hidden');
    }
  }
  updateHomeStatusPills();
}

async function loadSpotifyView(forceRefreshPlaylists = false) {
  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.settingsSection.classList.add('hidden');
  hideBanner();
  renderSpotifyAccountUI();

  if (state.activeSpotifyCollection) {
    renderOpenedSpotifyCollection();
    return;
  }

  els.spotifySection.classList.remove('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = 'Spotify';
  els.viewSubtitle.textContent = state.spotify.connected
    ? `Connected as ${state.spotify.user?.name || 'Spotify User'} · Full-song playback with 10-band EQ`
    : 'Import any Spotify track, album, or playlist in Guest Mode — or optionally connect your Spotify account.';
  els.viewActions.innerHTML = '';

  renderSavedSpotifyImports();

  if (state.spotify.connected) {
    if (state.spotify.playlists.length === 0 || forceRefreshPlaylists) {
      els.spotifyAccountPlaylistsHeader.classList.remove('hidden');
      els.spotifyAccountPlaylistsGrid.classList.add('hidden');
      showBanner('<span class="spinner"></span><span>Loading your Spotify playlists...</span>');
      try {
        state.spotify.playlists = await window.ytMusicAPI.spotifyPlaylists();
        hideBanner();
      } catch (err) {
        showBanner(escapeHtml(err.message || 'Could not load Spotify playlists.'), true);
      }
    }
    renderSpotifyAccountPlaylists();
  } else {
    els.spotifyAccountPlaylistsHeader.classList.add('hidden');
    els.spotifyAccountPlaylistsGrid.classList.add('hidden');
  }
}

function renderSpotifyAccountPlaylists() {
  const list = state.spotify.playlists || [];
  if (list.length === 0) {
    els.spotifyAccountPlaylistsHeader.classList.add('hidden');
    els.spotifyAccountPlaylistsGrid.classList.add('hidden');
    return;
  }
  els.spotifyAccountPlaylistsHeader.classList.remove('hidden');
  els.spotifyAccountPlaylistsGrid.classList.remove('hidden');
  els.spotifyAccountPlaylistsGrid.innerHTML = list
    .map(
      (pl, idx) => `
      <div class="playlist-card" data-sp-acc-idx="${idx}">
        <div class="playlist-cover spotify-cover">
          ${
            pl.thumbnail
              ? `<img src="${escapeHtml(pl.thumbnail)}" alt="" loading="lazy" />`
              : `<svg viewBox="0 0 24 24" width="38" height="38" fill="none" stroke="currentColor" stroke-width="1.8">
                   <path d="M12 21s-7-4.35-9.33-8.28C.95 9.84 2.4 6 6.2 6c2.04 0 3.45 1.12 4.3 2.34C11.35 7.12 12.76 6 14.8 6c3.8 0 5.25 3.84 3.53 6.72C19 16.65 12 21 12 21z" />
                 </svg>`
          }
        </div>
        <div class="playlist-title">${escapeHtml(pl.title)}</div>
        <div class="playlist-sub">${escapeHtml(pl.subtitle || 'Spotify')}</div>
      </div>
    `
    )
    .join('');

  els.spotifyAccountPlaylistsGrid.querySelectorAll('[data-sp-acc-idx]').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.spAccIdx);
      openSpotifyAccountPlaylist(list[idx]);
    });
  });
}

function renderSavedSpotifyImports() {
  const saved = state.savedSpotifyCollections || [];
  if (saved.length === 0) {
    els.spotifySavedHeader.classList.add('hidden');
    els.spotifySavedGrid.classList.add('hidden');
    return;
  }
  els.spotifySavedHeader.classList.remove('hidden');
  els.spotifySavedGrid.classList.remove('hidden');
  els.spotifySavedGrid.innerHTML = saved
    .map(
      (col, idx) => `
      <div class="playlist-card" data-sp-saved-idx="${idx}">
        <div class="playlist-card-head">
          <div class="playlist-cover spotify-cover">
            ${
              col.entity.thumbnail
                ? `<img src="${escapeHtml(col.entity.thumbnail)}" alt="" loading="lazy" />`
                : `<svg viewBox="0 0 24 24" width="36" height="36" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/></svg>`
            }
          </div>
          <button class="playlist-delete-btn" data-sp-del-idx="${idx}" title="Remove saved playlist" aria-label="Remove">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="playlist-title">${escapeHtml(col.entity.title)}</div>
        <div class="playlist-sub">${escapeHtml(col.entity.subtitle || `${col.tracks.length} tracks`)}</div>
      </div>
    `
    )
    .join('');

  els.spotifySavedGrid.querySelectorAll('[data-sp-saved-idx]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.playlist-delete-btn')) return;
      const idx = Number(card.dataset.spSavedIdx);
      state.activeSpotifyCollection = { ...saved[idx], isSaved: true };
      renderOpenedSpotifyCollection();
    });
  });

  els.spotifySavedGrid.querySelectorAll('[data-sp-del-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.spDelIdx);
      state.savedSpotifyCollections.splice(idx, 1);
      scheduleSave();
      renderSavedSpotifyImports();
      showToast('Removed saved Spotify import');
    });
  });
}

async function openSpotifyAccountPlaylist(pl) {
  if (!pl) return;
  els.spotifySection.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = pl.title;
  els.viewSubtitle.textContent = pl.subtitle || 'Spotify Playlist';
  els.viewActions.innerHTML = `<button class="secondary-btn" id="back-sp-btn">← Back</button>`;
  document.getElementById('back-sp-btn').addEventListener('click', () => {
    state.activeSpotifyCollection = null;
    loadSpotifyView(false);
  });

  showBanner(`<span class="spinner"></span><span>Loading tracks from "${escapeHtml(pl.title)}"...</span>`);
  try {
    const tracks = await window.ytMusicAPI.spotifyPlaylistTracks(pl.id);
    hideBanner();
    state.activeSpotifyCollection = {
      entity: pl,
      tracks: tracks || [],
      isAccountPlaylist: true,
    };
    renderOpenedSpotifyCollection();
  } catch (err) {
    showBanner(escapeHtml(err.message || 'Could not load Spotify playlist tracks.'), true);
  }
}

async function handleSpotifyImport(input) {
  const val = (input || '').trim();
  if (!val) return;
  els.spotifySection.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = 'Importing from Spotify...';
  els.viewSubtitle.textContent = 'Fetching tracklist metadata';
  els.viewActions.innerHTML = `<button class="secondary-btn" id="back-sp-btn">← Back</button>`;
  document.getElementById('back-sp-btn').addEventListener('click', () => {
    state.activeSpotifyCollection = null;
    loadSpotifyView(false);
  });
  showBanner('<span class="spinner"></span><span>Reading Spotify link...</span>');

  try {
    const imported = await window.ytMusicAPI.spotifyImport(val);
    hideBanner();
    els.spotifyImportInput.value = '';
    const alreadySaved = state.savedSpotifyCollections.some(
      (c) => c.entity.id === imported.entity.id
    );
    state.activeSpotifyCollection = {
      entity: imported.entity,
      tracks: imported.tracks,
      isSaved: alreadySaved,
    };
    renderOpenedSpotifyCollection();
    if (imported.tracks.length === 1) {
      playTrackFromList(imported.tracks, 0);
    }
  } catch (err) {
    hideBanner();
    els.spotifySection.classList.remove('hidden');
    showBanner(escapeHtml(err.message || 'Could not import Spotify link.'), true);
  }
}

function renderOpenedSpotifyCollection() {
  const col = state.activeSpotifyCollection;
  if (!col) return;
  els.spotifySection.classList.add('hidden');
  hideBanner();

  els.viewTitle.textContent = col.entity.title;
  els.viewSubtitle.textContent = `${col.tracks.length} Spotify ${
    col.tracks.length === 1 ? 'track' : 'tracks'
  } · Click any song to play full audio with Pulse EQ`;

  const canSave = !col.isAccountPlaylist && !col.isSaved && col.tracks.length > 0;
  els.viewActions.innerHTML = `
    <button class="secondary-btn" id="back-sp-btn">← Back</button>
    ${canSave ? '<button class="secondary-btn" id="save-sp-col-btn">Save to Library</button>' : ''}
    ${col.tracks.length > 0 ? '<button class="spotify-primary-btn" id="play-all-sp-btn">Play All</button>' : ''}
  `;

  document.getElementById('back-sp-btn').addEventListener('click', () => {
    state.activeSpotifyCollection = null;
    loadSpotifyView(false);
  });

  const saveBtn = document.getElementById('save-sp-col-btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      state.savedSpotifyCollections.unshift({
        entity: col.entity,
        tracks: col.tracks,
      });
      col.isSaved = true;
      scheduleSave();
      renderOpenedSpotifyCollection();
      showToast(`Saved "${col.entity.title}" to Spotify Imports`);
    });
  }

  const playAllBtn = document.getElementById('play-all-sp-btn');
  if (playAllBtn) {
    playAllBtn.addEventListener('click', () => {
      playTrackFromList(col.tracks, 0);
    });
  }

  if (col.tracks.length === 0) {
    els.trackList.innerHTML = '';
    showBanner('No playable tracks found in this Spotify collection.');
    return;
  }
  renderTrackList(col.tracks);
}

async function handleSpotifyConnect(clientId) {
  try {
    showToast('Opening Spotify sign-in window...');
    const res = await window.ytMusicAPI.spotifyConnect(clientId);
    if (res && res.connected) {
      state.spotify = { ...state.spotify, ...res, playlists: [] };
      els.spotifySetupDrawer.classList.add('hidden');
      renderSpotifyAccountUI();
      showToast(`Connected Spotify as ${res.user?.name || 'Spotify User'}`);
      if (state.view === 'spotify') {
        loadSpotifyView(true);
      }
    } else if (res && res.cancelled) {
      showToast('Spotify sign-in cancelled — continuing in Guest Mode');
    }
  } catch (err) {
    showToast(err.message || 'Spotify sign-in failed');
  }
}

async function handleSpotifyDisconnect() {
  try {
    const res = await window.ytMusicAPI.spotifyDisconnect();
    state.spotify = { ...state.spotify, ...res, user: null, playlists: [] };
    if (state.activeSpotifyCollection && state.activeSpotifyCollection.isAccountPlaylist) {
      state.activeSpotifyCollection = null;
    }
    renderSpotifyAccountUI();
    showToast('Disconnected Spotify account');
    if (state.view === 'spotify') {
      loadSpotifyView(false);
    }
  } catch {
    showToast('Could not disconnect Spotify');
  }
}

/* ==================== Apple Music Hub & Top Charts ==================== */
async function loadAppleMusicView(forceRefreshCharts = false) {
  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.spotifySection.classList.add('hidden');
  els.scSection.classList.add('hidden');
  els.settingsSection.classList.add('hidden');
  hideBanner();

  if (state.activeAppleCollection) {
    renderOpenedAppleCollection();
    return;
  }

  els.appleSection.classList.remove('hidden');
  els.viewTitle.textContent = 'Apple Music';
  els.viewSubtitle.textContent = 'Search Apple Music catalog, browse Top 25 Charts, or import any Apple Music link.';
  els.viewActions.innerHTML = '';

  renderSavedAppleImports();

  if (state.appleCharts.length > 0 && !forceRefreshCharts) {
    renderTrackList(state.appleCharts);
    return;
  }

  els.trackList.innerHTML = '';
  showBanner('<span class="spinner"></span><span>Loading Apple Music Top 25 Charts...</span>');
  try {
    state.appleCharts = await window.ytMusicAPI.appleCharts();
    hideBanner();
    if (state.appleCharts.length > 0) {
      renderTrackList(state.appleCharts);
    } else {
      showBanner('Search above to explore Apple Music tracks.');
    }
  } catch (err) {
    showBanner(escapeHtml(err.message || 'Could not load Apple Music charts.'), true);
  }
}

function renderSavedAppleImports() {
  const saved = state.savedAppleCollections || [];
  if (saved.length === 0) {
    els.appleSavedHeader.classList.add('hidden');
    els.appleSavedGrid.classList.add('hidden');
    return;
  }
  els.appleSavedHeader.classList.remove('hidden');
  els.appleSavedGrid.classList.remove('hidden');
  els.appleSavedGrid.innerHTML = saved
    .map(
      (col, idx) => `
      <div class="playlist-card" data-am-saved-idx="${idx}">
        <div class="playlist-card-head">
          <div class="playlist-cover apple-cover">
            ${
              col.entity.thumbnail
                ? `<img src="${escapeHtml(col.entity.thumbnail)}" alt="" loading="lazy" />`
                : `<svg viewBox="0 0 24 24" width="34" height="34" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`
            }
          </div>
          <button class="playlist-delete-btn" data-am-del-idx="${idx}" title="Remove saved Apple Music import" aria-label="Remove">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="playlist-title">${escapeHtml(col.entity.title)}</div>
        <div class="playlist-sub">${escapeHtml(col.entity.subtitle || `${col.tracks.length} tracks`)}</div>
      </div>
    `
    )
    .join('');

  els.appleSavedGrid.querySelectorAll('[data-am-saved-idx]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.playlist-delete-btn')) return;
      const idx = Number(card.dataset.amSavedIdx);
      state.activeAppleCollection = { ...saved[idx], isSaved: true };
      renderOpenedAppleCollection();
    });
  });

  els.appleSavedGrid.querySelectorAll('[data-am-del-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.amDelIdx);
      state.savedAppleCollections.splice(idx, 1);
      scheduleSave();
      renderSavedAppleImports();
      showToast('Removed saved Apple Music import');
    });
  });
}

async function handleAppleImport(input) {
  const val = (input || '').trim();
  if (!val) return;
  // If user typed a song/artist query instead of a URL, run an Apple Music catalog search
  if (!/music\.apple\.com\/|itunes\.apple\.com\//i.test(val)) {
    els.appleImportInput.value = '';
    state.searchMode = 'apple';
    performSearch(val);
    return;
  }
  els.appleSection.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = 'Importing from Apple Music...';
  els.viewSubtitle.textContent = 'Fetching album / playlist metadata';
  els.viewActions.innerHTML = `<button class="secondary-btn" id="back-am-btn">← Back</button>`;
  document.getElementById('back-am-btn').addEventListener('click', () => {
    state.activeAppleCollection = null;
    loadAppleMusicView(false);
  });
  showBanner('<span class="spinner"></span><span>Reading Apple Music link...</span>');

  try {
    const imported = await window.ytMusicAPI.appleImport(val);
    hideBanner();
    els.appleImportInput.value = '';
    const alreadySaved = state.savedAppleCollections.some(
      (c) => c.entity.id === imported.entity.id
    );
    state.activeAppleCollection = {
      entity: imported.entity,
      tracks: imported.tracks,
      isSaved: alreadySaved,
    };
    renderOpenedAppleCollection();
    if (imported.tracks.length === 1) {
      playTrackFromList(imported.tracks, 0);
    }
  } catch (err) {
    hideBanner();
    els.appleSection.classList.remove('hidden');
    showBanner(escapeHtml(err.message || 'Could not import Apple Music link.'), true);
  }
}

function renderOpenedAppleCollection() {
  const col = state.activeAppleCollection;
  if (!col) return;
  els.appleSection.classList.add('hidden');
  hideBanner();

  els.viewTitle.textContent = col.entity.title;
  els.viewSubtitle.textContent = `${col.tracks.length} Apple Music ${
    col.tracks.length === 1 ? 'track' : 'tracks'
  } · Click any song to play full audio with Pulse EQ`;

  const canSave = !col.isSaved && col.tracks.length > 0;
  els.viewActions.innerHTML = `
    <button class="secondary-btn" id="back-am-btn">← Back</button>
    ${canSave ? '<button class="secondary-btn" id="save-am-col-btn">Save to Library</button>' : ''}
    ${col.tracks.length > 0 ? '<button class="apple-primary-btn" id="play-all-am-btn">Play All</button>' : ''}
  `;

  document.getElementById('back-am-btn').addEventListener('click', () => {
    state.activeAppleCollection = null;
    loadAppleMusicView(false);
  });

  const saveBtn = document.getElementById('save-am-col-btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      state.savedAppleCollections.unshift({ entity: col.entity, tracks: col.tracks });
      col.isSaved = true;
      scheduleSave();
      renderOpenedAppleCollection();
      showToast(`Saved "${col.entity.title}" to Apple Music Imports`);
    });
  }

  const playAllBtn = document.getElementById('play-all-am-btn');
  if (playAllBtn) {
    playAllBtn.addEventListener('click', () => playTrackFromList(col.tracks, 0));
  }

  renderTrackList(col.tracks);
}

/* ==================== SoundCloud Hub & Importer ==================== */
function loadSoundCloudView() {
  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.spotifySection.classList.add('hidden');
  els.appleSection.classList.add('hidden');
  els.settingsSection.classList.add('hidden');
  hideBanner();

  if (state.activeScCollection) {
    renderOpenedScCollection();
    return;
  }

  els.scSection.classList.remove('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = 'SoundCloud';
  els.viewSubtitle.textContent =
    'Search SoundCloud tracks & remixes above, pick a vibe below, or paste any soundcloud.com link.';
  els.viewActions.innerHTML = '';

  renderSavedScImports();
}

function renderSavedScImports() {
  const saved = state.savedScCollections || [];
  if (saved.length === 0) {
    els.scSavedHeader.classList.add('hidden');
    els.scSavedGrid.classList.add('hidden');
    return;
  }
  els.scSavedHeader.classList.remove('hidden');
  els.scSavedGrid.classList.remove('hidden');
  els.scSavedGrid.innerHTML = saved
    .map(
      (col, idx) => `
      <div class="playlist-card" data-sc-saved-idx="${idx}">
        <div class="playlist-card-head">
          <div class="playlist-cover sc-cover">
            ${
              col.entity.thumbnail
                ? `<img src="${escapeHtml(col.entity.thumbnail)}" alt="" loading="lazy" />`
                : `<svg viewBox="0 0 24 24" width="34" height="34" fill="currentColor"><path d="M12.5 17.5h6.2a2.8 2.8 0 0 0 .3-5.58 4.4 4.4 0 0 0-8.46-1.14.9.9 0 0 0-.24.62v5.2a.9.9 0 0 0 .9.9h1.3z"/></svg>`
            }
          </div>
          <button class="playlist-delete-btn" data-sc-del-idx="${idx}" title="Remove saved SoundCloud import" aria-label="Remove">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
        <div class="playlist-title">${escapeHtml(col.entity.title)}</div>
        <div class="playlist-sub">${escapeHtml(col.entity.subtitle || `${col.tracks.length} tracks`)}</div>
      </div>
    `
    )
    .join('');

  els.scSavedGrid.querySelectorAll('[data-sc-saved-idx]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.playlist-delete-btn')) return;
      const idx = Number(card.dataset.scSavedIdx);
      state.activeScCollection = { ...saved[idx], isSaved: true };
      renderOpenedScCollection();
    });
  });

  els.scSavedGrid.querySelectorAll('[data-sc-del-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.scDelIdx);
      state.savedScCollections.splice(idx, 1);
      scheduleSave();
      renderSavedScImports();
      showToast('Removed saved SoundCloud import');
    });
  });
}

async function handleScImport(input) {
  const val = (input || '').trim();
  if (!val) return;
  // If user typed a song/artist query instead of a URL, run a SoundCloud search
  if (!/(?:www\.|m\.|on\.)?soundcloud\.com\//i.test(val)) {
    els.scImportInput.value = '';
    state.searchMode = 'soundcloud';
    performSearch(val);
    return;
  }
  els.scSection.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.viewTitle.textContent = 'Importing from SoundCloud...';
  els.viewSubtitle.textContent = 'Fetching SoundCloud track / set metadata';
  els.viewActions.innerHTML = `<button class="secondary-btn" id="back-sc-btn">← Back</button>`;
  document.getElementById('back-sc-btn').addEventListener('click', () => {
    state.activeScCollection = null;
    loadSoundCloudView();
  });
  showBanner('<span class="spinner"></span><span>Reading SoundCloud link...</span>');

  try {
    const imported = await window.ytMusicAPI.scImport(val);
    hideBanner();
    els.scImportInput.value = '';
    const alreadySaved = state.savedScCollections.some(
      (c) => c.entity.id === imported.entity.id
    );
    state.activeScCollection = {
      entity: imported.entity,
      tracks: imported.tracks,
      isSaved: alreadySaved,
    };
    renderOpenedScCollection();
    if (imported.tracks.length === 1) {
      playTrackFromList(imported.tracks, 0);
    }
  } catch (err) {
    hideBanner();
    els.scSection.classList.remove('hidden');
    showBanner(escapeHtml(err.message || 'Could not import SoundCloud link.'), true);
  }
}

function renderOpenedScCollection() {
  const col = state.activeScCollection;
  if (!col) return;
  els.scSection.classList.add('hidden');
  hideBanner();

  els.viewTitle.textContent = col.entity.title;
  els.viewSubtitle.textContent = `${col.tracks.length} SoundCloud ${
    col.tracks.length === 1 ? 'track' : 'tracks'
  } · Click any song to play full audio with Pulse EQ`;

  const canSave = !col.isSaved && col.tracks.length > 0;
  els.viewActions.innerHTML = `
    <button class="secondary-btn" id="back-sc-btn">← Back</button>
    ${canSave ? '<button class="secondary-btn" id="save-sc-col-btn">Save to Library</button>' : ''}
    ${col.tracks.length > 0 ? '<button class="sc-primary-btn" id="play-all-sc-btn">Play All</button>' : ''}
  `;

  document.getElementById('back-sc-btn').addEventListener('click', () => {
    state.activeScCollection = null;
    loadSoundCloudView();
  });

  const saveBtn = document.getElementById('save-sc-col-btn');
  if (saveBtn) {
    saveBtn.addEventListener('click', () => {
      state.savedScCollections.unshift({ entity: col.entity, tracks: col.tracks });
      col.isSaved = true;
      scheduleSave();
      renderOpenedScCollection();
      showToast(`Saved "${col.entity.title}" to SoundCloud Imports`);
    });
  }

  const playAllBtn = document.getElementById('play-all-sc-btn');
  if (playAllBtn) {
    playAllBtn.addEventListener('click', () => playTrackFromList(col.tracks, 0));
  }

  renderTrackList(col.tracks);
}

function renderCurrentView() {
  hideBanner();
  els.viewActions.innerHTML = '';
  els.playlistGrid.classList.add('hidden');
  els.spotifySection.classList.add('hidden');
  els.appleSection.classList.add('hidden');
  els.scSection.classList.add('hidden');
  els.settingsSection.classList.add('hidden');

  if (state.view === 'ytm-web') {
    showYtmWebView({ openSignIn: false });
    return;
  }
  hideYtmWebView();

  if (state.view === 'spotify') {
    loadSpotifyView(false);
    return;
  }

  if (state.view === 'apple') {
    loadAppleMusicView(false);
    return;
  }

  if (state.view === 'soundcloud') {
    loadSoundCloudView();
    return;
  }

  if (state.view === 'settings') {
    renderSettingsView();
    return;
  }

  if (state.view === 'about') {
    renderSettingsView('about');
    return;
  }

  if (state.view === 'playlists') {
    loadUserPlaylistsView(false);
    return;
  }

  if (state.view === 'discover') {
    if (state.searchResults.length > 0 && state.lastQuery) {
      els.welcomeSection.classList.add('hidden');
      els.viewTitle.textContent = `Results for "${state.lastQuery}"`;
      els.viewSubtitle.textContent = `${state.searchResults.length} tracks · Click any track to play immediately`;
      renderTrackList(state.searchResults);
    } else {
      els.welcomeSection.classList.remove('hidden');
      els.viewTitle.textContent = 'Search YouTube Music';
      els.viewSubtitle.textContent = 'Type any song, artist, or paste a YouTube URL to play immediately.';
      els.trackList.innerHTML = '';
      renderRecentShelf();
    }
    return;
  }

  els.welcomeSection.classList.add('hidden');

  if (state.view === 'liked') {
    els.viewTitle.textContent = 'Liked Songs';
    els.viewSubtitle.textContent = `${state.liked.length} saved tracks`;
    if (state.liked.length === 0) {
      els.trackList.innerHTML = '';
      showBanner('No liked songs yet. Click the heart icon on any track to save it here.');
      return;
    }
    els.viewActions.innerHTML = `<button class="search-submit" id="play-all-liked">Play All</button>`;
    document.getElementById('play-all-liked').addEventListener('click', () => {
      playTrackFromList(state.liked, 0);
    });
    renderTrackList(state.liked);
    return;
  }

  if (state.view === 'history') {
    els.viewTitle.textContent = 'Recently Played';
    els.viewSubtitle.textContent = `${state.history.length} tracks in listening history`;
    if (state.history.length === 0) {
      els.trackList.innerHTML = '';
      showBanner('Nothing played yet. Search for a song to get started!');
      return;
    }
    els.viewActions.innerHTML = `<button class="text-btn" id="clear-history-btn">Clear History</button>`;
    document.getElementById('clear-history-btn').addEventListener('click', () => {
      state.history = [];
      scheduleSave();
      renderCurrentView();
      renderRecentShelf();
    });
    renderTrackList(state.history);
  }
}

function renderRecentShelf() {
  if (state.history.length === 0) {
    els.recentShelf.classList.add('hidden');
    return;
  }
  els.recentShelf.classList.remove('hidden');
  const top = state.history.slice(0, 6);
  els.recentCards.innerHTML = top
    .map(
      (t, idx) => `
      <div class="recent-card" data-idx="${idx}">
        <img class="recent-card-img" src="${escapeHtml(t.thumbnail)}" alt="" loading="lazy" />
        <div class="recent-card-title">${escapeHtml(t.title)}</div>
        <div class="recent-card-artist">${escapeHtml(t.artist)}</div>
      </div>`
    )
    .join('');

  els.recentCards.querySelectorAll('.recent-card').forEach((card) => {
    card.addEventListener('click', () => {
      const idx = Number(card.dataset.idx);
      playTrackFromList(state.history, idx);
    });
  });
}

function renderTrackList(tracks) {
  const activeKey = getTrackKey(state.currentTrack);
  els.trackList.innerHTML = tracks
    .map((track, idx) => {
      const key = getTrackKey(track);
      const isCurrent = Boolean(activeKey && key === activeKey);
      const liked = isLiked(track);
      const sub = track.album ? `${track.artist} · ${track.album}` : track.artist;
      const sourceBadge =
        track.source === 'spotify'
          ? '<span class="source-pill-spotify">Spotify</span>'
          : track.source === 'apple'
            ? '<span class="source-pill-apple">Apple Music</span>'
            : track.source === 'soundcloud'
              ? '<span class="source-pill-sc">SoundCloud</span>'
              : '';

      return `
        <div class="track-row ${isCurrent ? 'playing' : ''}" data-index="${idx}" data-id="${escapeHtml(key)}">
          <div class="track-thumb-wrap">
            <img class="track-thumb" src="${escapeHtml(track.thumbnail)}" alt="" loading="lazy" />
            <div class="track-thumb-overlay">
              ${
                isCurrent
                  ? `<div class="eq-bars ${state.isPlaying ? '' : 'paused'}"><span></span><span></span><span></span></div>`
                  : `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="7,4 20,12 7,20"/></svg>`
              }
            </div>
          </div>
          <div class="track-meta">
            <div class="track-title">${sourceBadge}${escapeHtml(track.title)}</div>
            <div class="track-sub">${escapeHtml(sub)}</div>
          </div>
          <div class="track-duration">${escapeHtml(track.duration || '')}</div>
          <div class="track-actions">
            <button class="icon-btn queue-add-btn" data-index="${idx}" title="Add to queue" aria-label="Add to queue">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
            <button class="icon-btn row-like-btn ${liked ? 'liked' : ''}" data-index="${idx}" title="Like" aria-label="Like">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M12 21s-7-4.35-9.33-8.28C.95 9.84 2.4 6 6.2 6c2.04 0 3.45 1.12 4.3 2.34C11.35 7.12 12.76 6 14.8 6c3.8 0 5.25 3.84 3.53 6.72C19 16.65 12 21 12 21z" />
              </svg>
            </button>
          </div>
        </div>
      `;
    })
    .join('');

  els.trackList.querySelectorAll('.track-row').forEach((row) => {
    row.addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      const idx = Number(row.dataset.index);
      const clicked = tracks[idx];
      if (state.currentTrack && getTrackKey(state.currentTrack) === getTrackKey(clicked)) {
        togglePlayPause();
      } else {
        playTrackFromList(tracks, idx);
      }
    });
  });

  els.trackList.querySelectorAll('.queue-add-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.index);
      addToQueue(tracks[idx]);
    });
  });

  els.trackList.querySelectorAll('.row-like-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.index);
      toggleLike(tracks[idx]);
    });
  });
}

function renderTrackPlayingHighlights() {
  const activeKey = getTrackKey(state.currentTrack);
  els.trackList.querySelectorAll('.track-row').forEach((row) => {
    const isCurrent = Boolean(activeKey && row.dataset.id === activeKey);
    row.classList.toggle('playing', isCurrent);
    const overlay = row.querySelector('.track-thumb-overlay');
    if (overlay) {
      overlay.innerHTML = isCurrent
        ? `<div class="eq-bars ${state.isPlaying ? '' : 'paused'}"><span></span><span></span><span></span></div>`
        : `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><polygon points="7,4 20,12 7,20"/></svg>`;
    }
  });
}

function renderQueue() {
  if (state.queue.length === 0) {
    els.queueList.innerHTML = '<div class="queue-empty">Queue is empty. Play a song to start a radio mix.</div>';
    return;
  }

  els.queueList.innerHTML = state.queue
    .map((track, idx) => {
      const isCurrent = idx === state.queueIndex;
      return `
        <div class="queue-item ${isCurrent ? 'active' : ''}" data-index="${idx}">
          <img class="queue-thumb" src="${escapeHtml(track.thumbnail)}" alt="" loading="lazy" />
          <div class="queue-info">
            <div class="queue-title">${escapeHtml(track.title)}</div>
            <div class="queue-artist">${escapeHtml(track.artist)}</div>
          </div>
          <button class="queue-remove" data-index="${idx}" title="Remove from queue" aria-label="Remove">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>
      `;
    })
    .join('');

  els.queueList.querySelectorAll('.queue-item').forEach((item) => {
    item.addEventListener('click', (e) => {
      if (e.target.closest('.queue-remove')) return;
      const idx = Number(item.dataset.index);
      state.queueIndex = idx;
      loadAndPlayTrack(state.queue[idx]);
    });
  });

  els.queueList.querySelectorAll('.queue-remove').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const idx = Number(btn.dataset.index);
      state.queue.splice(idx, 1);
      if (idx < state.queueIndex) {
        state.queueIndex -= 1;
      } else if (idx === state.queueIndex) {
        state.queueIndex = Math.min(state.queueIndex, state.queue.length - 1);
      }
      renderQueue();
    });
  });
}

/* ==================== Controls & Events ==================== */
function bindEvents() {
  els.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = els.searchInput.value.trim();
    if (!raw) return;
    if (
      state.platform === 'spotify' &&
      /open\.spotify\.com\/|spotify:(track|album|playlist|artist):/i.test(raw)
    ) {
      state.view = 'spotify';
      updateNavActive();
      handleSpotifyImport(raw);
      return;
    }
    if (state.platform === 'apple' && /music\.apple\.com\/|itunes\.apple\.com\//i.test(raw)) {
      state.view = 'apple';
      updateNavActive();
      handleAppleImport(raw);
      return;
    }
    if (state.platform === 'soundcloud' && /(?:www\.|m\.|on\.)?soundcloud\.com\//i.test(raw)) {
      state.view = 'soundcloud';
      updateNavActive();
      handleScImport(raw);
      return;
    }
    performSearch(raw);
  });

  // Platform Picker first-page actions
  els.chooseYtmBtn.addEventListener('click', () => selectPlatform('ytmusic'));
  els.chooseSpotifyBtn.addEventListener('click', () => selectPlatform('spotify'));
  els.chooseAppleBtn.addEventListener('click', () => selectPlatform('apple'));
  els.chooseScBtn.addEventListener('click', () => selectPlatform('soundcloud'));
  els.switchPlatformBtn.addEventListener('click', showPlatformHome);
  els.homeEqBtn.addEventListener('click', () => {
    state.settingsTab = 'eq';
    selectPlatform('ytmusic', 'settings');
  });
  els.homeAboutBtn.addEventListener('click', () => {
    state.settingsTab = 'about';
    selectPlatform('ytmusic', 'about');
  });

  els.searchInput.addEventListener('input', () => {
    els.searchClear.classList.toggle('hidden', !els.searchInput.value);
  });

  els.searchClear.addEventListener('click', () => {
    els.searchInput.value = '';
    els.searchClear.classList.add('hidden');
    state.lastQuery = '';
    state.searchResults = [];
    const homeView =
      state.platform === 'spotify'
        ? 'spotify'
        : state.platform === 'apple'
          ? 'apple'
          : state.platform === 'soundcloud'
            ? 'soundcloud'
            : 'discover';
    switchView(homeView);
    els.searchInput.focus();
  });

  // Mode toggle (Songs vs Videos vs Spotify)
  [els.modeSongs, els.modeVideos, els.modeSpotify].forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (mode === state.searchMode) return;
      state.searchMode = mode;
      els.modeSongs.classList.toggle('active', mode === 'songs');
      els.modeVideos.classList.toggle('active', mode === 'videos');
      els.modeSpotify.classList.toggle('active', mode === 'spotify');
      if (state.lastQuery && state.view === 'discover') {
        performSearch(state.lastQuery);
      }
    });
  });

  // Sidebar nav
  els.navItems.forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'playlists') {
        state.activePlaylist = null;
      } else if (btn.dataset.view === 'spotify') {
        state.activeSpotifyCollection = null;
      } else if (btn.dataset.view === 'apple') {
        state.activeAppleCollection = null;
      } else if (btn.dataset.view === 'soundcloud') {
        state.activeScCollection = null;
      } else if (btn.dataset.view === 'settings' && state.settingsTab === 'about') {
        state.settingsTab = 'eq';
      }
      switchView(btn.dataset.view);
    });
  });

  // Apple Music Hub events
  els.appleImportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleAppleImport(els.appleImportInput.value);
  });

  els.appleRefreshChartsBtn.addEventListener('click', () => {
    loadAppleMusicView(true);
  });

  // SoundCloud Hub events
  els.scImportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleScImport(els.scImportInput.value);
  });

  document.querySelectorAll('[data-sc-query]').forEach((pill) => {
    pill.addEventListener('click', () => {
      state.searchMode = 'soundcloud';
      performSearch(pill.dataset.scQuery);
    });
  });

  // Spotify Hub events
  els.spotifyImportForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSpotifyImport(els.spotifyImportInput.value);
  });

  els.spotifyToggleSetupBtn.addEventListener('click', () => {
    els.spotifySetupDrawer.classList.toggle('hidden');
  });

  els.spotifyDashboardLink.addEventListener('click', () => {
    window.ytMusicAPI.openExternal('https://developer.spotify.com/dashboard');
  });

  els.copyRedirectBtn.addEventListener('click', async () => {
    const uri = state.spotify.redirectUri || 'http://127.0.0.1:43821/spotify-callback';
    try {
      await navigator.clipboard.writeText(uri);
      showToast('Copied Redirect URI');
    } catch {
      showToast(uri);
    }
  });

  els.spotifyConnectForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSpotifyConnect(els.spotifyClientIdInput.value);
  });

  els.spotifyRefreshBtn.addEventListener('click', () => {
    loadSpotifyView(true);
  });

  els.spotifyDisconnectBtn.addEventListener('click', handleSpotifyDisconnect);

  // Clicking brand header returns to Platform Picker
  els.brandHeader.addEventListener('click', () => {
    showPlatformHome();
  });

  // Settings sub-tabs
  els.settingsTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const targetTab = tab.dataset.tab;
      state.settingsTab = targetTab;
      state.view = targetTab === 'about' ? 'about' : 'settings';
      updateNavActive();
      renderSettingsView(targetTab);
    });
  });

  // Bottom bar quick EQ button
  els.barEqBtn.addEventListener('click', () => {
    state.settingsTab = 'eq';
    if (!state.platform) {
      selectPlatform('ytmusic', 'settings');
    } else {
      switchView('settings');
    }
  });

  // EQ Master Enable & Reset
  els.eqEnableToggle.addEventListener('change', () => {
    state.eq.enabled = els.eqEnableToggle.checked;
    updateEQStatusUI();
    renderEQCurve();
    applyEQToPlayer();
    scheduleSave();
    showToast(state.eq.enabled ? 'Equalizer enabled' : 'Equalizer bypassed');
  });

  els.eqResetBtn.addEventListener('click', () => {
    state.eq.preset = 'Flat';
    state.eq.preamp = 0;
    state.eq.gains = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    syncEQUI();
    applyEQToPlayer();
    scheduleSave();
    showToast('Equalizer reset to Flat');
  });

  // General Settings controls
  els.settingAutoplay.addEventListener('change', () => {
    state.autoplay = els.settingAutoplay.checked;
    els.autoplayCheckbox.checked = state.autoplay;
    scheduleSave();
  });

  els.settingAnimateLogo.addEventListener('change', () => {
    state.animateLogo = els.settingAnimateLogo.checked;
    applyLogoMotionPreference();
    scheduleSave();
  });

  [els.settingModeSongs, els.settingModeVideos].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.searchMode = btn.dataset.defaultMode;
      els.modeSongs.classList.toggle('active', state.searchMode === 'songs');
      els.modeVideos.classList.toggle('active', state.searchMode === 'videos');
      els.settingModeSongs.classList.toggle('active', state.searchMode === 'songs');
      els.settingModeVideos.classList.toggle('active', state.searchMode === 'videos');
      scheduleSave();
    });
  });

  [els.settingStageArt, els.settingStageVideo].forEach((btn) => {
    btn.addEventListener('click', () => {
      state.videoMode = btn.dataset.defaultStage === 'video';
      els.playerStage.classList.toggle('video-mode', state.videoMode);
      els.stageArtBtn.classList.toggle('active', !state.videoMode);
      els.stageVideoBtn.classList.toggle('active', state.videoMode);
      els.settingStageArt.classList.toggle('active', !state.videoMode);
      els.settingStageVideo.classList.toggle('active', state.videoMode);
      scheduleSave();
    });
  });

  // About buttons
  els.aboutGithubBtn.addEventListener('click', () => {
    window.ytMusicAPI.openExternal('https://github.com/danny19862025/Pulse');
  });

  els.aboutCoffeeBtn.addEventListener('click', () => {
    window.ytMusicAPI.openExternal('https://buymeacoffee.com/danny1986');
  });

  els.aboutFolderBtn.addEventListener('click', () => {
    window.ytMusicAPI.openSettingsFolder();
  });

  // Optional Account Sign-In / Sign-Out
  els.sidebarSigninBtn.addEventListener('click', handleSignIn);
  els.topbarSigninBtn.addEventListener('click', handleSignIn);
  els.signoutBtn.addEventListener('click', handleSignOut);

  // Mood pills & Genre cards
  document.querySelectorAll('[data-query]').forEach((el) => {
    el.addEventListener('click', () => {
      performSearch(el.dataset.query);
    });
  });

  // Art vs Video stage mode
  els.stageArtBtn.addEventListener('click', () => {
    state.videoMode = false;
    els.playerStage.classList.remove('video-mode');
    els.stageArtBtn.classList.add('active');
    els.stageVideoBtn.classList.remove('active');
  });

  els.stageVideoBtn.addEventListener('click', () => {
    state.videoMode = true;
    els.playerStage.classList.add('video-mode');
    els.stageVideoBtn.classList.add('active');
    els.stageArtBtn.classList.remove('active');
  });

  // Autoplay & clear queue
  els.autoplayCheckbox.addEventListener('change', () => {
    state.autoplay = els.autoplayCheckbox.checked;
    els.settingAutoplay.checked = state.autoplay;
    scheduleSave();
  });

  els.clearQueueBtn.addEventListener('click', () => {
    if (state.currentTrack) {
      state.queue = [state.currentTrack];
      state.queueIndex = 0;
    } else {
      state.queue = [];
      state.queueIndex = -1;
    }
    renderQueue();
    showToast('Cleared upcoming queue');
  });

  // Player transport controls
  els.playPauseBtn.addEventListener('click', togglePlayPause);
  els.nextBtn.addEventListener('click', () => playNext(false));
  els.prevBtn.addEventListener('click', playPrev);

  els.shuffleBtn.addEventListener('click', () => {
    state.shuffle = !state.shuffle;
    els.shuffleBtn.classList.toggle('active', state.shuffle);
    showToast(state.shuffle ? 'Shuffle on' : 'Shuffle off');
  });

  els.repeatBtn.addEventListener('click', () => {
    const order = ['off', 'all', 'one'];
    state.repeat = order[(order.indexOf(state.repeat) + 1) % order.length];
    els.repeatBtn.classList.toggle('active', state.repeat !== 'off');
    els.repeatOneDot.classList.toggle('hidden', state.repeat !== 'one');
    const labels = { off: 'Repeat: Off', all: 'Repeat: Queue', one: 'Repeat: Single Track' };
    els.repeatBtn.title = labels[state.repeat];
    showToast(labels[state.repeat]);
  });

  els.barLikeBtn.addEventListener('click', () => {
    if (state.currentTrack) toggleLike(state.currentTrack);
  });

  els.openYtBtn.addEventListener('click', () => {
    if (!state.currentTrack) return;
    if (state.currentTrack.source === 'spotify' && state.currentTrack.spotifyUrl) {
      window.ytMusicAPI.openExternal(state.currentTrack.spotifyUrl);
    } else if (state.currentTrack.source === 'apple' && state.currentTrack.appleUrl) {
      window.ytMusicAPI.openExternal(state.currentTrack.appleUrl);
    } else if (state.currentTrack.source === 'soundcloud' && state.currentTrack.scUrl) {
      window.ytMusicAPI.openExternal(state.currentTrack.scUrl);
    } else if (state.currentTrack.videoId) {
      window.ytMusicAPI.openExternal(
        `https://music.youtube.com/watch?v=${state.currentTrack.videoId}`
      );
    }
  });

  els.togglePanelBtn.addEventListener('click', () => {
    state.panelOpen = !state.panelOpen;
    els.rightPanel.classList.toggle('collapsed', !state.panelOpen);
    els.togglePanelBtn.classList.toggle('active', state.panelOpen);
    syncYtmWebBounds();
    setTimeout(syncYtmWebBounds, 260);
  });

  // Embedded YouTube Music Web controls & layout sync
  if (els.ytmWebBack) {
    els.ytmWebBack.addEventListener('click', () => window.ytMusicAPI.ytmWebNav('back'));
  }
  if (els.ytmWebForward) {
    els.ytmWebForward.addEventListener('click', () => window.ytMusicAPI.ytmWebNav('forward'));
  }
  if (els.ytmWebReload) {
    els.ytmWebReload.addEventListener('click', () => window.ytMusicAPI.ytmWebNav('reload'));
  }
  if (els.ytmWebHome) {
    els.ytmWebHome.addEventListener('click', () => window.ytMusicAPI.ytmWebNav('home'));
  }
  if (els.ytmWebSignin) {
    els.ytmWebSignin.addEventListener('click', () => window.ytMusicAPI.ytmWebNav('signin'));
  }
  if (els.ytmWebMute) {
    els.ytmWebMute.addEventListener('click', () => {
      window.ytMusicAPI.ytmWebSetMuted(!state.ytmWeb.muted);
    });
  }
  if (els.ytmWebStop) {
    els.ytmWebStop.addEventListener('click', async () => {
      await window.ytMusicAPI.ytmWebClose();
      switchView('discover');
      showToast('Stopped YouTube Music Web');
    });
  }
  if (els.ytmWebSignout) {
    els.ytmWebSignout.addEventListener('click', async () => {
      await window.ytMusicAPI.ytmWebSignOut();
      showToast('Signed out of YouTube Music');
    });
  }
  if (els.ytmWebHost && typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => syncYtmWebBounds());
    ro.observe(els.ytmWebHost);
  }
  window.addEventListener('resize', syncYtmWebBounds);

  // Volume & Mute
  const onVolumeSliderChange = () => {
    state.volume = Number(els.volumeSlider.value);
    state.muted = state.volume === 0;
    applyVolume();
    scheduleSave();
  };
  els.volumeSlider.addEventListener('input', onVolumeSliderChange);
  els.volumeSlider.addEventListener('change', onVolumeSliderChange);

  // Scroll wheel over volume control adjusts volume smoothly
  els.volumeSlider.parentElement.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const step = e.deltaY < 0 ? 5 : -5;
      const base = state.muted ? 0 : state.volume;
      state.volume = Math.max(0, Math.min(100, base + step));
      state.muted = state.volume === 0;
      applyVolume();
      scheduleSave();
    },
    { passive: false }
  );

  els.muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    if (!state.muted && state.volume === 0) {
      state.volume = 50;
    }
    applyVolume();
    scheduleSave();
  });

  // Seek bar interaction
  function seekFromEvent(e, commit) {
    if (!ytReady || !ytPlayer || !state.currentTrack) return;
    const rect = els.progressWrapper.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const duration = ytPlayer.getDuration() || state.currentTrack.durationSeconds || 0;
    const target = ratio * duration;

    els.progressTooltip.textContent = formatTime(target);
    els.progressTooltip.style.left = `${ratio * 100}%`;

    if (commit && duration > 0) {
      els.progressFill.style.width = `${ratio * 100}%`;
      els.progressThumb.style.left = `${ratio * 100}%`;
      els.timeCurrent.textContent = formatTime(target);
      ytPlayer.seekTo(target, true);
    }
  }

  els.progressWrapper.addEventListener('mousemove', (e) => {
    if (!state.currentTrack) return;
    els.progressTooltip.classList.remove('hidden');
    seekFromEvent(e, isSeeking);
  });

  els.progressWrapper.addEventListener('mouseleave', () => {
    if (!isSeeking) els.progressTooltip.classList.add('hidden');
  });

  els.progressWrapper.addEventListener('mousedown', (e) => {
    if (!state.currentTrack) return;
    isSeeking = true;
    seekFromEvent(e, true);
  });

  window.addEventListener('mouseup', () => {
    if (isSeeking) {
      isSeeking = false;
      els.progressTooltip.classList.add('hidden');
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const inInput =
      document.activeElement &&
      (document.activeElement.tagName === 'INPUT' || document.activeElement.tagName === 'TEXTAREA');

    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
      return;
    }

    if (inInput) {
      if (e.key === 'Escape') {
        els.searchInput.blur();
      }
      return;
    }

    if (e.key === '/') {
      e.preventDefault();
      els.searchInput.focus();
      els.searchInput.select();
    } else if (e.code === 'Space' || e.key.toLowerCase() === 'k') {
      e.preventDefault();
      togglePlayPause();
    } else if (e.key === 'ArrowRight' && ytReady && ytPlayer && state.currentTrack) {
      e.preventDefault();
      ytPlayer.seekTo(Math.min(ytPlayer.getDuration(), ytPlayer.getCurrentTime() + 5), true);
    } else if (e.key === 'ArrowLeft' && ytReady && ytPlayer && state.currentTrack) {
      e.preventDefault();
      ytPlayer.seekTo(Math.max(0, ytPlayer.getCurrentTime() - 5), true);
    } else if (e.shiftKey && e.key.toLowerCase() === 'n') {
      playNext(false);
    } else if (e.shiftKey && e.key.toLowerCase() === 'p') {
      playPrev();
    } else if (e.key.toLowerCase() === 'm') {
      state.muted = !state.muted;
      applyVolume();
    }
  });

  // Hardware Media Keys from Electron main process
  window.ytMusicAPI.onMediaCommand((cmd) => {
    if (
      state.ytmWeb &&
      state.ytmWeb.open &&
      (state.ytmWeb.playing || state.view === 'ytm-web') &&
      !state.isPlaying &&
      window.ytMusicAPI.ytmWebControl
    ) {
      window.ytMusicAPI.ytmWebControl(cmd).catch(() => {});
      return;
    }
    if (cmd === 'toggle') togglePlayPause();
    else if (cmd === 'next') playNext(false);
    else if (cmd === 'prev') playPrev();
  });

  // Live YouTube Music Web state & audio exclusivity
  if (window.ytMusicAPI.onYtmWebState) {
    window.ytMusicAPI.onYtmWebState((st) => {
      if (!st) return;
      const wasPlaying = Boolean(state.ytmWeb && state.ytmWeb.playing);
      state.ytmWeb = { ...state.ytmWeb, ...st };
      renderYtmWebToolbar();
      if (st.playing && !st.muted && !wasPlaying && state.isPlaying && ytReady && ytPlayer) {
        try {
          ytPlayer.pauseVideo();
        } catch {
          // ignore
        }
      }
    });
  }

  // Live Google OAuth / Web sign-in completion event from main process
  if (window.ytMusicAPI.onAuthUpdated) {
    window.ytMusicAPI.onAuthUpdated((info) => {
      if (!info) return;
      state.account = { ...state.account, ...info };
      state.userPlaylists = [];
      state.activePlaylist = null;
      renderAccountUI();
      if (info.signedIn && state.view === 'playlists') {
        loadUserPlaylistsView(true);
      } else if (!info.signedIn && state.view === 'playlists') {
        loadUserPlaylistsView(false);
      }
    });
  }
}

function applyVolume() {
  const effective = state.muted ? 0 : Math.max(0, Math.min(100, Number(state.volume) || 0));
  els.volumeSlider.value = String(effective);
  if (els.volumePercent) {
    els.volumePercent.textContent = `${effective}%`;
  }
  els.volIconOn.classList.toggle('hidden', effective === 0);
  els.volIconOff.classList.toggle('hidden', effective > 0);

  if (ytReady && ytPlayer) {
    try {
      if (effective === 0) {
        if (typeof ytPlayer.mute === 'function') ytPlayer.mute();
        if (typeof ytPlayer.setVolume === 'function') ytPlayer.setVolume(0);
      } else {
        if (typeof ytPlayer.unMute === 'function') ytPlayer.unMute();
        if (typeof ytPlayer.setVolume === 'function') ytPlayer.setVolume(effective);
      }
    } catch {
      // Fallback handled by direct iframe volume IPC below
    }
  }

  // Directly control the YouTube <video> element & Web Audio masterGain so volume works reliably with or without EQ
  if (window.ytMusicAPI && typeof window.ytMusicAPI.setVolume === 'function') {
    window.ytMusicAPI.setVolume(effective).catch(() => {});
  }
}

/* ==================== Init ==================== */
async function init() {
  buildEQSliders();
  renderEQPresets();
  bindEvents();
  loadYouTubeAPI();

  try {
    const saved = await window.ytMusicAPI.loadState();
    if (saved) {
      if (Array.isArray(saved.liked)) state.liked = saved.liked;
      if (Array.isArray(saved.history)) state.history = saved.history;
      if (typeof saved.volume === 'number') state.volume = saved.volume;
      if (typeof saved.autoplay === 'boolean') {
        state.autoplay = saved.autoplay;
        els.autoplayCheckbox.checked = state.autoplay;
      }
      if (typeof saved.animateLogo === 'boolean') {
        state.animateLogo = saved.animateLogo;
      }
      if (
        saved.searchMode === 'songs' ||
        saved.searchMode === 'videos' ||
        saved.searchMode === 'spotify'
      ) {
        state.searchMode = saved.searchMode;
        els.modeSongs.classList.toggle('active', state.searchMode === 'songs');
        els.modeVideos.classList.toggle('active', state.searchMode === 'videos');
        els.modeSpotify.classList.toggle('active', state.searchMode === 'spotify');
      }
      if (Array.isArray(saved.savedSpotifyCollections)) {
        state.savedSpotifyCollections = saved.savedSpotifyCollections;
      }
      if (Array.isArray(saved.savedAppleCollections)) {
        state.savedAppleCollections = saved.savedAppleCollections;
      }
      if (Array.isArray(saved.savedScCollections)) {
        state.savedScCollections = saved.savedScCollections;
      }
      if (Array.isArray(saved.savedYtCollections)) {
        state.savedYtCollections = saved.savedYtCollections;
      }
      if (typeof saved.videoMode === 'boolean') {
        state.videoMode = saved.videoMode;
        els.playerStage.classList.toggle('video-mode', state.videoMode);
        els.stageArtBtn.classList.toggle('active', !state.videoMode);
        els.stageVideoBtn.classList.toggle('active', state.videoMode);
      }
      if (saved.eq && typeof saved.eq === 'object') {
        state.eq.enabled = Boolean(saved.eq.enabled);
        state.eq.preset = typeof saved.eq.preset === 'string' ? saved.eq.preset : 'Flat';
        state.eq.preamp = Number(saved.eq.preamp) || 0;
        if (Array.isArray(saved.eq.gains) && saved.eq.gains.length === 10) {
          state.eq.gains = saved.eq.gains.map((g) => Number(g) || 0);
        }
      }
    }
  } catch (err) {
    console.warn('Could not load saved library:', err);
  }

  applyVolume();
  applyLogoMotionPreference();
  syncEQUI();
  updateLikedBadge();
  renderAccountUI();
  renderSpotifyAccountUI();
  showPlatformHome();

  // Populate About runtime info
  window.ytMusicAPI
    .getAppInfo()
    .then((info) => {
      if (info && els.aboutVersionLine) {
        const osName =
          info.platform === 'win32'
            ? 'Windows'
            : info.platform === 'darwin'
              ? 'macOS'
              : info.platform === 'linux'
                ? 'Linux'
                : info.platform || '';
        const platformLabel = osName ? `${osName} (${info.arch})` : info.arch;
        els.aboutVersionLine.textContent = `Version ${info.version} · Electron ${info.electron} · ${platformLabel}`;
      }
    })
    .catch(() => {});

  // Silently restore existing signed-in Google & Spotify sessions if present
  window.ytMusicAPI
    .getAccountStatus()
    .then((info) => {
      if (info) {
        state.account = { ...state.account, ...info };
        renderAccountUI();
      }
    })
    .catch(() => {});

  if (window.ytMusicAPI.ytmWebGetState) {
    window.ytMusicAPI
      .ytmWebGetState()
      .then((st) => {
        if (st) {
          state.ytmWeb = { ...state.ytmWeb, ...st };
          renderYtmWebToolbar();
        }
      })
      .catch(() => {});
  }

  window.ytMusicAPI
    .spotifyStatus()
    .then((sp) => {
      if (sp) {
        state.spotify = { ...state.spotify, ...sp };
        renderSpotifyAccountUI();
      }
    })
    .catch(() => {});
}

init();
