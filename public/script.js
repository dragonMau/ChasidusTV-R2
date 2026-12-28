// On your own computer, files come from the local test bucket
const MEDIA_BASE = location.hostname === "localhost"
  ? "/media/"
  : "https://media.chasidustv.com/";
const PAGE_TITLE = document.title;

// The admin side is this same page at /admin, with more buttons from admin/admin.js
const IS_ADMIN = location.pathname.startsWith("/admin");
const PAGE = IS_ADMIN ? "/admin" : "/";

const $ = (id) => document.getElementById(id);
// Tells admin.js that something changed on the page
const announce = (name) => document.dispatchEvent(new Event(name));
const copyTemplate = (id) => $(id).content.firstElementChild.cloneNode(true);

let library;         // everything from /api/library
let openGroup;       // the group, playlist and video shown right now
let openPlaylist;
let openVideo;

/* ---------- Finding things in the library ---------- */

function playlistsIn(group) {
  const ids = library.groupPlaylists
    .filter((tie) => tie.group_id === group.id)
    .map((tie) => tie.playlist_id);
  return library.playlists.filter((playlist) => ids.includes(playlist.id));
}

function videosIn(playlist) {
  const ids = library.playlistVideos
    .filter((tie) => tie.playlist_id === playlist.id)
    .map((tie) => tie.video_id);
  return library.videos.filter((video) => ids.includes(video.id));
}

// The first group and playlist that contain this video
function findPlace(video) {
  for (const group of library.groups) {
    for (const playlist of playlistsIn(group)) {
      if (videosIn(playlist).includes(video)) return { group, playlist };
    }
  }
  return {};
}

function isAudio(video) {
  return video.file.toLowerCase().endsWith(".mp3");
}

/* ---------- Drawing the page ---------- */

function drawGroups() {
  $("groups").replaceChildren();
  for (const group of library.groups) {
    const element = copyTemplate("group-template");
    const name = element.querySelector(".group-name");
    element.dataset.group = group.id;
    name.textContent = group.name;
    name.addEventListener("click", () => {
      const isOpen = element.classList.contains("open");
      expandGroup(isOpen ? null : group);
      if (!isOpen) scrollGroupsTo(element);
    });

    for (const playlist of playlistsIn(group)) {
      const button = copyTemplate("playlist-template");
      button.textContent = playlist.name;
      button.dataset.playlist = playlist.id;
      button.addEventListener("click", () => {
        $("search").value = "";
        $("videos").classList.remove("searching");
        showPlaylist(group, playlist);
        $("videos-panel").scrollIntoView({ behavior: "smooth" });
      });
      element.querySelector(".playlists-inner").append(button);
    }
    $("groups").append(element);
  }
  expandGroup(null);
  announce("groups-drawn");
}

// Opens one group and closes all the others (null closes everything)
function expandGroup(group) {
  for (const element of document.querySelectorAll(".group")) {
    const open = element.dataset.group === String(group?.id);
    element.classList.toggle("open", open);
    element.querySelector(".group-name").setAttribute("aria-expanded", open);
    element.querySelector(".playlists").inert = !open; // Tab skips closed groups
  }
}

// Scrolls the groups (not the whole page) until this group or playlist can be seen
let scrollTimer;
function scrollGroupsTo(element) {
  clearTimeout(scrollTimer);
  scrollTimer = setTimeout(() => {
    const box = $("groups").getBoundingClientRect();
    const { top, bottom } = element.getBoundingClientRect();
    let distance = 0;
    if (top < box.top) distance = top - box.top;
    else if (bottom > box.bottom) distance = Math.min(bottom - box.bottom, top - box.top);
    $("groups").scrollBy({ top: distance, behavior: "smooth" });
  }, 350); // after the group has finished sliding open
}

function makeImage(video) {
  const image = document.createElement("img");
  image.loading = "lazy"; // pictures further down load when you scroll to them
  image.alt = "";
  image.src = MEDIA_BASE + video.preview;
  return image;
}

function drawCards(videos) {
  const cards = videos.map((video, index) => {
    const card = copyTemplate("card-template");
    card.href = PAGE + "?v=" + encodeURIComponent(video.id);
    card.dataset.video = video.id;
    card.style.setProperty("--index", Math.min(index, 12)); // cards appear one after another
    card.querySelector(".card-image").append(video.preview ? makeImage(video) : isAudio(video) ? "♪" : "▶");
    card.querySelector(".card-title").textContent = video.title;
    card.querySelector(".card-description").textContent = video.description;
    return card;
  });
  $("videos").replaceChildren(...cards);
  if (cards.length === 0) $("videos").textContent = "Nothing found.";
  markSelected();
  announce("list-drawn");
}

// Writes "Group → Playlist". <bdi> keeps Hebrew and English names from mixing up.
function writePath(element, group, playlist) {
  element.replaceChildren();
  if (!group) return;
  const names = [group.name, playlist.name].map((name) => {
    const bdi = document.createElement("bdi");
    bdi.textContent = name;
    return bdi;
  });
  element.append(names[0], " → ", names[1]);
}

function markSelected() {
  for (const card of document.querySelectorAll(".card")) {
    card.classList.toggle("selected", card.dataset.video === openVideo?.id);
  }
  for (const button of document.querySelectorAll(".playlist")) {
    const groupId = button.closest(".group").dataset.group;
    button.classList.toggle(
      "selected",
      groupId === String(openGroup?.id) && button.dataset.playlist === String(openPlaylist?.id)
    );
  }
}

/* ---------- Opening playlists and videos ---------- */

function showPlaylist(group, playlist) {
  openGroup = group;
  openPlaylist = playlist;
  expandGroup(group);
  scrollGroupsTo(document.querySelector(
    `.group[data-group="${group.id}"] .playlist[data-playlist="${playlist.id}"]`
  ));
  writePath($("videos-title"), group, playlist);
  drawCards(videosIn(playlist));
}

function showVideo(video) {
  openVideo = video;
  showPlaceOf(video);
  $("player-message").textContent = "";
  $("player-box").classList.toggle("audio", isAudio(video));
  $("player").poster = video.preview ? MEDIA_BASE + video.preview : "";
  $("player").src = MEDIA_BASE + encodeURIComponent(video.file);
  showDetails(video);
}

// Stay in the open playlist if the video is there, otherwise go to its own
function showPlaceOf(video) {
  if (openPlaylist && videosIn(openPlaylist).includes(video)) {
    writePath($("player-path"), openGroup, openPlaylist);
    return;
  }
  const { group, playlist } = findPlace(video);
  if (group && !$("search").value) showPlaylist(group, playlist);
  writePath($("player-path"), group, playlist);
}

function showDetails(video) {
  $("video-title").textContent = video.title;
  $("video-description").textContent = video.description;
  $("share").hidden = false;
  $("download").hidden = false;
  $("download").href = "/download/" + encodeURIComponent(video.id);
  markSelected();
  announce("video-shown");
}

// With no video in the address, everyone sees the same one, and it changes weekly
function videoOfTheWeek() {
  const week = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000));
  return library.videos[week % library.videos.length];
}

// The link is wrong, or the video was deleted: say so instead of playing something else
function showMissing() {
  openVideo = undefined;
  $("player").pause();
  $("player").removeAttribute("src");
  $("player").poster = "";
  $("player").load(); // empties the player
  $("player-box").classList.remove("audio", "loading");
  $("player-path").replaceChildren();
  $("player-message").textContent = "";
  $("video-title").textContent = "This video was not found";
  $("video-description").textContent = "It may have been removed. Choose another one below, or search for it.";
  $("share").hidden = true;
  $("download").hidden = true;
  document.title = PAGE_TITLE;

  if (!openPlaylist) {
    const { group, playlist } = findPlace(videoOfTheWeek());
    if (group) showPlaylist(group, playlist); // something to choose from
  }
  markSelected();
  announce("video-missing");
}

function showVideoFromAddress() {
  const address = new URLSearchParams(location.search);
  // Links from the old site look like ?video=group.playlist.video
  const id = address.get("v") ?? address.get("video")?.split(".").pop();
  const video = library.videos.find((video) => video.id === id);
  if (id && !video) {
    showMissing();
    return;
  }
  showVideo(video ?? videoOfTheWeek());
  document.title = video ? `${video.title} – ${PAGE_TITLE}` : PAGE_TITLE;
}

/* ---------- Clicks, search, back button ---------- */

$("videos").addEventListener("click", (event) => {
  const card = event.target.closest(".card");
  // Let the browser handle Ctrl+click and friends (open in a new tab)
  if (!card || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  history.pushState(null, "", card.href);
  showVideoFromAddress();
  $("player").play().catch(() => {}); // the browser may refuse to autoplay
  $("player-panel").scrollIntoView({ behavior: "smooth" });
});

// Phones open their share menu; computers copy the link
$("share").addEventListener("click", async () => {
  const url = `${location.origin}/?v=${encodeURIComponent(openVideo.id)}`;
  const isPhone = matchMedia("(pointer: coarse)").matches;
  if (isPhone && navigator.share) {
    navigator.share({ title: openVideo.title, url }).catch(() => {}); // closed without sharing
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    showLabel("Link copied");
  } catch {
    showLabel("Could not copy");
  }
});

let labelTimer;
function showLabel(text) {
  $("share-label").textContent = text;
  $("share-label").classList.add("visible");
  clearTimeout(labelTimer);
  labelTimer = setTimeout(() => $("share-label").classList.remove("visible"), 2000);
}

$("search").addEventListener("input", () => {
  const text = $("search").value.trim().toLowerCase();
  $("videos").classList.toggle("searching", text !== ""); // no animation on every letter
  if (!text) {
    if (openPlaylist) showPlaylist(openGroup, openPlaylist);
    return;
  }
  $("videos-title").textContent = "Search results";
  drawCards(library.videos.filter((video) =>
    (video.title + " " + video.description).toLowerCase().includes(text)
  ));
});

// Show the spinner while the player is waiting for data
const setLoading = (loading) => () => $("player-box").classList.toggle("loading", loading);
for (const name of ["loadstart", "waiting"]) $("player").addEventListener(name, setLoading(true));
for (const name of ["loadedmetadata", "canplay", "playing", "error"]) $("player").addEventListener(name, setLoading(false));

$("player").addEventListener("error", () => {
  $("player-message").textContent = "This file could not be played.";
});

window.addEventListener("popstate", showVideoFromAddress);

/* ---------- Start ---------- */

async function loadLibrary() {
  const response = await fetch("/api/library");
  if (!response.ok) throw new Error("/api/library: " + response.status);
  library = await response.json();
  announce("library-loaded");
  drawGroups();
}

async function start() {
  await loadLibrary();
  if (library.videos.length > 0) showVideoFromAddress();
  else $("video-title").textContent = "No videos yet.";
}

// Waits until admin.js is ready too
document.addEventListener("DOMContentLoaded", () => {
  start().catch((error) => {
    console.error(error);
    $("video-title").textContent = "Could not load the videos. Please refresh the page.";
  });
});
