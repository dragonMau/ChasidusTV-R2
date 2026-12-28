import { error } from "./error.js";

// The browser makes the picture and sends it here as a small .jpg
export async function savePreview(request, env, id) {
  const video = await env.DB.prepare("SELECT preview FROM videos WHERE id = ?").bind(id).first();
  if (!video) return error(404, "This video no longer exists");

  const picture = await request.arrayBuffer();
  const [first, second] = new Uint8Array(picture);
  if (first !== 0xff || second !== 0xd8) return error(400, "The picture is not a .jpg"); // how every .jpg starts
  if (picture.byteLength > 1e6) return error(413, "The picture is too big");

  // A new name every time, so browsers never show the old picture
  const preview = `previews/${id}-${Date.now()}.jpg`;
  await env.MEDIA.put(preview, picture, {
    httpMetadata: { contentType: "image/jpeg", cacheControl: "public, max-age=31536000, immutable" },
  });
  await env.DB.prepare("UPDATE videos SET preview = ? WHERE id = ?").bind(preview, id).run();
  if (video.preview) await env.MEDIA.delete(video.preview);
  return Response.json({ preview });
}
