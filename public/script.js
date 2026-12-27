const MEDIA_BASE = "/media/";   // later: "https://media.chasidustv.com/"

const list = document.getElementById("list");

// encodeURIComponent is needed because some filenames contain "#"
function mediaUrl(video) {
  return MEDIA_BASE + encodeURIComponent(video.file);
}

function showList(videos) {
  for (const video of videos) {
    const link = document.createElement("a");
    link.href = mediaUrl(video);
    link.textContent = video.title;

    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  }
}

async function start() {
  const response = await fetch("videos.json");
  if (!response.ok) throw new Error("videos.json: " + response.status);
  showList(await response.json());
}

start().catch((error) => {
  console.error(error);
  list.textContent = "Could not load the video list.";
});
