const PART_SIZE = 20 * 1024 * 1024; // files are sent in 20 MB pieces
const $ = (id) => document.getElementById(id);

async function api(method, path, body) {
  const isPiece = body instanceof Blob;
  const response = await fetch("/admin/api/" + path, {
    method,
    headers: isPiece ? {} : { "Content-Type": "application/json" },
    body: isPiece ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Error " + response.status);
  return data;
}

// Wi-Fi drops sometimes, so each piece gets a few tries
async function sendPart(path, piece) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await api("PUT", path, piece);
    } catch (error) {
      if (attempt === 5) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 2000));
    }
  }
}

async function upload(file, details) {
  const { uploadId } = await api("POST", "upload/start", { file: file.name, size: file.size });
  try {
    const parts = [];
    for (let start = 0; start < file.size; start += PART_SIZE) {
      const part = parts.length + 1;
      const query = new URLSearchParams({ file: file.name, uploadId, part });
      parts.push(await sendPart("upload/part?" + query, file.slice(start, start + PART_SIZE)));
      showProgress(Math.min(start + PART_SIZE, file.size) / file.size);
    }
    await api("POST", "upload/finish", { file: file.name, uploadId, parts, ...details });
  } catch (error) {
    await api("POST", "upload/cancel", { file: file.name, uploadId }).catch(() => {});
    throw error;
  }
}

function showProgress(fraction) {
  $("progress").value = fraction;
  $("upload-status").textContent = `Uploading: ${Math.round(fraction * 100)}%`;
}

async function loadPlaylists() {
  const response = await fetch("/api/library");
  const library = await response.json();
  $("groups").replaceChildren(...library.groups.map((group) => new Option(group.name, group.name)));
  $("playlists").replaceChildren(
    ...library.playlists.map((playlist) => {
      const groups = library.groups.filter((group) =>
        library.groupPlaylists.some((tie) => tie.group_id === group.id && tie.playlist_id === playlist.id)
      );
      return new Option(`${groups.map((g) => g.name).join(", ")} / ${playlist.name}`, playlist.id);
    })
  );
}

$("file").addEventListener("change", () => {
  const file = $("file").files[0];
  if (file && !$("title").value) $("title").value = file.name.replace(/\.[^.]+$/, "");
});

$("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  $("upload-button").disabled = true;
  $("progress").hidden = false;
  showProgress(0);
  window.onbeforeunload = () => true; // warn before closing the tab mid-upload
  try {
    await upload($("file").files[0], {
      title: $("title").value,
      description: $("description").value,
      playlistIds: [...$("playlists").selectedOptions].map((option) => Number(option.value)),
    });
    $("upload-form").reset();
    $("upload-status").textContent = "Done. It is on the site now.";
  } catch (error) {
    $("upload-status").textContent = "Upload failed: " + error.message;
  }
  window.onbeforeunload = null;
  $("progress").hidden = true;
  $("upload-button").disabled = false;
});

$("playlist-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    await api("POST", "playlists", { name: $("playlist-name").value, group: $("playlist-group").value });
    $("playlist-form").reset();
    $("playlist-status").textContent = "Created.";
    await loadPlaylists();
  } catch (error) {
    $("playlist-status").textContent = error.message;
  }
});

loadPlaylists().catch(() => ($("upload-status").textContent = "Could not load the playlists."));
