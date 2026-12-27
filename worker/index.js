import { getUser } from "./auth.js";
import { handleAdmin } from "./admin.js";
import { serveLocalMedia } from "./local-media.js";

async function getLibrary(db) {
  const [videos, playlists, groups, playlistVideos, groupPlaylists] = await db.batch([
    db.prepare("SELECT id, title, description, file FROM videos ORDER BY file"),
    db.prepare("SELECT id, name FROM playlists ORDER BY name"),
    db.prepare("SELECT id, name FROM groups ORDER BY name"),
    db.prepare("SELECT playlist_id, video_id FROM playlist_videos"),
    db.prepare("SELECT group_id, playlist_id FROM group_playlists"),
  ]);
  return {
    videos: videos.results,
    playlists: playlists.results,
    groups: groups.results,
    playlistVideos: playlistVideos.results,
    groupPlaylists: groupPlaylists.results,
  };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/api/library") {
      return Response.json(await getLibrary(env.DB));
    }

    if (url.pathname.startsWith("/admin/api/")) {
      const user = await getUser(request, env);
      if (!user) return Response.json({ error: "Not logged in" }, { status: 403 });
      return handleAdmin(request, env, url);
    }

    if (url.hostname === "localhost" && url.pathname.startsWith("/media/")) {
      return serveLocalMedia(request, env, url);
    }

    return new Response("Not found", { status: 404 });
  },
};
