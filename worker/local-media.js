// Only for `npx wrangler dev`: plays files from the test bucket on this computer.
// On the real site, media.chasidustv.com serves the files and this is never used.
export async function serveLocalMedia(request, env, url) {
  const file = decodeURIComponent(url.pathname.slice("/media/".length));
  const object = await env.MEDIA.get(file, { range: request.headers });
  if (!object) return new Response("Not found", { status: 404 });

  const headers = new Headers({ "Accept-Ranges": "bytes" });
  object.writeHttpMetadata(headers);

  // Players ask for pieces of the file, which is what makes seeking work
  if (!request.headers.has("Range")) return new Response(object.body, { headers });
  const start = object.range.offset ?? 0;
  const end = start + (object.range.length ?? object.size - start) - 1;
  headers.set("Content-Range", `bytes ${start}-${end}/${object.size}`);
  return new Response(object.body, { status: 206, headers });
}
