// Loaded in <head> before the page is drawn, so the wrong theme never flashes.
// Uses the visitor's own choice, or their system setting if they haven't chosen.
const page = document.documentElement;
const systemTheme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
page.dataset.theme = localStorage.getItem("theme") ?? systemTheme;

function switchTheme() {
  // Without this, buttons and cards would fade slower than the rest of the page
  page.classList.add("no-transitions");
  page.dataset.theme = page.dataset.theme === "dark" ? "light" : "dark";
  localStorage.setItem("theme", page.dataset.theme);
  page.offsetHeight; // makes the browser apply the new colours now
  page.classList.remove("no-transitions");
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("theme").addEventListener("click", switchTheme);
});
