import { error } from "./error.js";
import { startUpload, uploadPart, finishUpload, cancelUpload, getStorage } from "./upload.js";
import { editVideo, deleteVideo, savePlaylist, deletePlaylist, saveGroup, deleteGroup } from "./edit.js";
import { savePreview } from "./preview.js";

export async function handleAdmin(request, env, url) {
  // Block changes sent from other websites using someone's login.
  // (Browsers don't send Origin with GET, and GET changes nothing.)
  if (request.method !== "GET" && request.headers.get("Origin") !== url.origin) {
    return error(403, "Wrong origin");
  }

  // "/admin/api/videos/abc" → what = "videos", id = "abc"
  const [what, id] = url.pathname.slice("/admin/api/".length).split("/").map(decodeURIComponent);

  try {
    if (what === "upload") {
      switch (`${request.method} ${id}`) {
        case "POST start":  return await startUpload(request, env);
        case "PUT part":    return await uploadPart(request, env, url);
        case "POST finish": return await finishUpload(request, env);
        case "POST cancel": return await cancelUpload(request, env);
      }
      return error(404, "Not found");
    }

    switch (`${request.method} ${what}${id ? "/id" : ""}`) {
      case "GET storage":         return await getStorage(env);
      case "PUT videos/id":       return await editVideo(request, env, id);
      case "DELETE videos/id":    return await deleteVideo(env, id);
      case "PUT previews/id":     return await savePreview(request, env, id);
      case "POST playlists":      return await savePlaylist(request, env);
      case "PUT playlists/id":    return await savePlaylist(request, env, id);
      case "DELETE playlists/id": return await deletePlaylist(env, id);
      case "POST groups":         return await saveGroup(request, env);
      case "PUT groups/id":       return await saveGroup(request, env, id);
      case "DELETE groups/id":    return await deleteGroup(env, id);
    }
    return error(404, "Not found");
  } catch (e) {
    console.error(e);
    return error(500, "Server error: " + e.message);
  }
}
