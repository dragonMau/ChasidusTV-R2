// Sends a file from the bucket. Players and downloads can ask for just a piece
// of it (Range), which is what makes seeking and resuming work.
export async function sendFile(request, env, file, extraHeaders = {}) {
  const object = await env.MEDIA.get(file, { range: request.headers });
  if (!object) return new Response("Not found", { status: 404 });

  const headers = new Headers(extraHeaders);
  object.writeHttpMetadata(headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("ETag", object.httpEtag);
  headers.set("Cache-Control", "no-store"); // or Chrome mixes up pieces and whole files

  if (!request.headers.has("Range")) {
    headers.set("Content-Length", object.size);
    return new Response(object.body, { headers });
  }
  const start = object.range.offset ?? 0;
  const length = object.range.length ?? object.size - start;
  headers.set("Content-Length", length);
  headers.set("Content-Range", `bytes ${start}-${start + length - 1}/${object.size}`);
  return new Response(object.body, { status: 206, headers });
}

// "attachment" makes the browser save the file instead of opening it
export async function downloadVideo(request, env, id) {
  const video = await env.DB.prepare("SELECT file FROM videos WHERE id = ?").bind(id).first();
  if (!video) return new Response("Not found", { status: 404 });
  const name = encodeURIComponent(video.file).replace(/['()*]/g, escape);
  return sendFile(request, env, video.file, {
    "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
  });
}
