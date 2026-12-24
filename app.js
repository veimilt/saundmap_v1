import * as L from "leaflet";
import { maplibreGL } from "https://unpkg.com/@maplibre/maplibre-gl-leaflet@0.1.4/dist/leaflet-maplibre-gl.mjs";
import { setupAuthForm } from "./auth-form.js";
import { jitterCoordinates, placeCityCoordinates } from "./location.js";

const map = L.map("map", { minZoom: 4, maxZoom: 17 }).setView([54, 15], 5);

const mapStyleLayer = maplibreGL({ style: "map-style.json", attributionControl: false }).addTo(map);
const maplibreMap = mapStyleLayer.getMaplibreMap();
const mapColorScheme = window.matchMedia("(prefers-color-scheme: dark)");
const mapPaintByScheme = {
  light: {
    land: { "background-color": "#f279a2" },
    "landcover-base": { "fill-color": "#f279a2" },
    forest: { "fill-color": "#f58db1" },
    grassland: { "fill-color": "#f8a2bf" },
    "landuse-base": { "fill-color": "#f279a2" },
    "residential-landuse": {
      "fill-color": [
        "match",
        ["get", "class"],
        "residential", "#f279a2",
        "commercial", "#f58db1",
        "industrial", "#e96995",
        "hospital", "#f8a2bf",
        "school", "#f58db1",
        "university", "#f8a2bf",
        "cemetery", "#f58db1",
        "#f279a2"
      ]
    },
    parks: { "fill-color": "#f8a2bf", "fill-outline-color": "#e0608b" },
    water: { "fill-color": "#e2e4e7" },
    waterways: { "line-color": "#d3d6da" },
    aeroways: { "line-color": "#ffffff" },
    "road-casings": { "line-color": "#ffffff" },
    roads: { "line-color": "#ffffff" },
    paths: { "line-color": "#ffffff" },
    railways: { "line-color": "#ffffff" },
    boundaries: { "line-color": "#ffffff" },
    buildings: { "fill-color": "#f58db1", "fill-outline-color": "#e0608b" },
    "water-labels": { "text-color": "#777e85", "text-halo-color": "#e2e4e7" },
    "place-labels": { "text-color": "#361326", "text-halo-color": "#fff0f5" },
    "road-labels": { "text-color": "#361326", "text-halo-color": "#fff4ea" }
  },
  dark: {
    land: { "background-color": "#a63d66" },
    "landcover-base": { "fill-color": "#a63d66" },
    forest: { "fill-color": "#b44c73" },
    grassland: { "fill-color": "#c05b80" },
    "landuse-base": { "fill-color": "#a63d66" },
    "residential-landuse": {
      "fill-color": [
        "match",
        ["get", "class"],
        "residential", "#a63d66",
        "commercial", "#b44c73",
        "industrial", "#963358",
        "hospital", "#c05b80",
        "school", "#b44c73",
        "university", "#c05b80",
        "cemetery", "#b44c73",
        "#a63d66"
      ]
    },
    parks: { "fill-color": "#c05b80", "fill-outline-color": "#8f3155" },
    water: { "fill-color": "#0e1114" },
    waterways: { "line-color": "#39444f" },
    aeroways: { "line-color": "#e6afc3" },
    "road-casings": { "line-color": "#e6afc3" },
    roads: { "line-color": "#e6afc3" },
    paths: { "line-color": "#e6afc3" },
    railways: { "line-color": "#e6afc3" },
    boundaries: { "line-color": "#d48da8" },
    buildings: { "fill-color": "#b44c73", "fill-outline-color": "#8f3155" },
    "water-labels": { "text-color": "#a3b2ba", "text-halo-color": "#0e1114" },
    "place-labels": { "text-color": "#fff0f5", "text-halo-color": "#61213f" },
    "road-labels": { "text-color": "#ffe6ef", "text-halo-color": "#61213f" }
  }
};

function applyMapColorScheme(isDark) {
  if (!maplibreMap.isStyleLoaded()) return;
  const paint = mapPaintByScheme[isDark ? "dark" : "light"];
  Object.entries(paint).forEach(function([layerId, properties]) {
    Object.entries(properties).forEach(function([property, value]) {
      maplibreMap.setPaintProperty(layerId, property, value);
    });
  });
}

if (maplibreMap.isStyleLoaded()) {
  applyMapColorScheme(mapColorScheme.matches);
} else {
  maplibreMap.once("load", function() {
    applyMapColorScheme(mapColorScheme.matches);
  });
}
mapColorScheme.addEventListener("change", function(event) {
  applyMapColorScheme(event.matches);
});

map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution("&copy; OpenFreeMap &middot; &copy; OpenMapTiles &middot; &copy; OpenStreetMap contributors");

const mapSearchInput = document.getElementById("map-search");
const recommendationsPanel = document.getElementById("search-recommendations");
const playlistsList = document.getElementById("playlists-list");
const createPlaylistForm = document.getElementById("create-playlist-form");
const playlistLoginPrompt = document.getElementById("playlist-login-prompt");
const playlistFeedback = document.getElementById("playlist-feedback");
const playlistDetail = document.getElementById("playlist-detail");
const playlistDetailTitle = document.getElementById("playlist-detail-title");
const playlistDetailDescription = document.getElementById("playlist-detail-description");
const playlistSongs = document.getElementById("playlist-songs");
const playlistPickerModal = document.getElementById("playlist-picker-modal");
const playlistPickerForm = document.getElementById("playlist-picker-form");
const playlistPickerSelect = document.getElementById("playlist-picker-select");
const playlistPickerFeedback = document.getElementById("playlist-picker-feedback");
const closePlaylistPickerButton = document.getElementById("close-playlist-picker");
const publicProfileModal = document.getElementById("public-profile-modal");
const publicProfileBody = document.getElementById("public-profile-body");
const publicProfileTitle = document.getElementById("public-profile-title");
const closePublicProfileButton = document.getElementById("close-public-profile");
const mySongsList = document.getElementById("my-songs-list");
const uploadForm = document.getElementById("upload-form");
const useLocationButton = document.getElementById("use-location-button");
const locationStatus = document.getElementById("location-status");
const citySearchInput = document.getElementById("city-search");
const citySuggestionsPanel = document.getElementById("city-suggestions");
const openUploadModalButton = document.getElementById("open-upload-modal");
const closeUploadModalButton = document.getElementById("close-upload-modal");
const uploadModal = document.getElementById("song-upload-modal");
const mapAccountButton = document.getElementById("map-account-button");
const mapAccountMenu = document.getElementById("map-account-menu");
const mapAccountIcon = document.getElementById("map-account-icon");
const mapAccountAvatar = document.getElementById("map-account-avatar");
const accountMenuLogin = document.getElementById("account-menu-login");
const accountMenuUsernameLine = document.getElementById("account-menu-username-line");
const backToMapButton = document.getElementById("back-to-map");
const authForm = document.getElementById("auth-form");
const authFeedback = document.getElementById("auth-feedback");
const uploadAuthForm = document.getElementById("upload-auth-form");
const uploadAuthFeedback = document.getElementById("upload-auth-feedback");
const uploadAuthSignedOut = document.getElementById("upload-auth-signed-out");
const uploadFields = document.getElementById("upload-fields");
const uploadArtistNameDisplay = document.getElementById("upload-artist-display");
const uploadGenreInput = document.getElementById("upload-genre-input");
const uploadGenrePills = document.getElementById("upload-genre-pills");
const uploadHashtags = document.getElementById("upload-hashtags");
const uploadGenreFeedback = document.getElementById("upload-genre-feedback");
const accountMenuUsername = document.getElementById("account-menu-username");
const accountMenuFeedback = document.getElementById("account-menu-feedback");
const accountSignedOut = document.getElementById("account-signed-out");
const accountSignedIn = document.getElementById("account-signed-in");
const currentUsername = document.getElementById("current-username");
const profilePictureForm = document.getElementById("profile-picture-form");
const profilePictureFile = document.getElementById("profile-picture-file");
const profilePicturePreview = document.getElementById("profile-picture-preview");
const profilePictureFeedback = document.getElementById("profile-picture-feedback");
const logoutButton = document.getElementById("logout-button");
const accountMenuLogoutButton = document.getElementById("account-menu-logout-button");

const pages = document.querySelectorAll(".page");
const myStuffTabs = document.querySelectorAll(".my-stuff-tab");
const myStuffTabRail = document.querySelector(".my-stuff-tabs");
const myStuffPanels = document.querySelectorAll(".my-stuff-panel");
const mapAccountMenuButtons = document.querySelectorAll("#map-account-menu [data-stuff-tab]");

let allSongs = [];
let userPlaylists = [];
let favoriteSongIds = new Set();
let favoritesPublic = false;
let markers = [];
let lastModalTrigger = null;
let profileReturnFocus = null;
let pendingPlaylistSongId = null;
let activePlaylistKey = null;
let activePublicProfile = null;
let currentUser = null;
let displayedSongs = null;
let uploadGenreTags = [];
let searchTimeout = null;
let searchController = null;
let citySearchTimeout = null;
let citySearchController = null;
let citySearchResults = [];

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, function(character) {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;"
    }[character];
  });
}

async function apiRequest(url, options = {}) {
  const headers = { ...options.headers };
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    ...options,
    headers: headers,
    credentials: "same-origin"
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) {
    const error = new Error(result && result.error ? result.error : "Request failed.");
    error.status = response.status;
    throw error;
  }
  return result;
}

function renderUploadGenres() {
  if (!uploadGenrePills || !uploadHashtags) return;

  uploadGenrePills.replaceChildren();
  uploadGenreTags.forEach(function(tag) {
    const pill = document.createElement("span");
    pill.className = "genre-pill";
    pill.setAttribute("role", "listitem");
    const name = document.createElement("span");
    name.textContent = `#${tag}`;
    const removeButton = document.createElement("button");
    removeButton.type = "button";
    removeButton.setAttribute("aria-label", `Remove genre #${tag}`);
    removeButton.textContent = "×";
    removeButton.addEventListener("click", function() {
      uploadGenreTags = uploadGenreTags.filter(function(item) {
        return item.toLowerCase() !== tag.toLowerCase();
      });
      renderUploadGenres();
      uploadGenreInput.focus();
    });
    pill.append(name, removeButton);
    uploadGenrePills.appendChild(pill);
  });
  uploadHashtags.value = uploadGenreTags.map(function(tag) {
    return `#${tag}`;
  }).join(" ");
}

function addUploadGenre() {
  const value = uploadGenreInput.value.trim();
  if (!value) return true;

  const tag = (value.startsWith("#") ? value.slice(1) : value).normalize("NFKC");
  if (!/^[\p{L}\p{N}_-]{1,32}$/u.test(tag)) {
    uploadGenreFeedback.textContent = "Use only letters, numbers, underscores, and hyphens (up to 32 characters).";
    return false;
  }
  if (uploadGenreTags.some(function(item) {
    return item.toLowerCase() === tag.toLowerCase();
  })) {
    uploadGenreInput.value = "";
    uploadGenreFeedback.textContent = "";
    return true;
  }
  if (uploadGenreTags.length >= 10) {
    uploadGenreFeedback.textContent = "You can add up to 10 genres.";
    return false;
  }

  uploadGenreTags.push(tag);
  uploadGenreInput.value = "";
  uploadGenreFeedback.textContent = "";
  renderUploadGenres();
  return true;
}

function renderAccount() {
  const isSignedIn = Boolean(currentUser);
  if (accountSignedOut && accountSignedIn && currentUsername) {
    accountSignedOut.classList.toggle("hidden", isSignedIn);
    accountSignedIn.classList.toggle("hidden", !isSignedIn);
    if (currentUser) currentUsername.textContent = currentUser.username;
  }
  if (uploadAuthSignedOut && uploadFields) {
    uploadAuthSignedOut.classList.toggle("hidden", isSignedIn);
    uploadFields.disabled = !isSignedIn;
  }
  if (uploadModal) uploadModal.classList.toggle("signed-out", !isSignedIn);
  if (accountMenuUsernameLine) accountMenuUsernameLine.classList.toggle("hidden", !isSignedIn);
  if (currentUser && accountMenuUsername) accountMenuUsername.textContent = currentUser.username;
  if (accountMenuLogin) accountMenuLogin.classList.toggle("hidden", isSignedIn);
  if (accountMenuLogoutButton) accountMenuLogoutButton.classList.toggle("hidden", !isSignedIn);
  if (mapAccountAvatar && mapAccountIcon) {
    const pictureUrl = isSignedIn ? currentUser.profilePictureUrl : null;
    mapAccountAvatar.classList.toggle("hidden", !pictureUrl);
    mapAccountIcon.classList.toggle("hidden", Boolean(pictureUrl));
    if (pictureUrl && mapAccountAvatar.src !== new URL(pictureUrl, window.location.href).href) {
      mapAccountAvatar.src = pictureUrl;
    } else if (!pictureUrl) {
      mapAccountAvatar.removeAttribute("src");
    }
  }
  if (profilePicturePreview) {
    const pictureUrl = isSignedIn ? currentUser.profilePictureUrl : null;
    profilePicturePreview.classList.toggle("hidden", !pictureUrl);
    if (pictureUrl && profilePicturePreview.src !== new URL(pictureUrl, window.location.href).href) {
      profilePicturePreview.src = pictureUrl;
    } else if (!pictureUrl) {
      profilePicturePreview.removeAttribute("src");
    }
  }
  if (uploadArtistNameDisplay) {
    uploadArtistNameDisplay.textContent = currentUser ? currentUser.username : "";
  }
}

function clearAuthFeedback() {
  if (authFeedback) authFeedback.textContent = "";
  if (uploadAuthFeedback) uploadAuthFeedback.textContent = "";
  if (accountMenuFeedback) accountMenuFeedback.textContent = "";
  if (profilePictureFeedback) profilePictureFeedback.textContent = "";
}

async function loadUserCollections() {
  if (!currentUser) {
    userPlaylists = [];
    favoriteSongIds = new Set();
    favoritesPublic = false;
    return;
  }
  const result = await apiRequest("/api/me/playlists");
  userPlaylists = result.playlists;
  favoriteSongIds = new Set(result.favoriteSongIds);
  favoritesPublic = result.favoritesPublic;
}

async function authenticate(action, form, feedback) {
  const username = form.elements.namedItem("username").value.trim();
  const password = form.elements.namedItem("password").value;

  feedback.textContent = "";
  try {
    const result = await apiRequest(`/api/auth/${action}`, {
      method: "POST",
      body: JSON.stringify({ username: username, password: password })
    });
    currentUser = result.user;
    clearAuthFeedback();
    form.reset();
    renderAccount();
    await loadUserCollections();
    renderPlaylists();
    renderSongs(displayedSongs || allSongs);
    feedback.textContent = action === "register"
      ? "Account created and signed in."
      : "Signed in.";
    renderMySongs();
    if (form === uploadAuthForm) {
      document.getElementById("upload-title").focus();
    }
  } catch (error) {
    feedback.textContent = error.message;
  }
}

async function logout(feedback) {
  try {
    await apiRequest("/api/auth/logout", { method: "POST" });
    currentUser = null;
    await loadUserCollections();
    activePlaylistKey = null;
    playlistDetail.classList.add("hidden");
    playlistSongs.innerHTML = "";
    clearAuthFeedback();
    renderAccount();
    renderPlaylists();
    renderSongs(displayedSongs || allSongs);
    renderMySongs();
    feedback.textContent = "Signed out.";
  } catch (error) {
    feedback.textContent = error.message;
  }
}

function isFavorite(songId) {
  return favoriteSongIds.has(songId);
}

function getFavoritesPlaylist() {
  return {
    id: "favorites",
    key: "favorites",
    type: "favorites",
    name: "Favorites",
    description: "Songs you have added to your favorites.",
    songIds: Array.from(favoriteSongIds),
    isPublic: favoritesPublic
  };
}

async function toggleFavorite(songId) {
  if (!currentUser) {
    openUploadModal();
    return;
  }
  const wasFavorite = isFavorite(songId);
  try {
    await apiRequest(`/api/me/favorites/${songId}`, {
      method: wasFavorite ? "DELETE" : "POST"
    });
    if (wasFavorite) favoriteSongIds.delete(songId);
    else favoriteSongIds.add(songId);
    refreshAllViews();
    if (activePublicProfile && !publicProfileModal.classList.contains("hidden")) {
      renderPublicProfile(activePublicProfile);
    }
  } catch (error) {
    if (playlistFeedback) playlistFeedback.textContent = error.message;
  }
}

function clearMarkers() {
  markers.forEach(function(marker) {
    map.removeLayer(marker);
  });
  markers = [];
}

function openSongOnMap(song) {
  showPage("map-page");
  if (mapSearchInput && mapSearchInput.value) {
    mapSearchInput.value = "";
  }
  displayedSongs = allSongs;
  hideRecommendations();
  renderSongs(allSongs);
  map.setView([song.lat, song.lon], 8);

  markers.forEach(function(marker) {
    const markerLatLng = marker.getLatLng();
    if (markerLatLng.lat === song.lat && markerLatLng.lng === song.lon) {
      marker.openPopup();
    }
  });
}

const playlistAddIcon = '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"></path></svg>';
const closeIcon = '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"></path></svg>';

function favoriteIcon(selected) {
  return `<svg class="action-icon" viewBox="0 0 24 24" fill="${selected ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z"></path></svg>`;
}

function createFavoriteButton(song) {
  const button = document.createElement("button");
  button.className = "favorite-button";
  button.type = "button";
  button.innerHTML = favoriteIcon(isFavorite(song.id));
  button.setAttribute("aria-label", isFavorite(song.id) ? "Remove from favorites" : "Add to favorites");
  button.setAttribute("aria-pressed", String(isFavorite(song.id)));

  button.addEventListener("click", function() {
    void toggleFavorite(song.id);
  });

  return button;
}

function createPlaylistAddButton(song) {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "playlist-add-button";
  button.innerHTML = playlistAddIcon;
  button.setAttribute("aria-label", "Add to playlist");
  button.addEventListener("click", function() {
    openPlaylistPicker(song.id);
  });
  return button;
}

function openPlaylistPicker(songId) {
  if (publicProfileModal && !publicProfileModal.classList.contains("hidden")) {
    closePublicProfile();
  }
  if (!currentUser) {
    openUploadModal();
    return;
  }
  pendingPlaylistSongId = songId;
  if (!userPlaylists.length) {
    showPage("my-stuff-page");
    selectMyStuffTab("playlists");
    if (playlistFeedback) {
      playlistFeedback.textContent = "Create a playlist first, then you can add this song to it.";
    }
    document.getElementById("playlist-name").focus();
    return;
  }
  playlistPickerSelect.innerHTML = userPlaylists.map(function(playlist) {
    return `<option value="${playlist.id}">${escapeHtml(playlist.name)}</option>`;
  }).join("");
  playlistPickerFeedback.textContent = "";
  playlistPickerModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  playlistPickerSelect.focus();
}

function closePlaylistPicker() {
  if (!playlistPickerModal || playlistPickerModal.classList.contains("hidden")) return;
  playlistPickerModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  pendingPlaylistSongId = null;
}

function renderSongs(list) {
  clearMarkers();

  list.forEach(function(song) {
    const marker = L.marker([song.lat, song.lon]).addTo(map);
    markers.push(marker);

    const popupGenre = song.genre ? `<div><strong>Genre:</strong> ${escapeHtml(song.genre)}</div>` : "";
    const popupDescription = song.description ? `<p class="song-map-card-description">${escapeHtml(song.description)}</p>` : "";
    const popupCover = songCoverMarkup(song);

    marker.bindPopup(`
      <div class="song-map-card">
        ${popupCover}
        <div class="song-map-card-body">
          <strong class="song-map-card-title">${escapeHtml(song.title)}</strong>
          <div>${song.username
            ? `<button type="button" class="artist-profile-button" data-artist-username="${escapeHtml(song.username)}">${escapeHtml(song.artist)}</button>`
            : escapeHtml(song.artist)}</div>
          <div>${escapeHtml(song.city)}</div>
          ${popupGenre}
          ${popupDescription}
          <audio controls>
            <source src="${escapeHtml(song.file)}" type="audio/mpeg">
            Your browser does not support audio playback.
          </audio>
          <div class="song-card-actions">
            <button type="button" class="favorite-button" data-song-action="favorite" aria-label="${isFavorite(song.id) ? "Remove from favorites" : "Add to favorites"}" aria-pressed="${isFavorite(song.id)}">${favoriteIcon(isFavorite(song.id))}</button>
            <button type="button" class="playlist-add-button" data-song-action="playlist" aria-label="Add to playlist">${playlistAddIcon}</button>
          </div>
        </div>
      </div>
    `, { className: "song-map-popup" });

    marker.on("popupopen", function(event) {
      const popupElement = event.popup.getElement();
      const favoriteButton = popupElement.querySelector('[data-song-action="favorite"]');
      const playlistButton = popupElement.querySelector('[data-song-action="playlist"]');
      const artistButton = popupElement.querySelector("[data-artist-username]");
      const closeButton = popupElement.querySelector(".leaflet-popup-close-button");
      if (closeButton) closeButton.innerHTML = closeIcon;

      favoriteButton.addEventListener("click", function(clickEvent) {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        void toggleFavorite(song.id);
      });
      playlistButton.addEventListener("click", function(clickEvent) {
        clickEvent.preventDefault();
        clickEvent.stopPropagation();
        openPlaylistPicker(song.id);
      });
      if (artistButton) {
        artistButton.addEventListener("click", function(clickEvent) {
          clickEvent.preventDefault();
          clickEvent.stopPropagation();
          void openPublicProfile(artistButton.dataset.artistUsername);
        });
      }
    });
  });

  setTimeout(function() {
    map.invalidateSize();
  }, 100);
}

function hideRecommendations() {
  if (!recommendationsPanel) return;
  recommendationsPanel.classList.add("hidden");
  if (mapSearchInput) mapSearchInput.setAttribute("aria-expanded", "false");
}

function hideCitySuggestions() {
  if (!citySuggestionsPanel) return;
  citySuggestionsPanel.classList.add("hidden");
  if (citySearchInput) citySearchInput.setAttribute("aria-expanded", "false");
}

function showCitySuggestions(cities) {
  citySearchResults = cities;
  if (!citySuggestionsPanel) return;
  if (!cities.length) {
    citySuggestionsPanel.innerHTML = "<p>No cities found.</p>";
  } else {
    citySuggestionsPanel.innerHTML = cities.map(function(city, index) {
      const details = [city.region, city.country].filter(Boolean).join(", ");
      const label = details ? `${city.city}, ${details}` : city.city;
      return `<button type="button" role="option" data-city-index="${index}">${escapeHtml(label)}</button>`;
    }).join("");
  }
  citySuggestionsPanel.classList.remove("hidden");
  citySearchInput.setAttribute("aria-expanded", "true");
}

function selectCityLocation(index) {
  const city = citySearchResults[index];
  if (!city) return;
  const location = placeCityCoordinates(city.lat, city.lon, allSongs);
  document.getElementById("upload-city").value = city.city;
  document.getElementById("upload-lat").value = String(location.lat);
  document.getElementById("upload-lon").value = String(location.lon);
  citySearchInput.value = [city.city, city.region, city.country].filter(Boolean).join(", ");
  locationStatus.textContent = `Location selected: ${city.city}. The point was randomized within 500 m of the city center and placed away from nearby songs when possible.`;
  hideCitySuggestions();
}

function renderRecommendations(results) {
  if (!recommendationsPanel) return;
  const groups = [
    {
      title: "Songs",
      type: "song",
      items: results.songs,
      label: function(song) {
        return `${song.title} — ${song.artist} · ${song.city}`;
      }
    },
    {
      title: "Users",
      type: "user",
      items: results.users,
      label: function(user) {
        return `${user.username} · ${user.songCount} songs`;
      }
    },
    {
      title: "Genres",
      type: "genre",
      items: results.genres,
      label: function(genre) {
        return `#${genre.name} · ${genre.songCount} songs`;
      }
    }
  ].filter(function(group) {
    return group.items.length > 0;
  });

  if (!groups.length) {
    recommendationsPanel.innerHTML = "<p>No recommendations found.</p>";
  } else {
    recommendationsPanel.innerHTML = groups.map(function(group) {
      return `
        <section role="group" aria-label="${group.title}">
          <h2>${group.title}</h2>
          ${group.items.map(function(item) {
            return `<button type="button" role="option" data-search-type="${group.type}" data-id="${item.id}">${escapeHtml(group.label(item))}</button>`;
          }).join("")}
        </section>
      `;
    }).join("");
  }

  recommendationsPanel.classList.remove("hidden");
  mapSearchInput.setAttribute("aria-expanded", "true");
}

async function selectRecommendation(type, id, label) {
  hideRecommendations();
  mapSearchInput.value = label;

  if (type === "song") {
    const song = allSongs.find(function(item) {
      return item.id === id;
    });
    if (song) openSongOnMap(song);
    return;
  }

  try {
    const endpoint = type === "user" ? `/api/users/${id}/songs` : `/api/genres/${id}/songs`;
    const result = await apiRequest(endpoint);
    displayedSongs = result.songs;
    renderSongs(displayedSongs);
    showPage("map-page");
    if (displayedSongs.length > 1) {
      map.fitBounds(L.latLngBounds(displayedSongs.map(function(song) {
        return [song.lat, song.lon];
      })), { maxZoom: 8, padding: [40, 40] });
    } else if (displayedSongs.length === 1) {
      map.setView([displayedSongs[0].lat, displayedSongs[0].lon], 8);
    }
  } catch (error) {
    recommendationsPanel.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
    recommendationsPanel.classList.remove("hidden");
    mapSearchInput.setAttribute("aria-expanded", "true");
  }
}

function songCoverMarkup(song) {
  const imageUrl = song.coverUrl || "/images/saundmap-logo.svg";
  const altText = song.coverUrl ? song.title : "Saundmap";
  return `<img class="song-cover" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(altText)}">`;
}

function getPlaylistByKey(key) {
  if (key === "favorites") return getFavoritesPlaylist();
  if (key.startsWith("user:")) {
    const playlistId = Number(key.slice(5));
    const playlist = userPlaylists.find(function(item) {
      return item.id === playlistId;
    });
    return playlist ? { ...playlist, key: key, type: "user" } : null;
  }
  return null;
}

function renderPlaylistDetail(playlist) {
  if (!playlistDetail || !playlistDetailTitle || !playlistDetailDescription || !playlistSongs) return;

  playlistSongs.innerHTML = "";
  playlistDetail.classList.remove("hidden");
  playlistDetailTitle.textContent = playlist.name;
  playlistDetailDescription.textContent = playlist.description;

  const songsInPlaylist = playlist.songIds
    .map(function(songId) {
      return allSongs.find(function(song) {
        return song.id === songId;
      });
    })
    .filter(function(song) {
      return song;
    });

  if (songsInPlaylist.length === 0) {
    const emptyMessage = playlist.type === "favorites"
      ? "You have not added any favorites yet."
      : "This playlist has no songs yet.";
    playlistSongs.innerHTML = `<p>${emptyMessage}</p>`;
    return;
  }

  songsInPlaylist.forEach(function(song) {
    const card = document.createElement("div");
    card.className = "playlist-song-card";

    card.innerHTML = `
      ${songCoverMarkup(song)}
      <h4>${escapeHtml(song.title)}</h4>
      <p><strong>Artist:</strong> ${
        song.username
          ? `<button type="button" class="artist-profile-button" data-artist-username="${escapeHtml(song.username)}">${escapeHtml(song.artist)}</button>`
          : escapeHtml(song.artist)
      }</p>
      <p><strong>City:</strong> ${escapeHtml(song.city)}</p>
      ${song.genre ? `<p><strong>Genre:</strong> ${escapeHtml(song.genre)}</p>` : ""}
      ${song.description ? `<p>${escapeHtml(song.description)}</p>` : ""}
      <button type="button" class="map-button">View on map</button>
    `;

    const mapButton = card.querySelector(".map-button");
    mapButton.addEventListener("click", function() {
      openSongOnMap(song);
    });

    card.appendChild(createFavoriteButton(song));
    card.appendChild(createPlaylistAddButton(song));
    const profileButton = card.querySelector("[data-artist-username]");
    if (profileButton) {
      profileButton.addEventListener("click", function() {
        void openPublicProfile(profileButton.dataset.artistUsername);
      });
    }
    if (playlist.type === "user") {
      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "remove-button";
      removeButton.textContent = "Remove from playlist";
      removeButton.addEventListener("click", function() {
        void removeSongFromPlaylist(playlist.id, song.id);
      });
      card.appendChild(removeButton);
    }
    playlistSongs.appendChild(card);
  });
}

function renderPlaylistCard(playlist, type) {
  const card = document.createElement("div");
  card.className = "playlist-card";
  card.dataset.playlistKey = playlist.key;
  card.innerHTML = `
    <h3>${escapeHtml(playlist.name)}</h3>
    <p>${escapeHtml(playlist.description || "")}</p>
    <p><strong>Songs:</strong> ${playlist.songIds.length}</p>
    <div class="playlist-card-actions"></div>
  `;
  const actions = card.querySelector(".playlist-card-actions");
  const openButton = document.createElement("button");
  openButton.type = "button";
  openButton.className = "playlist-toggle-button";
  openButton.textContent = activePlaylistKey === playlist.key ? "Close playlist" : "Open playlist";
  openButton.setAttribute("aria-expanded", String(activePlaylistKey === playlist.key));
  openButton.setAttribute("aria-controls", "playlist-detail");
  openButton.addEventListener("click", function() {
    activePlaylistKey = activePlaylistKey === playlist.key ? null : playlist.key;
    renderPlaylists();
    const updatedButton = Array.from(playlistsList.querySelectorAll(".playlist-toggle-button"))
      .find(function(button) {
        return button.closest(".playlist-card").dataset.playlistKey === playlist.key;
      });
    if (updatedButton) updatedButton.focus();
  });
  actions.appendChild(openButton);

  if (type === "user" || type === "favorites") {
    const visibilityLabel = document.createElement("label");
    visibilityLabel.className = "visibility-toggle";
    visibilityLabel.innerHTML = `
      <input type="checkbox" ${playlist.isPublic ? "checked" : ""}>
      <span>Show on public profile</span>
    `;
    visibilityLabel.querySelector("input").addEventListener("change", function(event) {
      void setPlaylistVisibility(playlist, type, event.target.checked);
    });
    actions.appendChild(visibilityLabel);
  }

  if (type === "user") {
    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className = "remove-button";
    deleteButton.textContent = "Delete playlist";
    deleteButton.addEventListener("click", function() {
      void deletePlaylist(playlist.id);
    });
    actions.appendChild(deleteButton);
  }

  playlistsList.appendChild(card);
  if (activePlaylistKey === playlist.key) {
    renderPlaylistDetail(playlist);
    card.appendChild(playlistDetail);
  }
}

function renderPlaylists() {
  if (!playlistsList) return;

  playlistsList.innerHTML = "";
  playlistDetail.classList.add("hidden");
  playlistSongs.innerHTML = "";
  if (playlistLoginPrompt) playlistLoginPrompt.classList.toggle("hidden", Boolean(currentUser));
  if (createPlaylistForm) createPlaylistForm.classList.toggle("hidden", !currentUser);
  if (currentUser) {
    renderPlaylistCard(getFavoritesPlaylist(), "favorites");
    userPlaylists.forEach(function(playlist) {
      renderPlaylistCard({ ...playlist, key: `user:${playlist.id}`, type: "user" }, "user");
    });
  } else {
    activePlaylistKey = null;
    playlistDetail.classList.add("hidden");
    playlistSongs.innerHTML = "";
  }
  if (activePlaylistKey && !getPlaylistByKey(activePlaylistKey)) {
    activePlaylistKey = null;
    playlistDetail.classList.add("hidden");
    playlistSongs.innerHTML = "";
  }
}

async function setPlaylistVisibility(playlist, type, isPublic) {
  try {
    if (type === "favorites") {
      await apiRequest("/api/me/favorites", {
        method: "PATCH",
        body: JSON.stringify({ isPublic: isPublic })
      });
      favoritesPublic = isPublic;
    } else {
      await apiRequest(`/api/me/playlists/${playlist.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isPublic: isPublic })
      });
      const currentPlaylist = userPlaylists.find(function(item) {
        return item.id === playlist.id;
      });
      if (currentPlaylist) currentPlaylist.isPublic = isPublic;
    }
    if (playlistFeedback) playlistFeedback.textContent = "";
    refreshAllViews();
  } catch (error) {
    if (playlistFeedback) playlistFeedback.textContent = error.message;
    renderPlaylists();
  }
}

async function createPlaylist(event) {
  event.preventDefault();
  const formData = new FormData(createPlaylistForm);
  try {
    const result = await apiRequest("/api/me/playlists", {
      method: "POST",
      body: JSON.stringify({
        name: formData.get("name"),
        description: formData.get("description")
      })
    });
    await loadUserCollections();
    createPlaylistForm.reset();
    if (playlistFeedback) playlistFeedback.textContent = "Playlist created.";
    renderPlaylists();
    if (pendingPlaylistSongId !== null) {
      openPlaylistPicker(pendingPlaylistSongId);
    }
  } catch (error) {
    if (playlistFeedback) playlistFeedback.textContent = error.message;
  }
}

async function deletePlaylist(playlistId) {
  const playlist = userPlaylists.find(function(item) {
    return item.id === playlistId;
  });
  if (!playlist || !window.confirm(`Delete the playlist “${playlist.name}”?`)) return;
  try {
    await apiRequest(`/api/me/playlists/${playlistId}`, { method: "DELETE" });
    userPlaylists = userPlaylists.filter(function(item) {
      return item.id !== playlistId;
    });
    if (activePlaylistKey === `user:${playlistId}`) {
      activePlaylistKey = null;
      playlistDetail.classList.add("hidden");
    }
    renderPlaylists();
  } catch (error) {
    if (playlistFeedback) playlistFeedback.textContent = error.message;
  }
}

async function removeSongFromPlaylist(playlistId, songId) {
  try {
    await apiRequest(`/api/me/playlists/${playlistId}/songs/${songId}`, { method: "DELETE" });
    await loadUserCollections();
    refreshAllViews();
  } catch (error) {
    if (playlistFeedback) playlistFeedback.textContent = error.message;
  }
}

async function addSongToSelectedPlaylist(event) {
  event.preventDefault();
  if (pendingPlaylistSongId === null) return;
  const playlistId = Number(playlistPickerSelect.value);
  try {
    await apiRequest(`/api/me/playlists/${playlistId}/songs`, {
      method: "POST",
      body: JSON.stringify({ songId: pendingPlaylistSongId })
    });
    await loadUserCollections();
    refreshAllViews();
    playlistPickerFeedback.textContent = "Song added to playlist.";
  } catch (error) {
    playlistPickerFeedback.textContent = error.message;
  }
}

function renderPublicSongCards(songs) {
  if (!songs.length) return "<p>No songs yet.</p>";
  return `<div class="public-profile-songs">${songs.map(function(song) {
    return `
      <article class="public-profile-song">
        ${songCoverMarkup(song)}
        <div>
          <h4>${escapeHtml(song.title)}</h4>
          <p>${escapeHtml(song.artist)} · ${escapeHtml(song.city)}</p>
        </div>
        <button type="button" class="map-button" data-public-song-id="${song.id}">View on map</button>
        <div class="song-card-actions" data-public-song-actions="${song.id}"></div>
      </article>
    `;
  }).join("")}</div>`;
}

function renderPublicProfile(profile) {
  activePublicProfile = profile;
  publicProfileTitle.textContent = `${profile.username} — artist profile`;
  const avatar = profile.profilePictureUrl
    ? `<img class="public-profile-avatar" src="${escapeHtml(profile.profilePictureUrl)}" alt="Profile picture">`
    : `<div class="public-profile-avatar-placeholder" aria-hidden="true">${escapeHtml(profile.username.slice(0, 1).toUpperCase())}</div>`;
  const playlistMarkup = profile.playlists.length
    ? profile.playlists.map(function(playlist) {
        const songs = playlist.songIds
          .map(function(songId) {
            return allSongs.find(function(song) {
              return song.id === songId;
            });
          })
          .filter(Boolean);
        return `
          <section class="public-profile-playlist">
            <h4>${escapeHtml(playlist.name)}</h4>
            <p>${escapeHtml(playlist.description || "")}</p>
            ${renderPublicSongCards(songs)}
          </section>
        `;
      }).join("")
    : "<p>No public playlists.</p>";

  publicProfileBody.innerHTML = `
    <div class="public-profile-heading">
      ${avatar}
      <div><h3>${escapeHtml(profile.username)}</h3><p>Artist on Saundmap</p></div>
    </div>
    <section>
      <h3>Songs</h3>
      ${renderPublicSongCards(profile.songs)}
    </section>
    <section>
      <h3>Public playlists</h3>
      ${playlistMarkup}
    </section>
    ${profile.favoritesPublic ? `
      <section>
        <h3>Public favorites</h3>
        ${renderPublicSongCards(profile.favorites)}
      </section>
    ` : ""}
  `;
  publicProfileBody.querySelectorAll("[data-public-song-id]").forEach(function(button) {
    button.addEventListener("click", function() {
      const song = allSongs.find(function(item) {
        return item.id === Number(button.dataset.publicSongId);
      });
      if (song) {
        closePublicProfile();
        openSongOnMap(song);
      }
    });
  });
  publicProfileBody.querySelectorAll("[data-public-song-actions]").forEach(function(container) {
    const song = allSongs.find(function(item) {
      return item.id === Number(container.dataset.publicSongActions);
    });
    if (song) {
      container.appendChild(createFavoriteButton(song));
      container.appendChild(createPlaylistAddButton(song));
    }
  });
}

async function openPublicProfile(username) {
  profileReturnFocus = document.activeElement;
  publicProfileModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  publicProfileTitle.textContent = `${username} — artist profile`;
  publicProfileBody.innerHTML = "<p>Loading profile…</p>";
  closePublicProfileButton.focus();
  try {
    const result = await apiRequest(`/api/users/${encodeURIComponent(username)}/profile`);
    renderPublicProfile(result.profile);
  } catch (error) {
    publicProfileBody.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
  }
}

function closePublicProfile() {
  if (!publicProfileModal || publicProfileModal.classList.contains("hidden")) return;
  publicProfileModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  if (profileReturnFocus && typeof profileReturnFocus.focus === "function") {
    profileReturnFocus.focus();
  }
  activePublicProfile = null;
}

function renderMySongs() {
  if (!mySongsList) return;

  mySongsList.innerHTML = "";

  const uploadedSongs = currentUser
    ? allSongs.filter(function(song) {
        return song.userId === currentUser.id;
      })
    : [];

  if (uploadedSongs.length === 0) {
    mySongsList.innerHTML = "<p>You have not published any songs yet.</p>";
    return;
  }

  uploadedSongs.forEach(function(song) {
    const card = document.createElement("div");
    card.className = "my-song-card";

    card.innerHTML = `
      ${songCoverMarkup(song)}
      <h4>${escapeHtml(song.title)}</h4>
      <p><strong>Artist:</strong> ${escapeHtml(song.artist)}</p>
      <p><strong>City:</strong> ${escapeHtml(song.city)}</p>
      <p><strong>Genre:</strong> ${escapeHtml(song.genre || "-")}</p>
      <p>${escapeHtml(song.description || "")}</p>
      <button class="map-button">View on map</button>
    `;

    const mapButton = card.querySelector(".map-button");
    mapButton.addEventListener("click", function() {
      openSongOnMap(song);
    });

    mySongsList.appendChild(card);
    card.appendChild(createFavoriteButton(song));
    card.appendChild(createPlaylistAddButton(song));
  });
}

function openUploadModal() {
  if (!uploadModal) return;

  if (publicProfileModal && !publicProfileModal.classList.contains("hidden")) {
    closePublicProfile();
  }
  lastModalTrigger = document.activeElement;
  uploadModal.classList.remove("hidden");
  document.body.classList.add("modal-open");
  document.getElementById(currentUser ? "upload-title" : "upload-auth-username").focus();
}

function closeUploadModal() {
  if (!uploadModal || uploadModal.classList.contains("hidden")) return;

  uploadModal.classList.add("hidden");
  document.body.classList.remove("modal-open");
  if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
    lastModalTrigger.focus();
  }
}

function handleUploadModalKeydown(event) {
  if (event.key === "Escape") {
    if (publicProfileModal && !publicProfileModal.classList.contains("hidden")) {
      closePublicProfile();
    } else if (playlistPickerModal && !playlistPickerModal.classList.contains("hidden")) {
      closePlaylistPicker();
    } else if (uploadModal && !uploadModal.classList.contains("hidden")) {
      closeUploadModal();
    } else if (mapAccountMenu && !mapAccountMenu.classList.contains("hidden")) {
      closeMapAccountMenu();
      mapAccountButton.focus();
    }
    return;
  }

  if (!uploadModal || uploadModal.classList.contains("hidden")) return;
  if (event.key !== "Tab") return;

  const focusableElements = Array.from(uploadModal.querySelectorAll(
    "button:not(:disabled), input:not(:disabled), textarea:not(:disabled)"
  )).filter(function(element) {
    return !element.closest(".hidden");
  });
  const firstElement = focusableElements[0];
  const lastElement = focusableElements[focusableElements.length - 1];

  if (event.shiftKey && document.activeElement === firstElement) {
    event.preventDefault();
    lastElement.focus();
  } else if (!event.shiftKey && document.activeElement === lastElement) {
    event.preventDefault();
    firstElement.focus();
  }
}

function refreshAllViews() {
  renderSongs(displayedSongs || allSongs);
  renderPlaylists();
  renderMySongs();
}

function updateMyStuffTabIndicator() {
  const activeTab = document.querySelector(".my-stuff-tab.active");
  if (!myStuffTabRail || !activeTab || !activeTab.offsetWidth) return;

  myStuffTabRail.style.setProperty("--tab-indicator-x", `${activeTab.offsetLeft}px`);
  myStuffTabRail.style.setProperty("--tab-indicator-width", `${activeTab.offsetWidth}px`);
  myStuffTabRail.classList.add("has-indicator");
}

function selectMyStuffTab(tabName) {
  const selectedTab = document.querySelector(`.my-stuff-tab[data-stuff-tab="${tabName}"]`);
  if (!selectedTab) return;

  myStuffTabs.forEach(function(tab) {
    const isSelected = tab === selectedTab;
    tab.classList.toggle("active", isSelected);
    tab.setAttribute("aria-selected", String(isSelected));
    tab.tabIndex = isSelected ? 0 : -1;
  });
  updateMyStuffTabIndicator();

  const selectedPanelId = selectedTab.getAttribute("aria-controls");
  myStuffPanels.forEach(function(panel) {
    panel.classList.toggle("hidden", panel.id !== selectedPanelId);
  });

  if (tabName === "published") renderMySongs();
  if (tabName === "playlists") renderPlaylists();
  return selectedTab;
}

function closeMapAccountMenu() {
  if (!mapAccountMenu || !mapAccountButton) return;

  mapAccountMenu.classList.add("hidden");
  mapAccountButton.setAttribute("aria-expanded", "false");
}

function showPage(pageId) {
  pages.forEach(function(page) {
    page.classList.remove("active-page");
  });

  const selectedPage = document.getElementById(pageId);
  if (selectedPage) {
    selectedPage.classList.add("active-page");
  }

  if (pageId === "map-page") {
    setTimeout(function() {
      map.invalidateSize();
    }, 100);
  }

  if (pageId === "my-stuff-page") {
    updateMyStuffTabIndicator();
    renderPlaylists();
    renderMySongs();
  }
}

if (myStuffTabRail && typeof ResizeObserver !== "undefined") {
  const tabResizeObserver = new ResizeObserver(updateMyStuffTabIndicator);
  tabResizeObserver.observe(myStuffTabRail);
  myStuffTabs.forEach(function(tab) {
    tabResizeObserver.observe(tab);
  });
}

myStuffTabs.forEach(function(tab) {
  tab.addEventListener("click", function() {
    selectMyStuffTab(tab.getAttribute("data-stuff-tab"));
  });

  tab.addEventListener("keydown", function(event) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;

    event.preventDefault();
    const tabs = Array.prototype.slice.call(myStuffTabs);
    const currentIndex = tabs.indexOf(tab);
    const offset = event.key === "ArrowRight" ? 1 : -1;
    const nextTab = tabs[(currentIndex + offset + tabs.length) % tabs.length];
    selectMyStuffTab(nextTab.getAttribute("data-stuff-tab"));
    nextTab.focus();
  });
});

mapAccountMenuButtons.forEach(function(button) {
  button.addEventListener("click", function(event) {
    event.preventDefault();
    const tabName = button.getAttribute("data-stuff-tab");
    showPage("my-stuff-page");
    const selectedTab = selectMyStuffTab(tabName);
    closeMapAccountMenu();
    if (selectedTab) selectedTab.focus();
  });
});

if (mapAccountButton && mapAccountMenu) {
  mapAccountButton.addEventListener("click", function() {
    const isOpening = mapAccountMenu.classList.contains("hidden");
    mapAccountMenu.classList.toggle("hidden", !isOpening);
    mapAccountButton.setAttribute("aria-expanded", String(isOpening));
  });

  document.addEventListener("click", function(event) {
    if (!mapAccountMenu.contains(event.target) && !mapAccountButton.contains(event.target)) {
      closeMapAccountMenu();
    }
  });
}

if (backToMapButton) {
  backToMapButton.addEventListener("click", function() {
    showPage("map-page");
  });
}

selectMyStuffTab("profile");
renderAccount();

Promise.all([
  apiRequest("/api/songs").then(function(result) {
    return result.songs;
  }),
  apiRequest("/api/auth/me")
])
  .then(async function(results) {
    allSongs = results[0];
    displayedSongs = allSongs;
    currentUser = results[1].user;
    await loadUserCollections();

    renderAccount();
    renderSongs(allSongs);
    renderPlaylists();
    renderMySongs();
  })
  .catch(function(error) {
    console.error("Data loading error:", error);
  });

if (mapSearchInput) {
  mapSearchInput.addEventListener("input", function() {
    clearTimeout(searchTimeout);
    if (searchController) searchController.abort();
    const query = mapSearchInput.value.trim();
    if (!query) {
      hideRecommendations();
      return;
    }

    hideRecommendations();
    searchTimeout = setTimeout(async function() {
      searchController = new AbortController();
      try {
        const result = await apiRequest(`/api/search?q=${encodeURIComponent(query)}`, {
          signal: searchController.signal
        });
        renderRecommendations(result);
      } catch (error) {
        if (error.name === "AbortError") return;
        recommendationsPanel.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
        recommendationsPanel.classList.remove("hidden");
        mapSearchInput.setAttribute("aria-expanded", "true");
      }
    }, 220);
  });

  mapSearchInput.addEventListener("keydown", function(event) {
    if (event.key === "ArrowDown" && recommendationsPanel &&
        !recommendationsPanel.classList.contains("hidden")) {
      const firstRecommendation = recommendationsPanel.querySelector("button");
      if (firstRecommendation) {
        event.preventDefault();
        firstRecommendation.focus();
      }
    } else if (event.key === "Escape") {
      hideRecommendations();
    }
  });
}

if (recommendationsPanel) {
  recommendationsPanel.addEventListener("click", function(event) {
    const button = event.target.closest("button[data-search-type]");
    if (!button) return;
    selectRecommendation(
      button.dataset.searchType,
      Number(button.dataset.id),
      button.textContent.split(" · ")[0]
    );
  });
}

document.addEventListener("click", function(event) {
  if (recommendationsPanel && !recommendationsPanel.contains(event.target) &&
      !mapSearchInput.contains(event.target)) {
    hideRecommendations();
  }
  if (citySuggestionsPanel && !citySuggestionsPanel.contains(event.target) &&
      !citySearchInput.contains(event.target)) {
    hideCitySuggestions();
  }
});

if (useLocationButton) {
  useLocationButton.addEventListener("click", async function() {
    const cityField = document.getElementById("upload-city");
    const latitudeField = document.getElementById("upload-lat");
    const longitudeField = document.getElementById("upload-lon");
    citySearchInput.value = "";
    clearTimeout(citySearchTimeout);
    hideCitySuggestions();
    if (citySearchController) citySearchController.abort();
    cityField.value = "";
    latitudeField.value = "";
    longitudeField.value = "";
    useLocationButton.disabled = true;
    citySearchInput.disabled = true;
    locationStatus.textContent = "Getting and randomizing your location…";

    try {
      if (!navigator.geolocation) throw new Error("Your browser does not support geolocation.");
      const position = await new Promise(function(resolve, reject) {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: false,
          maximumAge: 0,
          timeout: 15000
        });
      });
      const approximate = jitterCoordinates(
        position.coords.latitude,
        position.coords.longitude,
        2000
      );
      const params = new URLSearchParams({
        lat: String(approximate.lat),
        lon: String(approximate.lon)
      });
      const result = await apiRequest(`/api/geocode/reverse?${params}`);
      cityField.value = result.city;
      latitudeField.value = String(approximate.lat);
      longitudeField.value = String(approximate.lon);
      locationStatus.textContent = `Location selected: ${result.city}. The map pin was randomized within a 2 km radius.`;
    } catch (error) {
      locationStatus.textContent = error.code === 1
        ? "Location permission was denied. Allow location access in your browser and try again."
        : error.code === 2 || error.code === 3
          ? "Could not determine your location. Try again."
          : error.message;
    } finally {
      useLocationButton.disabled = false;
      citySearchInput.disabled = false;
    }
  });
}

if (citySearchInput) {
  citySearchInput.addEventListener("input", function() {
    clearTimeout(citySearchTimeout);
    if (citySearchController) citySearchController.abort();
    document.getElementById("upload-city").value = "";
    document.getElementById("upload-lat").value = "";
    document.getElementById("upload-lon").value = "";
    locationStatus.textContent = "Choose a location before publishing your song.";

    const query = citySearchInput.value.trim();
    if (query.length < 2) {
      hideCitySuggestions();
      return;
    }

    citySearchTimeout = setTimeout(async function() {
      citySearchController = new AbortController();
      try {
        const result = await apiRequest(`/api/geocode/cities?q=${encodeURIComponent(query)}`, {
          signal: citySearchController.signal
        });
        showCitySuggestions(result.cities);
      } catch (error) {
        if (error.name === "AbortError") return;
        showCitySuggestions([]);
        citySuggestionsPanel.innerHTML = `<p>${escapeHtml(error.message)}</p>`;
      }
    }, 500);
  });

  citySearchInput.addEventListener("keydown", function(event) {
    if (event.key === "ArrowDown" && citySuggestionsPanel &&
        !citySuggestionsPanel.classList.contains("hidden")) {
      const firstCity = citySuggestionsPanel.querySelector("button");
      if (firstCity) {
        event.preventDefault();
        firstCity.focus();
      }
    } else if (event.key === "Escape") {
      hideCitySuggestions();
    }
  });
}

if (citySuggestionsPanel) {
  citySuggestionsPanel.addEventListener("click", function(event) {
    const button = event.target.closest("button[data-city-index]");
    if (button) selectCityLocation(Number(button.dataset.cityIndex));
  });
}

if (openUploadModalButton) {
  openUploadModalButton.addEventListener("click", function() {
    openUploadModal();
  });
}

if (authForm) {
  setupAuthForm(authForm, document.getElementById("account-auth-heading"), authFeedback, {
    login: "Sign in",
    register: "Create account"
  }, authenticate);
}

if (uploadAuthForm) {
  setupAuthForm(uploadAuthForm, document.getElementById("upload-auth-heading"), uploadAuthFeedback, {
    login: "Sign in to publish",
    register: "Create an account to publish"
  }, authenticate);
}

if (logoutButton) {
  logoutButton.addEventListener("click", function() {
    logout(authFeedback);
  });
}

if (profilePictureForm) {
  profilePictureForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    if (!profilePictureFile.files.length) return;
    try {
      const result = await apiRequest("/api/me/profile-picture", {
        method: "POST",
        body: new FormData(profilePictureForm)
      });
      currentUser = result.user;
      profilePictureForm.reset();
      renderAccount();
      profilePictureFeedback.textContent = "Profile picture updated.";
    } catch (error) {
      profilePictureFeedback.textContent = error.message;
    }
  });
}

if (!window.CSS?.supports("field-sizing", "content")) {
  const textareas = document.querySelectorAll("#upload-form textarea, #create-playlist-form textarea");
  function resizeTextarea(textarea) {
    textarea.style.height = "auto";
    if (!textarea.getClientRects().length) return;
    const style = window.getComputedStyle(textarea);
    const borders = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
    textarea.style.height = `${textarea.scrollHeight + borders}px`;
  }

  textareas.forEach(function(textarea) {
    textarea.addEventListener("input", function() {
      resizeTextarea(textarea);
    });
    textarea.form.addEventListener("reset", function(event) {
      requestAnimationFrame(function() {
        if (!event.defaultPrevented) resizeTextarea(textarea);
      });
    });
    if (typeof ResizeObserver !== "undefined") {
      let width = 0;
      new ResizeObserver(function(entries) {
        const newWidth = entries[0].contentRect.width;
        if (newWidth !== width) {
          width = newWidth;
          resizeTextarea(textarea);
        }
      }).observe(textarea);
    }
  });
  window.addEventListener("resize", function() {
    textareas.forEach(resizeTextarea);
  });
}

if (createPlaylistForm) {
  createPlaylistForm.addEventListener("submit", function(event) {
    void createPlaylist(event);
  });
}

if (playlistPickerForm) {
  playlistPickerForm.addEventListener("submit", function(event) {
    void addSongToSelectedPlaylist(event);
  });
}

if (closePlaylistPickerButton) {
  closePlaylistPickerButton.addEventListener("click", closePlaylistPicker);
}

if (playlistPickerModal) {
  playlistPickerModal.addEventListener("click", function(event) {
    if (event.target === playlistPickerModal) closePlaylistPicker();
  });
}

if (closePublicProfileButton) {
  closePublicProfileButton.addEventListener("click", closePublicProfile);
}

if (publicProfileModal) {
  publicProfileModal.addEventListener("click", function(event) {
    if (event.target === publicProfileModal) closePublicProfile();
  });
}

if (accountMenuLogoutButton) {
  accountMenuLogoutButton.addEventListener("click", function() {
    logout(accountMenuFeedback);
  });
}

if (closeUploadModalButton) {
  closeUploadModalButton.addEventListener("click", closeUploadModal);
}

if (uploadModal) {
  uploadModal.addEventListener("click", function(event) {
    if (event.target === uploadModal) {
      closeUploadModal();
    }
  });
}

document.addEventListener("keydown", handleUploadModalKeydown);

if (uploadGenreInput) {
  uploadGenreInput.addEventListener("keydown", function(event) {
    if (event.isComposing || (event.key !== "Enter" && event.key !== " ")) return;
    if (event.key === "Enter" && !uploadGenreInput.value.trim()) return;

    event.preventDefault();
    addUploadGenre();
  });
}

if (uploadForm) {
  uploadForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    if (uploadGenreInput.value.trim() && !addUploadGenre()) {
      uploadGenreInput.focus();
      return;
    }

    if (!document.getElementById("upload-city").value ||
        !document.getElementById("upload-lat").value ||
        !document.getElementById("upload-lon").value) {
      locationStatus.textContent = "Choose a location before publishing your song.";
      useLocationButton.focus();
      return;
    }

    const song = new FormData(uploadForm);
    if (!document.getElementById("upload-cover").files.length) {
      song.delete("cover");
    }

    try {
      const result = await apiRequest("/api/songs", {
        method: "POST",
        body: song
      });
      allSongs.push(result.song);
      displayedSongs = allSongs;
      if (mapSearchInput) mapSearchInput.value = "";
      refreshAllViews();

      uploadForm.reset();
      uploadGenreTags = [];
      renderUploadGenres();
      locationStatus.textContent = "Choose a location before publishing your song.";
      hideCitySuggestions();
      closeUploadModal();
      openSongOnMap(result.song);
    } catch (error) {
      if (error.status === 401) {
        currentUser = null;
        await loadUserCollections();
        activePlaylistKey = null;
        playlistDetail.classList.add("hidden");
        playlistSongs.innerHTML = "";
        renderAccount();
        renderPlaylists();
        renderSongs(displayedSongs || allSongs);
        openUploadModal();
      } else {
        alert(error.message);
      }
    }
  });
}

window.addEventListener("resize", function() {
  if (document.getElementById("map-page").classList.contains("active-page")) {
    setTimeout(function() {
      map.invalidateSize();
    }, 100);
  }
});