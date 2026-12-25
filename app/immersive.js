// The eye on the map, as in cameratopo: one tap and everything but the map (and
// the eye) goes away; another tap, or Esc, and it all comes back as it was —
// an open panel, dialog or legend included. The stylesheet does the hiding
// (`body.immersive`). While it is on, taps on the map change nothing: with the
// status line out of sight, a point moved by accident would go unnoticed.
import "./palette.js"; // evaluation order — see ../app.js
import { cancelDraw } from "./draw.js";
import { map } from "./map.js";

const eye = document.getElementById("eye-btn");
export const isImmersive = () => document.body.classList.contains("immersive");

function setImmersive(on) {
  if (on) { cancelDraw(); map.closePopup(); }
  document.body.classList.toggle("immersive", on);
  eye.setAttribute("aria-pressed", String(on));
  // Beside the sidebar the map just grew (or shrank): Leaflet re-fits on this.
  window.dispatchEvent(new Event("resize"));
}

eye.addEventListener("click", () => setImmersive(!isImmersive()));
// Before the other Esc listeners: what they would close is out of sight.
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape" || !isImmersive()) return;
  e.stopPropagation();
  setImmersive(false);
}, true);
