// The key on the map: a colour bar with kJ at both ends, a caption saying what
// the colours measure, and a readout of the value under the pointer or the
// last tap. Plus the result's arrival: a short reveal and, the first time, one
// sentence about what the picture shows. Display only — every number is read
// from the array the engine already produced (viewing ≡ routing).
import "./guide.js"; // evaluation order — see ../app.js
import { fmtKJ, t } from "./i18n.js";
import { map } from "./map.js";
import { state } from "./state.js";
import { latLngToPixel } from "./network-view.js";
import { displayedEnergyField, readRangeInput } from "./render.js";

const FIRST_RESULT_KEY = "simu-first-result";

// What the colours measure, from the run that produced them.
function legendKind() {
  const sel = document.getElementById("energy-source")?.value || "constrained";
  if (sel === "difference") return "diff";
  const k = state.lastResultKind;
  if (k && k.density) return "density";
  const mode = (k && k.mode) || document.getElementById("mode")?.value || "from";
  return mode === "to" ? "to" : mode === "round" ? "round" : "from";
}

function energyShown() {
  if (!state.energyOverlay || !map.hasLayer(state.energyOverlay)) return false;
  return document.getElementById("energy-visible")?.checked ?? true;
}

// Called at the end of render.js's applyLayerControls() and
// updateLegendTicks(): whenever a field is drawn, restyled, hidden or dropped.
// Reads only the DOM and `state` (it can run before this module's own
// top-level code).
export function syncMapLegend() {
  const box = document.getElementById("map-legend");
  if (!box) return;
  const kind = legendKind();
  const cap = t("legend.cap_" + kind);
  const panelCap = document.getElementById("legend-cap");
  if (panelCap) {
    if (panelCap.dataset.i18n !== "legend.cap_" + kind) panelCap.dataset.i18n = "legend.cap_" + kind;
    if (panelCap.textContent !== cap) panelCap.textContent = cap;
  }
  const show = energyShown();
  if (box.hidden !== !show) box.hidden = !show;
  if (!show) return;
  const userMin = readRangeInput("vmin", null);
  const userMax = readRangeInput("vmax", null);
  const lo = userMin != null ? userMin : (state.lastAutoMin ?? 0);
  const hi = userMax != null ? userMax : (state.lastAutoMax ?? 1);
  const set = (id, txt) => { const el = document.getElementById(id); if (el && el.textContent !== txt) el.textContent = txt; };
  set("map-legend-cap", cap);
  set("map-legend-lo", fmtKJ(lo));
  // The scale tops out at a percentile unless the person fixed it: say so with a "≥".
  set("map-legend-hi", (userMax == null ? "≥ " : "") + fmtKJ(hi));
  box.setAttribute("aria-label", t("legend.aria"));
}

// ---- Readout under the pointer / the last tap ---------------------------------
const readEl = document.getElementById("map-legend-read");
function readAt(latlng) {
  if (!readEl) return;
  if (!energyShown() || !state.dem) { if (readEl.textContent) readEl.textContent = ""; return; }
  const field = displayedEnergyField();
  const rc = field ? latLngToPixel(latlng) : null;
  if (!rc) { if (readEl.textContent) readEl.textContent = ""; return; }
  const v = field[rc[0] * state.dem.W + rc[1]];
  const txt = Number.isFinite(v) ? t("legend.read_" + legendKind(), fmtKJ(v)) : t("legend.read_none");
  if (readEl.textContent !== txt) readEl.textContent = txt;
}
let pendingLatLng = null;
map.on("mousemove", (e) => {
  // One read per frame, however fast the pointer moves.
  const first = pendingLatLng === null;
  pendingLatLng = e.latlng;
  if (first) requestAnimationFrame(() => { const ll = pendingLatLng; pendingLatLng = null; if (ll) readAt(ll); });
});
map.on("mouseout", () => { pendingLatLng = null; if (readEl) readEl.textContent = ""; });
// A tap has no hover: the readout stays on the place last tapped.
map.on("click", (e) => readAt(e.latlng));

// ---- The result arrives --------------------------------------------------------
// The field opens from the start point in about a third of a second, then the
// corridors fade in over it. Skipped under prefers-reduced-motion, and only
// ever a change of drawing: the overlays are already complete underneath.
export function revealResult() {
  showFirstResultTip();
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const energyEl = state.energyOverlay && state.energyOverlay.getElement && state.energyOverlay.getElement();
  if (energyEl && energyEl.animate && state.dem) {
    let x = 50, y = 50;
    if (state.src && !(state.lastResultKind && state.lastResultKind.density)) {
      x = ((state.src[1] + 0.5) / state.dem.W) * 100;
      y = ((state.src[0] + 0.5) / state.dem.H) * 100;
    }
    energyEl.animate(
      [{ clipPath: `circle(0% at ${x}% ${y}%)` }, { clipPath: `circle(150% at ${x}% ${y}%)` }],
      { duration: 340, easing: "ease-out" },
    );
  }
  const passesEl = state.passesOverlay && state.passesOverlay.getElement && state.passesOverlay.getElement();
  if (passesEl && passesEl.animate) {
    const to = getComputedStyle(passesEl).opacity;
    passesEl.animate([{ opacity: 0 }, { opacity: to }], { duration: 260, delay: 220, fill: "backwards", easing: "ease-out" });
  }
}

// The first time anyone gets a result here: one sentence about the picture.
function showFirstResultTip() {
  let seen = true;
  try { seen = localStorage.getItem(FIRST_RESULT_KEY) === "1"; } catch { /* treat as seen */ }
  if (seen || !state.passesOverlay) return;
  try { localStorage.setItem(FIRST_RESULT_KEY, "1"); } catch { /* shown again next time */ }
  const box = document.getElementById("map-legend");
  if (!box || box.querySelector(".map-legend-tip")) return;
  const tip = document.createElement("div");
  tip.className = "map-legend-tip";
  tip.dataset.i18n = "result.first_tip";
  tip.textContent = t("result.first_tip");
  box.appendChild(tip);
  setTimeout(() => tip.remove(), 30000);
}
