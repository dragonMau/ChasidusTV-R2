const MAX_TOTAL_BYTES = 9.5e9; // stay inside R2's free 10 GB
const TYPES = { mp4: "video/mp4", mp3: "audio/mpeg" };

const error = (status, message) => Response.json({ error: message }, { status });

async function bucketSize(bucket) {
  let total = 0;
  let cursor;
  do {
    const page = await bucket.list({ cursor });
    for (const object of page.objects) total += object.size;
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return total;
}

// Step 1: check the file is allowed and open an upload in R2
async function startUpload(request, env) {
  const { file, size } = await request.json();
  const type = TYPES[String(file).split(".").pop().toLowerCase()];
  if (!type) return error(400, "Only .mp4 and .mp3 files are allowed");
  if (file.includes("/") || file.length > 200) return error(400, "Bad file name");
  if (!(size > 0)) return error(400, "The file is empty");
  if (await env.MEDIA.head(file)) return error(409, "A file with this name already exists");
  if ((await bucketSize(env.MEDIA)) + size > MAX_TOTAL_BYTES) {
    return error(507, "Not enough space left in the 9.5 GB limit");
  }

  const upload = await env.MEDIA.createMultipartUpload(file, {
    httpMetadata: { contentType: type },
  });
  return Response.json({ uploadId: upload.uploadId });
}

// Step 2 (repeated): save one piece of the file
async function uploadPart(request, env, url) {
  const file = url.searchParams.get("file");
  const uploadId = url.searchParams.get("uploadId");
  const number = Number(url.searchParams.get("part"));
  const upload = env.MEDIA.resumeMultipartUpload(file, uploadId);
  return Response.json(await upload.uploadPart(number, request.body));
}

// Step 3: join the pieces and add the video to the database
async function finishUpload(request, env) {
  const { file, uploadId, parts, title, description, playlistIds } = await request.json();
  if (!title?.trim()) return error(400, "Title is missing");
  if (!playlistIds?.length) return error(400, "Choose at least one playlist");

  const object = await env.MEDIA.resumeMultipartUpload(file, uploadId).complete(parts);
  const id = crypto.randomUUID().slice(0, 8);
  try {
    // batch = all of these succeed, or none of them
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO videos (id, title, description, file, size) VALUES (?, ?, ?, ?, ?)"
      ).bind(id, title.trim(), description ?? "", file, object.size),
      ...playlistIds.map((playlistId) =>
        env.DB.prepare(
          "INSERT INTO playlist_videos (playlist_id, video_id) VALUES (?, ?)"
        ).bind(playlistId, id)
      ),
    ]);
  } catch (e) {
    await env.MEDIA.delete(file); // don't leave a file that no video points to
    throw e;
  }
  return Response.json({ id });
}

async function cancelUpload(request, env) {
  const { file, uploadId } = await request.json();
  await env.MEDIA.resumeMultipartUpload(file, uploadId).abort();
  return Response.json({ ok: true });
}

// Creates the group too, if there is no group with that name yet
async function createPlaylist(request, env) {
  const body = await request.json();
  const name = body.name?.trim();
  const group = body.group?.trim();
  if (!name || !group) return error(400, "Playlist and group names are both needed");

  const exists = await env.DB.prepare(
    `SELECT 1 FROM playlists p
     JOIN group_playlists gp ON gp.playlist_id = p.id
     JOIN groups g ON g.id = gp.group_id
     WHERE p.name = ? AND g.name = ?`
  ).bind(name, group).first();
  if (exists) return error(409, "This group already has a playlist with that name");

  const [, inserted] = await env.DB.batch([
    env.DB.prepare("INSERT OR IGNORE INTO groups (name) VALUES (?)").bind(group),
    env.DB.prepare("INSERT INTO playlists (name) VALUES (?) RETURNING id").bind(name),
    env.DB.prepare(
      `INSERT INTO group_playlists (group_id, playlist_id)
       SELECT id, last_insert_rowid() FROM groups WHERE name = ?`
    ).bind(group),
  ]);
  return Response.json({ id: inserted.results[0].id });
}

export async function handleAdmin(request, env, url) {
  // Block requests sent from other websites using someone's login
  if (request.headers.get("Origin") !== url.origin) return error(403, "Wrong origin");

  try {
    switch (`${request.method} ${url.pathname}`) {
      case "POST /admin/api/upload/start":  return await startUpload(request, env);
      case "PUT /admin/api/upload/part":    return await uploadPart(request, env, url);
      case "POST /admin/api/upload/finish": return await finishUpload(request, env);
      case "POST /admin/api/upload/cancel": return await cancelUpload(request, env);
      case "POST /admin/api/playlists":     return await createPlaylist(request, env);
    }
    return error(404, "Not found");
  } catch (e) {
    console.error(e);
    return error(500, "Server error: " + e.message);
  }
}
