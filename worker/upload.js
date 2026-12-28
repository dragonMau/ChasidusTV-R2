import { error } from "./error.js";

const MAX_TOTAL_BYTES = 100e9; // 100 GB costs about $1.35 a month, the first 10 GB are free
const TYPES = { mp4: "video/mp4", mp3: "audio/mpeg" };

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
export async function startUpload(request, env) {
  const { file, size } = await request.json();
  const type = TYPES[String(file).split(".").pop().toLowerCase()];
  if (!type) return error(400, "Only .mp4 and .mp3 files are allowed");
  if (file.includes("/") || file.length > 200) return error(400, "Bad file name");
  if (!(size > 0)) return error(400, "The file is empty");
  if (await env.MEDIA.head(file)) return error(409, "A file with this name already exists");
  if ((await bucketSize(env.MEDIA)) + size > MAX_TOTAL_BYTES) {
    return error(507, "Not enough space left in the 100 GB limit");
  }

  const upload = await env.MEDIA.createMultipartUpload(file, {
    httpMetadata: { contentType: type },
  });
  return Response.json({ uploadId: upload.uploadId });
}

// Step 2 (repeated): save one piece of the file
export async function uploadPart(request, env, url) {
  const file = url.searchParams.get("file");
  const uploadId = url.searchParams.get("uploadId");
  const number = Number(url.searchParams.get("part"));
  const upload = env.MEDIA.resumeMultipartUpload(file, uploadId);
  return Response.json(await upload.uploadPart(number, request.body));
}

// Step 3: join the pieces and add the video to the database
export async function finishUpload(request, env) {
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

export async function cancelUpload(request, env) {
  const { file, uploadId } = await request.json();
  await env.MEDIA.resumeMultipartUpload(file, uploadId).abort();
  return Response.json({ ok: true });
}

export async function getStorage(env) {
  return Response.json({ used: await bucketSize(env.MEDIA), limit: MAX_TOTAL_BYTES });
}
