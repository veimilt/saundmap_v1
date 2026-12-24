import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import http from "node:http";
import { Readable } from "node:stream";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import multer from "multer";
import { createDatabase } from "./db.js";
import { parseHashtags } from "./genres.js";

const scrypt = promisify(scryptCallback);
const projectRoot = path.dirname(fileURLToPath(import.meta.url));
const sessionLifetimeMs = 30 * 24 * 60 * 60 * 1000;
const authRateWindowMs = 15 * 60 * 1000;
const authRateLimit = 10;
const maxAudioBytes = 25 * 1024 * 1024;
const maxCoverBytes = 5 * 1024 * 1024;
const maxProfilePictureBytes = 5 * 1024 * 1024;
const mediaChunkSize = 64 * 1024;
const scryptOptions = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

function hashToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64, scryptOptions);
  return `scrypt$${scryptOptions.N}$${scryptOptions.r}$${scryptOptions.p}$${salt.toString("hex")}$${hash.toString("hex")}`;
}

async function verifyPassword(password, encodedHash) {
  const [algorithm, n, r, p, saltHex, hashHex] = encodedHash.split("$");
  if (algorithm !== "scrypt" || Number(n) !== scryptOptions.N ||
      Number(r) !== scryptOptions.r || Number(p) !== scryptOptions.p ||
      !/^[a-f0-9]{32}$/.test(saltHex) || !/^[a-f0-9]{128}$/.test(hashHex)) {
    return false;
  }

  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length, scryptOptions);
  return timingSafeEqual(expected, actual);
}

function safeUser(user) {
  const pictureVersion = user.profile_picture_updated_at;
  return {
    id: user.id,
    username: user.username,
    createdAt: user.created_at,
    profilePictureUrl: user.profile_picture_size
      ? `/api/users/${encodeURIComponent(user.username)}/profile-picture?v=${encodeURIComponent(pictureVersion || "")}`
      : null
  };
}

function sendError(response, status, error) {
  response.status(status).set("Cache-Control", "no-store").json({ error });
}

function parseCookies(header = "") {
  return Object.fromEntries(header.split(";").map(function(part) {
    const separator = part.indexOf("=");
    if (separator < 0) return ["", ""];
    return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()];
  }).filter(function(entry) {
    return entry[0];
  }));
}

function validateSong(input, artistName) {
  const textFields = [
    ["title", 120, true],
    ["city", 120, true],
    ["description", 1000, false]
  ];
  const song = {};

  for (const [field, maxLength, required] of textFields) {
    const value = input[field];
    if (typeof value !== "string" || (required && !value.trim()) || value.length > maxLength) {
      return { error: `${field} is required and must be at most ${maxLength} characters.` };
    }
    song[field] = value.trim();
  }

  song.artist = artistName;

  const hashtagsInput = input.hashtags === undefined ? "" : input.hashtags;
  if (typeof hashtagsInput !== "string" || hashtagsInput.length > 400) {
    return { error: "Hashtags must be text with no more than 10 tags." };
  }
  const hashtagResult = parseHashtags(hashtagsInput);
  if (hashtagResult.error) return hashtagResult;
  song.hashtags = hashtagResult.tags;

  const lat = typeof input.lat === "string" && input.lat.trim() ? Number(input.lat) : NaN;
  const lon = typeof input.lon === "string" && input.lon.trim() ? Number(input.lon) : NaN;
  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return { error: "lat must be a number from -90 to 90." };
  }
  if (!Number.isFinite(lon) || lon < -180 || lon > 180) {
    return { error: "lon must be a number from -180 to 180." };
  }

  song.lat = lat;
  song.lon = lon;
  return { song };
}

function createLocationGeocoder() {
  const cache = new Map();
  let queue = Promise.resolve();
  let lastRequestAt = 0;
  let pendingRequests = 0;

  function request(url, cacheKey, transform) {
    if (cache.has(cacheKey)) return Promise.resolve(cache.get(cacheKey));
    if (pendingRequests >= 5) {
      return Promise.reject(new Error("Too many geocoding requests are pending."));
    }
    pendingRequests += 1;

    const pendingRequest = queue.then(async function() {
      if (cache.has(cacheKey)) return cache.get(cacheKey);
      const delay = Math.max(0, 1000 - (Date.now() - lastRequestAt));
      if (delay) await new Promise(function(resolve) {
        setTimeout(resolve, delay);
      });
      lastRequestAt = Date.now();

      const response = await fetch(url, {
        headers: { "User-Agent": "Saundmap/1.0 (https://github.com/veimilt/saundmap-demo)" },
        signal: AbortSignal.timeout(5000)
      });
      if (!response.ok) throw new Error("Geocoding service returned an error.");

      const result = transform(await response.json());
      cache.set(cacheKey, result);
      if (cache.size > 500) cache.delete(cache.keys().next().value);
      return result;
    });
    queue = pendingRequest.then(function() {
      pendingRequests -= 1;
    }, function() {
      pendingRequests -= 1;
    });
    return pendingRequest;
  }

  function reverse(lat, lon) {
    const url = new URL("https://nominatim.openstreetmap.org/reverse");
    url.search = new URLSearchParams({
      format: "jsonv2",
      addressdetails: "1",
      zoom: "10",
      lat: String(lat),
      lon: String(lon)
    }).toString();
    return request(url, `reverse:${lat.toFixed(3)},${lon.toFixed(3)}`, function(result) {
      const address = result.address || {};
      const city = address.city || address.town || address.municipality ||
        address.county || address.state || address.region;
      if (typeof city !== "string" || !city.trim()) {
        throw new Error("No city or region was found for this location.");
      }
      return city.trim().slice(0, 120);
    });
  }

  function searchCities(query) {
    const normalizedQuery = query.trim().normalize("NFKC").toLowerCase();
    const url = new URL("https://nominatim.openstreetmap.org/search");
    url.search = new URLSearchParams({
      city: query,
      format: "jsonv2",
      addressdetails: "1",
      featureType: "city",
      limit: "8"
    }).toString();
    return request(url, `cities:${normalizedQuery}`, function(results) {
      const cities = [];
      const seen = new Set();
      for (const result of results) {
        const address = result.address || {};
        const city = address.city || address.town || address.municipality ||
          address.village || address.hamlet;
        const lat = Number(result.lat);
        const lon = Number(result.lon);
        if (typeof city !== "string" || !city.trim() ||
            !Number.isFinite(lat) || lat < -90 || lat > 90 ||
            !Number.isFinite(lon) || lon < -180 || lon > 180) {
          continue;
        }
        const region = address.state || address.county || address.region || "";
        const country = address.country || "";
        const key = `${city.toLowerCase()}:${lat.toFixed(3)}:${lon.toFixed(3)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        cities.push({
          city: city.trim().slice(0, 120),
          region: typeof region === "string" ? region.slice(0, 120) : "",
          country: typeof country === "string" ? country.slice(0, 120) : "",
          lat,
          lon
        });
      }
      return cities.slice(0, 5);
    });
  }

  return { reverse, searchCities };
}

function createRateLimiter(windowMs, limit) {
  const attempts = new Map();
  return function isLimited(ip) {
    const now = Date.now();
    const current = attempts.get(ip);
    if (!current || now - current.startedAt >= windowMs) {
      attempts.set(ip, { startedAt: now, count: 1 });
      return false;
    }
    current.count += 1;
    return current.count > limit;
  };
}

function detectAudioMimeType(buffer) {
  let frameOffset = 0;
  if (buffer.subarray(0, 3).toString("ascii") === "ID3") {
    if (buffer.length < 10) return null;
    const tagSize = (buffer[6] & 0x7f) * 0x200000 +
      (buffer[7] & 0x7f) * 0x4000 +
      (buffer[8] & 0x7f) * 0x80 +
      (buffer[9] & 0x7f);
    const footerSize = buffer[5] & 0x10 ? 10 : 0;
    frameOffset = 10 + tagSize + footerSize;
  }

  if (frameOffset + 4 > buffer.length ||
      buffer[frameOffset] !== 0xff ||
      (buffer[frameOffset + 1] & 0xe0) !== 0xe0) {
    return null;
  }
  const mpegVersion = (buffer[frameOffset + 1] >> 3) & 0x03;
  const layer = (buffer[frameOffset + 1] >> 1) & 0x03;
  const sampleRateIndex = (buffer[frameOffset + 2] >> 2) & 0x03;
  if (mpegVersion === 0x01 || layer === 0 || sampleRateIndex === 0x03) return null;
  return "audio/mpeg";
}

function detectImageMimeType(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  )) {
    return "image/png";
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return "image/jpeg";
  }
  if (buffer.length >= 12 &&
      buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
      buffer.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}

function parseByteRange(rangeHeader, size) {
  if (!rangeHeader) return { start: 0, end: size - 1, partial: false };
  const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
  if (!match || size <= 0 || (!match[1] && !match[2])) return null;

  let start;
  let end;
  if (!match[1]) {
    const suffixLength = Number(match[2]);
    if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) return null;
    start = Math.max(size - suffixLength, 0);
    end = size - 1;
  } else {
    start = Number(match[1]);
    end = match[2] ? Number(match[2]) : size - 1;
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) {
      return null;
    }
    end = Math.min(end, size - 1);
  }
  return { start, end, partial: true };
}

function isAllowedStaticPath(requestPath) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(requestPath);
  } catch {
    return false;
  }

  if ([
    "/index.html",
    "/app.js",
    "/auth-form.js",
    "/images/saundmap-logo.svg",
    "/location.js",
    "/style.css",
    "/map-style.json"
  ].includes(decodedPath)) {
    return true;
  }
  return /^\/audio\/[^/]+\.mp3$/i.test(decodedPath) ||
    /^\/data\/[^/]+\.json$/i.test(decodedPath);
}

function createUploadMiddleware() {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxAudioBytes,
      files: 2,
      fields: 10,
      fieldSize: 2048,
      parts: 12
    },
    fileFilter(request, file, callback) {
      const allowedTypes = file.fieldname === "audio"
        ? ["audio/mpeg", "audio/mp3", "audio/x-mpeg"]
        : file.fieldname === "cover"
          ? ["image/jpeg", "image/png", "image/webp"]
          : [];
      if (!allowedTypes.includes(file.mimetype.toLowerCase())) {
        const error = new Error("Choose an MP3 audio file and an optional JPEG, PNG, or WebP cover.");
        error.status = 415;
        callback(error);
        return;
      }
      callback(null, true);
    }
  }).fields([
    { name: "audio", maxCount: 1 },
    { name: "cover", maxCount: 1 }
  ]);
}

function createProfilePictureUploadMiddleware() {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: maxProfilePictureBytes,
      files: 1,
      fields: 0,
      parts: 1
    },
    fileFilter(request, file, callback) {
      if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype.toLowerCase())) {
        const error = new Error("Choose a JPEG, PNG, or WebP profile picture.");
        error.status = 415;
        callback(error);
        return;
      }
      callback(null, true);
    }
  }).single("picture");
}

function serveMedia(database, kind) {
  return function(request, response, next) {
    const songId = Number(request.params.id);
    if (!Number.isSafeInteger(songId) || songId < 1) {
      sendError(response, 404, "Song not found.");
      return;
    }

    const media = database.getMediaMetadata(songId, kind);
    if (!media) {
      sendError(response, 404, kind === "cover" ? "Cover image not found." : "Audio not found.");
      return;
    }

    const range = parseByteRange(request.headers.range, media.size);
    if (!range) {
      response.status(416)
        .set("Accept-Ranges", "bytes")
        .set("Content-Range", `bytes */${media.size}`)
        .end();
      return;
    }

    const contentLength = range.end - range.start + 1;
    response.status(range.partial ? 206 : 200).set({
      "Accept-Ranges": "bytes",
      "Cache-Control": "public, max-age=3600",
      "Content-Length": String(contentLength),
      "Content-Type": media.mime_type,
      "Content-Disposition": `inline; filename="${kind === "audio" ? "song.mp3" : `cover.${media.mime_type.split("/")[1]}`}"`,
      "X-Content-Type-Options": "nosniff"
    });
    if (range.partial) {
      response.set("Content-Range", `bytes ${range.start}-${range.end}/${media.size}`);
    }
    if (request.method === "HEAD") {
      response.end();
      return;
    }

    const mediaStream = Readable.from((async function*() {
      let offset = range.start;
      while (offset <= range.end) {
        const length = Math.min(mediaChunkSize, range.end - offset + 1);
        const chunk = database.readMediaChunk(songId, kind, offset, length);
        if (!chunk || chunk.length !== length) {
          throw new Error("Stored media could not be read completely.");
        }
        offset += chunk.length;
        yield chunk;
      }
    })());
    mediaStream.on("error", function(error) {
      if (response.headersSent) response.destroy(error);
      else next(error);
    });
    response.on("close", function() {
      if (!response.writableEnded) mediaStream.destroy();
    });
    mediaStream.pipe(response);
  };
}

export function createApp({
  database = createDatabase(),
  secureCookies = process.env.NODE_ENV === "production",
  geocoder = createLocationGeocoder()
} = {}) {
  const app = express();
  const isAuthRateLimited = createRateLimiter(authRateWindowMs, authRateLimit);
  const isGeocodeRateLimited = createRateLimiter(15 * 60 * 1000, 10);
  const isCitySearchRateLimited = createRateLimiter(15 * 60 * 1000, 60);
  const isSearchRateLimited = createRateLimiter(60 * 1000, 120);
  const uploadFiles = createUploadMiddleware();
  const uploadProfilePicture = createProfilePictureUploadMiddleware();
  const cookiePrefix = secureCookies ? "__Host-" : "";
  const cookieName = `${cookiePrefix}saundmap_session`;
  const cookieOptions = `Path=/; HttpOnly; SameSite=Lax${secureCookies ? "; Secure" : ""}`;
  const serveStaticFile = express.static(projectRoot, {
    dotfiles: "deny",
    fallthrough: true,
    index: "index.html"
  });

  app.disable("x-powered-by");
  app.use(function securityHeaders(request, response, next) {
    response.set({
      "Referrer-Policy": "strict-origin-when-cross-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(self)"
    });
    if (request.path.startsWith("/api/") &&
        !["GET", "HEAD", "OPTIONS"].includes(request.method) &&
        request.headers.origin) {
      try {
        const requestOrigin = new URL(request.headers.origin).origin;
        const expectedOrigin = new URL(
          `${secureCookies ? "https" : "http"}://${request.headers.host}`
        ).origin;
        if (requestOrigin !== expectedOrigin) {
          sendError(response, 403, "Cross-origin requests are not allowed.");
          return;
        }
      } catch {
        sendError(response, 403, "Invalid request origin.");
        return;
      }
    }
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  app.use(function loadSession(request, response, next) {
    const cookies = parseCookies(request.headers.cookie);
    const token = cookies[cookieName];
    request.sessionTokenHash = token ? hashToken(token) : null;
    request.user = request.sessionTokenHash
      ? database.getSessionUser(request.sessionTokenHash)
      : null;
    next();
  });

  app.use(function servePublicFiles(request, response, next) {
    if (!["GET", "HEAD"].includes(request.method) ||
        (request.path !== "/" && !isAllowedStaticPath(request.path))) {
      next();
      return;
    }
    serveStaticFile(request, response, next);
  });

  app.post("/api/auth/register", async function(request, response) {
    if (isAuthRateLimited(request.socket.remoteAddress || "unknown")) {
      sendError(response, 429, "Too many sign-in attempts. Try again later.");
      return;
    }
    const body = request.body || {};
    if (typeof body.username !== "string" || !/^[A-Za-z0-9_]{3,30}$/.test(body.username)) {
      sendError(response, 400, "Username must be 3-30 characters using letters, numbers, or underscores.");
      return;
    }
    if (typeof body.password !== "string" || body.password.length < 12 || body.password.length > 200) {
      sendError(response, 400, "Password must be between 12 and 200 characters.");
      return;
    }

    const username = body.username.trim();
    const usernameKey = username.toLowerCase();
    if (database.getUserByUsername(usernameKey)) {
      sendError(response, 409, "That username is already taken.");
      return;
    }
    const passwordHash = await hashPassword(body.password);
    let user;
    try {
      user = database.createUser(username, usernameKey, passwordHash);
    } catch (error) {
      if (error.errcode === 2067) {
        sendError(response, 409, "That username is already taken.");
        return;
      }
      throw error;
    }

    const token = randomBytes(32).toString("hex");
    database.createSession(hashToken(token), user.id, new Date(Date.now() + sessionLifetimeMs).toISOString());
    response.set("Set-Cookie", `${cookieName}=${token}; ${cookieOptions}; Max-Age=${sessionLifetimeMs / 1000}`);
    response.status(201).set("Cache-Control", "no-store").json({ user: safeUser(user) });
  });

  app.post("/api/auth/login", async function(request, response) {
    if (isAuthRateLimited(request.socket.remoteAddress || "unknown")) {
      sendError(response, 429, "Too many sign-in attempts. Try again later.");
      return;
    }
    const body = request.body || {};
    if (typeof body.username !== "string" || typeof body.password !== "string") {
      sendError(response, 400, "Username and password are required.");
      return;
    }
    const user = database.getUserByUsername(body.username.trim().toLowerCase());
    if (!user || !(await verifyPassword(body.password, user.password_hash))) {
      sendError(response, 401, "Username or password is incorrect.");
      return;
    }

    const token = randomBytes(32).toString("hex");
    database.createSession(hashToken(token), user.id, new Date(Date.now() + sessionLifetimeMs).toISOString());
    response.set("Set-Cookie", `${cookieName}=${token}; ${cookieOptions}; Max-Age=${sessionLifetimeMs / 1000}`);
    response.set("Cache-Control", "no-store").json({ user: safeUser(user) });
  });

  app.post("/api/auth/logout", function(request, response) {
    if (request.sessionTokenHash) database.deleteSession(request.sessionTokenHash);
    response.set("Set-Cookie", `${cookieName}=; ${cookieOptions}; Max-Age=0`);
    response.set("Cache-Control", "no-store").json({ user: null });
  });

  app.get("/api/auth/me", function(request, response) {
    response.set("Cache-Control", "no-store")
      .json({ user: request.user ? safeUser(request.user) : null });
  });

  app.post("/api/me/profile-picture", function(request, response, next) {
    if (!request.user) {
      sendError(response, 401, "Sign in to add a profile picture.");
      return;
    }
    uploadProfilePicture(request, response, next);
  }, function(request, response) {
    const picture = request.file;
    if (!picture || picture.size === 0) {
      sendError(response, 400, "A profile picture is required.");
      return;
    }
    const imageMimeType = detectImageMimeType(picture.buffer);
    if (!imageMimeType || imageMimeType !== picture.mimetype.toLowerCase()) {
      sendError(response, 415, "The profile picture must be a valid JPEG, PNG, or WebP image.");
      return;
    }
    const user = database.setUserProfilePicture(request.user.id, {
      data: picture.buffer,
      mimeType: imageMimeType
    });
    response.status(201).set("Cache-Control", "no-store").json({ user: safeUser(user) });
  });

  app.get("/api/users/:username/profile-picture", function(request, response) {
    const username = request.params.username;
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
      sendError(response, 404, "Profile picture not found.");
      return;
    }
    const picture = database.getUserProfilePicture(username.toLowerCase());
    if (!picture) {
      sendError(response, 404, "Profile picture not found.");
      return;
    }
    response.set({
      "Cache-Control": "public, max-age=3600",
      "Content-Length": String(picture.size),
      "Content-Type": picture.mime_type,
      "X-Content-Type-Options": "nosniff"
    }).end(picture.data);
  });

  app.get("/api/users/:username/profile", function(request, response) {
    const username = request.params.username;
    if (!/^[A-Za-z0-9_]{3,30}$/.test(username)) {
      sendError(response, 404, "Profile not found.");
      return;
    }
    const profile = database.getPublicProfile(username.toLowerCase());
    if (!profile) {
      sendError(response, 404, "Profile not found.");
      return;
    }
    const user = profile.user;
    response.set("Cache-Control", "no-store").json({
      profile: {
        id: user.id,
        username: user.username,
        createdAt: user.createdAt,
        profilePictureUrl: user.profilePictureSize
          ? `/api/users/${encodeURIComponent(user.username)}/profile-picture?v=${encodeURIComponent(user.profilePictureUpdatedAt || "")}`
          : null,
        songs: profile.songs,
        playlists: profile.playlists,
        favoritesPublic: profile.favoritesPublic,
        favorites: profile.favorites
      }
    });
  });

  app.get("/api/geocode/reverse", async function(request, response) {
    if (isGeocodeRateLimited(request.socket.remoteAddress || "unknown")) {
      sendError(response, 429, "Too many location lookups. Try again later.");
      return;
    }
    const lat = typeof request.query.lat === "string" ? Number(request.query.lat) : NaN;
    const lon = typeof request.query.lon === "string" ? Number(request.query.lon) : NaN;
    if (!Number.isFinite(lat) || lat < -90 || lat > 90 ||
        !Number.isFinite(lon) || lon < -180 || lon > 180) {
      sendError(response, 400, "A valid jittered latitude and longitude are required.");
      return;
    }

    try {
      const city = await geocoder.reverse(lat, lon);
      response.set("Cache-Control", "no-store").json({ city });
    } catch {
      sendError(response, 502, "Could not determine a city or region for this location.");
    }
  });

  app.get("/api/geocode/cities", async function(request, response) {
    if (isCitySearchRateLimited(request.socket.remoteAddress || "unknown")) {
      sendError(response, 429, "Too many city searches. Try again shortly.");
      return;
    }
    const query = typeof request.query.q === "string" ? request.query.q.trim() : "";
    if (query.length < 2 || query.length > 80 ||
        !/[\p{L}\p{N}]/u.test(query) ||
        !/^[\p{L}\p{M}\p{N} .,'’()-]+$/u.test(query)) {
      sendError(response, 400, "Enter a city name using letters, numbers, spaces, apostrophes, or hyphens.");
      return;
    }

    try {
      const cities = await geocoder.searchCities(query);
      response.set("Cache-Control", "no-store").json({ cities });
    } catch {
      sendError(response, 502, "Could not search for cities right now.");
    }
  });

  app.get("/api/search", function(request, response) {
    if (isSearchRateLimited(request.socket.remoteAddress || "unknown")) {
      sendError(response, 429, "Too many searches. Try again shortly.");
      return;
    }
    if (request.query.q !== undefined && typeof request.query.q !== "string") {
      sendError(response, 400, "Provide one search query.");
      return;
    }
    const query = typeof request.query.q === "string"
      ? request.query.q.trim().replace(/^#/, "")
      : "";
    if (query.length > 80) {
      sendError(response, 400, "Search text must be 80 characters or fewer.");
      return;
    }
    response.set("Cache-Control", "no-store").json(
      query ? database.search(query, 5) : { songs: [], users: [], genres: [] }
    );
  });

  app.get("/api/songs/:id/audio", serveMedia(database, "audio"));
  app.get("/api/songs/:id/cover", serveMedia(database, "cover"));

  app.get("/api/songs", function(request, response) {
    response.json({ songs: database.listSongs() });
  });

  app.get("/api/me/songs", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to view your songs.");
      return;
    }
    response.json({ songs: database.listSongsByUser(request.user.id) });
  });

  app.get("/api/me/playlists", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to view your playlists.");
      return;
    }
    const user = database.getUserById(request.user.id);
    response.set("Cache-Control", "no-store").json({
      playlists: database.listUserPlaylists(request.user.id),
      favoriteSongIds: database.listFavoriteSongIds(request.user.id),
      favoritesPublic: Boolean(user.favorites_public)
    });
  });

  app.post("/api/me/playlists", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to create a playlist.");
      return;
    }
    const body = request.body || {};
    if (typeof body.name !== "string" || !body.name.trim() || body.name.trim().length > 60) {
      sendError(response, 400, "Playlist names must be 1-60 characters.");
      return;
    }
    const description = body.description === undefined ? "" : body.description;
    if (typeof description !== "string" || description.length > 300) {
      sendError(response, 400, "Playlist descriptions must be 300 characters or fewer.");
      return;
    }
    try {
      const playlist = database.createPlaylist(request.user.id, body.name.trim(), description.trim());
      response.status(201).set("Cache-Control", "no-store").json({ playlist });
    } catch (error) {
      if (error.errcode === 2067) {
        sendError(response, 409, "You already have a playlist with that name.");
        return;
      }
      throw error;
    }
  });

  app.patch("/api/me/favorites", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to manage your favorites.");
      return;
    }
    if (typeof request.body?.isPublic !== "boolean") {
      sendError(response, 400, "isPublic must be true or false.");
      return;
    }
    database.setFavoritesPublic(request.user.id, request.body.isPublic);
    response.set("Cache-Control", "no-store")
      .json({ favoritesPublic: request.body.isPublic });
  });

  app.post("/api/me/favorites/:songId", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to save favorite songs.");
      return;
    }
    const songId = Number(request.params.songId);
    if (!Number.isSafeInteger(songId) || songId < 1 ||
        !database.addFavorite(request.user.id, songId)) {
      sendError(response, 404, "Song not found.");
      return;
    }
    response.status(201).set("Cache-Control", "no-store").json({ songId });
  });

  app.delete("/api/me/favorites/:songId", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to manage your favorites.");
      return;
    }
    const songId = Number(request.params.songId);
    if (!Number.isSafeInteger(songId) || songId < 1) {
      sendError(response, 404, "Song not found.");
      return;
    }
    database.removeFavorite(request.user.id, songId);
    response.status(204).end();
  });

  app.patch("/api/me/playlists/:playlistId", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to manage your playlists.");
      return;
    }
    const playlistId = Number(request.params.playlistId);
    if (!Number.isSafeInteger(playlistId) || playlistId < 1 ||
        typeof request.body?.isPublic !== "boolean") {
      sendError(response, 400, "A valid playlist ID and isPublic value are required.");
      return;
    }
    if (!database.setPlaylistPublic(request.user.id, playlistId, request.body.isPublic)) {
      sendError(response, 404, "Playlist not found.");
      return;
    }
    response.set("Cache-Control", "no-store")
      .json({ playlist: database.listUserPlaylists(request.user.id).find(function(playlist) {
        return playlist.id === playlistId;
      }) });
  });

  app.delete("/api/me/playlists/:playlistId", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to delete your playlists.");
      return;
    }
    const playlistId = Number(request.params.playlistId);
    if (!Number.isSafeInteger(playlistId) || playlistId < 1 ||
        !database.deletePlaylist(request.user.id, playlistId)) {
      sendError(response, 404, "Playlist not found.");
      return;
    }
    response.status(204).end();
  });

  app.post("/api/me/playlists/:playlistId/songs", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to manage your playlists.");
      return;
    }
    const playlistId = Number(request.params.playlistId);
    const songId = request.body?.songId;
    if (!Number.isSafeInteger(playlistId) || playlistId < 1 ||
        !Number.isSafeInteger(songId) || songId < 1) {
      sendError(response, 400, "A valid playlist ID and song ID are required.");
      return;
    }
    const playlist = database.listUserPlaylists(request.user.id).find(function(item) {
      return item.id === playlistId;
    });
    if (!playlist) {
      sendError(response, 404, "Playlist not found.");
      return;
    }
    database.addSongToPlaylist(request.user.id, playlistId, songId);
    const updatedPlaylist = database.listUserPlaylists(request.user.id).find(function(item) {
      return item.id === playlistId;
    });
    if (!updatedPlaylist.songIds.includes(songId)) {
      sendError(response, 404, "Song not found.");
      return;
    }
    response.status(201).set("Cache-Control", "no-store").json({ playlist: updatedPlaylist });
  });

  app.delete("/api/me/playlists/:playlistId/songs/:songId", function(request, response) {
    if (!request.user) {
      sendError(response, 401, "Sign in to manage your playlists.");
      return;
    }
    const playlistId = Number(request.params.playlistId);
    const songId = Number(request.params.songId);
    if (!Number.isSafeInteger(playlistId) || playlistId < 1 ||
        !Number.isSafeInteger(songId) || songId < 1) {
      sendError(response, 400, "A valid playlist ID and song ID are required.");
      return;
    }
    const playlist = database.listUserPlaylists(request.user.id).find(function(item) {
      return item.id === playlistId;
    });
    if (!playlist) {
      sendError(response, 404, "Playlist not found.");
      return;
    }
    database.removeSongFromPlaylist(request.user.id, playlistId, songId);
    response.status(204).end();
  });

  app.get("/api/users/:id/songs", function(request, response) {
    const userId = Number(request.params.id);
    if (!Number.isSafeInteger(userId) || userId < 1) {
      sendError(response, 404, "User not found.");
      return;
    }
    response.json({ songs: database.listSongsByUser(userId) });
  });

  app.get("/api/genres/:id/songs", function(request, response) {
    const genreId = Number(request.params.id);
    if (!Number.isSafeInteger(genreId) || genreId < 1) {
      sendError(response, 404, "Genre not found.");
      return;
    }
    response.json({ songs: database.listSongsByGenre(genreId) });
  });

  app.post("/api/songs", function(request, response, next) {
    if (!request.user) {
      sendError(response, 401, "Create an account or sign in to publish a song.");
      return;
    }
    uploadFiles(request, response, next);
  }, function(request, response) {
    const validation = validateSong(request.body, request.user.username);
    if (validation.error) {
      sendError(response, 400, validation.error);
      return;
    }

    const audioFile = request.files?.audio?.[0];
    const coverFile = request.files?.cover?.[0];
    if (!audioFile) {
      sendError(response, 400, "An MP3 audio file is required.");
      return;
    }
    if (audioFile.size === 0 || !detectAudioMimeType(audioFile.buffer)) {
      sendError(response, 415, "The audio file does not appear to be a valid MP3.");
      return;
    }
    if (coverFile && coverFile.size > maxCoverBytes) {
      sendError(response, 413, "Cover images must be 5 MiB or smaller.");
      return;
    }
    if (coverFile) {
      const imageMimeType = detectImageMimeType(coverFile.buffer);
      if (!imageMimeType || imageMimeType !== coverFile.mimetype.toLowerCase()) {
        sendError(response, 415, "The cover must be a valid JPEG, PNG, or WebP image.");
        return;
      }
    }

    const song = database.createSong(
      validation.song,
      request.user.id,
      { data: audioFile.buffer, mimeType: "audio/mpeg" },
      coverFile
        ? { data: coverFile.buffer, mimeType: detectImageMimeType(coverFile.buffer) }
        : null
    );
    response.status(201).json({ song: song });
  });

  app.use(function notFound(request, response) {
    sendError(response, 404, "Not found.");
  });

  app.use(function errorHandler(error, request, response, next) {
    if (response.headersSent) {
      next(error);
      return;
    }
    if (error instanceof multer.MulterError) {
      const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
      sendError(response, status, status === 413
        ? "Audio files are limited to 25 MiB; cover and profile images are limited to 5 MiB."
        : "The uploaded files could not be processed.");
      return;
    }
    if (error.status) {
      sendError(response, error.status, error.message);
      return;
    }
    if (error.type === "entity.too.large") {
      sendError(response, 413, "Request body is too large.");
      return;
    }
    console.error("Request error:", error);
    sendError(response, 500, "Internal server error.");
  });

  return app;
}

export function createAppServer(options = {}) {
  return http.createServer(createApp(options));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const database = createDatabase(process.env.DATABASE_PATH || undefined);
  const server = createAppServer({ database });
  const port = Number(process.env.PORT || 3000);
  server.listen(port, function() {
    console.log(`Saundmap running at http://localhost:${port}`);
  });
}
