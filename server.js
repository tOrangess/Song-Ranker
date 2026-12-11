require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');

const app = express();
const port = process.env.PORT || 3000;

const spotifyCookieName = 'spotify_session';

function getSpotifyRedirectUri(req) {
  return process.env.SPOTIFY_REDIRECT_URI || `${req.protocol}://${req.get('host')}/api/spotify/callback`;
}

function parseCookies(header) {
  return Object.fromEntries((header || '').split(';').map(part => {
    const index = part.indexOf('=');
    return index < 0 ? ['',''] : [part.slice(0,index).trim(), decodeURIComponent(part.slice(index+1).trim())];
  }).filter(([key]) => key));
}

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.static(__dirname, { index: false, dotfiles: 'ignore' }));

// API routes are registered before the SPA fallback below.

app.get('/api/spotify/status', async (req, res) => {
  const session = await getSpotifySession(req, res);
  if (!session) return res.json({ loggedIn: false, profile: null });

  try {
    const response = await fetch('https://api.spotify.com/v1/me', {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    if (response.status === 401) {
      res.setHeader('Set-Cookie', `${spotifyCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
      return res.json({ loggedIn: false, profile: null });
    }
    if (!response.ok) return res.json({ loggedIn: true, profile: null });

    const profile = await response.json();
    res.json({
      loggedIn: true,
      profile: {
        displayName: profile.display_name || profile.id || 'Spotify account',
        avatarUrl: profile.images?.find(image => image.url)?.url || null
      }
    });
  } catch {
    res.json({ loggedIn: true, profile: null });
  }
});

app.get('/api/spotify/login', (req, res) => {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return res.status(503).send('Spotify login is not configured on this server. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to .env.');

  const state = crypto.randomBytes(24).toString('hex');
  res.setHeader('Set-Cookie', `spotify_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`);
  const redirectUri = getSpotifyRedirectUri(req);
  const params = new URLSearchParams({
    response_type: 'code', client_id: clientId, scope: 'user-read-private user-top-read playlist-modify-public playlist-modify-private',
    redirect_uri: redirectUri, state
  });
  res.redirect(`https://accounts.spotify.com/authorize?${params}`);
});

app.get('/api/spotify/callback', async (req, res) => {
  try {
    const cookies = parseCookies(req.headers.cookie);
    if (!req.query.code || !req.query.state || req.query.state !== cookies.spotify_oauth_state) {
      return res.status(400).send('Invalid Spotify login callback');
    }

    const redirectUri = getSpotifyRedirectUri(req);
    const body = new URLSearchParams({ grant_type: 'authorization_code', code: req.query.code, redirect_uri: redirectUri });
    const basic = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
    const response = await fetch('https://accounts.spotify.com/api/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
      body
    });
    const token = await response.json();
    if (!response.ok) throw new Error(token.error_description || 'Spotify authorization failed');

    const session = Buffer.from(JSON.stringify({ accessToken: token.access_token, refreshToken: token.refresh_token, expiresAt: Date.now() + (token.expires_in * 1000) })).toString('base64url');
    res.setHeader('Set-Cookie', [
      `spotify_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
      `${spotifyCookieName}=${encodeURIComponent(session)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(3600, token.expires_in)}`
    ]);
    res.redirect('/?spotify=connected');
  } catch (error) {
    res.status(502).send(error.message);
  }
});

async function getSpotifySession(req, res) {
  const encoded = parseCookies(req.headers.cookie)[spotifyCookieName];
  if (!encoded) return null;
  try {
    let session = JSON.parse(Buffer.from(decodeURIComponent(encoded), 'base64url').toString('utf8'));
    if (session.expiresAt <= Date.now() && session.refreshToken) {
      const basic = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString('base64');
      const response = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: `Basic ${basic}` },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: session.refreshToken })
      });
      const token = await response.json();
      if (response.ok) {
        session.accessToken = token.access_token;
        session.expiresAt = Date.now() + (token.expires_in * 1000);
        if (token.refresh_token) session.refreshToken = token.refresh_token;
        const refreshed = Buffer.from(JSON.stringify(session)).toString('base64url');
        res.setHeader('Set-Cookie', `${spotifyCookieName}=${encodeURIComponent(refreshed)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.max(3600, token.expires_in)}`);
      }
    }
    return session;
  } catch { return null; }
}

app.get('/api/spotify/search', async (req, res) => {
  const session = await getSpotifySession(req, res);
  if (!session) return res.status(401).json({ error: 'Spotify login required' });

  const query = String(req.query.q || '').trim();
  if (!query) return res.status(400).json({ error: 'Search query required' });

  const params = new URLSearchParams({ q: query, type: 'track', limit: '5', market: 'AU' });
  const response = await fetch(`https://api.spotify.com/v1/search?${params}`, {
    headers: { Authorization: `Bearer ${session.accessToken}` }
  });
  const data = await response.json();
  if (!response.ok) return res.status(response.status).json(data);
  res.json(data);
});

app.get('/api/spotify/top-tracks', async (req, res) => {
  const session = await getSpotifySession(req, res);
  if (!session) return res.status(401).json({ error: 'Spotify login required' });

  try {
    const params = new URLSearchParams({ time_range: 'long_term', limit: '50' });
    const response = await fetch(`https://api.spotify.com/v1/me/top/tracks?${params}`, {
      headers: { Authorization: `Bearer ${session.accessToken}` }
    });
    if (!response.ok) {
      const error = response.status === 403
        ? 'Spotify needs permission to read your top tracks. Log out and back in to grant access.'
        : 'Spotify could not load your top tracks.';
      return res.status(response.status).json({ error });
    }

    const data = await response.json();
    res.set('Cache-Control', 'private, no-store');
    res.json({ trackIds: (data.items || []).map(track => track.id).filter(Boolean) });
  } catch {
    res.status(502).json({ error: 'Unable to load top tracks from Spotify.' });
  }
});

app.post('/api/spotify/playlists', async (req, res) => {
  const session = await getSpotifySession(req, res);
  if (!session) return res.status(401).json({ error: 'Log in to Spotify to create a playlist.' });

  const name = String(req.body?.name || '').trim();
  const description = String(req.body?.description || '').trim();
  const isPublic = req.body?.isPublic === true;
  const trackIds = Array.isArray(req.body?.trackIds)
    ? req.body.trackIds.filter(id => typeof id === 'string' && /^[A-Za-z0-9]{22}$/.test(id))
    : [];

  if (!name || name.length > 100) return res.status(400).json({ error: 'Playlist name must be between 1 and 100 characters.' });
  if (description.length > 300) return res.status(400).json({ error: 'Playlist details cannot exceed 300 characters.' });
  if (!trackIds.length) return res.status(400).json({ error: 'No ranked songs have Spotify matches.' });
  if (trackIds.length > 1000) return res.status(400).json({ error: 'A playlist can include at most 1,000 ranked songs.' });

  const headers = { Authorization: `Bearer ${session.accessToken}`, 'Content-Type': 'application/json' };
  try {
    const createResponse = await fetch('https://api.spotify.com/v1/me/playlists', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name, description, public: isPublic, collaborative: false })
    });
    const playlist = await createResponse.json().catch(() => ({}));
    if (!createResponse.ok) {
      const needsConsent = createResponse.status === 403;
      return res.status(createResponse.status).json({
        error: needsConsent
          ? 'Spotify needs playlist permissions. Log out and back in, then approve playlist access.'
          : playlist.error?.message || 'Spotify could not create the playlist.',
        needsConsent
      });
    }

    let addedTrackCount = 0;
    for (let offset = 0; offset < trackIds.length; offset += 100) {
      const uris = trackIds.slice(offset, offset + 100).map(id => `spotify:track:${id}`);
      const addResponse = await fetch(`https://api.spotify.com/v1/playlists/${encodeURIComponent(playlist.id)}/items`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ uris })
      });
      if (!addResponse.ok) {
        const error = await addResponse.json().catch(() => ({}));
        const needsConsent = addResponse.status === 403;
        return res.status(502).json({
          error: needsConsent
            ? 'The playlist was created, but Spotify needs playlist permissions to add songs. Log out and back in, then approve playlist access.'
            : error.error?.message || 'Playlist was created, but Spotify could not add all ranked songs.',
          needsConsent,
          playlistUrl: playlist.external_urls?.spotify || null,
          addedTrackCount
        });
      }
      addedTrackCount += uris.length;
    }

    res.status(201).json({
      playlistUrl: playlist.external_urls?.spotify || null,
      addedTrackCount
    });
  } catch {
    res.status(502).json({ error: 'Could not connect to Spotify to create the playlist.' });
  }
});

app.post('/api/spotify/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${spotifyCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ loggedIn: false });
});

// Sort the active local catalogue by numeric ID on server start.
const tracksPath = path.join(__dirname, 'public', 'data', 'triple-j-hottest-100-2026.json');
try {
  const tracks = JSON.parse(fs.readFileSync(tracksPath, 'utf8'));
  tracks.sort((a, b) => {
    const idA = Number.parseInt(a.id, 10);
    const idB = Number.parseInt(b.id, 10);
    if (Number.isFinite(idA) && Number.isFinite(idB)) return idA - idB;
    return String(a.id).localeCompare(String(b.id), undefined, { numeric: true, sensitivity: 'base' });
  });
  fs.writeFileSync(tracksPath, `${JSON.stringify(tracks, null, 2)}\n`, 'utf8');
  console.log(`Sorted ${tracks.length} tracks in triple-j-hottest-100-2026.json by ID`);
} catch (error) {
  console.error('Unable to sort triple-j-hottest-100-2026.json:', error.message);
}

const spotifyThumbnailCache = new Map();

app.get('/api/spotify/thumbnail/:trackId', async (req, res) => {
  const trackId = String(req.params.trackId || '').replace(/[^A-Za-z0-9]/g, '');
  if (!trackId) return res.status(400).json({ error: 'Spotify track ID required' });
  if (spotifyThumbnailCache.has(trackId)) return res.json(spotifyThumbnailCache.get(trackId));

  try {
    const oembedUrl = `https://open.spotify.com/oembed?url=${encodeURIComponent(`https://open.spotify.com/track/${trackId}`)}`;
    const response = await fetch(oembedUrl);
    if (!response.ok) return res.status(404).json({ error: 'Spotify thumbnail unavailable' });
    const data = await response.json();
    const result = { thumbnailUrl: data.thumbnail_url || '' };
    spotifyThumbnailCache.set(trackId, result);
    res.set('Cache-Control', 'public, max-age=86400');
    res.json(result);
  } catch (error) {
    res.status(502).json({ error: 'Unable to fetch Spotify thumbnail', detail: error.message });
  }
});

app.get(/^\/(?!api(?:\/|$)).*$/, (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`Song Ranker running at http://127.0.0.1:${port}`);
});
