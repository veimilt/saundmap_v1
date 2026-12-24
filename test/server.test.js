import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createDatabase } from "../db.js";
import {
  distanceBetweenMeters,
  jitterCoordinates,
  placeCityCoordinates
} from "../location.js";
import { createAppServer } from "../server.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let server;
let database;
let temporaryDirectory;
let baseUrl;
let geocodeCalls;
let citySearchCalls;

beforeEach(async function() {
  temporaryDirectory = mkdtempSync(path.join(os.tmpdir(), "saundmap-test-"));
  database = createDatabase(path.join(temporaryDirectory, "test.sqlite"));
  geocodeCalls = [];
  citySearchCalls = [];
  server = createAppServer({
    database,
    secureCookies: false,
    geocoder: {
      reverse: async function(lat, lon) {
        geocodeCalls.push({ lat, lon });
        return "Test Region";
      },
      searchCities: async function(query) {
        citySearchCalls.push(query);
        return [{
          city: "Helsinki",
          region: "Uusimaa",
          country: "Finland",
          lat: 60.1699,
          lon: 24.9384
        }];
      }
    }
  });
  await new Promise(function(resolve) {
    server.listen(0, "127.0.0.1", resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

afterEach(async function() {
  await new Promise(function(resolve, reject) {
    server.close(function(error) {
      if (error) reject(error);
      else resolve();
    });
  });
  database.close();
  rmSync(temporaryDirectory, { recursive: true, force: true });
});

async function postJson(pathname, value, cookie) {
  return fetch(`${baseUrl}${pathname}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {})
    },
    body: JSON.stringify(value)
  });
}

function createSongForm({ lat = "60.17", lon = "24.94", audio, cover } = {}) {
  const form = new FormData();
  form.set("title", "New track");
  form.set("city", "Helsinki");
  form.set("hashtags", "#Electronic #ambient #ELECTRONIC");
  form.set("description", "A database upload test.");
  form.set("lat", lat);
  form.set("lon", lon);
  if (audio) form.set("audio", new Blob([audio], { type: "audio/mpeg" }), "track.mp3");
  if (cover) form.set("cover", new Blob([cover.data], { type: cover.mimeType }), "cover");
  return form;
}

function addTestSong({ title, artist = "Test Artist", city = "Test City", hashtags = [] }) {
  return database.createSong({
    title: title,
    artist: artist,
    city: city,
    description: "",
    lat: 60.17,
    lon: 24.94,
    hashtags: hashtags
  }, null, {
    data: Buffer.from("test audio"),
    mimeType: "audio/mpeg"
  }, null);
}

test("starts without bundled songs and keeps the SQLite database private", async function() {
  const homepage = await fetch(`${baseUrl}/`);
  assert.equal(homepage.status, 200);
  const homepageHtml = await homepage.text();
  assert.match(homepageHtml, /<html lang="en">/);
  assert.doesNotMatch(homepageHtml, /map-region-note/);
  assert.match(homepageHtml, /upload-auth-form/);
  assert.match(homepageHtml, /id="upload-fields" disabled/);
  assert.match(homepageHtml, /id="upload-artist-display"/);
  assert.match(homepageHtml, /<a href="#playlists-panel" data-stuff-tab="playlists">Playlists<\/a>\s*<p id="account-menu-feedback"[^>]*><\/p>\s*<button type="button" id="account-menu-login"[^>]*>Sign in<\/button>\s*<button type="button" id="account-menu-logout-button"[^>]*>Sign out<\/button>\s*<p id="account-menu-username-line"[^>]*>Signed out<\/p>/);
  assert.match(homepageHtml, /id="account-menu-login"[^>]+data-stuff-tab="profile">Sign in<\/button>/);
  assert.match(homepageHtml, /id="account-menu-logout-button"[^>]*>Sign out<\/button>/);
  assert.doesNotMatch(homepageHtml, /id="upload-logout-button"/);
  assert.doesNotMatch(homepageHtml, /id="upload-artist"/);
  assert.match(homepageHtml, /Artist name/);
  assert.equal((await fetch(`${baseUrl}/location.js`)).status, 200);
  assert.equal((await fetch(`${baseUrl}/auth-form.js`)).status, 200);
  const defaultCover = await fetch(`${baseUrl}/images/saundmap-logo.svg`);
  assert.equal(defaultCover.status, 200);
  assert.match(await defaultCover.text(), /Saundmap/);

  const response = await fetch(`${baseUrl}/api/songs`);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.deepEqual(result.songs, []);

  const databaseResponse = await fetch(`${baseUrl}/data/saundmap.sqlite`);
  assert.equal(databaseResponse.status, 404);
});

test("removes only the former anonymous demo tracks from existing databases", function() {
  const legacyPath = path.join(temporaryDirectory, "former-demo-data.sqlite");
  const oldDatabase = createDatabase(legacyPath);
  [
    { title: "Night Drive", artist: "DJ Aurora", city: "Helsinki" },
    { title: "Tokyo Lights", artist: "Neon Pulse", city: "Tokyo" },
    { title: "Tampereen Tero", artist: "Neon Pulse", city: "Tampere" },
    { title: "Community song", artist: "Local Artist", city: "Turku" }
  ].forEach(function(song) {
    oldDatabase.createSong({
      ...song,
      description: "",
      lat: 60.17,
      lon: 24.94,
      hashtags: []
    }, null, {
      data: Buffer.from("test audio"),
      mimeType: "audio/mpeg"
    }, null);
  });
  oldDatabase.close();

  const migratedDatabase = createDatabase(legacyPath);
  try {
    assert.deepEqual(migratedDatabase.listSongs().map(function(song) {
      return song.title;
    }), ["Community song"]);
  } finally {
    migratedDatabase.close();
  }
});

test("requires an account to publish songs and persists them with their author", async function() {
  const audioData = Buffer.alloc(150 * 1024, 0x02);
  audioData.set(Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00"), 0);
  audioData.set(Buffer.from([0xff, 0xfb, 0x90, 0x64]), 10);
  const coverData = Buffer.from([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x00
  ]);
  assert.equal((await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    body: createSongForm({ audio: audioData })
  })).status, 401);

  const registration = await postJson("/api/auth/register", {
    username: "Demo_User",
    password: "correct horse battery"
  });
  assert.equal(registration.status, 201);
  const { user } = await registration.json();
  assert.match(registration.headers.get("set-cookie"), /HttpOnly; SameSite=Lax/);
  const cookie = registration.headers.get("set-cookie").split(";")[0];
  const storedUser = database.getUserByUsername("demo_user");
  assert.match(storedUser.password_hash, /^scrypt\$/);
  assert.notEqual(storedUser.password_hash, "correct horse battery");

  const songForm = createSongForm({
    audio: audioData,
    cover: { data: coverData, mimeType: "image/png" }
  });
  songForm.set("artist", "Another Artist");
  const published = await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: songForm
  });
  assert.equal(published.status, 201);
  const { song: savedSong } = await published.json();
  assert.equal(savedSong.userId, user.id);
  assert.equal(savedSong.username, "Demo_User");
  assert.equal(savedSong.artist, "Demo_User");
  assert.equal(savedSong.audioSize, audioData.length);
  assert.equal(savedSong.coverSize, coverData.length);
  assert.deepEqual(savedSong.hashtags, ["electronic", "ambient"]);
  assert.equal(savedSong.genre, "#electronic #ambient");

  const ownSongs = await fetch(`${baseUrl}/api/me/songs`, { headers: { Cookie: cookie } });
  assert.equal((await ownSongs.json()).songs[0].id, savedSong.id);

  const audioRange = await fetch(`${baseUrl}${savedSong.file}`, {
    headers: { Range: "bytes=65530-65550" }
  });
  assert.equal(audioRange.status, 206);
  assert.equal(audioRange.headers.get("content-range"), `bytes 65530-65550/${audioData.length}`);
  assert.deepEqual(Buffer.from(await audioRange.arrayBuffer()), audioData.subarray(65530, 65551));

  const fullAudio = await fetch(`${baseUrl}${savedSong.file}`);
  assert.equal(fullAudio.status, 200);
  assert.equal(fullAudio.headers.get("accept-ranges"), "bytes");
  assert.deepEqual(Buffer.from(await fullAudio.arrayBuffer()), audioData);

  const coverResponse = await fetch(`${baseUrl}${savedSong.coverUrl}`);
  assert.equal(coverResponse.status, 200);
  assert.equal(coverResponse.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await coverResponse.arrayBuffer()), coverData);

  const invalidRange = await fetch(`${baseUrl}${savedSong.file}`, {
    headers: { Range: `bytes=${audioData.length}-` }
  });
  assert.equal(invalidRange.status, 416);

  const logout = await postJson("/api/auth/logout", {}, cookie);
  assert.equal(logout.status, 200);
  const currentUser = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
  assert.equal((await currentUser.json()).user, null);

  const login = await postJson("/api/auth/login", {
    username: "demo_user",
    password: "correct horse battery"
  });
  assert.equal(login.status, 200);
  assert.equal((await login.json()).user.id, user.id);
});

test("persists playlists and favorites and exposes only public profile data", async function() {
  const unauthenticatedCollections = await fetch(`${baseUrl}/api/me/playlists`);
  assert.equal(unauthenticatedCollections.status, 401);

  const registration = await postJson("/api/auth/register", {
    username: "PlaylistArtist",
    password: "correct horse battery"
  });
  assert.equal(registration.status, 201);
  const cookie = registration.headers.get("set-cookie").split(";")[0];
  const songId = addTestSong({ title: "Test track", hashtags: ["electronic"] }).id;

  const createPlaylist = await postJson("/api/me/playlists", {
    name: "Night set",
    description: "Songs for after dark"
  }, cookie);
  assert.equal(createPlaylist.status, 201);
  const playlist = (await createPlaylist.json()).playlist;
  assert.equal(playlist.isPublic, false);

  const duplicatePlaylist = await postJson("/api/me/playlists", {
    name: "Night set"
  }, cookie);
  assert.equal(duplicatePlaylist.status, 409);

  const addSong = await postJson(`/api/me/playlists/${playlist.id}/songs`, {
    songId
  }, cookie);
  assert.equal(addSong.status, 201);
  assert.deepEqual((await addSong.json()).playlist.songIds, [songId]);

  const duplicateSong = await postJson(`/api/me/playlists/${playlist.id}/songs`, {
    songId
  }, cookie);
  assert.equal(duplicateSong.status, 201);
  assert.deepEqual((await duplicateSong.json()).playlist.songIds, [songId]);

  assert.equal((await postJson(`/api/me/favorites/${songId}`, {}, cookie)).status, 201);
  assert.equal((await postJson(`/api/me/favorites/${songId}`, {}, cookie)).status, 201);

  let profile = (await (await fetch(`${baseUrl}/api/users/PlaylistArtist/profile`)).json()).profile;
  assert.equal(profile.favoritesPublic, false);
  assert.deepEqual(profile.favorites, []);
  assert.deepEqual(profile.playlists, []);

  const publicPlaylist = await fetch(`${baseUrl}/api/me/playlists/${playlist.id}`, {
    method: "PATCH",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ isPublic: true })
  });
  assert.equal(publicPlaylist.status, 200);
  assert.equal((await publicPlaylist.json()).playlist.isPublic, true);

  const publicFavorites = await fetch(`${baseUrl}/api/me/favorites`, {
    method: "PATCH",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ isPublic: true })
  });
  assert.equal(publicFavorites.status, 200);

  const secondAccount = await postJson("/api/auth/register", {
    username: "OtherPlaylistArtist",
    password: "correct horse battery"
  });
  const otherCookie = secondAccount.headers.get("set-cookie").split(";")[0];
  const forbiddenEdit = await fetch(`${baseUrl}/api/me/playlists/${playlist.id}`, {
    method: "PATCH",
    headers: { Cookie: otherCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ isPublic: false })
  });
  assert.equal(forbiddenEdit.status, 404);

  const pngData = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01]);
  const pictureForm = new FormData();
  pictureForm.set("picture", new Blob([pngData], { type: "image/png" }), "profile.png");
  const uploadedPicture = await fetch(`${baseUrl}/api/me/profile-picture`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: pictureForm
  });
  assert.equal(uploadedPicture.status, 201);
  const currentUser = (await uploadedPicture.json()).user;
  assert.match(currentUser.profilePictureUrl, /\/api\/users\/PlaylistArtist\/profile-picture\?v=/);

  const pictureResponse = await fetch(`${baseUrl}${currentUser.profilePictureUrl}`);
  assert.equal(pictureResponse.status, 200);
  assert.equal(pictureResponse.headers.get("content-type"), "image/png");
  assert.deepEqual(Buffer.from(await pictureResponse.arrayBuffer()), pngData);

  profile = (await (await fetch(`${baseUrl}/api/users/PlaylistArtist/profile`)).json()).profile;
  assert.deepEqual(profile.playlists.map(function(item) {
    return item.id;
  }), [playlist.id]);
  assert.deepEqual(profile.favorites.map(function(song) {
    return song.id;
  }), [songId]);
  assert.ok(profile.profilePictureUrl);

  const privateAgain = await fetch(`${baseUrl}/api/me/playlists/${playlist.id}`, {
    method: "PATCH",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ isPublic: false })
  });
  assert.equal(privateAgain.status, 200);
  profile = (await (await fetch(`${baseUrl}/api/users/PlaylistArtist/profile`)).json()).profile;
  assert.deepEqual(profile.playlists, []);
});

test("validates account names, passwords, and song coordinates", async function() {
  const crossOriginRequest = await fetch(`${baseUrl}/api/auth/register`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "http://attacker.example"
    },
    body: JSON.stringify({ username: "valid_name", password: "a-secure-password-123" })
  });
  assert.equal(crossOriginRequest.status, 403);

  const weakPassword = await postJson("/api/auth/register", {
    username: "valid_name",
    password: "too-short"
  });
  assert.equal(weakPassword.status, 400);

  const registration = await postJson("/api/auth/register", {
    username: "valid_name",
    password: "a-secure-password-123"
  });
  const cookie = registration.headers.get("set-cookie").split(";")[0];

  const duplicate = await postJson("/api/auth/register", {
    username: "VALID_NAME",
    password: "a-secure-password-123"
  });
  assert.equal(duplicate.status, 409);

  const invalidSong = await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: createSongForm({ lat: "91", audio: Buffer.from("ID3\x04\x00\x00\x00\x00\x00\x00") })
  });
  assert.equal(invalidSong.status, 400);

  const invalidLogin = await postJson("/api/auth/login", {
    username: "valid_name",
    password: "incorrect-password"
  });
  assert.equal(invalidLogin.status, 401);

  const invalidMedia = await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: createSongForm({ audio: Buffer.from("not an mp3") })
  });
  assert.equal(invalidMedia.status, 415);

  const oversizedCover = Buffer.alloc(5 * 1024 * 1024 + 1);
  oversizedCover.set(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const coverLimit = await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: createSongForm({
      audio: Buffer.from([
        0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64
      ]),
      cover: { data: oversizedCover, mimeType: "image/png" }
    })
  });
  assert.equal(coverLimit.status, 413);
});

test("migrates existing song rows and keeps their media available in SQLite", function() {
  const legacyPath = path.join(temporaryDirectory, "legacy.sqlite");
  const legacyDatabase = new DatabaseSync(legacyPath);
  legacyDatabase.exec(`
    PRAGMA foreign_keys = ON;
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      username_key TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE songs (
      id INTEGER PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      city TEXT NOT NULL,
      genre TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      file TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    INSERT INTO users (id, username, username_key, password_hash, created_at)
    VALUES (7, 'OldUser', 'olduser', 'existing-hash', '2026-01-01T00:00:00.000Z');
    INSERT INTO songs (id, user_id, title, artist, city, lat, lon, file, created_at)
    VALUES (42, 7, 'Old song', 'Artist', 'City', 1, 2, 'audio/demo.mp3', '2026-01-02T00:00:00.000Z');
  `);
  legacyDatabase.close();

  const migratedDatabase = createDatabase(legacyPath);
  try {
    const [song] = migratedDatabase.listSongs();
    assert.equal(song.id, 42);
    assert.equal(song.title, "Old song");
    assert.equal(song.userId, 7);
    assert.equal(song.username, "OldUser");
    assert.equal(song.audioMimeType, "audio/mpeg");

    const audio = readFileSync(path.join(projectRoot, "audio", "demo.mp3"));
    assert.equal(migratedDatabase.getMediaMetadata(42, "audio").size, audio.length);
    assert.deepEqual(migratedDatabase.readMediaChunk(42, "audio", 0, 16), audio.subarray(0, 16));
    assert.equal(migratedDatabase.getMediaMetadata(42, "cover"), null);
  } finally {
    migratedDatabase.close();
  }
});

test("migrates existing SQLite genre text into normalized genre associations", function() {
  const legacyPath = path.join(temporaryDirectory, "blob-legacy.sqlite");
  const legacyDatabase = new DatabaseSync(legacyPath);
  const audio = Buffer.from([0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64]);
  legacyDatabase.exec(`
    CREATE TABLE users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      username_key TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE songs (
      id INTEGER PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      title TEXT NOT NULL,
      artist TEXT NOT NULL,
      city TEXT NOT NULL,
      genre TEXT NOT NULL DEFAULT '',
      description TEXT NOT NULL DEFAULT '',
      lat REAL NOT NULL,
      lon REAL NOT NULL,
      audio_data BLOB NOT NULL,
      audio_mime_type TEXT NOT NULL,
      audio_size INTEGER NOT NULL,
      cover_data BLOB,
      cover_mime_type TEXT,
      cover_size INTEGER,
      created_at TEXT NOT NULL
    );
  `);
  legacyDatabase.prepare(`
    INSERT INTO songs (
      id, title, artist, city, genre, lat, lon, audio_data,
      audio_mime_type, audio_size, created_at
    ) VALUES (9, 'Saved track', 'Artist', 'City', 'Electronic', 1, 2, ?, 'audio/mpeg', ?, '2026-01-02T00:00:00.000Z')
  `).run(audio, audio.length);
  legacyDatabase.close();

  const migratedDatabase = createDatabase(legacyPath);
  try {
    const [song] = migratedDatabase.listSongs();
    assert.deepEqual(song.hashtags, ["electronic"]);
    assert.deepEqual(migratedDatabase.readMediaChunk(9, "audio", 0, audio.length), audio);
  } finally {
    migratedDatabase.close();
  }
});

test("searches uploaded songs, users, and normalized genres with bounded parameterized queries", async function() {
  addTestSong({ title: "Electronic track one", hashtags: ["electronic"] });
  addTestSong({ title: "Electronic track two", hashtags: ["electronic"] });
  const search = await fetch(`${baseUrl}/api/search?q=electronic`);
  assert.equal(search.status, 200);
  const results = await search.json();
  assert.equal(results.songs.length, 2);
  assert.equal(results.genres.length, 1);
  assert.equal(results.genres[0].name, "electronic");
  assert.equal(results.genres[0].songCount, 2);

  const maliciousQuery = await fetch(
    `${baseUrl}/api/search?q=${encodeURIComponent("%' OR 1=1 --")}`
  );
  assert.deepEqual(await maliciousQuery.json(), { songs: [], users: [], genres: [] });
  assert.equal((await fetch(`${baseUrl}/api/search?q=${"x".repeat(81)}`)).status, 400);

  const registration = await postJson("/api/auth/register", {
    username: "SearchArtist",
    password: "a-secure-password-123"
  });
  const cookie = registration.headers.get("set-cookie").split(";")[0];
  const audio = Buffer.from([
    0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64
  ]);
  const published = await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: createSongForm({ audio })
  });
  assert.equal(published.status, 201);

  const userResults = await (await fetch(`${baseUrl}/api/search?q=SearchArtist`)).json();
  assert.equal(userResults.users.length, 1);
  const userSongs = await fetch(`${baseUrl}/api/users/${userResults.users[0].id}/songs`);
  assert.equal((await userSongs.json()).songs.length, 1);

  const electronicGenre = results.genres[0];
  const genreSongs = await fetch(`${baseUrl}/api/genres/${electronicGenre.id}/songs`);
  assert.equal((await genreSongs.json()).songs.length, 3);
});

test("validates hashtag uploads and returns only a locality from reverse geocoding", async function() {
  const registration = await postJson("/api/auth/register", {
    username: "location_user",
    password: "a-secure-password-123"
  });
  const cookie = registration.headers.get("set-cookie").split(";")[0];
  const badTags = createSongForm({
    audio: Buffer.from([
      0x49, 0x44, 0x33, 0x04, 0, 0, 0, 0, 0, 0, 0xff, 0xfb, 0x90, 0x64
    ])
  });
  badTags.set("hashtags", "#ambient<script>");
  const rejected = await fetch(`${baseUrl}/api/songs`, {
    method: "POST",
    headers: { Cookie: cookie },
    body: badTags
  });
  assert.equal(rejected.status, 400);

  const reverse = await fetch(`${baseUrl}/api/geocode/reverse?lat=60.17&lon=24.94`);
  assert.equal(reverse.status, 200);
  assert.deepEqual(await reverse.json(), { city: "Test Region" });
  assert.deepEqual(geocodeCalls, [{ lat: 60.17, lon: 24.94 }]);
  assert.equal((await fetch(`${baseUrl}/api/geocode/reverse?lat=91&lon=24.94`)).status, 400);
});

test("searches only city names and returns city centres for selection", async function() {
  const response = await fetch(`${baseUrl}/api/geocode/cities?q=Helsinki`);
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).cities, [{
    city: "Helsinki",
    region: "Uusimaa",
    country: "Finland",
    lat: 60.1699,
    lon: 24.9384
  }]);
  assert.deepEqual(citySearchCalls, ["Helsinki"]);
  assert.equal((await fetch(
    `${baseUrl}/api/geocode/cities?q=${encodeURIComponent("<script>")}`
  )).status, 400);
});

test("location jitter uses 2 km for GPS and city placements stay within 500 m", function() {
  const origin = { lat: 60.1699, lon: 24.9384 };
  for (let index = 0; index < 100; index += 1) {
    const point = jitterCoordinates(origin.lat, origin.lon);
    assert.ok(distanceBetweenMeters(origin, point) <= 2000.001);
  }

  const cityJitter = jitterCoordinates(origin.lat, origin.lon, 500, () => 0.5);
  assert.ok(distanceBetweenMeters(origin, cityJitter) <= 500.001);
  const separated = placeCityCoordinates(origin.lat, origin.lon, [origin], () => 0.5);
  assert.ok(distanceBetweenMeters(origin, separated) >= 100);
  assert.ok(distanceBetweenMeters(origin, separated) <= 500.001);
  assert.throws(() => jitterCoordinates(91, 24), RangeError);
});
