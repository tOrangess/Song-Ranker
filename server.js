require('dotenv').config();
const express = require('express');
const path = require('path');
const crypto = require('crypto');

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

app.get('/api/spotify/status', (req, res) => {
  res.json({ loggedIn: Boolean(parseCookies(req.headers.cookie)[spotifyCookieName]) });
});

app.get('/api/spotify/login', (req, res) => {
  const clientId = process.env.SPOTIFY_CLIENT_ID;
  const clientSecret = process.env.SPOTIFY_CLIENT_SECRET;
  if (!clientId || !clientSecret) return res.status(503).send('Spotify login is not configured on this server. Add SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET to .env.');

  const state = crypto.randomBytes(24).toString('hex');
  res.setHeader('Set-Cookie', `spotify_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600`);
  const redirectUri = getSpotifyRedirectUri(req);
  const params = new URLSearchParams({
    response_type: 'code', client_id: clientId, scope: 'user-read-private',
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

app.post('/api/spotify/logout', (req, res) => {
  res.setHeader('Set-Cookie', `${spotifyCookieName}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
  res.json({ loggedIn: false });
});

app.get('*splat', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(port, () => {
  console.log(`Song Ranker running at http://127.0.0.1:${port}`);
});
