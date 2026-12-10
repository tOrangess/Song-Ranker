# Triple J Song Ranker

Modern merge-sort song ranking app with:

- Live import of the ABC Hottest 100 track list
- Direct ABC-provided Spotify track IDs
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

Spotify track search requires a logged-in user. Spotify open-search links still work when unconnected.

## Controls

- Left arrow or left card: choose left
- Right arrow or right card: choose right
- `B`: mark both / tie
- `U`: undo

## Create an ABC shortlist

Open **Browse & create shortlist** to load tracks from all ABC artist browse pages (`a` through `z`, plus `#`). Search by song or artist, filter by starting letter or Australian artists, and select tracks for ranking.

The shortlist builder uses the ABC artist pages and de-duplicates tracks by ABC track ID. Spotify IDs from ABC are used directly; unconnected users still receive Spotify search/open links.

## Saving

Shortlists, ranking progress, active tab, and preferences are saved automatically in browser local storage. No JSON upload, JSON progress load, or JSON progress download is required.
