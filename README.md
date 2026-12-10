# Triple J Song Ranker

Modern merge-sort song ranking app with:

- Locally stored Hottest 100 track catalogue
- Direct Spotify track links with YouTube search fallback
- Spotify account login for search and artwork
- Undo and keyboard controls
- Automatic browser saving and CSV export
- Mobile-friendly modern interface

## Run

```powershell
npm install
npm start
```

Open `http://127.0.0.1:3000`.

## Spotify setup

1. Create a free app at https://developer.spotify.com/dashboard
2. Add `http://127.0.0.1:3000/api/spotify/callback` as a Redirect URI in the Spotify app dashboard

The app owner configures the server once with Spotify developer credentials. Users only log in with their Spotify account and do not enter a Client ID.

```powershell
Copy-Item .env.example .env
```

Open `.env` and add the credentials from the Spotify Developer Dashboard:

```text
SPOTIFY_CLIENT_ID=your-spotify-client-id
SPOTIFY_CLIENT_SECRET=your-spotify-client-secret
SPOTIFY_REDIRECT_URI=http://127.0.0.1:3000/api/spotify/callback
PORT=3000
```

Then start the server:

```powershell
npm start
```

The `.env` file is excluded by `.gitignore`. Never commit or share `SPOTIFY_CLIENT_SECRET`; Base64, minification, and source obfuscation do not protect browser-visible or repository-committed secrets.

Spotify track search requires a logged-in user. Tracks without a Spotify match use YouTube search links when unconnected.

## Controls

- Left arrow or left card: choose left
- Right arrow or right card: choose right
- `B`: mark both / tie
- `U`: undo

## Create a local shortlist

Open **Browse & create shortlist** to load the active category from `public/data/categories.json`. The Triple J Hottest 100 2026 catalogue is stored at `public/data/triple-j-hottest-100-2026.json`.

Search by song or artist, filter by starting letter or Australian artists, then mark each song **Yes**, **No**, or **Maybe**. Outcome filters show All, Unreviewed, Yes, No, or Maybe. Only Yes songs are sent to the Ranker. Add future categories by registering another file in `categories.json` and adding that JSON catalogue under `public/data/`.

Tracks include locally saved Spotify IDs where available. Logged-in Spotify search fills missing matches; tracks without a Spotify match link to a YouTube search for the song and artist.

Each track in the local catalogue may include `spotifyId`, `youtubeId`, and `thumbnailUrl`. Tracks with `spotifyId` show an inline Spotify player in the shortlist. Tracks without `spotifyId` never get a Spotify embed; their YouTube button opens the saved video in a new tab when `youtubeId` is filled in, otherwise it opens YouTube search results in a new tab.

For entries with no `spotifyId`, set `youtubeId` to either the 11-character video ID or a YouTube share/watch URL. The app extracts the video ID from links such as `https://youtu.be/AbCd1234xyz?si=...` and `https://www.youtube.com/watch?v=AbCd1234xyz` before embedding it.

## Saving

Shortlists, ranking progress, active tab, and preferences are saved automatically in browser local storage. No JSON upload, JSON progress load, or JSON progress download is required.
