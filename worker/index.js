import { getUser } from "./auth.js";
import { handleAdmin } from "./admin.js";
import { sendFile, downloadVideo } from "./send-file.js";

// Playlists named after a month go in the order of the Jewish year, the rest after them by name.
// Only the start of the name matters, so "Adar", "Adar 1" and "Adar 5774" all count as Adar.
const MONTHS = [
  ["tishrey", "tishrei"], ["cheshvan"], ["kislev"], ["tevet"], ["shevat"], ["adar"],
  ["nisan"], ["iyar"], ["sivan"], ["tamuz", "tammuz"], ["av"], ["elul"],
];

function monthNumber(name) {
  const firstWord = name.trim().toLowerCase().split(/[\s_-]/)[0];
  const index = MONTHS.findIndex((spellings) => spellings.includes(firstWord));
  return index === -1 ? MONTHS.length : index;
}

const byMonth = (a, b) =>
  monthNumber(a.name) - monthNumber(b.name) || a.name.localeCompare(b.name, undefined, { numeric: true });

async function getLibrary(db) {
  const [videos, playlists, groups, playlistVideos, groupPlaylists] = await db.batch([
    db.prepare("SELECT id, title, description, file, preview FROM videos ORDER BY file"),
    db.prepare("SELECT id, name FROM playlists"),
    db.prepare("SELECT id, name FROM groups ORDER BY name"),
    db.prepare("SELECT playlist_id, video_id FROM playlist_videos"),
    db.prepare("SELECT group_id, playlist_id FROM group_playlists"),
  ]);
  return {
    videos: videos.results,
    playlists: playlists.results.sort(byMonth),
    groups: groups.results,
    playlistVideos: playlistVideos.results,
    groupPlaylists: groupPlaylists.results,
  };
}

// /admin is the normal page plus the edit controls from public/admin/
async function getAdminPage(env, url) {
  const page = await env.ASSETS.fetch(new URL("/", url));
  const controls = await env.ASSETS.fetch(new URL("/admin/controls", url));
  const html = await controls.text();
  const css = '<link rel="stylesheet" href="/admin/admin.css">';

  const result = new HTMLRewriter()
    .on("head", { element: (head) => { head.append(css, { html: true }); } })
    .on("body", { element: (body) => { body.append(html, { html: true }); } })
    .transform(page);
  return new Response(result.body, {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" },
  });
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

    if (request.method === "GET" && (url.pathname === "/admin" || url.pathname === "/admin/")) {
      return getAdminPage(env, url);
    }

    if (request.method === "GET" && url.pathname.startsWith("/download/")) {
      return downloadVideo(request, env, decodeURIComponent(url.pathname.slice("/download/".length)));
    }

    // Only for `npx wrangler dev`. On the real site media.chasidustv.com sends the files.
    if (url.hostname === "localhost" && url.pathname.startsWith("/media/")) {
      return sendFile(request, env, decodeURIComponent(url.pathname.slice("/media/".length)));
    }

    return new Response("Not found", { status: 404 });
  },
};
