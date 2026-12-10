const $ = (id) => document.getElementById(id);
let namMember = [];
let songRecords = [];
let lstMember = [], parent = [], equal = [], rec = [];
let cmp1, cmp2, head1, head2, nrec, numQuestion, totalSize, finishSize, finishFlag;
let undoStack = [];
const spotifyCache = new Map();
let localTracks = [];
let trackOutcomes = new Map();
let spotifyLoggedIn = false;
let shortlistLetter = '';
let outcomeFilter = 'all';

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
  closeRankerPlayers();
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
  $('leftCard').classList.remove('with-art'); $('rightCard').classList.remove('with-art');
  $('leftCard').style.backgroundImage = ''; $('rightCard').style.backgroundImage = '';
  loadRankerArtwork(left, $('leftCard'));
  loadRankerArtwork(right, $('rightCard'));
  numQuestion++;
  enrichSpotifyCard(left, $('leftCard'), $('leftSpotify'));
  enrichSpotifyCard(right, $('rightCard'), $('rightSpotify'));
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

function getSpotifyEmbedUrl(record) {
  if (!record.spotifyId) return '';
  return `https://open.spotify.com/embed/track/${encodeURIComponent(record.spotifyId)}?utm_source=generator&theme=0`;
}

function getTrackUrl(record) {
  if (record.spotifyId) return `https://open.spotify.com/track/${record.spotifyId}`;
  return getYouTubeUrl(record);
}

function configureRankerMedia(record, card, button) {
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
    button.setAttribute('aria-controls', `${button.id === 'leftSpotify' ? 'left' : 'right'}MediaPlayer`);
    button.setAttribute('aria-expanded', 'false');
  } else {
    button.removeAttribute('aria-controls');
    button.removeAttribute('aria-expanded');
  }
  card.setAttribute('aria-label', `Choose ${record.title} by ${record.artist}`);
}

async function enrichSpotifyCard(record, card, button) {
  configureRankerMedia(record, card, button);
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
  configureRankerMedia(record, card, button);
  const image = match.album?.images?.[0]?.url;
  if (image && card.dataset.artKey === `${record.id || ''}|${record.title}|${record.artist}` && !getThumbnailUrl(record)) {
    card.classList.add('with-art');
    card.style.backgroundImage = `url("${image.replace(/["\\]/g, '\\$&')}")`;
  }
}

function closeRankerPlayers() {
  for (const side of ['left', 'right']) {
    const player = $(`${side}MediaPlayer`);
    const button = $(`${side}Spotify`);
    if (!player || !button) continue;
    player.hidden = true;
    player.replaceChildren();
    if (button.dataset.mode === 'spotify') button.setAttribute('aria-expanded', 'false');
    if (button.dataset.baseLabel) button.setAttribute('aria-label', button.dataset.baseLabel);
  }
}

function handleRankerMediaClick(event, button, record, player) {
  if (button.dataset.mode !== 'spotify') return;
  event.preventDefault();

  const opening = player.hidden;
  closeRankerPlayers();
  if (!opening) return;

  const iframe = document.createElement('iframe');
  iframe.className = 'preview-iframe spotify-preview';
  iframe.src = getSpotifyEmbedUrl(record);
  iframe.title = `Spotify player for ${record.title} by ${record.artist}`;
  iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
  iframe.loading = 'lazy';
  player.append(iframe);
  player.hidden = false;
  button.setAttribute('aria-expanded', 'true');
  button.setAttribute('aria-label', `Close Spotify player for ${record.title} by ${record.artist}`);
}

function showResult() {
  $('rankerEmptyState').hidden = true;
  $('rankingView').hidden = true;
  $('resultsView').hidden = false;
  let ranking = 1, sameRank = 1;
  const rows = [];

  for (let i = 0; i < namMember.length; i++) {
    const record = recordForIndex(lstMember[0][i]);
    rows.push({ rank: ranking, record });
    if (i < namMember.length - 1) {
      if (equal[lstMember[0][i]] === lstMember[0][i + 1]) sameRank++;
      else { ranking += sameRank; sameRank = 1; }
    }
  }

  $('resultsList').innerHTML = rows.map(row => {
    const record = row.record;
    const url = getTrackUrl(record);
    const sourceLabel = record.spotifyId ? 'Open on Spotify' : 'Find on YouTube';
    return `<article class="result-row"><div class="result-rank">${row.rank}</div><img class="result-art" alt="" src=""><div><div class="result-name">${escapeHtml(record.title)}</div><div class="result-artist">${escapeHtml(record.artist)}</div></div><a class="result-link" href="${url}" target="_blank" rel="noopener noreferrer" title="${sourceLabel}" aria-label="${sourceLabel} for ${escapeHtml(record.title)} by ${escapeHtml(record.artist)}">♪</a></article>`;
  }).join('');
  loadResultArtwork();
  $('resultsTitle').focus();
  persistPreferences();
}

async function loadResultArtwork() {
  if (!spotifyLoggedIn) return;
  const rows = [...document.querySelectorAll('.result-row')];
  for (let i = 0; i < rows.length; i++) {
    const record = recordForIndex(lstMember[0][i]);
    if (record.spotifyId) continue;
    const match = [...spotifyCache.values()].find(item => item.name === record.title);
    if (match?.album?.images?.[2]?.url) rows[i].querySelector('.result-art').src = match.album.images[2].url;
  }
}

function persistPreferences() {
  const state = {
    namMember,
    songRecords,
    outcomes: Object.fromEntries(trackOutcomes),
    ranking: JSON.stringify({ lstMember, cmp1, cmp2, head1, head2, numQuestion, finishSize, finishFlag, equal, nrec, rec }),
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
      numQuestion = s.numQuestion || 1; finishSize = s.finishSize || 0; finishFlag = s.finishFlag || 0;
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

function bindShortlistControls() {
  if (!$('shortlistSearch') || $('shortlistSearch').dataset.bound) return;
  $('shortlistSearch').dataset.bound = 'true';
  $('shortlistSearch').addEventListener('input', renderShortlist);
  $('clearSearch')?.addEventListener('click', () => {
    $('shortlistSearch').value = '';
    $('shortlistSearch').focus();
    renderShortlist();
  });
  $('australianOnly').addEventListener('change', renderShortlist);
  $('clearShortlist').addEventListener('click', () => {
    trackOutcomes.clear(); resetRankingWhenSelectionChanges(); renderShortlist(); persistPreferences();
  });
  $('selectFiltered').addEventListener('click', () => {
    filteredTracks().forEach(track => trackOutcomes.set(String(track.id), 'yes'));
    resetRankingWhenSelectionChanges();
    renderShortlist(); persistPreferences();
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

function filteredTracks() {
  const search = $('shortlistSearch').value.trim().toLowerCase();
  const australianOnly = $('australianOnly').checked;
  return localTracks.filter(track => {
    const outcome = trackOutcomes.get(String(track.id));
    const matchesSearch = !search || String(track.title).toLowerCase().includes(search) || String(track.artist).toLowerCase().includes(search);
    const matchesLetter = !shortlistLetter || artistLetter(track.artist) === shortlistLetter;
    const matchesOutcome = outcomeFilter === 'all' ||
      (outcomeFilter === 'unreviewed' ? !outcome : outcome === outcomeFilter);
    return matchesSearch && matchesLetter && matchesOutcome && (!australianOnly || track.australian);
  }).sort((a, b) =>
    String(a.artist).localeCompare(String(b.artist), undefined, { sensitivity: 'base', numeric: true }) ||
    String(a.title).localeCompare(String(b.title), undefined, { sensitivity: 'base', numeric: true })
  );
}

function renderShortlist() {
  const tracks = filteredTracks();
  $('filteredCount').textContent = `${tracks.length} track${tracks.length === 1 ? '' : 's'}`;
  updateOutcomeCounts();

  if (!tracks.length) {
    $('shortlistList').innerHTML = `<div class="shortlist-empty"><div class="shortlist-empty-icon">⌕</div><h3>No tracks found</h3><p>Try another song, artist, or letter.</p><button type="button" class="button ghost" id="resetShortlistFilters">Reset filters</button></div>`;
    $('resetShortlistFilters').addEventListener('click', resetShortlistFilters);
    return;
  }

  const grouped = new Map();
  tracks.forEach(track => {
    const artist = track.artist || 'Unknown artist';
    if (!grouped.has(artist)) grouped.set(artist, []);
    grouped.get(artist).push(track);
  });
  for (const artistTracks of grouped.values()) {
    artistTracks.sort((a, b) => String(a.title).localeCompare(String(b.title), undefined, { sensitivity: 'base', numeric: true }));
  }

  $('shortlistList').innerHTML = [...grouped.entries()].map(([artist, artistTracks]) => `
    <section class="artist-group">
      <header class="artist-group-header">
        <div><h3>${escapeHtml(artist)}</h3></div>
        <span>${artistTracks.length} track${artistTracks.length === 1 ? '' : 's'}</span>
      </header>
      <div class="artist-tracks">
        ${artistTracks.map(track => `
          <div class="track-entry">
            <div class="shortlist-track outcome-${trackOutcomes.get(String(track.id)) || 'unreviewed'}" data-track-id="${escapeHtml(track.id)}">
              <div class="track-select">
                <span class="track-check" aria-hidden="true">✓</span>
                ${getThumbnailUrl(track) ? `<img class="track-thumbnail" src="${escapeHtml(getThumbnailUrl(track))}" alt="" loading="lazy" onerror="this.style.display='none'">` : ''}
                <span class="shortlist-track-copy"><strong>${escapeHtml(track.title)}</strong></span>
              </div>
              ${track.australian ? '<span class="shortlist-badge">AUSTRALIAN</span>' : ''}
              <div class="outcome-picker" role="group" aria-label="Set outcome for ${escapeHtml(track.title)} by ${escapeHtml(track.artist)}">
                ${['yes', 'no', 'maybe'].map(outcome => `<button type="button" class="outcome-button outcome-${outcome} ${trackOutcomes.get(String(track.id)) === outcome ? 'active' : ''}" data-outcome="${outcome}" aria-pressed="${trackOutcomes.get(String(track.id)) === outcome}" title="Mark ${escapeHtml(track.title)} ${outcome}">${outcome[0].toUpperCase() + outcome.slice(1)}</button>`).join('')}
              </div>
              ${track.spotifyId
                ? `<button type="button" class="track-listen-button" data-track-id="${escapeHtml(track.id)}" aria-controls="spotify-player-${escapeHtml(track.id)}" aria-expanded="false" aria-label="Play ${escapeHtml(track.title)} by ${escapeHtml(track.artist)} on Spotify"><span aria-hidden="true">▶</span><span>Listen</span></button>`
                : `<a class="track-preview-button" href="${escapeHtml(getYouTubeUrl(track))}" target="_blank" rel="noopener noreferrer" title="Open on YouTube in a new tab" aria-label="Open ${escapeHtml(track.title)} on YouTube in a new tab"><span aria-hidden="true">▶</span><span>Open YouTube</span></a>`}
            </div>
            ${track.spotifyId ? `<div class="track-inline-player" id="spotify-player-${escapeHtml(track.id)}" data-player-for="${escapeHtml(track.id)}" hidden></div>` : ''}
          </div>`).join('')}
      </div>
    </section>`).join('');

  window.observeShortlistThumbnails?.();
}

function updateOutcomeCounts() {
  const counts = { all: localTracks.length, unreviewed: 0, yes: 0, no: 0, maybe: 0 };
  for (const track of localTracks) {
    const outcome = trackOutcomes.get(String(track.id));
    if (outcome) counts[outcome]++;
    else counts.unreviewed++;
  }
  for (const [outcome, count] of Object.entries(counts)) {
    const countElement = $(`outcomeCount-${outcome}`);
    if (countElement) countElement.textContent = count;
  }
  $('shortlistCount').textContent = counts.yes;
  $('startShortlist').textContent = `Rank ${counts.yes} Yes songs`;
  $('startShortlist').disabled = counts.yes < 2;
  updateRankerStartState();
}

function getSelectedTracks() {
  return localTracks.filter(track => trackOutcomes.get(String(track.id)) === 'yes');
}

function updateRankerStartState() {
  const count = getSelectedTracks().length;
  $('rankerEmptyMessage').textContent = count >= 2
    ? `${count} songs are ready. Starting will reset ranking progress.`
    : `${count} song${count === 1 ? '' : 's'} selected. Choose at least two songs on Main.`;
  $('rankerStartBtn').textContent = count >= 2 ? `Start battles with ${count} songs` : 'Choose songs on Main';
}

function resetActiveRanking() {
  namMember = [];
  songRecords = [];
  lstMember = []; parent = []; equal = []; rec = []; undoStack = [];
  cmp1 = cmp2 = head1 = head2 = nrec = undefined;
  totalSize = finishSize = 0; numQuestion = 1; finishFlag = 0;
  $('rankerEmptyState').hidden = false;
  $('rankingView').hidden = true;
  $('resultsView').hidden = true;
  $('undoBtn').disabled = true;
  closeRankerPlayers();
  persistPreferences();
}

function resetRankingWhenSelectionChanges() {
  if (!songRecords.length) return;
  const currentIds = songRecords.map(track => String(track.id));
  const selectedIds = getSelectedTracks().map(track => String(track.id));
  if (currentIds.length !== selectedIds.length || currentIds.some((id, index) => id !== selectedIds[index])) {
    resetActiveRanking();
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
  $('backToMainBtn').hidden = tab === 'main';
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
    const data = await response.json(); spotifyLoggedIn = data.loggedIn;
    $('spotifyLoginBtn').textContent = spotifyLoggedIn ? 'Spotify account' : 'Log in with Spotify';
    $('spotifyStatus').textContent = spotifyLoggedIn ? 'You are logged in to Spotify.' : 'You are not logged in.';
  } catch { spotifyLoggedIn = false; }
}

function resetShortlistFilters() {
  $('shortlistSearch').value = '';
  $('australianOnly').checked = false;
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
$('backToMainBtn').addEventListener('click', () => { switchTab('main'); $('mainTab').focus(); });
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
$('leftCard').addEventListener('click', event => { if (!event.target.closest('.cover') && finishFlag === 0) sortList(-1); });
$('rightCard').addEventListener('click', event => { if (!event.target.closest('.cover') && finishFlag === 0) sortList(1); });
$('likeBothBtn').addEventListener('click', () => { if (finishFlag === 0) sortList(0); });
$('noOpinionBtn').addEventListener('click', () => { if (finishFlag === 0) sortList(0); });
$('leftSpotify').addEventListener('click', event => handleRankerMediaClick(event, event.currentTarget, recordForIndex(lstMember[cmp1][head1]), $('leftMediaPlayer')));
$('rightSpotify').addEventListener('click', event => handleRankerMediaClick(event, event.currentTarget, recordForIndex(lstMember[cmp2][head2]), $('rightMediaPlayer')));

window.addEventListener('keydown', event => {
  if ($('rankerView').hidden || event.target?.closest?.('input,textarea,select,button,a,[contenteditable="true"]')) return;
  if (event.key === 'ArrowLeft' && finishFlag === 0) sortList(-1);
  if (event.key === 'ArrowRight' && finishFlag === 0) sortList(1);
  if (event.key.toLowerCase() === 'b' && finishFlag === 0) sortList(0);
  if (event.key.toLowerCase() === 'u') undo();
  if (event.key === '/' && $('shortlistSearch')) { event.preventDefault(); $('shortlistSearch').focus(); }
});

$('spotifyLoginBtn').addEventListener('click', () => {
  if (spotifyLoggedIn) $('spotifyDialog').showModal();
  else location.href = '/api/spotify/login';
});
$('connectSpotify').addEventListener('click', () => { location.href = '/api/spotify/login'; });
$('disconnectSpotify').addEventListener('click', async () => {
  await fetch('/api/spotify/logout', { method: 'POST' });
  spotifyLoggedIn = false;
  $('spotifyDialog').close();
  updateSpotifyStatus();
  toast('Logged out of Spotify');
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
    renderShortlist();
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
    const entry = listenButton.closest('.track-entry');
    const player = entry?.querySelector('.track-inline-player');
    if (!record?.spotifyId || !player) return;

    const opening = player.hidden;
    document.querySelectorAll('.track-inline-player:not([hidden])').forEach(openPlayer => {
      openPlayer.hidden = true;
      openPlayer.replaceChildren();
      const openButton = openPlayer.closest('.track-entry')?.querySelector('.track-listen-button');
      openButton?.setAttribute('aria-expanded', 'false');
      if (openButton) {
        const closedRecord = localTracks.find(track => String(track.id) === openButton.dataset.trackId);
        openButton.querySelector('span:last-child').textContent = 'Listen';
        openButton.setAttribute('aria-label', `Play ${closedRecord?.title || 'track'}${closedRecord?.artist ? ` by ${closedRecord.artist}` : ''} on Spotify`);
      }
    });

    if (opening) {
      const iframe = document.createElement('iframe');
      iframe.className = 'preview-iframe spotify-preview';
      iframe.src = getSpotifyEmbedUrl(record);
      iframe.title = `Spotify player for ${record.title} by ${record.artist}`;
      iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
      iframe.loading = 'lazy';
      player.append(iframe);
      player.hidden = false;
      listenButton.setAttribute('aria-expanded', 'true');
      listenButton.querySelector('span:last-child').textContent = 'Close';
      listenButton.setAttribute('aria-label', `Close Spotify player for ${record.title} by ${record.artist}`);
    }
    return;
  }

}

if ('IntersectionObserver' in window) {
  const thumbnailObserver = new IntersectionObserver(entries => {
    entries.forEach(async entry => {
      if (!entry.isIntersecting) return;
      thumbnailObserver.unobserve(entry.target);
      const record = localTracks.find(track => track.id === entry.target.dataset.trackId);
      if (!record?.spotifyId || getThumbnailUrl(record)) return;

      try {
        const response = await fetch(`/api/spotify/thumbnail/${encodeURIComponent(record.spotifyId)}`);
        if (!response.ok) return;
        const data = await response.json();
        if (!data.thumbnailUrl) return;
        record.thumbnailUrl = data.thumbnailUrl;
        const select = entry.target.querySelector('.track-select');
        if (select && !select.querySelector('.track-thumbnail')) {
          const image = document.createElement('img');
          image.className = 'track-thumbnail';
          image.alt = '';
          image.loading = 'lazy';
          image.src = data.thumbnailUrl;
          select.insertBefore(image, select.querySelector('.shortlist-track-copy'));
        }
      } catch {}
    });
  }, { rootMargin: '200px' });

  window.observeShortlistThumbnails = () => {
    document.querySelectorAll('.shortlist-track[data-track-id]').forEach(row => thumbnailObserver.observe(row));
  };
}
