import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { parseHashtags } from "./genres.js";

const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const defaultDatabasePath = path.join(projectRoot, "data", "saundmap.sqlite");
const demoAudioPath = path.join(projectRoot, "audio", "demo.mp3");

const createSongsTableSql = `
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
  )
`;

function migrateSongsToBlobs(database) {
  const legacySongs = database.prepare("SELECT * FROM songs ORDER BY id").all();
  const demoAudio = readFileSync(demoAudioPath);

  database.exec("PRAGMA foreign_keys = OFF; BEGIN IMMEDIATE;");
  try {
    database.exec(createSongsTableSql.replace("CREATE TABLE songs", "CREATE TABLE songs_v2"));
    const insertSong = database.prepare(`
      INSERT INTO songs_v2 (
        id, user_id, title, artist, city, genre, description, lat, lon,
        audio_data, audio_mime_type, audio_size, cover_data, cover_mime_type,
        cover_size, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, ?)
    `);

    legacySongs.forEach(function(song) {
      insertSong.run(
        song.id,
        song.user_id,
        song.title,
        song.artist,
        song.city,
        song.genre,
        song.description,
        song.lat,
        song.lon,
        demoAudio,
        "audio/mpeg",
        demoAudio.length,
        song.created_at
      );
    });

    database.exec("DROP TABLE songs; ALTER TABLE songs_v2 RENAME TO songs; COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    throw error;
  } finally {
    database.exec("PRAGMA foreign_keys = ON;");
  }
}

function addSongGenres(database, songId, tags) {
  const insertGenre = database.prepare(`
    INSERT INTO genres (name, name_key) VALUES (?, ?)
    ON CONFLICT(name_key) DO NOTHING
  `);
  const findGenre = database.prepare("SELECT id FROM genres WHERE name_key = ?");
  const insertSongGenre = database.prepare(`
    INSERT OR IGNORE INTO song_genres (song_id, genre_id, position)
    SELECT ?, ?, COALESCE(MAX(position) + 1, 0)
    FROM song_genres WHERE song_id = ?
  `);

  tags.forEach(function(tag) {
    insertGenre.run(tag, tag);
    const genre = findGenre.get(tag);
    insertSongGenre.run(songId, genre.id, songId);
  });
}

export function createDatabase(databasePath = defaultDatabasePath) {
  mkdirSync(path.dirname(databasePath), { recursive: true });
  const database = new DatabaseSync(databasePath);
  database.exec(`
    PRAGMA foreign_keys = ON;
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT NOT NULL,
      username_key TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      favorites_public INTEGER NOT NULL DEFAULT 0 CHECK (favorites_public IN (0, 1)),
      profile_picture_data BLOB,
      profile_picture_mime_type TEXT,
      profile_picture_size INTEGER,
      profile_picture_updated_at TEXT
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS genres (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      name_key TEXT NOT NULL UNIQUE
    );
  `);

  const userColumns = new Set(database.prepare("PRAGMA table_info(users)").all().map(function(column) {
    return column.name;
  }));
  if (!userColumns.has("favorites_public")) {
    database.exec("ALTER TABLE users ADD COLUMN favorites_public INTEGER NOT NULL DEFAULT 0");
  }
  if (!userColumns.has("profile_picture_data")) {
    database.exec("ALTER TABLE users ADD COLUMN profile_picture_data BLOB");
  }
  if (!userColumns.has("profile_picture_mime_type")) {
    database.exec("ALTER TABLE users ADD COLUMN profile_picture_mime_type TEXT");
  }
  if (!userColumns.has("profile_picture_size")) {
    database.exec("ALTER TABLE users ADD COLUMN profile_picture_size INTEGER");
  }
  if (!userColumns.has("profile_picture_updated_at")) {
    database.exec("ALTER TABLE users ADD COLUMN profile_picture_updated_at TEXT");
  }

  const songsTable = database.prepare(`
    SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'songs'
  `).get();
  if (!songsTable) {
    database.exec(createSongsTableSql);
  } else {
    const columns = new Set(database.prepare("PRAGMA table_info(songs)").all().map(function(column) {
      return column.name;
    }));
    if (columns.has("file")) {
      migrateSongsToBlobs(database);
    } else if (!columns.has("audio_data") || !columns.has("cover_data")) {
      database.close();
      throw new Error("Unsupported songs table schema.");
    }
  }

  database.exec(`
    CREATE TABLE IF NOT EXISTS song_genres (
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      genre_id INTEGER NOT NULL REFERENCES genres(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      PRIMARY KEY (song_id, genre_id),
      UNIQUE (song_id, position)
    );
    CREATE TABLE IF NOT EXISTS user_playlists (
      id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      is_public INTEGER NOT NULL DEFAULT 0 CHECK (is_public IN (0, 1)),
      created_at TEXT NOT NULL,
      UNIQUE (user_id, name)
    );
    CREATE TABLE IF NOT EXISTS playlist_songs (
      playlist_id INTEGER NOT NULL REFERENCES user_playlists(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      position INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (playlist_id, song_id),
      UNIQUE (playlist_id, position)
    );
    CREATE TABLE IF NOT EXISTS favorites (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      song_id INTEGER NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (user_id, song_id)
    );
    CREATE INDEX IF NOT EXISTS songs_user_id_idx ON songs(user_id);
    CREATE INDEX IF NOT EXISTS sessions_expires_at_idx ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS song_genres_genre_id_idx ON song_genres(genre_id);
    CREATE INDEX IF NOT EXISTS user_playlists_user_id_idx ON user_playlists(user_id);
    CREATE INDEX IF NOT EXISTS playlist_songs_song_id_idx ON playlist_songs(song_id);
    CREATE INDEX IF NOT EXISTS favorites_song_id_idx ON favorites(song_id);
  `);

  const removeBundledDemoSong = database.prepare(`
    DELETE FROM songs
    WHERE id = ? AND user_id IS NULL AND title = ? AND artist = ? AND city = ?
  `);
  [
    [1, "Night Drive", "DJ Aurora", "Helsinki"],
    [2, "Tokyo Lights", "Neon Pulse", "Tokyo"],
    [3, "Tampereen Tero", "Neon Pulse", "Tampere"]
  ].forEach(function(song) {
    removeBundledDemoSong.run(...song);
  });

  const legacyGenres = database.prepare(`
    SELECT id, genre FROM songs
    WHERE genre IS NOT NULL AND trim(genre) <> ''
      AND NOT EXISTS (
        SELECT 1 FROM song_genres WHERE song_genres.song_id = songs.id
      )
  `).all();
  database.exec("BEGIN;");
  try {
    legacyGenres.forEach(function(song) {
      addSongGenres(database, song.id, parseHashtags(song.genre).tags);
    });
    database.exec("COMMIT;");
  } catch (error) {
    database.exec("ROLLBACK;");
    database.close();
    throw error;
  }

  function toSong(row) {
    if (!row) return null;
    const hashtags = row.hashtag_names ? row.hashtag_names.split(",") : [];
    return {
      id: row.id,
      title: row.title,
      artist: row.artist,
      city: row.city,
      genre: hashtags.map(function(tag) {
        return `#${tag}`;
      }).join(" "),
      hashtags: hashtags,
      description: row.description,
      lat: row.lat,
      lon: row.lon,
      file: `/api/songs/${row.id}/audio`,
      coverUrl: row.cover_size === null ? null : `/api/songs/${row.id}/cover`,
      audioMimeType: row.audio_mime_type,
      audioSize: row.audio_size,
      coverMimeType: row.cover_mime_type,
      coverSize: row.cover_size,
      userId: row.user_id,
      username: row.username,
      createdAt: row.created_at
    };
  }

  const songQuery = `
    SELECT
      songs.id, songs.user_id, songs.title, songs.artist, songs.city,
      songs.description, songs.lat, songs.lon, songs.audio_mime_type,
      songs.audio_size, songs.cover_mime_type, songs.cover_size, songs.created_at,
      users.username,
      (SELECT group_concat(name, ',') FROM (
        SELECT genres.name AS name
        FROM song_genres
        JOIN genres ON genres.id = song_genres.genre_id
        WHERE song_genres.song_id = songs.id
        ORDER BY song_genres.position
      )) AS hashtag_names
    FROM songs
    LEFT JOIN users ON users.id = songs.user_id
  `;
  const mediaMetadataQueries = {
    audio: database.prepare(`
      SELECT audio_mime_type AS mime_type, audio_size AS size
      FROM songs WHERE id = ? AND audio_data IS NOT NULL
    `),
    cover: database.prepare(`
      SELECT cover_mime_type AS mime_type, cover_size AS size
      FROM songs WHERE id = ? AND cover_data IS NOT NULL
    `)
  };
  const mediaChunkQueries = {
    audio: database.prepare("SELECT substr(audio_data, ?, ?) AS chunk FROM songs WHERE id = ?"),
    cover: database.prepare("SELECT substr(cover_data, ?, ?) AS chunk FROM songs WHERE id = ?")
  };
  function searchPattern(query) {
    return `%${query.replace(/[!%_]/g, "!$&")}%`;
  }

  return {
    close() {
      database.close();
    },
    createUser(username, usernameKey, passwordHash) {
      const result = database.prepare(`
        INSERT INTO users (username, username_key, password_hash, created_at)
        VALUES (?, ?, ?, ?)
      `).run(username, usernameKey, passwordHash, new Date().toISOString());
      return this.getUserById(Number(result.lastInsertRowid));
    },
    getUserById(id) {
      return database.prepare(`
        SELECT id, username, username_key, password_hash, created_at,
          favorites_public, profile_picture_mime_type, profile_picture_size,
          profile_picture_updated_at
        FROM users WHERE id = ?
      `).get(id) || null;
    },
    getUserByUsername(usernameKey) {
      return database.prepare(`
        SELECT id, username, username_key, password_hash, created_at,
          favorites_public, profile_picture_mime_type, profile_picture_size,
          profile_picture_updated_at
        FROM users WHERE username_key = ?
      `).get(usernameKey) || null;
    },
    createSession(tokenHash, userId, expiresAt) {
      database.prepare(`
        INSERT INTO sessions (token_hash, user_id, expires_at, created_at)
        VALUES (?, ?, ?, ?)
      `).run(tokenHash, userId, expiresAt, new Date().toISOString());
      database.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
    },
    getSessionUser(tokenHash) {
      const row = database.prepare(`
        SELECT users.id, users.username, users.created_at,
          users.favorites_public, users.profile_picture_mime_type,
          users.profile_picture_size, users.profile_picture_updated_at
        FROM sessions
        JOIN users ON users.id = sessions.user_id
        WHERE sessions.token_hash = ? AND sessions.expires_at > ?
      `).get(tokenHash, new Date().toISOString());
      return row || null;
    },
    deleteSession(tokenHash) {
      database.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash);
    },
    listSongs() {
      return database.prepare(`${songQuery} ORDER BY songs.id`).all().map(toSong);
    },
    listSongsByUser(userId) {
      return database.prepare(`${songQuery} WHERE songs.user_id = ? ORDER BY songs.id DESC`)
        .all(userId)
        .map(toSong);
    },
    getUserProfilePicture(usernameKey) {
      return database.prepare(`
        SELECT profile_picture_data AS data, profile_picture_mime_type AS mime_type,
          profile_picture_size AS size
        FROM users
        WHERE username_key = ? AND profile_picture_data IS NOT NULL
      `).get(usernameKey) || null;
    },
    setUserProfilePicture(userId, picture) {
      database.prepare(`
        UPDATE users
        SET profile_picture_data = ?, profile_picture_mime_type = ?,
          profile_picture_size = ?, profile_picture_updated_at = ?
        WHERE id = ?
      `).run(picture.data, picture.mimeType, picture.data.length, new Date().toISOString(), userId);
      return this.getUserById(userId);
    },
    setFavoritesPublic(userId, isPublic) {
      database.prepare("UPDATE users SET favorites_public = ? WHERE id = ?")
        .run(Number(isPublic), userId);
    },
    listFavoriteSongIds(userId) {
      return database.prepare(`
        SELECT song_id FROM favorites WHERE user_id = ? ORDER BY created_at, song_id
      `).all(userId).map(function(row) {
        return row.song_id;
      });
    },
    listFavoriteSongs(userId) {
      return database.prepare(`
        ${songQuery}
        JOIN favorites ON favorites.song_id = songs.id
        WHERE favorites.user_id = ?
        ORDER BY favorites.created_at, favorites.song_id
      `).all(userId).map(toSong);
    },
    addFavorite(userId, songId) {
      const song = database.prepare("SELECT id FROM songs WHERE id = ?").get(songId);
      if (!song) return false;
      database.prepare(`
        INSERT OR IGNORE INTO favorites (user_id, song_id, created_at)
        VALUES (?, ?, ?)
      `).run(userId, songId, new Date().toISOString());
      return true;
    },
    removeFavorite(userId, songId) {
      return database.prepare("DELETE FROM favorites WHERE user_id = ? AND song_id = ?")
        .run(userId, songId).changes > 0;
    },
    listUserPlaylists(userId, publicOnly = false) {
      const visibilityFilter = publicOnly ? "AND is_public = 1" : "";
      return database.prepare(`
        SELECT id, name, description, is_public, created_at,
          (SELECT group_concat(song_id, ',') FROM (
            SELECT song_id FROM playlist_songs
            WHERE playlist_id = user_playlists.id
            ORDER BY position
          )) AS song_ids
        FROM user_playlists
        WHERE user_id = ? ${visibilityFilter}
        ORDER BY created_at DESC, id DESC
      `).all(userId).map(function(row) {
        return {
          id: row.id,
          name: row.name,
          description: row.description,
          isPublic: Boolean(row.is_public),
          createdAt: row.created_at,
          songIds: row.song_ids ? row.song_ids.split(",").map(Number) : []
        };
      });
    },
    createPlaylist(userId, name, description) {
      const result = database.prepare(`
        INSERT INTO user_playlists (user_id, name, description, created_at)
        VALUES (?, ?, ?, ?)
      `).run(userId, name, description, new Date().toISOString());
      return this.listUserPlaylists(userId).find(function(playlist) {
        return playlist.id === Number(result.lastInsertRowid);
      });
    },
    setPlaylistPublic(userId, playlistId, isPublic) {
      const result = database.prepare(`
        UPDATE user_playlists SET is_public = ?
        WHERE id = ? AND user_id = ?
      `).run(Number(isPublic), playlistId, userId);
      return result.changes > 0;
    },
    deletePlaylist(userId, playlistId) {
      return database.prepare("DELETE FROM user_playlists WHERE id = ? AND user_id = ?")
        .run(playlistId, userId).changes > 0;
    },
    addSongToPlaylist(userId, playlistId, songId) {
      const playlist = database.prepare(`
        SELECT id FROM user_playlists WHERE id = ? AND user_id = ?
      `).get(playlistId, userId);
      if (!playlist) return false;
      const song = database.prepare("SELECT id FROM songs WHERE id = ?").get(songId);
      if (!song) return false;
      database.prepare(`
        INSERT OR IGNORE INTO playlist_songs (playlist_id, song_id, position, created_at)
        VALUES (
          ?, ?, COALESCE(
            (SELECT MAX(position) + 1 FROM playlist_songs WHERE playlist_id = ?),
            0
          ), ?
        )
      `).run(playlistId, songId, playlistId, new Date().toISOString());
      return true;
    },
    removeSongFromPlaylist(userId, playlistId, songId) {
      return database.prepare(`
        DELETE FROM playlist_songs
        WHERE playlist_id = ? AND song_id = ?
          AND EXISTS (
            SELECT 1 FROM user_playlists
            WHERE user_playlists.id = playlist_songs.playlist_id
              AND user_playlists.user_id = ?
          )
      `).run(playlistId, songId, userId).changes > 0;
    },
    getPublicProfile(usernameKey) {
      const user = this.getUserByUsername(usernameKey);
      if (!user) return null;
      const favoritesPublic = Boolean(user.favorites_public);
      return {
        user: {
          id: user.id,
          username: user.username,
          createdAt: user.created_at,
          profilePictureMimeType: user.profile_picture_mime_type,
          profilePictureSize: user.profile_picture_size,
          profilePictureUpdatedAt: user.profile_picture_updated_at
        },
        songs: this.listSongsByUser(user.id),
        playlists: this.listUserPlaylists(user.id, true),
        favoritesPublic: favoritesPublic,
        favorites: favoritesPublic ? this.listFavoriteSongs(user.id) : []
      };
    },
    listSongsByGenre(genreId) {
      return database.prepare(`
        ${songQuery}
        JOIN song_genres AS selected_genre ON selected_genre.song_id = songs.id
        WHERE selected_genre.genre_id = ?
        ORDER BY songs.id DESC
      `).all(genreId).map(toSong);
    },
    search(query, limit = 5) {
      const pattern = searchPattern(query);
      const genrePattern = searchPattern(query.normalize("NFKC").toLowerCase());
      const songs = database.prepare(`
        ${songQuery}
        WHERE songs.title LIKE ? ESCAPE '!'
          OR songs.artist LIKE ? ESCAPE '!'
          OR songs.city LIKE ? ESCAPE '!'
          OR songs.description LIKE ? ESCAPE '!'
          OR EXISTS (
            SELECT 1
            FROM song_genres
            JOIN genres ON genres.id = song_genres.genre_id
            WHERE song_genres.song_id = songs.id
              AND genres.name_key LIKE ? ESCAPE '!'
          )
        ORDER BY songs.id DESC
        LIMIT ?
      `).all(pattern, pattern, pattern, pattern, genrePattern, limit).map(toSong);
      const users = database.prepare(`
        SELECT users.id, users.username, COUNT(songs.id) AS songCount
        FROM users
        LEFT JOIN songs ON songs.user_id = users.id
        WHERE users.username LIKE ? ESCAPE '!'
        GROUP BY users.id
        ORDER BY songCount DESC, users.username COLLATE NOCASE
        LIMIT ?
      `).all(pattern, limit);
      const genres = database.prepare(`
        SELECT genres.id, genres.name, COUNT(song_genres.song_id) AS songCount
        FROM genres
        LEFT JOIN song_genres ON song_genres.genre_id = genres.id
        WHERE genres.name_key LIKE ? ESCAPE '!'
        GROUP BY genres.id
        ORDER BY songCount DESC, genres.name
        LIMIT ?
      `).all(genrePattern, limit);
      return { songs, users, genres };
    },
    getMediaMetadata(songId, kind) {
      const query = mediaMetadataQueries[kind];
      if (!query) throw new Error("Unknown media type.");
      const row = query.get(songId);
      return row || null;
    },
    readMediaChunk(songId, kind, offset, length) {
      const query = mediaChunkQueries[kind];
      if (!query) throw new Error("Unknown media type.");
      const row = query.get(offset + 1, length, songId);
      return row && row.chunk ? Buffer.from(row.chunk) : null;
    },
    createSong(song, userId, audio, cover) {
      database.exec("BEGIN IMMEDIATE;");
      try {
        const result = database.prepare(`
        INSERT INTO songs (
          user_id, title, artist, city, genre, description, lat, lon,
          audio_data, audio_mime_type, audio_size,
          cover_data, cover_mime_type, cover_size, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          userId,
          song.title,
          song.artist,
          song.city,
          song.hashtags.map(function(tag) {
            return `#${tag}`;
          }).join(" "),
          song.description,
          song.lat,
          song.lon,
          audio.data,
          audio.mimeType,
          audio.data.length,
          cover ? cover.data : null,
          cover ? cover.mimeType : null,
          cover ? cover.data.length : null,
          new Date().toISOString()
        );
        const songId = Number(result.lastInsertRowid);
        addSongGenres(database, songId, song.hashtags);
        database.exec("COMMIT;");
        const row = database.prepare(`${songQuery} WHERE songs.id = ?`).get(songId);
        return toSong(row);
      } catch (error) {
        database.exec("ROLLBACK;");
        throw error;
      }
    }
  };
}
