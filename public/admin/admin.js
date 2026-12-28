// Adds the edit controls to the normal page. script.js runs first,
// so its functions and variables (library, openVideo, showPlaylist...) work here too.

/* ---------- Put the controls from controls.html in their places ---------- */

document.querySelector("header").after($("admin-bar"));
$("download").before($("edit-video"), $("take-picture"), $("delete-video"));
$("video-description").after($("video-form"));
$("groups").after($("new-buttons"));

// the pencil sits right after the playlist's name
const heading = document.createElement("div");
heading.className = "list-heading";
$("videos-title").before(heading);
heading.append($("videos-title"), $("edit-playlist"));

/* ---------- Unsorted things ---------- */

// Videos in no playlist, and playlists in no group, can't be reached on the normal site.
// Here they get a made-up group. Real ids start from 1, so 0 is free.
document.addEventListener("library-loaded", () => {
  const sortedVideos = new Set(library.playlistVideos.map((tie) => tie.video_id));
  const sortedPlaylists = new Set(library.groupPlaylists.map((tie) => tie.playlist_id));
  const videos = library.videos.filter((video) => !sortedVideos.has(video.id));
  const playlists = library.playlists.filter((playlist) => !sortedPlaylists.has(playlist.id));

  if (videos.length > 0) {
    const noPlaylist = { id: 0, name: "Videos without a playlist" };
    library.playlists.push(noPlaylist);
    playlists.push(noPlaylist);
    for (const video of videos) library.playlistVideos.push({ playlist_id: 0, video_id: video.id });
  }
  if (playlists.length > 0) {
    library.groups.push({ id: 0, name: "Unsorted" });
    for (const playlist of playlists) library.groupPlaylists.push({ group_id: 0, playlist_id: playlist.id });
  }
});

/* ---------- After every change ---------- */

// Loads everything again, but stays in the same place and doesn't stop the player
async function refresh() {
  const wasInList = openPlaylist && videosIn(openPlaylist).includes(openVideo);
  const [groupId, playlistId, videoId] = [openGroup?.id, openPlaylist?.id, openVideo?.id];

  await loadLibrary();
  openGroup = library.groups.find((group) => group.id === groupId);
  openPlaylist = openGroup && playlistsIn(openGroup).find((playlist) => playlist.id === playlistId);
  openVideo = library.videos.find((video) => video.id === videoId);

  if ($("search").value) $("search").dispatchEvent(new Event("input"));
  else if (openPlaylist) showPlaylist(openGroup, openPlaylist);

  if (!videoId) return; // "not found" is showing, leave it there
  if (openVideo) {
    if (wasInList || !openPlaylist) {
      showPlaceOf(openVideo);
    } else {
      const { group, playlist } = findPlace(openVideo);
      writePath($("player-path"), group, playlist);
    }
    showDetails(openVideo);
  } else if (library.videos.length > 0) {
    history.replaceState(null, "", PAGE);
    showVideoFromAddress();
  } else {
    location.reload(); // the last video was deleted
  }
}

// Runs save() with the form's buttons switched off, and shows the error if it fails
async function submitForm(form, save) {
  const message = form.querySelector(".message");
  const buttons = form.querySelectorAll("button");
  message.textContent = "";
  for (const button of buttons) button.disabled = true;
  try {
    await save();
    return true;
  } catch (error) {
    message.textContent = error.message;
    return false;
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

/* ---------- Video ---------- */

const videoForm = $("video-form");

function showVideoForm(show) {
  videoForm.hidden = !show;
  $("video-title").hidden = show;
  $("video-description").hidden = show;
  $("edit-video").hidden = show;
}

document.addEventListener("video-shown", () => {
  showVideoForm(false);
  $("delete-video").hidden = false;
  $("take-picture").hidden = isAudio(openVideo);
  $("normal-site").href = "/?v=" + encodeURIComponent(openVideo.id);
});

document.addEventListener("video-missing", () => {
  showVideoForm(false);
  for (const id of ["edit-video", "take-picture", "delete-video"]) $(id).hidden = true;
  $("normal-site").href = "/";
});

$("edit-video").addEventListener("click", () => {
  const playlistIds = library.playlistVideos
    .filter((tie) => tie.video_id === openVideo.id)
    .map((tie) => tie.playlist_id);
  videoForm.elements.title.value = openVideo.title;
  videoForm.elements.description.value = openVideo.description;
  videoForm.querySelector(".message").textContent = "";
  fillChecks(videoForm.querySelector(".checks"), playlistChoices(library), playlistIds);
  showVideoForm(true);
  videoForm.elements.title.focus();
});

videoForm.querySelector(".cancel").addEventListener("click", () => showVideoForm(false));

videoForm.addEventListener("submit", (event) => {
  event.preventDefault();
  submitForm(videoForm, async () => {
    await api("PUT", "videos/" + encodeURIComponent(openVideo.id), {
      title: videoForm.elements.title.value,
      description: videoForm.elements.description.value,
      playlistIds: getChecked(videoForm.querySelector(".checks")),
    });
    await refresh();
  });
});

// The player's own picture can't be copied, because it comes from media.chasidustv.com.
// /download is on this site, so the picture is made from there.
$("take-picture").addEventListener("click", async () => {
  const id = encodeURIComponent(openVideo.id);
  $("take-picture").disabled = true;
  showLabel("Making the picture…");
  try {
    const picture = await makePicture("/download/" + id, $("player").currentTime);
    await api("PUT", "previews/" + id, picture);
    await refresh();
    showLabel("Picture saved");
  } catch (error) {
    $("player-message").textContent = "Could not save the picture: " + error.message;
  }
  $("take-picture").disabled = false;
});

$("delete-video").addEventListener("click", async () => {
  const video = openVideo;
  if (!confirm(`Delete "${video.title}"?\n\nThe file is deleted for good. This cannot be undone.`)) return;
  $("delete-video").disabled = true;
  try {
    await api("DELETE", "videos/" + encodeURIComponent(video.id));
    await refresh();
    showStorage();
  } catch (error) {
    $("player-message").textContent = "Could not delete: " + error.message;
  }
  $("delete-video").disabled = false;
});

/* ---------- Playlists and groups ---------- */

const nameForm = $("name-form");
let editing; // what the window is open for: { kind: "playlists" or "groups", item }

// Without an item it makes a new one
function openDialog(kind, item, groupIds = []) {
  editing = { kind, item };
  const word = kind === "playlists" ? "playlist" : "group";
  $("dialog-title").textContent = (item ? "Edit " : "New ") + word;
  $("dialog-delete").hidden = !item;
  $("dialog-groups").hidden = kind !== "playlists";
  nameForm.elements.name.value = item?.name ?? "";
  nameForm.querySelector(".message").textContent = "";
  fillChecks(nameForm.querySelector(".checks"), library.groups.filter((group) => group.id !== 0), groupIds);
  $("name-dialog").showModal();
}

document.addEventListener("groups-drawn", () => {
  for (const element of document.querySelectorAll(".group")) {
    const group = library.groups.find((group) => String(group.id) === element.dataset.group);
    if (group.id === 0) continue;
    const button = copyTemplate("edit-group-template");
    button.addEventListener("click", () => openDialog("groups", group));
    element.querySelector(".group-name").after(button);
  }
});

document.addEventListener("list-drawn", () => {
  $("edit-playlist").hidden = !openPlaylist?.id || $("search").value.trim() !== "";
});

$("edit-playlist").addEventListener("click", () => {
  const groupIds = library.groupPlaylists
    .filter((tie) => tie.playlist_id === openPlaylist.id)
    .map((tie) => tie.group_id);
  openDialog("playlists", openPlaylist, groupIds);
});

$("new-group").addEventListener("click", () => openDialog("groups"));
$("new-playlist").addEventListener("click", () => openDialog("playlists", null, [openGroup?.id]));

nameForm.querySelector(".cancel").addEventListener("click", () => $("name-dialog").close());

nameForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const { kind, item } = editing;
  const saved = await submitForm(nameForm, async () => {
    const body = { name: nameForm.elements.name.value };
    if (kind === "playlists") body.groupIds = getChecked(nameForm.querySelector(".checks"));
    const { id } = await (item ? api("PUT", `${kind}/${item.id}`, body) : api("POST", kind, body));
    await refresh();
    if (kind === "playlists" && !item) openNewPlaylist(id);
  });
  if (saved) $("name-dialog").close();
});

function openNewPlaylist(id) {
  const playlist = library.playlists.find((playlist) => playlist.id === id);
  const group = library.groups.find((group) => playlistsIn(group).includes(playlist));
  $("search").value = "";
  showPlaylist(group, playlist);
}

$("dialog-delete").addEventListener("click", async () => {
  const { kind, item } = editing;
  const rest = kind === "playlists" ? "The videos in it stay." : "The playlists in it stay.";
  if (!confirm(`Delete "${item.name}"?\n\n${rest}`)) return;
  const deleted = await submitForm(nameForm, async () => {
    await api("DELETE", `${kind}/${item.id}`);
    await refresh();
  });
  if (deleted) $("name-dialog").close();
});

/* ---------- Search and storage ---------- */

// Pasting a link into the search opens that video
$("search").addEventListener("input", () => {
  const id = $("search").value.match(/[?&]v=([^&#\s]+)/)?.[1];
  const video = id && library.videos.find((video) => video.id === decodeURIComponent(id));
  if (!video) return;
  $("search").value = "";
  $("videos").classList.remove("searching");
  if (openPlaylist) showPlaylist(openGroup, openPlaylist);
  history.pushState(null, "", PAGE + "?v=" + encodeURIComponent(video.id));
  showVideoFromAddress();
});

async function showStorage() {
  const { used, limit } = await api("GET", "storage");
  $("storage").textContent = `${(used / 1e9).toFixed(2)} of ${limit / 1e9} GB used`;
}

showStorage().catch((error) => ($("storage").textContent = error.message));
