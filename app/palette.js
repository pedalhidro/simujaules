// The colours, on the map: palette and range of the layers being shown —
// energy, reach, passes — in a small panel where the key is, so the picture
// changes in sight. It opens from the key ("Ajustar cores") and from the
// layers dialog. The settings themselves are the panel's own controls (3C and
// 3D): this only writes to them, and redraws at once instead of waiting for
// "Aplicar". Display only — nothing here starts a computation.
import "./legend.js"; // evaluation order — see ../app.js
import { t } from "./i18n.js";
import { clearStyleDirty } from "./boot.js";
import { COLORMAPS, SUGGESTED_COLORMAPS, activeColormap, colormapToCss, rebuildColormapOptions } from "./colormaps.js";
import { colourLayersShown } from "./legend.js";
import { rerenderCachedResult } from "./render.js";

const el = (id) => document.getElementById(id);

// Field of this panel -> the control it stands for, per layer.
const RANGE = {
  energy: ["vmin", "vmax", "kJ"],
  reach: ["reach-min", "reach-max", "%"],
  passes: ["passes-vmin", "passes-vmax", ""],
};
const PASSES = { "mc-gamma": "passes-gamma", "mc-window": "passes-mean-window", "mc-blend": "passes-blend" };

function put(id, value) {
  const real = el(id);
  if (!real || real.value === value) return false;
  real.value = value;
  real.dispatchEvent(new Event("input", { bubbles: true }));
  real.dispatchEvent(new Event("change", { bubbles: true }));
  return true;
}

// The mark on the chosen colour shows first; redrawing a large terrain takes a
// moment. One redraw however many changes arrive before it.
let queued = 0;
function redraw() {
  syncMapColors();
  if (queued) return;
  queued = requestAnimationFrame(() => setTimeout(() => {
    queued = 0;
    rerenderCachedResult();
    clearStyleDirty();
    syncMapColors(); // the automatic ends, now those of the new picture
  }));
}

function choosePalette(name) {
  if (!COLORMAPS[name] || !put("colormap", name)) return;
  // The person's choice from now on, as when picked in 3D (see boot.js).
  try { localStorage.setItem("simu-colormap-chosen", "1"); } catch { /* this visit only */ }
  redraw();
}

// Writes the panel from the controls. Runs whenever the key does (legend.js),
// possibly before this module's top-level code: it reads only the page.
export function syncMapColors() {
  const shown = colourLayersShown();
  for (const b of document.querySelectorAll("[data-colors]")) b.hidden = !shown.includes(b.dataset.colors);
  const box = document.getElementById("map-colors");
  if (!box || box.hidden) return;
  if (!shown.length) { closeMapColors(); return; }
  if (!shown.includes(box.dataset.layer)) box.dataset.layer = shown[0];
  const layer = box.dataset.layer;
  for (const b of el("mc-tabs").children) {
    b.hidden = !shown.includes(b.dataset.layer);
    b.setAttribute("aria-pressed", String(b.dataset.layer === layer));
  }
  const mirror = (id, real) => {
    const f = el(id);
    f.placeholder = real.placeholder || "";
    if (f !== document.activeElement) f.value = real.value;
  };
  const [lo, hi, unit] = RANGE[layer];
  mirror("mc-min", el(lo));
  mirror("mc-max", el(hi));
  for (const u of box.querySelectorAll(".mc-unit")) u.textContent = unit && ` (${unit})`;
  el("mc-auto").disabled = !el(lo).value && !el(hi).value;

  el("mc-palettes").hidden = layer === "passes";
  el("mc-passes").hidden = layer !== "passes";
  if (layer === "passes") {
    el("mc-blend").innerHTML = el("passes-blend").innerHTML; // in the page's language
    for (const [id, real] of Object.entries(PASSES)) mirror(id, el(real));
    el("mc-blend").value = el("passes-blend").value;
    return;
  }
  const more = el("mc-more"), all = el("mc-palette");
  if (!box.querySelector("[data-palette]")) {
    for (const name of SUGGESTED_COLORMAPS) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.palette = name;
      b.style.background = colormapToCss(name);
      more.before(b);
    }
  }
  for (const b of box.querySelectorAll("[data-palette]")) {
    b.title = t("cmap.sug." + b.dataset.palette);
    b.setAttribute("aria-label", b.title);
    b.setAttribute("aria-pressed", String(b.dataset.palette === activeColormap));
  }
  // The full list opens on "…", or by itself when the palette in use is not
  // one of the suggested.
  if (!SUGGESTED_COLORMAPS.includes(activeColormap)) all.hidden = false;
  more.setAttribute("aria-expanded", String(!all.hidden));
  rebuildColormapOptions(all);
  all.value = activeColormap;
}

export function openMapColors(layer) {
  const box = el("map-colors");
  box.hidden = false;
  if (layer) box.dataset.layer = layer;
  document.body.classList.add("colors-open"); // the key gives it the place
  window.__simuDrawer?.close(); // on a phone the picture is above the sheet
  syncMapColors();
  if (!box.hidden) box.focus({ preventScroll: true });
}

export function closeMapColors() {
  const box = el("map-colors");
  const inside = box.contains(document.activeElement);
  box.hidden = true;
  el("mc-palette").hidden = true;
  document.body.classList.remove("colors-open");
  if (inside) el("map-legend-edit").focus({ preventScroll: true });
}

el("map-legend-edit").addEventListener("click", () => openMapColors());
el("mc-close").addEventListener("click", closeMapColors);
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !el("map-colors").hidden) closeMapColors();
});
el("mc-tabs").addEventListener("click", (e) => {
  const layer = e.target.closest("button")?.dataset.layer;
  if (!layer) return;
  el("map-colors").dataset.layer = layer;
  syncMapColors();
});
el("mc-chips").addEventListener("click", (e) => choosePalette(e.target.closest("button")?.dataset.palette));
el("mc-more").addEventListener("click", () => { el("mc-palette").hidden = !el("mc-palette").hidden; syncMapColors(); });
el("mc-palette").addEventListener("change", (e) => choosePalette(e.target.value));
for (const [i, id] of ["mc-min", "mc-max"].entries()) {
  el(id).addEventListener("change", (e) => {
    if (put(RANGE[el("map-colors").dataset.layer][i], e.target.value)) redraw();
  });
}
for (const [id, real] of Object.entries(PASSES)) {
  el(id).addEventListener("change", (e) => { if (put(real, e.target.value)) redraw(); });
}
el("mc-auto").addEventListener("click", () => {
  const [lo, hi] = RANGE[el("map-colors").dataset.layer];
  const a = put(lo, ""), b = put(hi, "");
  if (a || b) redraw();
});
