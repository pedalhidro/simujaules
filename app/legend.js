// The key on the map: a colour bar with its two ends labelled (kJ, or % when
// the reach layer is the colour field on top), a caption saying what
// the colours measure, and a readout of the value under the pointer or the
// last tap. Plus the result's arrival: a short reveal and, the first time, one
// sentence about what the picture shows. Display only — every number is read
// from the array the engine already produced (viewing ≡ routing).
import "./guide.js"; // evaluation order — see ../app.js
import { fmtKJ, fmtNum, fmtPct, t } from "./i18n.js";
import { layerOrder, map } from "./map.js";
import { state } from "./state.js";
import { latLngToPixel } from "./network-view.js";
import {
  displayedEnergyField, displayedPairChannel, displayedReach, displayedScenario, hasCycling, readRangeInput,
  shownResult,
} from "./render.js";
import { reachPercent } from "../lib/reach.js";
import { fieldOf, isDifference, mixTable } from "../lib/scenarios.js";
import { syncMapColors } from "./palette.js";

const FIRST_RESULT_KEY = "simu-first-result";

// A difference field's place in the texts: with the cycling streets, which two
// of the three it is about.
const diffKind = (key) => (key !== "difference" ? key.replace("difference", "diff") : hasCycling() ? "diff-all" : "diff");

// What the colours measure, from the run that produced them.
function legendKind() {
  const shown = fieldOf(displayedScenario());
  if (isDifference(shown)) return diffKind(shown);
  const k = state.lastResultKind;
  if (k && k.density) return "density";
  const mode = (k && k.mode) || document.getElementById("mode")?.value || "from";
  return mode === "to" ? "to" : mode === "round" ? "round" : "from";
}

function energyShown() {
  if (!state.energyOverlay || !map.hasLayer(state.energyOverlay)) return false;
  return document.getElementById("energy-visible")?.checked ?? true;
}

// The reach layer's overlay exists only while it is switched on and has
// something to show (render.js applyReachOverlay).
function reachShown() {
  return !!state.reachOverlay && map.hasLayer(state.reachOverlay);
}

function passesShown() {
  return (document.getElementById("passes-visible")?.checked ?? true) &&
    ((state.passesOverlay && map.hasLayer(state.passesOverlay)) || (state.graphPassesLayer && map.hasLayer(state.graphPassesLayer)));
}

// The layers on the map that take their colours from 3C / 3D, the one the key
// describes first: what palette.js offers to adjust.
export function colourLayersShown() {
  const passes = passesShown();
  const out = [energyShown() && "energy", reachShown() && "reach"].filter(Boolean);
  if (keyField() === "reach") out.reverse();
  return passes ? [...out, "passes"] : out;
}

// Which colour field the key and the readout describe: with both on the map,
// the one drawn on top (the stacking order of the layers dialog).
function keyField() {
  const e = energyShown(), r = reachShown();
  if (e && r) return layerOrder.indexOf("reach") > layerOrder.indexOf("energy") ? "reach" : "energy";
  return r ? "reach" : e ? "energy" : null;
}

// What the reach colours count, from the run that produced them.
function reachKind(reach) {
  if (reach && isDifference(reach.kind)) return diffKind(reach.kind);
  const mode = (state.lastResultKind && state.lastResultKind.mode) || "from";
  return mode === "to" ? "to" : mode === "round" ? "round" : "from";
}

// The key as text — one answer for the box on the map and the card of the
// shared picture: { cap, lo, hi }, or null when no colour field is shown.
export function mapKey() {
  const field = keyField();
  if (field === "reach") {
    const reach = displayedReach();
    // The smallest … the largest share shown, or what 3D fixed: an end with
    // something beyond it reads ≤ / ≥ (all of that takes the end colour). The
    // range is the one the image on the map was painted with.
    const rg = state.reachRange || { lo: 0, hi: 100, below: false, above: false };
    const pct = (v) => { const r = Math.round(v * 10) / 10; return fmtPct(r, Number.isInteger(r) ? 0 : 1); };
    return {
      field, cap: t("legend.cap_reach_" + reachKind(reach)),
      lo: (rg.below ? "≤ " : "") + pct(rg.lo),
      hi: (rg.above ? "≥ " : "") + pct(rg.hi),
    };
  }
  if (field !== "energy") return null;
  const userMin = readRangeInput("vmin", null);
  const userMax = readRangeInput("vmax", null);
  const lo = userMin != null ? userMin : (state.lastAutoMin ?? 0);
  const hi = userMax != null ? userMax : (state.lastAutoMax ?? 1);
  return {
    field, cap: t("legend.cap_" + legendKind()), lo: fmtKJ(lo),
    // The scale tops out at a percentile unless the person fixed it: say so with a "≥".
    hi: (userMax == null ? "≥ " : "") + fmtKJ(hi),
  };
}

// With the passes alone on the map: they have no unit to put on a scale, so the
// key says in words what the picture shows.
function passesCaption() {
  const pair = displayedPairChannel();
  return t(pair ? "psrc." + pair.kind : state.passesChannels ? "legend.cap_passes_diff" : "legend.cap_passes");
}

// Whose passes each colour is, in a difference view: one entry per scenario and
// per set of scenarios that coincide. [{ rgb, text }], or null.
export function passesColours() {
  const channels = state.passesChannels;
  if (!channels || !passesShown()) return null;
  const three = channels.length > 2;
  const name = (key) => t(key === "unconstrained" ? "esrc.unconstrained" : key === "cycling" ? "esrc.cycling" : hasCycling() ? "esrc.all" : "esrc.short_constrained");
  return mixTable(channels).slice(1).map((rgb, i) => {
    const set = channels.filter((_, k) => (i + 1) & (1 << k));
    const text = set.length === 1 ? name(set[0])
      : set.length === channels.length ? t(three ? "legend.mix_three" : "legend.mix_two")
      : t(!set.includes("unconstrained") ? "legend.mix_streets" : set.includes("cycling") ? "legend.mix_cycling_terrain" : "legend.mix_all_terrain");
    return { rgb, text, n: set.length };
  }).sort((a, b) => a.n - b.n);
}
function drawColours(entries) {
  const box = document.getElementById("map-legend-mix");
  const key = entries ? entries.map((e) => e.rgb + e.text).join("|") : "";
  if (!box || box.dataset.key === key) return;
  box.dataset.key = key;
  box.hidden = !entries;
  box.replaceChildren(...(entries || []).map((e) => {
    const row = document.createElement("span"), dot = document.createElement("i");
    dot.style.background = `rgb(${e.rgb.join(",")})`;
    row.append(dot, e.text);
    return row;
  }));
}

// Called at the end of render.js's applyLayerControls() and
// updateLegendTicks(): whenever a field is drawn, restyled, hidden or dropped.
// Reads only the DOM and `state` (it can run before this module's own
// top-level code).
export function syncMapLegend() {
  const box = document.getElementById("map-legend");
  if (!box) return;
  queueMicrotask(syncMapColors); // once the drawing that called this is done
  // The legend in the panel (3D) is where the ENERGY range is set: its
  // caption always follows the energy field.
  const kind = legendKind();
  const cap = t("legend.cap_" + kind);
  const panelCap = document.getElementById("legend-cap");
  if (panelCap) {
    if (panelCap.dataset.i18n !== "legend.cap_" + kind) panelCap.dataset.i18n = "legend.cap_" + kind;
    if (panelCap.textContent !== cap) panelCap.textContent = cap;
  }
  const canSwitch = syncScenarioButtons();
  const key = mapKey();
  if (key?.field !== "energy") box.querySelector(".map-legend-tip")?.remove();
  // The key stays while there is a scenario to choose, whatever is drawn: the
  // choice must not vanish with the layer it switched off.
  const show = !!key || passesShown() || canSwitch;
  if (box.hidden !== !show) box.hidden = !show;
  if (!show) return;
  const set = (id, txt) => { const el = document.getElementById(id); if (el && el.textContent !== txt) el.textContent = txt; };
  box.classList.toggle("no-scale", !key);
  document.getElementById("map-legend-edit").hidden = !colourLayersShown().length;
  set("map-legend-cap", key ? key.cap : passesShown() ? passesCaption() : "");
  set("map-legend-lo", key ? key.lo : "");
  set("map-legend-hi", key ? key.hi : "");
  drawColours(passesColours());
  box.setAttribute("aria-label", t("legend.aria"));
}

// ---- Which scenario (after a comparison) --------------------------------------
// The same choice as 3D's #energy-source, on the map: the buttons only set
// that control. They are there after a comparison (on the grid or along the
// exact street lines) while they change something: a layer that is switched on,
// or the route. A trips channel of 3C is one field, whatever the scenario.
function canSwitchScenario() {
  const r = shownResult();
  if (!r || !(r.energyAlt || r.passesAlt)) return false;
  const on = (id) => document.getElementById(id)?.checked ?? false;
  return on("energy-visible") || on("reach-visible") || !!r.pathAlt?.length ||
    (on("passes-visible") && !displayedPairChannel());
}
function syncScenarioButtons() {
  const row = document.getElementById("map-legend-src");
  const sel = document.getElementById("energy-source");
  if (!row || !sel) return false;
  const can = canSwitchScenario(), three = can && hasCycling(), shown = displayedScenario();
  row.hidden = !can;
  row.classList.toggle("four", three); // four names, two by two
  for (const b of row.children) {
    const word = three ? b.dataset.three : b.dataset.two;
    b.hidden = !word;
    if (word && b.dataset.i18n !== word) { b.dataset.i18n = word; b.textContent = t(word); }
    b.setAttribute("aria-pressed", String(b.dataset.src === (isDifference(shown) ? "difference" : shown)));
  }
  // Of the three, which ones the difference compares.
  const pick = document.getElementById("map-legend-diff");
  pick.hidden = !(three && isDifference(shown));
  if (!pick.hidden) pick.value = shown;
  return can;
}
function chooseScenario(src) {
  const sel = document.getElementById("energy-source");
  if (!src || !sel || sel.value === src) return;
  sel.value = src;
  sel.dispatchEvent(new Event("change", { bubbles: true }));
}
document.getElementById("map-legend-src")?.addEventListener("click", (e) => {
  const src = e.target.closest("button")?.dataset.src;
  if (src !== "difference") { chooseScenario(src); return; }
  // With three scenarios "difference" opens on the last comparison chosen here,
  // the first time all three.
  if (!isDifference(displayedScenario())) chooseScenario(hasCycling() ? document.getElementById("map-legend-diff").value : src);
});
document.getElementById("map-legend-diff")?.addEventListener("change", (e) => chooseScenario(e.target.value));

// ---- Readout under the pointer / the last tap ---------------------------------
const readEl = document.getElementById("map-legend-read");
function readAt(latlng) {
  if (!readEl) return;
  const which = state.dem ? keyField() : null;
  if (!which) { if (readEl.textContent) readEl.textContent = ""; return; }
  let txt = "";
  if (which === "reach") {
    // The engine's own count for this cell and the share it is — or, off the
    // streets of an interpolated run, the estimate drawn there, said as one.
    const reach = displayedReach();
    const rc = reach ? latLngToPixel(latlng) : null;
    if (rc) {
      const i = rc[0] * state.dem.W + rc[1];
      const c = reach.count[i], v = reach.shown[i];
      txt = v !== c * reach.unit
        ? t("legend.read_reach_fill", fmtPct(reachPercent(v, reach.refs * reach.unit)))
        : c > 0
        ? t("legend.read_reach", fmtPct(reachPercent(c, reach.refs)), fmtNum(c), fmtNum(reach.refs))
        : t("legend.read_reach_none");
    }
  } else {
    const field = displayedEnergyField();
    const rc = field ? latLngToPixel(latlng) : null;
    if (rc) {
      const v = field[rc[0] * state.dem.W + rc[1]];
      txt = Number.isFinite(v) ? t("legend.read_" + legendKind().split("-")[0], fmtKJ(v)) : t("legend.read_none");
    }
  }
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
  // The São Paulo example explains itself every time (its colours come from
  // 100 points, not from one start).
  const example = state.example === "sampa";
  let seen = true;
  try { seen = !example && localStorage.getItem(FIRST_RESULT_KEY) === "1"; } catch { /* treat as seen */ }
  if (seen || !state.passesOverlay || keyField() !== "energy") return; // the sentence is about the energy colours
  try { localStorage.setItem(FIRST_RESULT_KEY, "1"); } catch { /* shown again next time */ }
  const box = document.getElementById("map-legend");
  if (!box || box.querySelector(".map-legend-tip")) return;
  const tip = document.createElement("div");
  tip.className = "map-legend-tip";
  tip.dataset.i18n = example ? "result.example_tip" : "result.first_tip";
  tip.textContent = t(tip.dataset.i18n);
  box.appendChild(tip);
  setTimeout(() => tip.remove(), 30000);
  // It describes the scenario the result opened with.
  document.getElementById("energy-source")?.addEventListener("change", () => tip.remove(), { once: true });
}
