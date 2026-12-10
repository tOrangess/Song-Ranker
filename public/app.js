const $ = (id) => document.getElementById(id);
let namMember = [];
let songRecords = [];
let lstMember = [], parent = [], equal = [], rec = [];
let cmp1, cmp2, head1, head2, nrec, numQuestion, totalSize, finishSize, finishFlag;
let undoStack = [];
const spotifyCache = new Map();
let abcTracks = [];
let shortlistIds = new Set();
let spotifyLoggedIn = false;
let shortlistLetter = '';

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
  const leftIndex = lstMember[cmp1][head1];
  const rightIndex = lstMember[cmp2][head2];
  const left = recordForIndex(leftIndex);
  const right = recordForIndex(rightIndex);
  const percent = totalSize ? Math.floor(finishSize * 100 / totalSize) : 0;
  $('battleLabel').textContent = `Battle ${numQuestion}`;
  $('progressLabel').textContent = `${percent}% sorted`;
  $('progressBar').style.width = `${percent}%`;
  $('leftName').textContent = left.display || `${left.title} — ${left.artist}`;
  $('rightName').textContent = right.display || `${right.title} — ${right.artist}`;
  $('leftCard').classList.remove('with-art'); $('rightCard').classList.remove('with-art');
  $('leftCard').style.backgroundImage = ''; $('rightCard').style.backgroundImage = '';
  numQuestion++;
  enrichSpotifyCard(left, $('leftCard'), $('leftSpotify'));
  enrichSpotifyCard(right, $('rightCard'), $('rightSpotify'));
}

async function enrichSpotifyCard(record, card, button) {
  button.dataset.url = record.spotifyId ? `https://open.spotify.com/track/${record.spotifyId}` : `https://open.spotify.com/search/${encodeURIComponent(record.title + ' ' + record.artist)}`;
  if (!spotifyLoggedIn || !record.title) return;
  const key = `${record.title}|${record.artist}`;
  let match = spotifyCache.get(key);
  if (!match) {
    try {
      const response = await fetch(`/api/spotify/search?q=${encodeURIComponent(`track:"${record.title}" artist:"${record.artist}"`)}`);
      if (!response.ok) return;
      const data = await response.json();
      match = data.tracks.items.find(item => item.artists.some(a => record.artist && a.name.toLowerCase().includes(record.artist.toLowerCase().split('&')[0].trim()))) || data.tracks.items[0];
      if (match) spotifyCache.set(key, match);
    } catch { return; }
  }
  if (!match) return;
  button.dataset.url = match.external_urls.spotify;
  const image = match.album?.images?.[0]?.url;
  if (image) { card.classList.add('with-art'); card.style.backgroundImage = `url('${image}')`; }
}

function showResult() {
  $('rankingView').hidden = true;
  $('resultsView').hidden = true;
  switchTab('ranker');
  $('rankingView').hidden = false;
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
  $('resultsView').hidden = false;
  $('rankingView').hidden = true;
  $('resultsList').innerHTML = rows.map(row => {
    const record = row.record;
    const url = record.spotifyId ? `https://open.spotify.com/track/${record.spotifyId}` : `https://open.spotify.com/search/${encodeURIComponent(record.title + ' ' + record.artist)}`;
    return `<article class="result-row"><div class="result-rank">${row.rank}</div><img class="result-art" alt="" src=""><div><div class="result-name">${escapeHtml(record.title)}</div><div class="result-artist">${escapeHtml(record.artist)}</div></div><a class="result-link" href="${url}" target="_blank" rel="noopener">♪</a></article>`;
  }).join('');
  loadResultArtwork();
  persistPreferences();
}

async function loadResultArtwork() {
  if (!spotifyLoggedIn) return;
  const rows = [...document.querySelectorAll('.result-row')];
  for (let i = 0; i < rows.length; i++) {
    const recordIndex = lstMember[0][i];
    const record = recordForIndex(recordIndex);
    const match = [...spotifyCache.values()].find(item => item.name === record.title);
    if (match?.album?.images?.[2]?.url) rows[i].querySelector('.result-art').src = match.album.images[2].url;
  }
}

function persistPreferences() {
  const state = {
    namMember, songRecords, shortlistIds: [...shortlistIds],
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
    if (Array.isArray(saved.shortlistIds)) shortlistIds = new Set(saved.shortlistIds);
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

async function loadAbcSongs() {
  const button = $('abcLoadBtn');
  button.disabled = true;
  button.textContent = 'Loading catalogue…';

  if (!$('shortlistTemplate') || $('shortlistList')) {
    if ($('shortlistList')) {
      $('shortlistStatus').textContent = 'Refreshing catalogue…';
    }
  } else {
    $('mainView').prepend(document.importNode($('shortlistTemplate').content, true));
  }
  $('sourcePanel').hidden = true;
  $('shortlistStatus').textContent = 'Loading every artist page…';

  try {
    const response = await fetch('/api/abc/tracks');
    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) throw new Error('ABC catalogue returned an invalid response');
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Unable to load ABC list');

    abcTracks = data.tracks.sort((a, b) =>
      a.artist.localeCompare(b.artist, undefined, { sensitivity: 'base' }) ||
      a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
    );
    shortlistLetter = '';

    const failures = (data.pages || []).filter(page => page.error);
    $('shortlistStatus').textContent = failures.length
      ? `${abcTracks.length} tracks loaded · ${failures.length} artist page(s) unavailable`
      : `${abcTracks.length} tracks organised by artist`;
  } catch (error) {
    $('shortlistStatus').textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Reload catalogue';
    bindShortlistControls();
    populateArtistFilter();
    renderShortlist();
  }
}

function bindShortlistControls() {
  if ($('shortlistSearch').dataset.bound) return;
  $('shortlistSearch').dataset.bound = 'true';
  $('shortlistSearch').addEventListener('input', renderShortlist);
  $('clearSearch').addEventListener('click', () => {
    $('shortlistSearch').value = '';
    $('shortlistSearch').focus();
    renderShortlist();
  });
  $('australianOnly').addEventListener('change', renderShortlist);
  $('clearShortlist').addEventListener('click', () => {
    shortlistIds.clear(); renderShortlist(); persistPreferences();
  });
  $('selectFiltered').addEventListener('click', () => {
    filteredTracks().forEach(track => shortlistIds.add(track.id));
    renderShortlist(); persistPreferences();
  });
  $('startShortlist').addEventListener('click', startShortlistRanking);
}

function populateArtistFilter() {
  const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', '#'];
  const available = new Set(abcTracks.map(track => artistLetter(track.artist)));
  $('artistFilter').innerHTML = `<button class="artist-chip active" type="button" data-letter="">All</button>` +
    letters.map(letter => available.has(letter)
      ? `<button class="artist-chip" type="button" data-letter="${letter}">${letter}</button>`
      : `<button class="artist-chip unavailable" type="button" disabled>${letter}</button>`
    ).join('');

  $('artistFilter').querySelectorAll('[data-letter]').forEach(button => {
    button.addEventListener('click', () => {
      shortlistLetter = button.dataset.letter;
      $('artistFilter').querySelectorAll('.artist-chip').forEach(chip => chip.classList.remove('active'));
      button.classList.add('active');
      renderShortlist();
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
  return abcTracks.filter(track => {
    const matchesSearch = !search || track.title.toLowerCase().includes(search) || track.artist.toLowerCase().includes(search);
    const matchesLetter = !shortlistLetter || artistLetter(track.artist) === shortlistLetter;
    return matchesSearch && matchesLetter && (!australianOnly || track.australian);
  });
}

function renderShortlist() {
  const tracks = filteredTracks();
  $('filteredCount').textContent = `${tracks.length} track${tracks.length === 1 ? '' : 's'}`;
  $('shortlistCount').textContent = shortlistIds.size;
  $('startShortlist').disabled = shortlistIds.size < 2;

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

  $('shortlistList').innerHTML = [...grouped.entries()].map(([artist, artistTracks]) => `
    <section class="artist-group">
      <header class="artist-group-header">
        <div><span class="artist-avatar">${escapeHtml(artist.charAt(0).toUpperCase())}</span><h3>${escapeHtml(artist)}</h3></div>
        <span>${artistTracks.length} track${artistTracks.length === 1 ? '' : 's'}</span>
      </header>
      <div class="artist-tracks">
        ${artistTracks.map(track => `
          <label class="shortlist-track ${shortlistIds.has(track.id) ? 'selected' : ''}">
            <input type="checkbox" data-track-id="${escapeHtml(track.id)}" ${shortlistIds.has(track.id) ? 'checked' : ''}>
            <span class="track-check" aria-hidden="true">✓</span>
            <span class="shortlist-track-copy"><strong>${escapeHtml(track.title)}</strong></span>
            ${track.australian ? '<span class="shortlist-badge">AUSTRALIAN</span>' : '<span></span>'}
          </label>`).join('')}
      </div>
    </section>`).join('');

  $('shortlistList').querySelectorAll('input[type="checkbox"]').forEach(input => {
    input.addEventListener('change', () => {
      if (input.checked) shortlistIds.add(input.dataset.trackId);
      else shortlistIds.delete(input.dataset.trackId);
      renderShortlistSummary();
      input.closest('.shortlist-track').classList.toggle('selected', input.checked);
      persistPreferences();
    });
  });
}

function renderShortlistSummary() {
  $('shortlistCount').textContent = shortlistIds.size;
  $('startShortlist').disabled = shortlistIds.size < 2;
}

function startShortlistRanking() {
  if (shortlistIds.size < 2) return toast('Select at least two songs');
  const selected = abcTracks.filter(track => shortlistIds.has(track.id));
  songRecords = selected.map(track => ({ ...track, display: `${track.title} — ${track.artist}` }));
  namMember = songRecords.map(track => track.display);
  $('sourceTitle').textContent = 'Custom Hottest 100 shortlist';
  $('sourceMeta').textContent = `${namMember.length} songs · ready to rank`;
  initList(); persistPreferences(); switchTab('ranker'); toast(`${namMember.length} songs loaded`);
}

function switchTab(tab) {
  $('mainView').hidden = tab !== 'main';
  $('rankerView').hidden = tab !== 'ranker';
  $('mainTab').classList.toggle('active', tab === 'main');
  $('rankerTab').classList.toggle('active', tab === 'ranker');
  localStorage.setItem('song_ranker_active_tab', tab);
}

function exportCsv() {
  let rank = 1, same = 1; const rows = [['Rank','Song','Artist','Spotify URL']];
  for (let i = 0; i < namMember.length; i++) {
    const record = recordForIndex(lstMember[0][i]);
    const url = record.spotifyId ? `https://open.spotify.com/track/${record.spotifyId}` : `https://open.spotify.com/search/${encodeURIComponent(record.title + ' ' + record.artist)}`;
    rows.push([rank, record.title, record.artist, url]);
    if (i < namMember.length - 1) {
      if (equal[lstMember[0][i]] === lstMember[0][i + 1]) same++; else { rank += same; same = 1; }
    }
  }
  const csv = rows.map(row => row.map(value => `"${String(value).replace(/"/g,'""')}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = 'Song Ranker - final ranking.csv'; a.click();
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

$('abcLoadBtn').addEventListener('click', loadAbcSongs);
$('mainTab').addEventListener('click', () => switchTab('main'));
$('rankerTab').addEventListener('click', () => switchTab('ranker'));
$('undoBtn').addEventListener('click', undo);
$('exportBtn').addEventListener('click', exportCsv);
$('restartBtn').addEventListener('click', () => initList());
$('leftCard').addEventListener('click', event => { if (!event.target.closest('.cover') && finishFlag === 0) sortList(-1); });
$('rightCard').addEventListener('click', event => { if (!event.target.closest('.cover') && finishFlag === 0) sortList(1); });
$('likeBothBtn').addEventListener('click', () => { if (finishFlag === 0) sortList(0); });
$('noOpinionBtn').addEventListener('click', () => { if (finishFlag === 0) sortList(0); });
$('leftSpotify').addEventListener('click', event => event.currentTarget.dataset.url && window.open(event.currentTarget.dataset.url, '_blank', 'noopener'));
$('rightSpotify').addEventListener('click', event => event.currentTarget.dataset.url && window.open(event.currentTarget.dataset.url, '_blank', 'noopener'));
$('leftCard').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') sortList(-1); });
$('rightCard').addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') sortList(1); });
window.addEventListener('keydown', event => {
  if (event.target.matches('input,select')) return;
  if (event.key === 'ArrowLeft' && finishFlag === 0) sortList(-1);
  if (event.key === 'ArrowRight' && finishFlag === 0) sortList(1);
  if (event.key.toLowerCase() === 'b' && finishFlag === 0) sortList(0);
  if (event.key.toLowerCase() === 'u') undo();
  if (event.key === '/' && !event.target.matches('input,textarea,select') && $('shortlistSearch')) {
    event.preventDefault();
    $('shortlistSearch').focus();
  }
});

$('spotifyLoginBtn').addEventListener('click', () => {
  if (spotifyLoggedIn) $('spotifyDialog').showModal(); else location.href = '/api/spotify/login';
});
$('connectSpotify').addEventListener('click', () => { location.href = '/api/spotify/login'; });
$('disconnectSpotify').addEventListener('click', async () => {
  await fetch('/api/spotify/logout', { method: 'POST' }); spotifyLoggedIn = false;
  $('spotifyDialog').close(); updateSpotifyStatus(); toast('Logged out of Spotify');
});

updateSpotifyStatus().finally(() => {
  switchTab(localStorage.getItem('song_ranker_active_tab') || 'main');
  restorePreferences();
});

function resetShortlistFilters() {
  $('shortlistSearch').value = '';
  $('australianOnly').checked = false;
  shortlistLetter = '';
  $('artistFilter').querySelectorAll('.artist-chip').forEach(chip => chip.classList.toggle('active', chip.dataset.letter === ''));
  renderShortlist();
  $('shortlistSearch').focus();
}

function getYouTubeUrl(record) {
  const query = `${record.title || ''} ${record.artist || ''}`.trim();
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`;
}

function getTrackUrl(record) {
  if (record.spotifyId) return `https://open.spotify.com/track/${record.spotifyId}`;
  return getYouTubeUrl(record);
}
