const PART_SIZE = 20 * 1024 * 1024; // files are sent in 20 MB pieces
const $ = (id) => document.getElementById(id);
let picture; // a promise: the preview picture of the chosen file, or null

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
    return await api("POST", "upload/finish", { file: file.name, uploadId, parts, ...details });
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
  fillChecks($("playlists"), playlistChoices(await response.json()));
}

$("file").addEventListener("change", () => {
  const file = $("file").files[0];
  if (file && !$("title").value) $("title").value = file.name.replace(/\.[^.]+$/, "");
  picture = showPicture(file);
});

async function showPicture(file) {
  $("picture").hidden = true;
  if (!file?.type.startsWith("video/")) return null;
  const address = URL.createObjectURL(file);
  try {
    const made = await makePicture(address);
    if ($("file").files[0] === file) { // not if another file was chosen meanwhile
      $("picture").src = URL.createObjectURL(made);
      $("picture").hidden = false;
    }
    return made;
  } catch (error) {
    console.error(error); // the video can still be uploaded without a picture
    return null;
  } finally {
    URL.revokeObjectURL(address);
  }
}

$("upload-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const playlistIds = getChecked($("playlists"));
  if (playlistIds.length === 0) {
    $("upload-status").textContent = "Choose at least one playlist.";
    return;
  }
  $("upload-button").disabled = true;
  $("progress").hidden = false;
  showProgress(0);
  const thisPicture = picture; // choosing another file during the upload changes the other one
  window.onbeforeunload = () => true; // warn before closing the tab mid-upload
  try {
    const { id } = await upload($("file").files[0], {
      title: $("title").value,
      description: $("description").value,
      playlistIds,
    });
    let note = "";
    const made = await thisPicture;
    if (made) await api("PUT", "previews/" + id, made).catch(() => (note = "The picture was not saved. "));
    $("upload-form").reset();
    $("picture").hidden = true;
    const link = document.createElement("a");
    link.href = "/admin?v=" + id;
    link.textContent = "Open it";
    $("upload-status").replaceChildren("Done. It is on the site now. " + note, link);
  } catch (error) {
    $("upload-status").textContent = "Upload failed: " + error.message;
  }
  window.onbeforeunload = null;
  $("progress").hidden = true;
  $("upload-button").disabled = false;
});

loadPlaylists().catch(() => ($("upload-status").textContent = "Could not load the playlists."));
