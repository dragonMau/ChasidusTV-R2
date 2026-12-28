import { error } from "./error.js";

// "ties" are the rows that say which video is in which playlist,
// and which playlist is in which group. Saving replaces all of them at once.

const tieVideo = (env, videoId, playlistIds) => [
  env.DB.prepare("DELETE FROM playlist_videos WHERE video_id = ?").bind(videoId),
  ...playlistIds.map((playlistId) =>
    env.DB.prepare("INSERT INTO playlist_videos (playlist_id, video_id) VALUES (?, ?)")
      .bind(playlistId, videoId)
  ),
];

const tiePlaylist = (env, playlistId, groupIds) => [
  env.DB.prepare("DELETE FROM group_playlists WHERE playlist_id = ?").bind(playlistId),
  ...groupIds.map((groupId) =>
    env.DB.prepare("INSERT INTO group_playlists (group_id, playlist_id) VALUES (?, ?)")
      .bind(groupId, playlistId)
  ),
];

/* ---------- Videos ---------- */

export async function editVideo(request, env, id) {
  const { title, description, playlistIds } = await request.json();
  if (!title?.trim()) return error(400, "Title is missing");
  if (!Array.isArray(playlistIds)) return error(400, "Playlists are missing");

  const video = await env.DB.prepare("SELECT 1 FROM videos WHERE id = ?").bind(id).first();
  if (!video) return error(404, "This video no longer exists");

  await env.DB.batch([
    env.DB.prepare("UPDATE videos SET title = ?, description = ? WHERE id = ?")
      .bind(title.trim(), description?.trim() ?? "", id),
    ...tieVideo(env, id, playlistIds),
  ]);
  return Response.json({ id });
}

export async function deleteVideo(env, id) {
  const video = await env.DB.prepare("SELECT file, preview FROM videos WHERE id = ?").bind(id).first();
  if (!video) return error(404, "This video no longer exists");

  // The file goes first: if something fails halfway, the video is still listed
  // and Delete can be pressed again
  await env.MEDIA.delete([video.file, video.preview].filter(Boolean));
  await env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(id).run();
  return Response.json({ id });
}

/* ---------- Playlists ---------- */

// Without an id it creates a new playlist
export async function savePlaylist(request, env, id) {
  const { name, groupIds } = await request.json();
  if (!name?.trim()) return error(400, "Name is missing");
  if (!Array.isArray(groupIds)) return error(400, "Groups are missing");

  const saved = id
    ? await env.DB.prepare("UPDATE playlists SET name = ? WHERE id = ? RETURNING id")
        .bind(name.trim(), id).first()
    : await env.DB.prepare("INSERT INTO playlists (name) VALUES (?) RETURNING id")
        .bind(name.trim()).first();
  if (!saved) return error(404, "This playlist no longer exists");

  await env.DB.batch(tiePlaylist(env, saved.id, groupIds));
  return Response.json({ id: saved.id });
}

// The database removes the ties by itself (ON DELETE CASCADE). The videos stay.
export async function deletePlaylist(env, id) {
  await env.DB.prepare("DELETE FROM playlists WHERE id = ?").bind(id).run();
  return Response.json({ id });
}

/* ---------- Groups ---------- */

// Without an id it creates a new group
export async function saveGroup(request, env, id) {
  const name = (await request.json()).name?.trim();
  if (!name) return error(400, "Name is missing");

  const same = await env.DB.prepare("SELECT id FROM groups WHERE name = ?").bind(name).first();
  if (same && String(same.id) !== id) return error(409, "There is already a group with that name");

  const saved = id
    ? await env.DB.prepare("UPDATE groups SET name = ? WHERE id = ? RETURNING id").bind(name, id).first()
    : await env.DB.prepare("INSERT INTO groups (name) VALUES (?) RETURNING id").bind(name).first();
  if (!saved) return error(404, "This group no longer exists");
  return Response.json({ id: saved.id });
}

// The playlists stay
export async function deleteGroup(env, id) {
  await env.DB.prepare("DELETE FROM groups WHERE id = ?").bind(id).run();
  return Response.json({ id });
}
