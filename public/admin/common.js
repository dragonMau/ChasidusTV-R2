// Used by both the admin page and the upload page

async function api(method, path, body) {
  const isPiece = body instanceof Blob;
  const response = await fetch("/admin/api/" + path, {
    method,
    headers: isPiece ? {} : { "Content-Type": "application/json" },
    body: isPiece ? body : JSON.stringify(body),
  });
  // An expired login answers with a login page instead of our data
  const data = await response.json().catch(() => null);
  if (!data) throw new Error("No proper answer. Refresh the page, you may need to log in again.");
  if (!response.ok) throw new Error(data.error ?? "Error " + response.status);
  return data;
}

const nextEvent = (element, name) =>
  new Promise((resolve, reject) => {
    element.addEventListener(name, resolve, { once: true });
    element.addEventListener("error", () => reject(new Error("Could not read the video")), { once: true });
    setTimeout(() => reject(new Error("The video took too long to load")), 30000);
  });

// Makes a small .jpg of one moment of a video. Without a time it takes one
// a fifth of the way in, because videos often start with a black screen.
async function makePicture(address, time) {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  video.preload = "auto";
  video.src = address;
  try {
    await nextEvent(video, "loadeddata");
    const seeked = nextEvent(video, "seeked");
    video.currentTime = time ?? video.duration / 5;
    await seeked;

    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = Math.round((640 * video.videoHeight) / video.videoWidth);
    canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.8));
  } finally {
    video.removeAttribute("src"); // stop loading the rest
    video.load();
  }
}

// Fills a .checks box. items: [{ id, name }], checkedIds: which ones start checked
function fillChecks(box, items, checkedIds = []) {
  box.replaceChildren(...items.map((item) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    const name = document.createElement("bdi");
    input.type = "checkbox";
    input.value = item.id;
    input.checked = checkedIds.includes(item.id);
    name.textContent = item.name;
    label.append(input, name);
    return label;
  }));
}

function getChecked(box) {
  return [...box.querySelectorAll("input:checked")].map((input) => Number(input.value));
}

// Playlist names repeat between groups, so show "Group / Playlist"
function playlistChoices(library) {
  return library.playlists
    .filter((playlist) => playlist.id !== 0)
    .map((playlist) => {
      const groups = library.groups.filter((group) => group.id !== 0 &&
        library.groupPlaylists.some((tie) => tie.group_id === group.id && tie.playlist_id === playlist.id)
      );
      const groupNames = groups.map((group) => group.name).join(", ") || "no group";
      return { id: playlist.id, groupNames, name: `${groupNames} / ${playlist.name}` };
    })
    .sort((a, b) => a.groupNames.localeCompare(b.groupNames)); // months stay in order inside a group
}
