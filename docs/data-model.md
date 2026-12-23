# Data model

The app uses SQLite through Node's built-in `node:sqlite` module. The database is
created at `data/saundmap.sqlite` on first launch; that file and its WAL files
are ignored by Git. A new database starts with no songs; users add songs through
the authenticated upload form. New accounts, song metadata, MP3 bytes, and
optional cover-image bytes are stored in SQLite. Multer keeps incoming uploads
in memory; the server does not save uploaded media to the filesystem.

## Tables

### users
- `id` — integer primary key
- `username` — artist name chosen at registration and shown as the uploader's artist credit
- `username_key` — lowercase username, unique for case-insensitive sign-in
- `password_hash` — salted scrypt hash; plaintext passwords are never stored
- `created_at` — ISO 8601 timestamp
- `profile_picture_data`, `profile_picture_mime_type`, `profile_picture_size` — optional JPEG, PNG, or WebP profile picture stored as a BLOB
- `profile_picture_updated_at` — timestamp used to refresh cached picture URLs
- `favorites_public` — whether the user's favorites appear on their public profile; private by default

### sessions
- `token_hash` — SHA-256 hash of a random session token, primary key
- `user_id` — foreign key to `users.id`, deleted when the account is deleted
- `expires_at` — ISO 8601 expiration timestamp (30 days after sign-in)
- `created_at` — ISO 8601 timestamp

The raw session token is held only in an HttpOnly, SameSite=Lax cookie. The
cookie is Secure in production (HTTPS).

### songs
- `id` — integer primary key
- `user_id` — nullable foreign key to `users.id`; null when a song's account is deleted
- `title`, `artist`, `city` — required text
- `genre` — legacy text retained for upgrades from older databases
- `description` — optional text, stored as an empty string when omitted
- `lat`, `lon` — required coordinates
- `audio_data` — MP3 bytes stored as a BLOB
- `audio_mime_type`, `audio_size` — audio response metadata
- `cover_data` — nullable JPEG, PNG, or WebP bytes stored as a BLOB
- `cover_mime_type`, `cover_size` — nullable cover response metadata
- `created_at` — ISO 8601 timestamp

For new uploads, the server derives `songs.artist` from the signed-in user's
artist name instead of accepting an editable artist value. Deleting a user
leaves public songs intact and clears their `user_id`.
The migration replaces legacy `file` paths with SQLite BLOBs, preserving song
metadata and associating the legacy demo MP3 with each migrated song. Existing
`genre` values are migrated to normalized genre associations. The former
anonymous demo tracks are removed from existing databases during startup.

### genres
- `id` — integer primary key
- `name` — normalized lowercase hashtag without the `#` prefix
- `name_key` — unique normalized search key

### song_genres
- `song_id`, `genre_id` — composite primary key and foreign keys
- `position` — preserves the order of a song's hashtags

Uploaded hashtags are normalized case-insensitively and limited to 10 tags of
up to 32 letters, numbers, underscores, or hyphens. The legacy `songs.genre`
column is not used for new reads; the API builds its display value from the
normalized join tables.
When a song has no uploaded cover, the client displays the bundled Saundmap
logo as its default artwork; the logo is not duplicated into each song row.

### user_playlists
- `id` — integer primary key
- `user_id` — playlist owner, deleted with the account
- `name`, `description` — user-provided playlist details
- `is_public` — whether the playlist appears on the owner's public profile; private by default
- `created_at` — ISO 8601 timestamp

### playlist_songs
- `playlist_id`, `song_id` — composite primary key and foreign keys
- `position` — preserves song order in the playlist
- `created_at` — ISO 8601 timestamp

### favorites
- `user_id`, `song_id` — composite primary key and foreign keys
- `created_at` — ISO 8601 timestamp

Favorites and custom playlists are account-owned and stored in SQLite. Public
profiles expose only playlists marked public and favorites when the owner has
enabled their public visibility. The public profile also shows the user's
published songs and optional profile picture.

Audio and cover endpoints read BLOBs in 64 KiB chunks. Audio responses support
HTTP byte ranges so browser players can seek within a track without loading the
entire file into application memory.

## Location privacy

The browser asks for location only after the user selects **Use current
location**. It generates a uniformly distributed random point within a 2 km
radius before sending any coordinates to the app. Only that jittered point is
sent to the reverse-geocoding endpoint and stored on the song; the exact
geolocation result remains in browser memory.

Alternatively, a user can search for and select a city. The city search uses
OpenStreetMap Nominatim and returns a city-centre coordinate; the browser
randomizes the song point within 500 m and tries to keep it at least 100 m from
nearby song markers. If the area is too dense, it chooses the best-spaced point
among its candidates. The selected point is what is stored. Both lookup types
are rate-limited and cached, and the map already displays OpenStreetMap
attribution.

## Related application data

- Playlists and favorites are account-owned SQLite records; there are no
  bundled or curated playlists.
- The My Stuff profile supports uploading a profile picture, and the same
  picture is shown in the map account button when signed in.
- Artist profiles are separate public modals opened from an artist name on a
  song card.

## Local development

Use Node.js 22.13 or newer:

```sh
npm install
npm start
```

Then open `http://localhost:3000`. To use another database file, set
`DATABASE_PATH` before starting the server.

Accounts have username/password authentication and no password reset. A
forgotten password requires creating a new account. Registration requires a
12-character minimum password; the server rate-limits registration and login.
Song uploads accept MP3 files up to 25 MiB and optional JPEG, PNG, or WebP cover
images up to 5 MiB. Profile pictures accept JPEG, PNG, or WebP images up to
5 MiB. SQLite is suitable for the current hobby-scale deployment;
back up the database file and its WAL state using SQLite-aware backup tooling.
