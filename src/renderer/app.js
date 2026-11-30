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
  view: 'discover', // 'discover' | 'liked' | 'history' | 'playlists' | 'settings' | 'about'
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
  account: { signedIn: false },
  userPlaylists: [],
  activePlaylist: null,
  activePlaylistTracks: [],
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

// DOM Refs
const els = {
  searchForm: document.getElementById('search-form'),
  searchInput: document.getElementById('search-input'),
  searchClear: document.getElementById('search-clear'),
  modeSongs: document.getElementById('mode-songs'),
  modeVideos: document.getElementById('mode-videos'),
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
    });
  }, 400);
}

function isLiked(videoId) {
  return state.liked.some((t) => t.videoId === videoId);
}

function toggleLike(track) {
  if (!track || !track.videoId) return;
  const idx = state.liked.findIndex((t) => t.videoId === track.videoId);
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
  if (!track || !track.videoId) return;
  state.history = [
    { ...track },
    ...state.history.filter((t) => t.videoId !== track.videoId),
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
  if (track && isLiked(track.videoId)) {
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
  ytPlayer.setVolume(state.muted ? 0 : state.volume);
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

function loadAndPlayTrack(track, opts = {}) {
  if (!opts.keepAttempts) {
    state.failedAlternativeAttempts.clear();
  }
  state.currentTrack = track;
  state.isBuffering = true;

  // Update Stage & Bottom Bar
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

  if (!opts.skipHistory) {
    recordHistory(track);
  }

  if (ytReady && ytPlayer) {
    ytPlayer.loadVideoById(track.videoId);
    ytPlayer.setVolume(state.muted ? 0 : state.volume);
  } else {
    pendingVideoId = track.videoId;
  }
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
  els.searchInput.value = q;
  els.searchClear.classList.remove('hidden');
  updateNavActive();

  els.welcomeSection.classList.add('hidden');
  els.playlistGrid.classList.add('hidden');
  els.settingsSection.classList.add('hidden');
  els.viewTitle.textContent = `Results for "${q}"`;
  els.viewSubtitle.textContent =
    state.searchMode === 'songs' ? 'YouTube Music · Songs' : 'YouTube · Videos';
  els.viewActions.innerHTML = '';
  els.trackList.innerHTML = '';

  showBanner(`<span class="spinner"></span><span>Searching YouTube Music for "${escapeHtml(q)}"...</span>`);

  try {
    const results = await window.ytMusicAPI.search(q, state.searchMode);
    state.searchResults = results || [];
    hideBanner();

    if (state.searchResults.length === 0) {
      showBanner('No tracks found. Try a different search term or paste a YouTube link.');
      return;
    }

    els.viewSubtitle.textContent = `${state.searchResults.length} ${
      state.searchMode === 'songs' ? 'songs' : 'videos'
    } found · Click any track to play immediately`;

    renderTrackList(state.searchResults);

    if (autoPlayFirst || state.searchResults[0].source === 'direct') {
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
}

async function handleSignIn() {
  try {
    showToast('Opening Google sign-in window...');
    const res = await window.ytMusicAPI.signIn();
    if (res && res.signedIn) {
      state.account = res;
      state.userPlaylists = [];
      state.activePlaylist = null;
      renderAccountUI();
      showToast(`Signed in as ${res.name || 'YouTube Account'}`);
      if (state.view === 'playlists') {
        loadUserPlaylistsView(true);
      }
    } else if (res && res.cancelled) {
      showToast('Continuing in Guest Mode');
    }
  } catch (err) {
    showToast(err.message || 'Sign-in did not complete');
  }
}

async function handleSignOut() {
  try {
    await window.ytMusicAPI.signOut();
    state.account = { signedIn: false };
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

async function loadUserPlaylistsView(forceRefresh = false) {
  els.welcomeSection.classList.add('hidden');
  els.trackList.innerHTML = '';
  els.playlistGrid.innerHTML = '';
  els.viewActions.innerHTML = '';
  hideBanner();

  if (!state.account.signedIn) {
    els.playlistGrid.classList.add('hidden');
    els.viewTitle.textContent = 'YouTube Music Playlists';
    els.viewSubtitle.textContent = 'Optional account sync — continue as a guest anytime.';
    els.trackList.innerHTML = `
      <div class="auth-callout">
        <h3>Sign in to access your YouTube Music library</h3>
        <p>Signing in is completely optional. You can search and play any song in Guest Mode, or sign in with your Google account to browse your YouTube Music playlists, synced likes, and enjoy Premium ad-free playback.</p>
        <div class="auth-callout-actions">
          <button class="search-submit" id="callout-signin-btn">Sign in with Google</button>
          <button class="secondary-btn" id="callout-guest-btn">Continue as Guest</button>
        </div>
      </div>
    `;
    document.getElementById('callout-signin-btn').addEventListener('click', handleSignIn);
    document.getElementById('callout-guest-btn').addEventListener('click', () => {
      switchView('discover');
    });
    return;
  }

  if (state.activePlaylist) {
    renderOpenedPlaylist();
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
  showBanner('<span class="spinner"></span><span>Loading your YouTube Music playlists...</span>');

  try {
    const playlists = await window.ytMusicAPI.getUserPlaylists();
    state.userPlaylists = playlists || [];
    hideBanner();

    if (state.userPlaylists.length === 0) {
      showBanner('No playlists found on your YouTube Music account.');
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
  els.viewSubtitle.textContent = `${state.activePlaylistTracks.length} tracks · YouTube Music Playlist`;
  els.viewActions.innerHTML = `
    <button class="secondary-btn" id="back-playlists-btn">← Back</button>
    ${state.activePlaylistTracks.length > 0 ? '<button class="search-submit" id="play-all-pl-btn">Play All</button>' : ''}
  `;
  document.getElementById('back-playlists-btn').addEventListener('click', () => {
    state.activePlaylist = null;
    loadUserPlaylistsView(false);
  });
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

/* ==================== Equalizer (10-Band DSP) & Settings ==================== */
function updateLogoPlaybackState() {
  els.sidebarLogo.classList.toggle('is-playing', state.isPlaying);
  els.aboutLogo.classList.toggle('is-playing', state.isPlaying);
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

function renderCurrentView() {
  hideBanner();
  els.viewActions.innerHTML = '';
  els.playlistGrid.classList.add('hidden');
  els.settingsSection.classList.add('hidden');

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
  const activeId = state.currentTrack ? state.currentTrack.videoId : null;
  els.trackList.innerHTML = tracks
    .map((track, idx) => {
      const isCurrent = track.videoId === activeId;
      const liked = isLiked(track.videoId);
      const sub = track.album ? `${track.artist} · ${track.album}` : track.artist;

      return `
        <div class="track-row ${isCurrent ? 'playing' : ''}" data-index="${idx}" data-id="${escapeHtml(track.videoId)}">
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
            <div class="track-title">${escapeHtml(track.title)}</div>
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
      if (state.currentTrack && state.currentTrack.videoId === clicked.videoId) {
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
  const activeId = state.currentTrack ? state.currentTrack.videoId : null;
  els.trackList.querySelectorAll('.track-row').forEach((row) => {
    const isCurrent = row.dataset.id === activeId;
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
    performSearch(els.searchInput.value);
  });

  els.searchInput.addEventListener('input', () => {
    els.searchClear.classList.toggle('hidden', !els.searchInput.value);
  });

  els.searchClear.addEventListener('click', () => {
    els.searchInput.value = '';
    els.searchClear.classList.add('hidden');
    state.lastQuery = '';
    state.searchResults = [];
    switchView('discover');
    els.searchInput.focus();
  });

  // Mode toggle (Songs vs Videos)
  [els.modeSongs, els.modeVideos].forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      if (mode === state.searchMode) return;
      state.searchMode = mode;
      els.modeSongs.classList.toggle('active', mode === 'songs');
      els.modeVideos.classList.toggle('active', mode === 'videos');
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
      } else if (btn.dataset.view === 'settings' && state.settingsTab === 'about') {
        state.settingsTab = 'eq';
      }
      switchView(btn.dataset.view);
    });
  });

  // Clicking brand header returns to Discover
  els.brandHeader.addEventListener('click', () => {
    switchView('discover');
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
    switchView('settings');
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
    window.ytMusicAPI.openExternal('https://github.com/danny19862025');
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
    if (state.currentTrack) {
      window.ytMusicAPI.openExternal(
        `https://music.youtube.com/watch?v=${state.currentTrack.videoId}`
      );
    }
  });

  els.togglePanelBtn.addEventListener('click', () => {
    state.panelOpen = !state.panelOpen;
    els.rightPanel.classList.toggle('collapsed', !state.panelOpen);
    els.togglePanelBtn.classList.toggle('active', state.panelOpen);
  });

  // Volume & Mute
  els.volumeSlider.addEventListener('input', () => {
    state.volume = Number(els.volumeSlider.value);
    state.muted = state.volume === 0;
    applyVolume();
    scheduleSave();
  });

  els.muteBtn.addEventListener('click', () => {
    state.muted = !state.muted;
    applyVolume();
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
    if (cmd === 'toggle') togglePlayPause();
    else if (cmd === 'next') playNext(false);
    else if (cmd === 'prev') playPrev();
  });
}

function applyVolume() {
  els.volumeSlider.value = String(state.muted ? 0 : state.volume);
  els.volIconOn.classList.toggle('hidden', state.muted || state.volume === 0);
  els.volIconOff.classList.toggle('hidden', !(state.muted || state.volume === 0));
  if (ytReady && ytPlayer) {
    ytPlayer.setVolume(state.muted ? 0 : state.volume);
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
      if (saved.searchMode === 'songs' || saved.searchMode === 'videos') {
        state.searchMode = saved.searchMode;
        els.modeSongs.classList.toggle('active', state.searchMode === 'songs');
        els.modeVideos.classList.toggle('active', state.searchMode === 'videos');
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
  renderCurrentView();
  els.searchInput.focus();

  // Populate About runtime info
  window.ytMusicAPI
    .getAppInfo()
    .then((info) => {
      if (info && els.aboutVersionLine) {
        els.aboutVersionLine.textContent = `Version ${info.version} · Electron ${info.electron} · ${info.arch}`;
      }
    })
    .catch(() => {});

  // Silently restore existing signed-in session if present (non-blocking, stays Guest if signed out)
  window.ytMusicAPI
    .getAccountStatus()
    .then((info) => {
      if (info && info.signedIn) {
        state.account = info;
        renderAccountUI();
      }
    })
    .catch(() => {
      // Remain in Guest Mode
    });
}

init();
