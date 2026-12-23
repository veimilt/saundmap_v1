# API

Express serves the static app, same-origin JSON API, and media responses.
Session cookies are HttpOnly and SameSite=Lax; production cookies are Secure
and require HTTPS.

## Implemented

### `POST /api/auth/register`

Body: `{ "username": "ArtistName", "password": "a-long-password" }`

- Usernames are 3-30 letters, numbers, or underscores.
- Passwords are 12-200 characters.
- Creates the account and signs the user in.
- Returns `{ "user": { "id", "username", "createdAt" } }`.

### `POST /api/auth/login`

Body: `{ "username": "ArtistName", "password": "a-long-password" }`

Returns the current user and sets a session cookie. Invalid credentials use the
same response regardless of whether a username exists.

### `POST /api/auth/logout`

Revokes the current session and clears its cookie.

### `GET /api/auth/me`

Returns `{ "user": ... }` or `{ "user": null }`.
The user includes `profilePictureUrl` when a profile picture has been uploaded.

### `GET /api/songs`

Returns all public songs as `{ "songs": [...] }`.
Each song includes a `hashtags` array and a display `genre` string generated
from the normalized `genres` and `song_genres` tables.

### `GET /api/search?q=...`

Returns up to five recommendations in each category:
`{ "songs": [...], "users": [...], "genres": [...] }`. Searches song metadata,
public usernames, and normalized hashtag names using parameterized SQL with
escaped wildcard characters. Search text is limited to 80 characters.

### `GET /api/users/:id/songs` and `GET /api/genres/:id/songs`

Return public songs for the selected user or hashtag as `{ "songs": [...] }`.

### `GET /api/users/:username/profile`

Returns the artist's public profile, published songs, public playlists, and
favorites only when favorites are marked public. Private playlists and private
favorites are never included.

### `GET /api/users/:username/profile-picture`

Returns the user's stored JPEG, PNG, or WebP profile picture.

### `POST /api/me/profile-picture`

Requires authentication. Accepts one `picture` field as multipart form data.
The server validates the image signature and stores up to 5 MiB in SQLite.

### `GET /api/me/playlists`

Requires authentication. Returns the signed-in user's playlists, favorite
song IDs, and favorites visibility.

### `POST /api/me/playlists`

Requires authentication. Accepts a playlist `name` (1-60 characters) and
optional `description` (up to 300 characters). New playlists are private.

### `PATCH /api/me/playlists/:playlistId` and `DELETE /api/me/playlists/:playlistId`

Require authentication and only operate on playlists owned by the signed-in
user. `PATCH` accepts `{ "isPublic": true|false }`.

### `POST /api/me/playlists/:playlistId/songs` and `DELETE /api/me/playlists/:playlistId/songs/:songId`

Require authentication and only operate on the signed-in user's playlists.
The POST body is `{ "songId": 123 }`; duplicate additions are idempotent.

### `POST /api/me/favorites/:songId` and `DELETE /api/me/favorites/:songId`

Require authentication. Favorites belong to the signed-in user and duplicate
additions are idempotent.

### `PATCH /api/me/favorites`

Requires authentication and accepts `{ "isPublic": true|false }` to control
whether favorites appear on the user's public profile.

### `GET /api/geocode/reverse?lat=...&lon=...`

Accepts the jittered coordinates generated in the browser and returns only a
city or broader locality as `{ "city": "..." }`. It uses OpenStreetMap
Nominatim with a one-request-per-second application queue, response caching,
and per-client rate limiting. The UI discloses this lookup and the map credits
OpenStreetMap.

### `GET /api/geocode/cities?q=...`

Returns up to five city matches with city-centre coordinates and locality
labels. Search text is bounded and validated; results are cached and requests
share the global Nominatim rate queue. The client places the selected song
within 500 m of the returned centre, preferring points at least 100 m from
nearby songs when possible.

### `POST /api/songs`

Requires a signed-in user. Accepts `title`, `city` (the city/region returned by
reverse geocoding), optional `hashtags` and `description`, jittered `lat` and
`lon`, a required `audio` MP3 file, and an optional `cover` JPEG, PNG, or WebP
image as `multipart/form-data`. The server sets `artist` from the signed-in
user's artist name; submitted artist values are ignored. Hashtags may be
separated by spaces or commas; up to 10 case-insensitive tags are stored in
the normalized genre tables. The server validates metadata and file
signatures, associates the song and media with the current user, and returns
`{ "song": ... }` with `hashtags`, `file`, and optional `coverUrl` fields.
Audio uploads are limited to 25 MiB; covers are limited to 5 MiB. Uploaded
file bytes are stored as SQLite BLOBs, not separate files.

The browser obtains the user's exact location only after an explicit action,
then randomizes it to a point within 2 km before sending it to the app. The
exact coordinates are never sent to the server. Reverse geocoding yields only
a city or broader locality.

### `GET /api/me/songs`

Requires a signed-in user and returns only their songs.

### `GET /api/songs/:id/audio`

Returns MP3 bytes with `Accept-Ranges: bytes` support. A valid `Range` request
receives `206 Partial Content`; an unsatisfiable range receives `416`.

### `GET /api/songs/:id/cover`

Returns the stored cover image bytes and MIME type.

Authentication endpoints are rate-limited per client IP. JSON requests are
limited to 16 KiB. All playlist writes require authentication and are scoped
to the signed-in user's data. Password reset and account deletion are not yet
available.
