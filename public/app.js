const $ = (id) => document.getElementById(id);
let namMember = [];
let songRecords = [];
let lstMember = [], parent = [], equal = [], rec = [];
let cmp1, cmp2, head1, head2, nrec, numQuestion, totalSize, finishSize, finishFlag;
let undoStack = [];
const spotifyCache = new Map();
let localTracks = [];
let trackOutcomes = new Map();
const SHORTLIST_PAGE_SIZE = 100;
let shortlistVisibleLimit = SHORTLIST_PAGE_SIZE;
let spotifyLoggedIn = false;
let shortlistLetter = '';
let outcomeFilter = 'unreviewed';
let popularMarketTracks = [];
let spotifyTopTrackIds = new Set();
let spotifyTopTracksLoaded = false;
let spotifyIframeApiPromise;
let spotifyControllerPromise;
let spotifyController;
let spotifyControllerReady = false;
let spotifyLoadedUri = '';
let currentSpotifyUri = '';
let currentSpotifyRecord = null;
let currentSpotifyQueue = [];
const thumbnailPromises = new Map();
let rankingRecords = [];
let spotifyPlaylistCreating = false;

function escapeHtml(value) {
  return String(value).replace(/[&<>'"]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', "'":'&#39;', '"':'&quot;' }[char]));
}

function parseLegacyName(name) {
  const match = String(name).match(/^(.+?)\s+-\s+'(.+)'$/);
  return match ? { title: match[1].trim(), artist: match[2].trim(), display: String(name) } : { title: String(name), artist: '', display: String(name) };
}

function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), 2600);
}

function initList() {
  let n = 0;
  lstMember = []; parent = []; equal = []; rec = [];
  lstMember[n] = Array.from({ length: namMember.length }, (_, i) => i);
  parent[n] = -1; totalSize = 0; n++;
  for (let i = 0; i < lstMember.length; i++) {
    if (lstMember[i].length >= 2) {
      const mid = Math.ceil(lstMember[i].length / 2);
      lstMember[n] = lstMember[i].slice(0, mid); totalSize += lstMember[n].length; parent[n] = i; n++;
      lstMember[n] = lstMember[i].slice(mid); totalSize += lstMember[n].length; parent[n] = i; n++;
    }
  }
  for (let i = 0; i < namMember.length; i++) rec[i] = 0;
  nrec = 0;
  equal = Array(namMember.length + 1).fill(-1);
  cmp1 = lstMember.length - 2;
  cmp2 = lstMember.length - 1;
  head1 = 0; head2 = 0; numQuestion = 1; finishSize = 0; finishFlag = 0;
  undoStack = [];
  $('undoBtn').disabled = true;
  $('rankerEmptyState').hidden = true;
  $('rankingView').hidden = false;
  $('resultsView').hidden = true;
  showBattle();
}

function snapshot() {
  return JSON.stringify({ lstMember, cmp1, cmp2, head1, head2, numQuestion, finishSize, finishFlag, equal, nrec, rec });
}

function calculateTotalSize(songCount) {
  let pending = [songCount];
  let total = 0;
  while (pending.some(count => count >= 2)) {
    const next = [];
    for (const count of pending) {
      if (count < 2) {
        next.push(count);
        continue;
      }
      const mid = Math.ceil(count / 2);
      total += count;
      next.push(mid, count - mid);
    }
    pending = next;
  }
  return total;
}

function restoreSnapshot(raw) {
  const s = JSON.parse(raw);
  lstMember = s.lstMember; cmp1 = s.cmp1; cmp2 = s.cmp2; head1 = s.head1; head2 = s.head2;
  numQuestion = s.numQuestion; finishSize = s.finishSize; finishFlag = s.finishFlag;
  equal = s.equal; nrec = s.nrec; rec = s.rec;
  $('rankingView').hidden = false; $('resultsView').hidden = true;
  showBattle();
}

function undo() {
  if (!undoStack.length) return;
  restoreSnapshot(undoStack.pop());
  $('undoBtn').disabled = undoStack.length === 0;
  toast('Last choice undone');
}

function sortList(flag) {
  undoStack.push(snapshot());
  if (undoStack.length > 50) undoStack.shift();
  $('undoBtn').disabled = false;

  if (flag < 0) {
    rec[nrec++] = lstMember[cmp1][head1++]; finishSize++;
    while (equal[rec[nrec - 1]] !== -1) { rec[nrec++] = lstMember[cmp1][head1++]; finishSize++; }
  } else if (flag > 0) {
    rec[nrec++] = lstMember[cmp2][head2++]; finishSize++;
    while (equal[rec[nrec - 1]] !== -1) { rec[nrec++] = lstMember[cmp2][head2++]; finishSize++; }
  } else {
    rec[nrec++] = lstMember[cmp1][head1++]; finishSize++;
    while (equal[rec[nrec - 1]] !== -1) { rec[nrec++] = lstMember[cmp1][head1++]; finishSize++; }
    equal[rec[nrec - 1]] = lstMember[cmp2][head2];
    rec[nrec++] = lstMember[cmp2][head2++]; finishSize++;
    while (equal[rec[nrec - 1]] !== -1) { rec[nrec++] = lstMember[cmp2][head2++]; finishSize++; }
  }

  if (head1 < lstMember[cmp1].length && head2 === lstMember[cmp2].length) {
    while (head1 < lstMember[cmp1].length) { rec[nrec++] = lstMember[cmp1][head1++]; finishSize++; }
  } else if (head1 === lstMember[cmp1].length && head2 < lstMember[cmp2].length) {
    while (head2 < lstMember[cmp2].length) { rec[nrec++] = lstMember[cmp2][head2++]; finishSize++; }
  }

  if (head1 === lstMember[cmp1].length && head2 === lstMember[cmp2].length) {
    for (let i = 0; i < lstMember[cmp1].length + lstMember[cmp2].length; i++) lstMember[parent[cmp1]][i] = rec[i];
    lstMember.pop(); lstMember.pop(); cmp1 -= 2; cmp2 -= 2; head1 = 0; head2 = 0;
    if (head1 === 0 && head2 === 0) { rec = Array(namMember.length).fill(0); nrec = 0; }
  }

  if (cmp1 < 0) {
    finishFlag = 1;
    showResult();
  } else {
    numQuestion++;
    showBattle();
  }
  persistPreferences();
}

function recordForIndex(index) {
  if (songRecords[index]) return songRecords[index];
  return parseLegacyName(namMember[index]);
}

function showBattle() {
  $('rankerEmptyState').hidden = true;
  $('rankingView').hidden = false;
  $('resultsView').hidden = true;
  const leftIndex = lstMember[cmp1][head1];
  const rightIndex = lstMember[cmp2][head2];
  const left = recordForIndex(leftIndex);
  const right = recordForIndex(rightIndex);
  const percent = totalSize ? Math.floor(finishSize * 100 / totalSize) : 0;
  $('battleLabel').textContent = `Battle ${numQuestion}`;
  $('progressLabel').textContent = `${percent}% sorted`;
  $('progressBar').style.width = `${percent}%`;
  document.querySelector('.progress-track')?.setAttribute('aria-valuenow', String(percent));
  $('leftName').textContent = left.display || `${left.title} — ${left.artist}`;
  $('rightName').textContent = right.display || `${right.title} — ${right.artist}`;
  $('leftCard').setAttribute('aria-label', `Choose ${left.title} by ${left.artist}`);
  $('rightCard').setAttribute('aria-label', `Choose ${right.title} by ${right.artist}`);
  const leftSongCard = $('leftCard').closest('.song-card');
  const rightSongCard = $('rightCard').closest('.song-card');
  for (const card of [leftSongCard, rightSongCard]) {
    card.classList.remove('with-art');
    card.style.backgroundImage = '';
  }
  loadRankerArtwork(left, leftSongCard);
  loadRankerArtwork(right, rightSongCard);
  enrichSpotifyCard(left, leftSongCard, $('leftSpotify'), $('leftCard'));
  enrichSpotifyCard(right, rightSongCard, $('rightSpotify'), $('rightCard'));
}

function getThumbnailUrl(record) {
  if (record.thumbnailUrl) return record.thumbnailUrl;
  if (record.thumbnail && /^https?:\/\//i.test(record.thumbnail)) return record.thumbnail;
  const youtubeId = getYouTubeVideoId(record);
  if (youtubeId) return `https://img.youtube.com/vi/${youtubeId}/mqdefault.jpg`;
  return '';
}

async function loadRankerArtwork(record, card) {
  const key = `${record.id || ''}|${record.title}|${record.artist}`;
  card.dataset.artKey = key;
  const applyArtwork = imageUrl => {
    if (!imageUrl || card.dataset.artKey !== key) return;
    card.classList.add('with-art');
    card.style.backgroundImage = `url("${imageUrl.replace(/["\\]/g, '\\$&')}")`;
  };
  const thumbnailUrl = getThumbnailUrl(record);
  if (thumbnailUrl) {
    applyArtwork(thumbnailUrl);
    return;
  }
  if (!record.spotifyId) return;

  try {
    const response = await fetch(`/api/spotify/thumbnail/${encodeURIComponent(record.spotifyId)}`);
    if (!response.ok) return;
    const data = await response.json();
    if (!data.thumbnailUrl || card.dataset.artKey !== key) return;
    record.thumbnailUrl = data.thumbnailUrl;
    applyArtwork(data.thumbnailUrl);
  } catch {}
}

function getYouTubeVideoId(record) {
  const value = String(record.youtubeId || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(value)) return value;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    let videoId = '';
    if (host === 'youtu.be') {
      videoId = url.pathname.split('/').filter(Boolean)[0] || '';
    } else if (['youtube.com', 'm.youtube.com', 'youtube-nocookie.com'].includes(host)) {
      videoId = url.searchParams.get('v') || url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] || '';
    }
    return /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : '';
  } catch {
    return '';
  }
}

function getYouTubeUrl(record) {
  const youtubeId = getYouTubeVideoId(record);
  if (youtubeId) return `https://www.youtube.com/watch?v=${youtubeId}`;
  const query = `${record.title || ''} ${record.artist || ''}`.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

function getTrackUrl(record) {
  if (record.spotifyId) return `https://open.spotify.com/track/${record.spotifyId}`;
  return getYouTubeUrl(record);
}

function loadSpotifyIframeApi() {
  if (spotifyIframeApiPromise) return spotifyIframeApiPromise;
  spotifyIframeApiPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const timeout = setTimeout(() => reject(new Error('Spotify player took too long to load')), 12000);
    window.onSpotifyIframeApiReady = api => {
      clearTimeout(timeout);
      resolve(api);
    };
    script.src = 'https://open.spotify.com/embed/iframe-api/v1';
    script.async = true;
    script.onerror = () => {
      clearTimeout(timeout);
      reject(new Error('Spotify player could not be loaded'));
    };
    document.head.append(script);
  });
  return spotifyIframeApiPromise;
}

function createSpotifyController(uri) {
  if (spotifyControllerPromise) return spotifyControllerPromise;
  spotifyControllerPromise = loadSpotifyIframeApi().then(api => new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Spotify player controller was not created')), 12000);
    api.createController($('sharedSpotifyPlayer'), { uri, width: '100%', height: 152 }, controller => {
      clearTimeout(timeout);
      spotifyController = controller;
      spotifyLoadedUri = uri;
      controller.addListener('ready', () => {
        spotifyControllerReady = true;
        if (currentSpotifyUri) playSpotifyUri(currentSpotifyUri);
      });
      controller.addListener('playback_started', () => {
        $('sharedPlayerStatus').textContent = 'Playback started.';
      });
      $('sharedPlayerStatus').textContent = 'Spotify player is loading. Playback may require pressing Play.';
      resolve(controller);
    });
  })).catch(error => {
    spotifyControllerPromise = null;
    throw error;
  });
  return spotifyControllerPromise;
}

function playSpotifyUri(uri) {
  if (!spotifyController || !spotifyControllerReady) return;
  if (spotifyLoadedUri !== uri) {
    spotifyController.loadUri(uri);
    spotifyLoadedUri = uri;
  }
  $('sharedPlayerStatus').textContent = 'If playback does not start automatically, press Play in the Spotify player.';
  spotifyController.play();
}

function sameSpotifyTrack(left, right) {
  if (!left || !right) return false;
  if (left.id != null && right.id != null) return String(left.id) === String(right.id);
  return Boolean(left.spotifyId && right.spotifyId && String(left.spotifyId) === String(right.spotifyId));
}

function currentPlayerQueueIndex() {
  return currentSpotifyQueue.findIndex(record => sameSpotifyTrack(record, currentSpotifyRecord));
}

function nextSpotifyRecord() {
  const index = currentPlayerQueueIndex();
  return currentSpotifyQueue.slice(index + 1).find(record => record.spotifyId) || null;
}

function findCurrentLocalTrack() {
  if (!currentSpotifyRecord) return null;
  return localTracks.find(track => sameSpotifyTrack(track, currentSpotifyRecord) ||
    Boolean(track.spotifyId && currentSpotifyRecord.spotifyId && String(track.spotifyId) === String(currentSpotifyRecord.spotifyId))) || null;
}

function updateSharedPlayerControls() {
  const track = findCurrentLocalTrack();
  const outcome = track && trackOutcomes.get(String(track.id));
  $('sharedPlayerOutcomes').querySelectorAll('[data-player-outcome]').forEach(button => {
    button.disabled = !track;
    const active = button.dataset.playerOutcome === outcome;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  $('sharedPlayerNext').disabled = !nextSpotifyRecord();
}

function setCurrentPlayerOutcome(outcome) {
  const track = findCurrentLocalTrack();
  if (!track || !['yes', 'no', 'maybe'].includes(outcome)) return;
  const previous = trackOutcomes.get(String(track.id));
  if (previous !== outcome) {
    trackOutcomes.set(String(track.id), outcome);
    const selectionChanged = (previous === 'yes') !== (outcome === 'yes');
    if (selectionChanged && $('resultsView').hidden) resetRankingWhenSelectionChanges(true);
    if ($('shortlistList') && localTracks.length) renderShortlist(false);
    persistPreferences();
    updateSharedPlayerControls();
  }

  const next = nextSpotifyRecord();
  if (next) {
    const queue = currentSpotifyQueue;
    playSharedSpotify(next, null, queue);
    $('sharedPlayerStatus').textContent = `${track.title} marked ${outcome}. Loading next song…`;
  } else {
    $('sharedPlayerStatus').textContent = `${track.title} marked ${outcome}. You've reached the end of this list.`;
  }
}

function playNextSpotifyTrack() {
  const next = nextSpotifyRecord();
  if (next) playSharedSpotify(next, null, currentSpotifyQueue);
  else $('sharedPlayerStatus').textContent = "You've reached the end of this list.";
}

function setSharedPlayerPosition(left, top) {
  const panel = $('sharedPlayerPanel');
  const maxLeft = Math.max(0, window.innerWidth - panel.offsetWidth);
  const maxTop = Math.max(0, window.innerHeight - panel.offsetHeight);
  panel.style.left = `${Math.max(0, Math.min(maxLeft, left))}px`;
  panel.style.top = `${Math.max(0, Math.min(maxTop, top))}px`;
  panel.style.right = 'auto';
  panel.style.bottom = 'auto';
  panel.style.transform = 'none';
  panel.dataset.moved = 'true';
}

function setSharedPlayerSize(width, height) {
  const panel = $('sharedPlayerPanel');
  const maxWidth = Math.max(180, window.innerWidth - 16);
  const maxHeight = Math.max(180, window.innerHeight - 16);
  const minWidth = Math.min(320, maxWidth);
  const minHeight = Math.min(280, maxHeight);
  panel.style.width = `${Math.max(minWidth, Math.min(maxWidth, width))}px`;
  panel.style.height = `${Math.max(minHeight, Math.min(maxHeight, height))}px`;
  panel.dataset.resized = 'true';
  document.querySelector('.app-shell')?.style.setProperty('--shared-player-scroll-space', `${Math.max(350, panel.offsetHeight + 24)}px`);
}

function resizeSharedPlayer(edge, start, deltaX, deltaY) {
  const panel = $('sharedPlayerPanel');
  const west = edge.includes('w');
  const east = edge.includes('e');
  const north = edge.includes('n');
  const south = edge.includes('s');
  const minWidth = Math.min(320, Math.max(180, window.innerWidth - 16));
  const minHeight = Math.min(280, Math.max(180, window.innerHeight - 16));
  let left = start.left;
  let top = start.top;
  let width = start.width;
  let height = start.height;

  if (west) {
    width = Math.max(minWidth, Math.min(start.width - deltaX, start.left + start.width - 8));
    left = start.left + start.width - width;
  } else if (east) {
    width = Math.max(minWidth, Math.min(start.width + deltaX, window.innerWidth - start.left - 8));
  }
  if (north) {
    height = Math.max(minHeight, Math.min(start.height - deltaY, start.top + start.height - 8));
    top = start.top + start.height - height;
  } else if (south) {
    height = Math.max(minHeight, Math.min(start.height + deltaY, window.innerHeight - start.top - 8));
  }

  setSharedPlayerSize(width, height);
  setSharedPlayerPosition(left, top);
}

function restoreSharedPlayerPosition() {
  try {
    const position = JSON.parse(localStorage.getItem('song_ranker_player_position') || 'null');
    if (Number.isFinite(position?.width) && Number.isFinite(position?.height)) {
      setSharedPlayerSize(position.width, position.height);
    }
    if (Number.isFinite(position?.left) && Number.isFinite(position?.top)) {
      setSharedPlayerPosition(position.left, position.top);
    }
  } catch { }
}

function bindSharedPlayerDrag() {
  const panel = $('sharedPlayerPanel');
  const handle = $('sharedPlayerDragHandle');
  let drag = null;

  const savePosition = () => {
    const rect = panel.getBoundingClientRect();
    localStorage.setItem('song_ranker_player_position', JSON.stringify({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }));
  };

  handle.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const rect = panel.getBoundingClientRect();
    setSharedPlayerPosition(rect.left, rect.top);
    drag = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
    handle.setPointerCapture(event.pointerId);
    panel.classList.add('is-dragging');
    event.preventDefault();
  });

  handle.addEventListener('pointermove', event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    setSharedPlayerPosition(drag.left + event.clientX - drag.x, drag.top + event.clientY - drag.y);
  });

  const finishDrag = event => {
    if (!drag || drag.pointerId !== event.pointerId) return;
    drag = null;
    panel.classList.remove('is-dragging');
    savePosition();
  };
  handle.addEventListener('pointerup', finishDrag);
  handle.addEventListener('pointercancel', finishDrag);

  panel.querySelectorAll('.player-resize-handle').forEach(resizeHandle => {
    let resize = null;
    resizeHandle.addEventListener('pointerdown', event => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      const rect = panel.getBoundingClientRect();
      setSharedPlayerPosition(rect.left, rect.top);
      resize = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, edge: resizeHandle.dataset.resize, left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      resizeHandle.setPointerCapture(event.pointerId);
      panel.classList.add('is-resizing');
    });
    resizeHandle.addEventListener('pointermove', event => {
      if (!resize || resize.pointerId !== event.pointerId) return;
      resizeSharedPlayer(resize.edge, resize, event.clientX - resize.x, event.clientY - resize.y);
    });
    const finishResize = event => {
      if (!resize || resize.pointerId !== event.pointerId) return;
      resize = null;
      panel.classList.remove('is-resizing');
      savePosition();
    };
    resizeHandle.addEventListener('pointerup', finishResize);
    resizeHandle.addEventListener('pointercancel', finishResize);
    resizeHandle.addEventListener('keydown', event => {
      const horizontal = resizeHandle.dataset.resize.includes('e') || resizeHandle.dataset.resize.includes('w');
      const vertical = resizeHandle.dataset.resize.includes('n') || resizeHandle.dataset.resize.includes('s');
      const deltaX = horizontal ? (event.key === 'ArrowRight' ? 20 : event.key === 'ArrowLeft' ? -20 : 0) : 0;
      const deltaY = vertical ? (event.key === 'ArrowDown' ? 20 : event.key === 'ArrowUp' ? -20 : 0) : 0;
      if (!deltaX && !deltaY) return;
      event.preventDefault();
      const rect = panel.getBoundingClientRect();
      resizeSharedPlayer(resizeHandle.dataset.resize, { left: rect.left, top: rect.top, width: rect.width, height: rect.height }, deltaX, deltaY);
      savePosition();
    });
  });

  handle.addEventListener('keydown', event => {
    const directions = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
    const direction = directions[event.key];
    if (!direction || panel.hidden) return;
    event.preventDefault();
    const rect = panel.getBoundingClientRect();
    setSharedPlayerPosition(rect.left + direction[0], rect.top + direction[1]);
    savePosition();
  });

  window.addEventListener('resize', () => {
    if (!panel.hidden && (panel.dataset.moved === 'true' || panel.dataset.resized === 'true')) {
      let rect = panel.getBoundingClientRect();
      if (panel.dataset.resized === 'true') {
        setSharedPlayerSize(rect.width, rect.height);
        rect = panel.getBoundingClientRect();
      }
      setSharedPlayerPosition(rect.left, rect.top);
      savePosition();
    }
  });
}

async function playSharedSpotify(record, sourceButton, queue = [record]) {
  if (!record?.spotifyId) return;
  const uri = `spotify:track:${record.spotifyId}`;
  currentSpotifyUri = uri;
  currentSpotifyRecord = record;
  currentSpotifyQueue = Array.isArray(queue) ? queue : [record];
  $('sharedPlayerPanel').hidden = false;
  restoreSharedPlayerPosition();
  $('sharedPlayerTitle').textContent = `${record.title} — ${record.artist}`;
  $('sharedPlayerStatus').textContent = 'Loading Spotify player…';
  updateSharedPlayerControls();
  document.querySelectorAll('.track-listen-button, .result-link[data-result-index]').forEach(button => {
    button.setAttribute('aria-pressed', String(button === sourceButton));
  });

  try {
    if (spotifyController) {
      playSpotifyUri(uri);
    } else {
      await createSpotifyController(uri);
    }
    $('sharedSpotifyPlayerHost').querySelector('.shared-player-fallback')?.remove();
  } catch (error) {
    $('sharedPlayerStatus').textContent = `${error.message}. Use the Spotify controls below to start playback.`;
    const host = $('sharedSpotifyPlayerHost');
    const fallbackSrc = `https://open.spotify.com/embed/track/${encodeURIComponent(record.spotifyId)}?utm_source=generator&theme=0&autoplay=true`;
    let iframe = host.querySelector('.shared-player-fallback');
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.className = 'shared-player-fallback';
      iframe.title = `Spotify player for ${record.title} by ${record.artist}`;
      iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      iframe.loading = 'eager';
      host.append(iframe);
    }
    if (iframe.src !== fallbackSrc) iframe.src = fallbackSrc;
  }
}

function closeSharedSpotifyPlayer() {
  spotifyController?.pause();
  $('sharedSpotifyPlayerHost').querySelector('.shared-player-fallback')?.remove();
  currentSpotifyUri = '';
  currentSpotifyRecord = null;
  currentSpotifyQueue = [];
  $('sharedPlayerPanel').hidden = true;
  updateSharedPlayerControls();
  document.querySelectorAll('.track-listen-button, .result-link[data-result-index]').forEach(button => button.setAttribute('aria-pressed', 'false'));
}

function loadTrackThumbnail(record) {
  const existingUrl = getThumbnailUrl(record);
  if (existingUrl) return Promise.resolve(existingUrl);
  if (!record?.spotifyId) return Promise.resolve('');
  const key = String(record.spotifyId);
  if (!thumbnailPromises.has(key)) {
    const request = fetch(`/api/spotify/thumbnail/${encodeURIComponent(key)}`)
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (!data?.thumbnailUrl) {
          thumbnailPromises.delete(key);
          return '';
        }
        record.thumbnailUrl = data.thumbnailUrl;
        return data.thumbnailUrl;
      })
      .catch(() => {
        thumbnailPromises.delete(key);
        return '';
      });
    thumbnailPromises.set(key, request);
  }
  return thumbnailPromises.get(key);
}

function configureRankerMedia(record, button, choiceButton) {
  const isSpotify = Boolean(record.spotifyId);
  const label = isSpotify
    ? `Play ${record.title} by ${record.artist} on Spotify`
    : `Open ${record.title} by ${record.artist} on YouTube`;
  button.dataset.mode = isSpotify ? 'spotify' : 'youtube';
  button.dataset.url = getTrackUrl(record);
  button.href = button.dataset.url;
  button.dataset.baseLabel = label;
  button.dataset.trackKey = `${record.title}|${record.artist}`;
  button.title = label;
  button.setAttribute('aria-label', label);
  if (isSpotify) {
    button.setAttribute('aria-controls', 'sharedSpotifyPlayer');
    button.setAttribute('aria-expanded', 'false');
  } else {
    button.removeAttribute('aria-controls');
    button.removeAttribute('aria-expanded');
  }
  choiceButton.setAttribute('aria-label', `Choose ${record.title} by ${record.artist}`);
}

async function enrichSpotifyCard(record, card, button, choiceButton) {
  configureRankerMedia(record, button, choiceButton);
  if (!record.title || record.spotifyId || !spotifyLoggedIn) return;

  const key = `${record.title}|${record.artist}`;
  let match = spotifyCache.get(key);
  if (!match) {
    try {
      const response = await fetch(`/api/spotify/search?q=${encodeURIComponent(`track:"${record.title}" artist:"${record.artist}"`)}`);
      if (!response.ok) return;
      const data = await response.json();
      match = data.tracks.items.find(item => item.artists.some(a => record.artist && a.name.toLowerCase().includes(record.artist.toLowerCase().split('&')[0].trim()))) || null;
      if (match) spotifyCache.set(key, match);
    } catch { return; }
  }

  if (!match || button.dataset.trackKey !== key) return;
  record.spotifyId = match.id;
  configureRankerMedia(record, button, choiceButton);
  const image = match.album?.images?.[0]?.url;
  if (image && card.dataset.artKey === `${record.id || ''}|${record.title}|${record.artist}` && !getThumbnailUrl(record)) {
    card.classList.add('with-art');
    card.style.backgroundImage = `url("${image.replace(/["\\]/g, '\\$&')}")`;
  }
}

function handleRankerMediaClick(event, button, record) {
  if (button.dataset.mode !== 'spotify') return;
  event.preventDefault();
  playSharedSpotify(record, null, songRecords);
}

function renderRankingStats(rows) {
  const artistCounts = new Map();
  const tieCounts = new Map();
  rows.forEach(({ rank, record }) => {
    const artist = String(record.artist || 'Unknown artist').trim() || 'Unknown artist';
    artistCounts.set(artist, (artistCounts.get(artist) || 0) + 1);
    tieCounts.set(rank, (tieCounts.get(rank) || 0) + 1);
  });

  const topArtist = [...artistCounts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  const topTenRows = rows.filter(row => row.rank <= 10);
  const topTenArtists = new Set(topTenRows.map(({ record }) => String(record.artist || 'Unknown artist').trim() || 'Unknown artist'));
  const australianCount = rows.filter(({ record }) => record.australian).length;
  const topTenAustralianCount = topTenRows.filter(({ record }) => record.australian).length;
  const tieGroups = [...tieCounts.values()].filter(count => count > 1).length;
  const tiedSongs = [...tieCounts.values()].filter(count => count > 1).reduce((total, count) => total + count, 0);
  const australianPercent = rows.length ? Math.round(australianCount * 100 / rows.length) : 0;
  const stats = [
    ['Songs ranked', rows.length, 'in your final list'],
    ['Artist variety', artistCounts.size, 'unique artist entries'],
    ['Australian songs', `${australianPercent}%`, `${australianCount} overall · ${topTenAustralianCount} in your top 10`],
    ['Top 10 artists', topTenArtists.size, `${topTenRows.length} songs at ranks 1–10`],
    ['Most represented', topArtist?.[0] || 'None', `${topArtist?.[1] || 0} ranked songs`],
    ['Tie groups', tieGroups, tieGroups ? `${tiedSongs} songs share ranks` : 'No tied ranks']
  ];

  $('rankingStats').innerHTML = stats.map(([label, value, detail]) => `
    <article class="ranking-stat">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(detail)}</small>
    </article>`).join('');
}

function showResult() {
  $('rankerEmptyState').hidden = true;
  $('rankingView').hidden = true;
  $('resultsView').hidden = false;
  let ranking = 1, sameRank = 1;
  const rows = [];
  rankingRecords = lstMember[0].map(recordForIndex);

  for (let i = 0; i < rankingRecords.length; i++) {
    const record = rankingRecords[i];
    rows.push({ rank: ranking, record });
    if (i < namMember.length - 1) {
      if (equal[lstMember[0][i]] === lstMember[0][i + 1]) sameRank++;
      else { ranking += sameRank; sameRank = 1; }
    }
  }

  renderRankingStats(rows);
  $('resultsList').innerHTML = rows.map((row, index) => {
    const record = row.record;
    const url = getTrackUrl(record);
    const mediaControl = record.spotifyId
      ? `<button class="result-link" type="button" data-result-index="${index}" aria-controls="sharedSpotifyPlayer" aria-pressed="false" title="Play on Spotify" aria-label="Play ${escapeHtml(record.title)} by ${escapeHtml(record.artist)} on Spotify">♪</button>`
      : `<a class="result-link" href="${url}" target="_blank" rel="noopener noreferrer" title="Open on YouTube in a new tab" aria-label="Find ${escapeHtml(record.title)} by ${escapeHtml(record.artist)} on YouTube in a new tab">♪</a>`;
    return `<article class="result-row" data-result-index="${index}"><div class="result-rank">${row.rank}</div><img class="result-art" alt="" loading="lazy"><div><div class="result-name">${escapeHtml(record.title)}</div><div class="result-artist">${escapeHtml(record.artist)}</div></div>${mediaControl}</article>`;
  }).join('');
  loadResultArtwork();
  updateSpotifyPlaylistForm();
  $('resultsTitle').focus();
  persistPreferences();
}

async function loadResultArtwork() {
  const rows = [...document.querySelectorAll('.result-row[data-result-index]')];
  if (!('IntersectionObserver' in window)) return;
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (!entry.isIntersecting) return;
      observer.unobserve(entry.target);
      const index = Number(entry.target.dataset.resultIndex);
      const record = recordForIndex(lstMember[0][index]);
      const image = entry.target.querySelector('.result-art');
      loadTrackThumbnail(record).then(thumbnailUrl => {
        if (!image?.isConnected) return;
        if (!thumbnailUrl) {
          image.classList.add('artwork-missing');
          return;
        }
        image.addEventListener('error', () => {
          image.removeAttribute('src');
          image.classList.add('artwork-missing');
        }, { once: true });
        image.src = thumbnailUrl;
      });
    });
  }, { rootMargin: '200px' });
  rows.forEach(row => observer.observe(row));
}

function persistPreferences() {
  const state = {
    namMember,
    songRecords,
    outcomes: Object.fromEntries(trackOutcomes),
    ranking: JSON.stringify({ lstMember, cmp1, cmp2, head1, head2, numQuestion, totalSize, finishSize, finishFlag, equal, nrec, rec }),
    undoDepth: undoStack.length
  };
  localStorage.setItem('song_ranker_preferences', JSON.stringify(state));
}

function restorePreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem('song_ranker_preferences'));
    if (!saved) return;
    if (Array.isArray(saved.namMember) && saved.namMember.length) namMember = saved.namMember;
    if (Array.isArray(saved.songRecords)) songRecords = saved.songRecords;
    if (saved.outcomes && typeof saved.outcomes === 'object') {
      trackOutcomes = new Map(Object.entries(saved.outcomes));
    } else if (Array.isArray(saved.shortlistIds)) {
      trackOutcomes = new Map(saved.shortlistIds.map(id => [String(id), 'yes']));
    }
    if (saved.ranking) {
      const s = JSON.parse(saved.ranking);
      lstMember = s.lstMember || []; cmp1 = s.cmp1; cmp2 = s.cmp2; head1 = s.head1 || 0; head2 = s.head2 || 0;
      numQuestion = s.numQuestion || 1; totalSize = Number.isFinite(s.totalSize) ? s.totalSize : calculateTotalSize(namMember.length);
      finishSize = s.finishSize || 0; finishFlag = s.finishFlag || 0;
      if (finishSize === 0) numQuestion = 1;
      equal = s.equal || []; nrec = s.nrec || 0; rec = s.rec || [];
      if (namMember.length && lstMember.length) {
        if (finishFlag) showResult();
        else showBattle();
      }
    }
  } catch { localStorage.removeItem('song_ranker_preferences'); }
}

async function loadLocalTracks() {
  const button = $('localTracksBtn');
  button.disabled = true;
  button.textContent = 'Loading catalogue…';

  if (!$('shortlistTemplate') || $('shortlistList')) {
    if ($('shortlistList')) $('shortlistStatus').textContent = 'Refreshing local catalogue…';
  } else {
    $('mainView').prepend(document.importNode($('shortlistTemplate').content, true));
  }
  $('sourcePanel').hidden = true;
  $('shortlistStatus').textContent = 'Loading local track catalogue…';

  try {
    const categoryResponse = await fetch('/data/categories.json', { cache: 'no-cache' });
    if (!categoryResponse.ok) throw new Error('The category catalogue could not be loaded');
    const categories = await categoryResponse.json();
    const category = categories.find(item => item.enabled) || categories[0];
    if (!category?.file) throw new Error('No enabled song category is configured');

    const response = await fetch(category.file, { cache: 'no-cache' });
    if (!response.ok) throw new Error('The local track catalogue could not be loaded');
    const data = await response.json();
    if (!Array.isArray(data)) throw new Error('The local track catalogue is invalid');

    popularMarketTracks = Array.isArray(category.popularTracks) ? category.popularTracks : [];
    localTracks = data.sort((a, b) => {
      const idA = Number.parseInt(a.id, 10);
      const idB = Number.parseInt(b.id, 10);
      if (Number.isFinite(idA) && Number.isFinite(idB)) return idA - idB;
      return String(a.id).localeCompare(String(b.id), undefined, { numeric: true, sensitivity: 'base' });
    });
    resetRankingWhenSelectionChanges();
    shortlistLetter = '';
    bindShortlistControls();
    populateArtistFilter();
    renderShortlist();
    $('shortlistStatus').textContent = `${localTracks.length} tracks in ${category.name} organised by artist`;
  } catch (error) {
    $('shortlistStatus').textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Reload catalogue';
  }
}

function setShortlistFiltersCollapsed(collapsed) {
  const filters = $('shortlistFilters');
  const button = $('toggleShortlistFilters');
  filters.hidden = collapsed;
  button.setAttribute('aria-expanded', String(!collapsed));
  button.setAttribute('aria-label', `${collapsed ? 'Show' : 'Hide'} shortlist filters`);
  button.title = `${collapsed ? 'Show' : 'Hide'} shortlist filters`;
  localStorage.setItem('song_ranker_shortlist_filters_collapsed', String(collapsed));
}

function bindShortlistControls() {
  if (!$('shortlistSearch') || $('shortlistSearch').dataset.bound) return;
  $('shortlistSearch').dataset.bound = 'true';
  setShortlistFiltersCollapsed(localStorage.getItem('song_ranker_shortlist_filters_collapsed') === 'true');
  $('toggleShortlistFilters').addEventListener('click', () => {
    setShortlistFiltersCollapsed($('toggleShortlistFilters').getAttribute('aria-expanded') === 'true');
  });
  $('shortlistSearch').addEventListener('input', renderShortlist);
  $('australianOnly').addEventListener('change', renderShortlist);
  $('popularOnly').addEventListener('change', renderShortlist);
  $('spotifyTopTracksOnly').disabled = !spotifyLoggedIn;
  $('spotifyTopTracksOnly').addEventListener('change', async event => {
    const filter = event.currentTarget;
    if (!filter.checked) {
      renderShortlist();
      return;
    }

    filter.disabled = true;
    $('shortlistStatus').textContent = 'Loading your Spotify top tracks…';
    const loaded = await loadSpotifyTopTracks();
    filter.disabled = !spotifyLoggedIn;
    if (!loaded) {
      filter.checked = false;
      renderShortlist();
      return;
    }

    const matches = localTracks.filter(track => track.spotifyId && spotifyTopTrackIds.has(String(track.spotifyId))).length;
    $('shortlistStatus').textContent = `${matches} of your Spotify top tracks are in this catalogue`;
    renderShortlist();
  });
  $('clearShortlist').addEventListener('click', () => {
    trackOutcomes.clear(); resetRankingWhenSelectionChanges(); renderShortlist(false); persistPreferences();
  });
  $('selectFiltered').addEventListener('click', () => {
    filteredTracks().forEach(track => trackOutcomes.set(String(track.id), 'yes'));
    resetRankingWhenSelectionChanges();
    renderShortlist(false); persistPreferences();
  });
  $('startShortlist').addEventListener('click', startShortlistRanking);
  $('shortlistList').addEventListener('click', handleShortlistPlaybackClick);
  $('outcomeFilter').addEventListener('click', event => {
    const button = event.target.closest('[data-outcome-filter]');
    if (!button) return;
    outcomeFilter = button.dataset.outcomeFilter;
    $('outcomeFilter').querySelectorAll('[data-outcome-filter]').forEach(filterButton => {
      const active = filterButton === button;
      filterButton.classList.toggle('active', active);
      filterButton.setAttribute('aria-pressed', String(active));
    });
    renderShortlist();
  });
}

function populateArtistFilter() {
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];
  const available = new Set(localTracks.map(track => artistLetter(track.artist)));
  $('artistFilter').innerHTML = `<button class="artist-chip active" type="button" data-letter="" aria-pressed="true" title="Show every artist">All</button>` +
    letters.map(letter => available.has(letter)
      ? `<button class="artist-chip" type="button" data-letter="${letter}" aria-pressed="false" title="Artists starting with ${letter === '#' ? 'a number or symbol' : letter}">${letter}</button>`
      : `<button class="artist-chip unavailable" type="button" disabled aria-label="No artists starting with ${letter}">${letter}</button>`
    ).join('');

  $('artistFilter').querySelectorAll('[data-letter]').forEach(button => {
    button.addEventListener('click', () => {
      shortlistLetter = button.dataset.letter;
      $('artistFilter').querySelectorAll('.artist-chip').forEach(chip => {
        const active = chip === button;
        chip.classList.toggle('active', active);
        chip.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      renderShortlist();
      $('shortlistStatus').textContent = shortlistLetter
        ? `${filteredTracks().length} tracks by artists starting with ${shortlistLetter}`
        : `${localTracks.length} tracks organised by artist`;
    });
  });
}

function artistLetter(artist) {
  const normalised = String(artist || '').trim().toUpperCase();
  const first = normalised.charAt(0);
  return /^[A-Z]$/.test(first) ? first : '#';
}

function normalizePopularText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function isPopularTrack(track) {
  const title = normalizePopularText(track.title);
  const artist = normalizePopularText(track.artist);
  return popularMarketTracks.some(candidate =>
    title.includes(normalizePopularText(candidate.title)) && artist.includes(normalizePopularText(candidate.artist))
  );
}

function filteredTracks(ignoreOutcomeFilter = false) {
  const search = $('shortlistSearch').value.trim().toLowerCase();
  const australianOnly = $('australianOnly').checked;
  const popularOnly = $('popularOnly').checked;
  const spotifyTopTracksOnly = $('spotifyTopTracksOnly').checked;
  return localTracks.filter(track => {
    const outcome = trackOutcomes.get(String(track.id));
    const matchesSearch = !search || String(track.title).toLowerCase().includes(search) || String(track.artist).toLowerCase().includes(search);
    const matchesLetter = !shortlistLetter || artistLetter(track.artist) === shortlistLetter;
    const matchesOutcome = ignoreOutcomeFilter || outcomeFilter === 'all' ||
      (outcomeFilter === 'unreviewed' ? !outcome : outcome === outcomeFilter);
    const matchesSpotifyTopTracks = !spotifyTopTracksOnly || Boolean(track.spotifyId && spotifyTopTrackIds.has(String(track.spotifyId)));
    return matchesSearch && matchesLetter && matchesOutcome && (!australianOnly || track.australian) && (!popularOnly || isPopularTrack(track)) && matchesSpotifyTopTracks;
  }).sort((a, b) =>
    String(a.artist).localeCompare(String(b.artist), undefined, { sensitivity: 'base', numeric: true }) ||
    String(a.title).localeCompare(String(b.title), undefined, { sensitivity: 'base', numeric: true })
  );
}

function renderShortlist(resetVisibleLimit = true) {
  if (resetVisibleLimit) shortlistVisibleLimit = SHORTLIST_PAGE_SIZE;
  const tracks = filteredTracks();
  const visibleTracks = tracks.slice(0, shortlistVisibleLimit);
  $('filteredCount').textContent = `${tracks.length} track${tracks.length === 1 ? '' : 's'}`;
  updateOutcomeCounts();

  if (!tracks.length) {
    $('shortlistList').innerHTML = `<div class="shortlist-empty"><div class="shortlist-empty-icon">⌕</div><h3>No tracks found</h3><p>Try another song, artist, or letter.</p><button type="button" class="button ghost" id="resetShortlistFilters">Reset filters</button></div>`;
    $('resetShortlistFilters').addEventListener('click', resetShortlistFilters);
    return;
  }

  const artistTotals = new Map();
  tracks.forEach(track => {
    const artist = track.artist || 'Unknown artist';
    artistTotals.set(artist, (artistTotals.get(artist) || 0) + 1);
  });
  const grouped = new Map();
  visibleTracks.forEach(track => {
    const artist = track.artist || 'Unknown artist';
    if (!grouped.has(artist)) grouped.set(artist, []);
    grouped.get(artist).push(track);
  });
  for (const artistTracks of grouped.values()) {
    artistTracks.sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { sensitivity: 'base', numeric: true }));
  }

  $('shortlistList').innerHTML = [...grouped.entries()].map(([artist, artistTracks]) => {
    const totalForArtist = artistTotals.get(artist);
    const artistCount = artistTracks.length === totalForArtist
      ? `${totalForArtist} track${totalForArtist === 1 ? '' : 's'}`
      : `Showing ${artistTracks.length} of ${totalForArtist} tracks`;
    return `
    <section class="artist-group">
      <header class="artist-group-header">
        <div><h3>${escapeHtml(artist)}</h3></div>
        <span>${artistCount}</span>
      </header>
      <div class="artist-tracks">
        ${artistTracks.map(track => `
          <div class="track-entry">
            <div class="shortlist-track outcome-${trackOutcomes.get(String(track.id)) || 'unreviewed'}" data-track-id="${escapeHtml(track.id)}">
              <div class="track-select">
                ${getThumbnailUrl(track) ? `<img class="track-thumbnail" src="${escapeHtml(getThumbnailUrl(track))}" alt="" loading="lazy">` : ''}
                <span class="shortlist-track-copy"><strong>${escapeHtml(track.title)}</strong>${track.australian ? '<span class="shortlist-badge">AUSTRALIAN</span>' : ''}</span>
              </div>
              <div class="outcome-picker" role="group" aria-label="Set outcome for ${escapeHtml(track.title)} by ${escapeHtml(track.artist)}">
                ${['yes', 'no', 'maybe'].map(outcome => `<button type="button" class="outcome-button outcome-${outcome} ${trackOutcomes.get(String(track.id)) === outcome ? 'active' : ''}" data-outcome="${outcome}" aria-pressed="${trackOutcomes.get(String(track.id)) === outcome}" title="Mark ${escapeHtml(track.title)} ${outcome}">${outcome[0].toUpperCase() + outcome.slice(1)}</button>`).join('')}
              </div>
              ${track.spotifyId
                ? `<button type="button" class="track-listen-button" data-track-id="${escapeHtml(track.id)}" aria-controls="sharedSpotifyPlayer" aria-pressed="false" aria-label="Play ${escapeHtml(track.title)} by ${escapeHtml(track.artist)} on Spotify"><span aria-hidden="true">▶</span><span>Listen</span></button>`
                : `<a class="track-preview-button" href="${escapeHtml(getYouTubeUrl(track))}" target="_blank" rel="noopener noreferrer" title="Open on YouTube in a new tab" aria-label="Open ${escapeHtml(track.title)} on YouTube in a new tab"><span aria-hidden="true">▶</span><span>Open YouTube</span></a>`}
            </div>
          </div>`).join('')}
      </div>
    </section>`;
  }).join('') + `
    <div class="shortlist-pagination" aria-live="polite">
      <span>Showing ${visibleTracks.length} of ${tracks.length} tracks</span>
      ${visibleTracks.length < tracks.length ? `<button class="button ghost" id="loadMoreShortlist" type="button">Load ${Math.min(SHORTLIST_PAGE_SIZE, tracks.length - visibleTracks.length)} more</button>` : ''}
    </div>`;

  $('loadMoreShortlist')?.addEventListener('click', () => {
    const nextTrackId = tracks[shortlistVisibleLimit]?.id;
    shortlistVisibleLimit = Math.min(shortlistVisibleLimit + SHORTLIST_PAGE_SIZE, tracks.length);
    renderShortlist(false);
    const loadMoreButton = $('loadMoreShortlist');
    if (loadMoreButton) {
      loadMoreButton.focus();
    } else {
      const nextRow = [...document.querySelectorAll('.shortlist-track[data-track-id]')]
        .find(row => row.dataset.trackId === String(nextTrackId));
      nextRow?.querySelector('.outcome-button')?.focus();
    }
  });

  window.observeShortlistThumbnails?.();
}

function updateOutcomeCounts() {
  const counts = { all: 0, unreviewed: 0, yes: 0, no: 0, maybe: 0 };
  const matchingTracks = filteredTracks(true);
  counts.all = matchingTracks.length;
  for (const track of matchingTracks) {
    const outcome = trackOutcomes.get(String(track.id));
    if (outcome) counts[outcome]++;
    else counts.unreviewed++;
  }
  for (const [outcome, count] of Object.entries(counts)) {
    const countElement = $(`outcomeCount-${outcome}`);
    if (countElement) countElement.textContent = count;
  }
  const totalYes = getSelectedTracks().length;
  $('shortlistCount').textContent = totalYes;
  $('startShortlist').textContent = `Rank ${totalYes} songs`;
  $('startShortlist').disabled = totalYes < 2;
  updateRankerStartState();
}

function getSelectedTracks() {
  return localTracks.filter(track => trackOutcomes.get(String(track.id)) === 'yes');
}

function updateRankerStartState() {
  const count = getSelectedTracks().length;
  $('rankerEmptyMessage').textContent = count >= 2
    ? `${count} songs are ready. Starting will reset ranking progress.`
    : `${count} song${count === 1 ? '' : 's'} selected. Choose at least two songs on Shortlist.`;
  $('rankerStartBtn').textContent = count >= 2 ? `Start battles with ${count} songs` : 'Choose songs on Shortlist';
}

function resetActiveRanking(closePlayer = true) {
  namMember = [];
  songRecords = [];
  lstMember = []; parent = []; equal = []; rec = []; undoStack = [];
  cmp1 = cmp2 = head1 = head2 = nrec = undefined;
  totalSize = finishSize = 0; numQuestion = 1; finishFlag = 0;
  $('rankerEmptyState').hidden = false;
  $('rankingView').hidden = true;
  $('resultsView').hidden = true;
  $('undoBtn').disabled = true;
  if (closePlayer) closeSharedSpotifyPlayer();
  persistPreferences();
}

function resetRankingWhenSelectionChanges(preservePlayer = false) {
  if (!songRecords.length) return;
  const currentIds = songRecords.map(track => String(track.id));
  const selectedIds = getSelectedTracks().map(track => String(track.id));
  if (currentIds.length !== selectedIds.length || currentIds.some((id, index) => id !== selectedIds[index])) {
    resetActiveRanking(!preservePlayer);
  }
}

function startShortlistRanking() {
  const selected = getSelectedTracks();
  if (selected.length < 2) return toast('Mark at least two songs Yes to start ranking');
  songRecords = selected.map(track => ({ ...track, display: `${track.title} — ${track.artist}` }));
  namMember = songRecords.map(track => track.display);
  $('sourceTitle').textContent = 'Custom Hottest 100 shortlist';
  $('sourceMeta').textContent = `${namMember.length} songs · ready to rank`;
  initList(); persistPreferences(); switchTab('ranker'); $('rankerTab').focus(); toast(`${namMember.length} songs loaded`);
}

function switchTab(tab) {
  $('mainView').hidden = tab !== 'main';
  $('rankerView').hidden = tab !== 'ranker';
  $('mainTab').classList.toggle('active', tab === 'main');
  $('rankerTab').classList.toggle('active', tab === 'ranker');
  $('mainTab').setAttribute('aria-selected', String(tab === 'main'));
  $('rankerTab').setAttribute('aria-selected', String(tab === 'ranker'));
  $('mainTab').tabIndex = tab === 'main' ? 0 : -1;
  $('rankerTab').tabIndex = tab === 'ranker' ? 0 : -1;
  $('backToShortlistBtn').hidden = tab === 'main';
  document.querySelector('.skip-link')?.setAttribute('href', `#${tab}View`);
  localStorage.setItem('song_ranker_active_tab', tab);
}

function handleTabKeydown(event) {
  const tabs = [$('mainTab'), $('rankerTab')];
  const currentIndex = tabs.indexOf(event.currentTarget);
  let nextIndex = currentIndex;
  if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % tabs.length;
  else if (event.key === 'ArrowLeft') nextIndex = (currentIndex + tabs.length - 1) % tabs.length;
  else if (event.key === 'Home') nextIndex = 0;
  else if (event.key === 'End') nextIndex = tabs.length - 1;
  else return;
  event.preventDefault();
  switchTab(tabs[nextIndex].dataset.tab);
  tabs[nextIndex].focus();
}

function exportCsv() {
  let rank = 1, same = 1;
  const rows = [['Rank','Song','Artist','Spotify / YouTube URL']];
  for (let i = 0; i < namMember.length; i++) {
    const record = recordForIndex(lstMember[0][i]);
    rows.push([rank, record.title, record.artist, getTrackUrl(record)]);
    if (i < namMember.length - 1) {
      if (equal[lstMember[0][i]] === lstMember[0][i + 1]) same++;
      else { rank += same; same = 1; }
    }
  }
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'Song Ranker - final ranking.csv'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 100);
}

async function updateSpotifyStatus() {
  try {
    const response = await fetch('/api/spotify/status');
    if (!response.ok) throw new Error('Spotify status unavailable');
    const data = await response.json();
    spotifyLoggedIn = Boolean(data.loggedIn);
    $('spotifyLoginBtn').hidden = spotifyLoggedIn;
    $('spotifyProfile').hidden = !spotifyLoggedIn;
    const topTracksFilter = $('spotifyTopTracksOnly');
    if (topTracksFilter) topTracksFilter.disabled = !spotifyLoggedIn;
    const topTracksHelp = $('spotifyTopTracksHelp');
    if (topTracksHelp) topTracksHelp.textContent = spotifyLoggedIn
      ? 'Based on approx. one year of listening'
      : 'Log in to use your one-year listening history';
    if (!spotifyLoggedIn) {
      spotifyTopTrackIds.clear();
      spotifyTopTracksLoaded = false;
      if (topTracksFilter?.checked) {
        topTracksFilter.checked = false;
        if ($('shortlistList')) renderShortlist();
      }
    }
    $('spotifyDisplayName').textContent = data.profile?.displayName || 'Spotify account';
    const avatar = $('spotifyAvatar');
    if (data.profile?.avatarUrl) {
      avatar.src = data.profile.avatarUrl;
      avatar.alt = '';
      avatar.hidden = false;
      avatar.onerror = () => { avatar.hidden = true; };
    } else {
      avatar.removeAttribute('src');
      avatar.hidden = true;
    }
    updateSpotifyPlaylistForm();
  } catch {
    spotifyLoggedIn = false;
    $('spotifyLoginBtn').hidden = false;
    $('spotifyProfile').hidden = true;
    spotifyTopTrackIds.clear();
    spotifyTopTracksLoaded = false;
    const topTracksFilter = $('spotifyTopTracksOnly');
    if (topTracksFilter) {
      topTracksFilter.disabled = true;
      topTracksFilter.checked = false;
    }
    const topTracksHelp = $('spotifyTopTracksHelp');
    if (topTracksHelp) topTracksHelp.textContent = 'Log in to use your one-year listening history';
    updateSpotifyPlaylistForm();
  }
}

function updateSpotifyPlaylistForm() {
  const button = $('createSpotifyPlaylist');
  if (!button) return;
  const availableCount = rankingRecords.filter(record => record.spotifyId).length;
  const missingCount = rankingRecords.length - availableCount;
  button.disabled = spotifyPlaylistCreating || !spotifyLoggedIn || availableCount === 0;
  if (spotifyPlaylistCreating) return;
  if (!spotifyLoggedIn) {
    $('spotifyPlaylistStatus').textContent = 'Log in to Spotify to create a playlist.';
  } else if (!availableCount) {
    $('spotifyPlaylistStatus').textContent = 'No ranked songs have Spotify matches.';
  } else {
    $('spotifyPlaylistStatus').textContent = `${availableCount} ranked song${availableCount === 1 ? '' : 's'} will be added in order${missingCount ? `; ${missingCount} without Spotify matches will be skipped` : ''}.`;
  }
}

async function createSpotifyPlaylist(event) {
  event.preventDefault();
  const rankedTrackIds = rankingRecords.map(record => record.spotifyId).filter(Boolean);
  if (!spotifyLoggedIn || !rankedTrackIds.length) return updateSpotifyPlaylistForm();

  spotifyPlaylistCreating = true;
  $('createSpotifyPlaylist').disabled = true;
  $('spotifyPlaylistLink').hidden = true;
  $('spotifyPlaylistStatus').textContent = 'Creating your Spotify playlist…';

  try {
    const response = await fetch('/api/spotify/playlists', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: $('spotifyPlaylistName').value.trim(),
        description: $('spotifyPlaylistDescription').value.trim(),
        isPublic: $('spotifyPlaylistVisibility').value === 'public',
        trackIds: rankedTrackIds
      })
    });
    const data = await response.json();
    if (data.playlistUrl) {
      $('spotifyPlaylistLink').href = data.playlistUrl;
      $('spotifyPlaylistLink').hidden = false;
    }
    if (!response.ok) throw new Error(data.error || 'Spotify could not create the playlist.');
    $('spotifyPlaylistStatus').textContent = `Playlist created with ${data.addedTrackCount} ranked songs.`;
  } catch (error) {
    $('spotifyPlaylistStatus').textContent = error.message || 'Spotify could not create the playlist.';
  } finally {
    spotifyPlaylistCreating = false;
    $('createSpotifyPlaylist').disabled = !spotifyLoggedIn || rankedTrackIds.length === 0;
  }
}

async function loadSpotifyTopTracks() {
  if (spotifyTopTracksLoaded) return true;
  try {
    const response = await fetch('/api/spotify/top-tracks');
    const data = await response.json();
    if (!response.ok) {
      if (response.status === 401) await updateSpotifyStatus();
      throw new Error(data.error || 'Could not load Spotify top tracks.');
    }
    spotifyTopTrackIds = new Set((data.trackIds || []).map(String));
    spotifyTopTracksLoaded = true;
    return true;
  } catch (error) {
    toast(error.message || 'Could not load Spotify top tracks.');
    return false;
  }
}

function resetShortlistFilters() {
  $('shortlistSearch').value = '';
  $('australianOnly').checked = false;
  $('popularOnly').checked = false;
  shortlistLetter = '';
  outcomeFilter = 'all';
  $('artistFilter').querySelectorAll('.artist-chip').forEach(chip => chip.classList.toggle('active', chip.dataset.letter === ''));
  $('outcomeFilter').querySelectorAll('[data-outcome-filter]').forEach(button => {
    const active = button.dataset.outcomeFilter === 'all';
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  renderShortlist();
  $('shortlistSearch').focus();
}

$('mainTab').addEventListener('click', () => switchTab('main'));
$('rankerTab').addEventListener('click', () => switchTab('ranker'));
$('mainTab').addEventListener('keydown', handleTabKeydown);
$('rankerTab').addEventListener('keydown', handleTabKeydown);
$('backToShortlistBtn').addEventListener('click', () => { switchTab('main'); $('mainTab').focus(); });
$('rankerStartBtn').addEventListener('click', async () => {
  if (getSelectedTracks().length >= 2) return startShortlistRanking();
  switchTab('main');
  if (!$('shortlistList')) await loadLocalTracks();
  $('shortlistSearch')?.focus();
  $('shortlistSearch')?.scrollIntoView({ block: 'center' });
});
$('undoBtn').addEventListener('click', undo);
$('exportBtn').addEventListener('click', exportCsv);
$('restartBtn').addEventListener('click', () => initList());
$('spotifyPlaylistForm').addEventListener('submit', createSpotifyPlaylist);
$('resultsList').addEventListener('click', event => {
  const button = event.target.closest('.result-link[data-result-index]');
  if (!button) return;
  const record = recordForIndex(lstMember[0][Number(button.dataset.resultIndex)]);
  playSharedSpotify(record, button, rankingRecords);
});
$('leftCard').addEventListener('click', event => { if (!event.target.closest('.cover') && finishFlag === 0) sortList(-1); });
$('rightCard').addEventListener('click', event => { if (!event.target.closest('.cover') && finishFlag === 0) sortList(1); });
$('likeBothBtn').addEventListener('click', () => { if (finishFlag === 0) sortList(0); });
$('noOpinionBtn').addEventListener('click', () => { if (finishFlag === 0) sortList(0); });
$('leftSpotify').addEventListener('click', event => handleRankerMediaClick(event, event.currentTarget, recordForIndex(lstMember[cmp1][head1])));
$('rightSpotify').addEventListener('click', event => handleRankerMediaClick(event, event.currentTarget, recordForIndex(lstMember[cmp2][head2])));
$('sharedPlayerNext').addEventListener('click', playNextSpotifyTrack);
$('sharedPlayerOutcomes').addEventListener('click', event => {
  const button = event.target.closest('[data-player-outcome]');
  if (button && !button.disabled) setCurrentPlayerOutcome(button.dataset.playerOutcome);
});
$('sharedPlayerClose').addEventListener('click', closeSharedSpotifyPlayer);
bindSharedPlayerDrag();

window.addEventListener('keydown', event => {
  if ($('rankerView').hidden || event.target?.closest?.('input,textarea,select,button,a,[contenteditable="true"]')) return;
  if (event.key === 'ArrowLeft' && finishFlag === 0) sortList(-1);
  if (event.key === 'ArrowRight' && finishFlag === 0) sortList(1);
  if (event.key.toLowerCase() === 'b' && finishFlag === 0) sortList(0);
  if (event.key.toLowerCase() === 'u') undo();
  if (event.key === '/' && $('shortlistSearch')) { event.preventDefault(); $('shortlistSearch').focus(); }
});

$('spotifyLoginBtn').addEventListener('click', () => {
  location.href = '/api/spotify/login';
});
$('spotifyLogoutBtn').addEventListener('click', async () => {
  try {
    const response = await fetch('/api/spotify/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Spotify logout failed');
    await updateSpotifyStatus();
    toast('Logged out of Spotify');
  } catch (error) {
    toast(error.message);
  }
});

updateSpotifyStatus().finally(() => {
  switchTab(localStorage.getItem('song_ranker_active_tab') || 'main');
  restorePreferences();
  updateRankerStartState();
});
$('localTracksBtn').addEventListener('click', loadLocalTracks);
function handleShortlistPlaybackClick(event) {
  const outcomeButton = event.target.closest('.outcome-button');
  if (outcomeButton) {
    const trackId = outcomeButton.closest('.shortlist-track')?.dataset.trackId;
    if (!trackId) return;
    const outcome = outcomeButton.dataset.outcome;
    trackOutcomes.set(String(trackId), outcomeButton.dataset.outcome);
    resetRankingWhenSelectionChanges();
    renderShortlist(false);
    persistPreferences();
    const updatedChoice = [...document.querySelectorAll('.shortlist-track[data-track-id]')]
      .find(row => row.dataset.trackId === trackId)
      ?.querySelector(`.outcome-button[data-outcome="${outcome}"]`);
    (updatedChoice || document.querySelector(`[data-outcome-filter="${outcomeFilter}"]`))?.focus();
    return;
  }

  const listenButton = event.target.closest('.track-listen-button');
  if (listenButton) {
    const record = localTracks.find(track => track.id === listenButton.dataset.trackId);
    if (record) playSharedSpotify(record, listenButton, filteredTracks());
    return;
  }

}

if ('IntersectionObserver' in window) {
  function retryShortlistThumbnail(row, image) {
    const record = localTracks.find(track => String(track.id) === row.dataset.trackId);
    const youtubeId = record && getYouTubeVideoId(record);
    if (youtubeId) {
      const fallbacks = ['hqdefault', 'sddefault', 'default'];
      const next = Number(image.dataset.fallbackIndex || 0);
      if (next < fallbacks.length) {
        image.dataset.fallbackIndex = String(next + 1);
        image.src = `https://img.youtube.com/vi/${youtubeId}/${fallbacks[next]}.jpg`;
        return;
      }
    }

    if (record?.spotifyId && record.thumbnailUrl === image.src) {
      delete record.thumbnailUrl;
      thumbnailPromises.delete(String(record.spotifyId));
    }
    image.remove();
    const attempts = Number(row.dataset.thumbnailAttempts || 0) + 1;
    row.dataset.thumbnailAttempts = String(attempts);
    if (record?.spotifyId && attempts < 3 && row.isConnected) {
      setTimeout(() => thumbnailObserver.observe(row), 1500 * attempts);
    }
  }

  const thumbnailObserver = new IntersectionObserver(entries => {
    entries.forEach(async entry => {
      if (!entry.isIntersecting) return;
      thumbnailObserver.unobserve(entry.target);
      const record = localTracks.find(track => track.id === entry.target.dataset.trackId);
      if (!record?.spotifyId || getThumbnailUrl(record)) return;
      const thumbnailUrl = await loadTrackThumbnail(record);
      const select = entry.target.querySelector('.track-select');
      if (thumbnailUrl && select && !select.querySelector('.track-thumbnail')) {
        const image = document.createElement('img');
        image.className = 'track-thumbnail';
        image.alt = '';
        image.loading = 'lazy';
        image.src = thumbnailUrl;
        image.addEventListener('error', () => retryShortlistThumbnail(entry.target, image));
        select.insertBefore(image, select.querySelector('.shortlist-track-copy'));
      } else if (!thumbnailUrl && entry.target.isConnected) {
        const attempts = Number(entry.target.dataset.thumbnailAttempts || 0) + 1;
        entry.target.dataset.thumbnailAttempts = String(attempts);
        if (attempts < 3) setTimeout(() => thumbnailObserver.observe(entry.target), 1500 * attempts);
      }
    });
  }, { rootMargin: '200px' });

  window.observeShortlistThumbnails = () => {
    document.querySelectorAll('.shortlist-track[data-track-id]').forEach(row => {
      const image = row.querySelector('.track-thumbnail');
      if (image && image.dataset.errorBound !== 'true') {
        image.dataset.errorBound = 'true';
        image.addEventListener('error', () => retryShortlistThumbnail(row, image));
      }
      thumbnailObserver.observe(row);
    });
  };
}
