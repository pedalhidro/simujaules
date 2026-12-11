// Max-density segment (3C.c): coarsening, the worker run, stroke rendering.
import "./kpi.js"; // evaluation order — see ../app.js
import { coarsenFieldForMaxseg, nearestAllowedCell, pickMaxsegFactor } from "../lib/maxseg-coarsen.js";
import { fmtLatLng, fmtNum, fmtSci, t } from "./i18n.js";
import { WORKER_URL } from "./boot.js";
import { map } from "./map.js";
import { escapeHtml, state } from "./state.js";
import { status } from "./dom.js";
import { latLngToPixel } from "./network-view.js";
import { cellFracToLatLng, graphModeActive } from "./graph-mode.js";
import { scheduleStatusClear } from "./points.js";
import { COLORMAPS } from "./colormaps.js";
import { buildComputeGrid } from "./grid.js";
import { displayedPassesField } from "./render.js";
import { sheetAsideForMapTap } from "./guide.js";

// ---- Max-density segment (3C.c) --------------------------------------------
// Post-hoc analysis over the LAST computed passes/density field: the search
// in energy-worker.js (kind "maxseg" — multi-start self-avoiding greedy with
// rollout lookahead) finds a continuous SIMPLE path of ~L km maximising
// Σ densidade·metro. The field is block-averaged here first: the factor is
// the larger of what fits a fixed cell budget (automatic; small DEMs run at
// full resolution) and what the user's "search cell" asks for
// (lib/maxseg-coarsen.js pickMaxsegFactor). Display/analysis layer only: never triggers
// a recompute, never enters a bundle, and is cleared by cancelActiveCompute()
// alongside everything else derived from the current grid + result.

export function clearMaxseg() {
  state.maxsegGen++;
  const ms = state.maxseg;
  if (ms) {
    if (ms.worker) ms.worker.terminate();
    if (ms.line) map.removeLayer(ms.line);
    state.maxseg = null;
  }
  const metaEl = document.getElementById("maxseg-meta");
  if (metaEl) metaEl.textContent = "—";
  const clr = document.getElementById("maxseg-clear");
  if (clr) clr.style.display = "none";
  const btn = document.getElementById("maxseg-run");
  if (btn) btn.disabled = false;
}

// Block-mean coarsening (coarsenFieldForMaxseg) and the factor choice
// (pickMaxsegFactor) live in lib/maxseg-coarsen.js (shared with
// test-maxseg.mjs).

// ---- Fixed point (v93) ------------------------------------------------------
// "Starting or ending at": an optional point every stretch must leave from
// (a line has no direction, so "arrive at" is the same search). The panel
// row shows it, a diamond marker holds it on the map (drag to move), and the
// worker gets the search cell it falls in as `anchor`. The answer on screen
// follows the point: moving or removing it re-runs a search that is showing.
// How far a point on water / a barrier / nodata may be moved to open ground.
const ANCHOR_SNAP_M = 1000, ANCHOR_SNAP_CELLS = 8;
let anchorArmed = false; // the next map tap sets the point

// points.js asks this at the top of its map-tap handler.
export function maxsegAnchorArmed() { return anchorArmed; }

function anchorIcon() {
  // A diamond, so it never reads as A, B or a numbered reference point (discs).
  const html = `<div style="width:30px;height:30px;display:flex;align-items:center;justify-content:center;">
    <div style="width:18px;height:18px;background:#fff;border:2px solid #000;transform:rotate(45deg);
      box-sizing:border-box;display:flex;align-items:center;justify-content:center;">
      <div style="width:6px;height:6px;border-radius:50%;background:#000;"></div></div></div>`;
  return L.divIcon({ html, iconSize: [30, 30], iconAnchor: [15, 15], className: "" });
}

// The panel row and the two buttons, from state, in the current language
// (setLang calls this after applyTranslations reset them).
export function syncMaxsegAnchor() {
  const a = state.maxsegAnchor;
  const el = document.getElementById("maxseg-anchor-display");
  if (el) {
    el.classList.toggle("set", !!a);
    el.textContent = a ? fmtLatLng(a.lat, a.lng) : t("maxseg.anchor.any");
  }
  const pick = document.getElementById("maxseg-anchor-pick");
  if (pick) {
    pick.textContent = t(anchorArmed ? "btn.maxseg_anchor_cancel" : a ? "btn.maxseg_anchor_change" : "btn.maxseg_anchor_pick");
    pick.setAttribute("aria-pressed", anchorArmed ? "true" : "false");
  }
  const clr = document.getElementById("maxseg-anchor-clear");
  if (clr) clr.style.display = a ? "" : "none";
}

function armAnchorPick(on) {
  anchorArmed = on;
  map.getContainer().classList.toggle("picking-point", on);
  syncMaxsegAnchor();
}

// A search that is showing (or running) answers for the old point: redo it.
function anchorChanged() {
  syncMaxsegAnchor();
  const ms = state.maxseg;
  if (ms && (ms.line || ms.worker)) { runMaxseg(); return; }
  const metaEl = document.getElementById("maxseg-meta");
  if (metaEl) metaEl.textContent = state.maxsegAnchor ? t("maxseg.anchor.set") : "—";
}

function placeAnchor(latlng) {
  if (state.maxsegAnchorMarker) { state.maxsegAnchorMarker.remove(); state.maxsegAnchorMarker = null; }
  state.maxsegAnchor = latlng ? { lat: latlng.lat, lng: latlng.lng } : null;
  if (!latlng) return;
  const m = L.marker(latlng, {
    icon: anchorIcon(), draggable: true, autoPan: true, title: "", alt: t("maxseg.anchor.marker"),
  }).addTo(map).bindTooltip(() => t("marker.drag", t("maxseg.anchor.marker")));
  let from = null;
  m.on("dragstart", () => { from = m.getLatLng(); m.closeTooltip(); });
  m.on("dragend", () => {
    const ll = m.getLatLng();
    if (!latLngToPixel(ll)) {            // dropped outside the terrain: back where it was
      m.setLatLng(from);
      status.textContent = t("status.click_outside");
      scheduleStatusClear(status.textContent);
      return;
    }
    state.maxsegAnchor = { lat: ll.lat, lng: ll.lng };
    anchorChanged();
  });
  // A tap on the marker itself must never fall through to the map handler.
  m.on("click", (e) => L.DomEvent.stopPropagation(e));
  state.maxsegAnchorMarker = m;
}

// The map tap that sets the point (points.js hands it over while armed).
export function maxsegAnchorTap(latlng) {
  if (!latLngToPixel(latlng)) {          // outside the terrain: keep waiting
    status.textContent = t("status.click_outside");
    return;
  }
  armAnchorPick(false);
  placeAnchor(latlng);
  const ms = state.maxseg;               // a search on screen is redone by itself
  status.textContent = t(ms && (ms.line || ms.worker) ? "maxseg.anchor.redo" : "maxseg.anchor.set");
  scheduleStatusClear(status.textContent);
  // On a phone the sheet stepped aside for the tap: bring the panel back, the
  // row now shows the point and the search button is the next move.
  window.__simuDrawer?.open();
  anchorChanged();
}

// Drop the point. With rerun, a search on screen is redone without it; the
// terrain loader passes none (everything derived is being thrown away).
export function clearMaxsegAnchor({ rerun = false } = {}) {
  const had = !!state.maxsegAnchor;
  if (anchorArmed) armAnchorPick(false);
  placeAnchor(null);
  if (rerun && had) anchorChanged();
  else syncMaxsegAnchor();
}

function runMaxseg() {
  const r = state.lastResult;
  const metaEl = document.getElementById("maxseg-meta");
  const say = (txt) => { if (metaEl) metaEl.textContent = txt; };
  // A graph-mode result on screen has no raster passes field to search — and
  // a raster result it replaced may still be cached: searching that would
  // answer for something the map is not showing. Name the cause (v88; the
  // generic "compute a density field first" read as if no run had happened).
  if (state.lastGraphResult && graphModeActive()) { say(t("maxseg.need_raster")); return; }
  if (!state.dem || !r || !r.passes) { say(t("maxseg.need_passes")); return; }
  // Route/segment polylines are lat/lng-only in this app — every route draw is
  // gated on isGeographic (a projected DEM's raw origin+dx math would land the
  // line at garbage coordinates). Refuse honestly instead of drawing nowhere.
  if (!state.dem.isGeographic) { say(t("maxseg.need_geo")); return; }
  clearMaxseg();
  const gen = state.maxsegGen; // clearMaxseg just bumped it
  const cgen = state.computeGen;

  // Same channel the passes layer is showing: a compare run can display the
  // unconstrained scenario, and a pair-flow run the within-budget trips
  // ("pairs" → the most important existing corridor), the same trips over
  // free terrain ("terrain" → the corridors the relief itself would load) or
  // the latent demand ("latent" → where a new link would serve the most
  // trips). One selection
  // rule, shared with rerenderCachedResult (render.js displayedPassesField).
  const shown = displayedPassesField(r);
  const field = shown.field;
  const channel = shown.kind;

  const { H, W, dxM, dyM } = state.dem;
  const km = parseFloat(document.getElementById("maxseg-len")?.value);
  const targetLenM = (Number.isFinite(km) && km > 0 ? km : 20) * 1000;
  // Shape knobs (0 = off, clamped like the worker's own sanitiser): turn
  // smoothness and the anti-round-trip elongation preference. They steer the
  // SEARCH only — the displayed sum is always the drawn line's raw integral.
  const readShapeKnob = (id, dflt) => {
    const v = parseFloat(document.getElementById(id)?.value);
    return Number.isFinite(v) ? Math.min(4, Math.max(0, v)) : dflt;
  };
  const turnExp = readShapeKnob("maxseg-turn", 0.5);
  const elongExp = readShapeKnob("maxseg-elong", 0.5);
  // Local anti-round-trip window (km): blank = auto (target/8); 0 = off
  // (global chord reference only). Passed to the worker in metres.
  const lookRaw = document.getElementById("maxseg-lookback")?.value ?? "";
  const lookKm = parseFloat(lookRaw);
  const elongLookbackM = lookRaw.trim() === "" || !Number.isFinite(lookKm)
    ? targetLenM / 8
    : Math.max(0, lookKm) * 1000;
  // Consecutive non-overlapping segments (worker peels a tube per segment).
  // Clamp must match the worker's MAXSEG_MAX_SEGMENTS (v75 shipped with this
  // still at 10 while the worker + input said 100 — the knob silently capped).
  const nsegRaw = parseInt(document.getElementById("maxseg-nseg")?.value, 10);
  const nSegments = Number.isFinite(nsegRaw) ? Math.min(100, Math.max(1, nsegRaw)) : 1;
  // Geographic diversity (v89): spacing in km → metres; blank / 0 = off. Only
  // the search of segments 2+ reads it (see MAXSEG diversity in the worker).
  const spacingKm = parseFloat(document.getElementById("maxseg-spacing")?.value);
  const diversityM = Number.isFinite(spacingKm) && spacingKm > 0 ? spacingKm * 1000 : 0;

  // Search cell (v91): the block the field is averaged over before the rope
  // is laid, in metres; blank / 0 = automatic (the finest the cell budget
  // allows). A coarser cell smooths the field; it can only coarsen.
  const cellRaw = parseFloat(document.getElementById("maxseg-cell")?.value);
  const cellM = Number.isFinite(cellRaw) && cellRaw > 0 ? cellRaw : 0;
  // Search effort (v91): × the base number of seeds; the worker clamps to 1–8.
  const effortRaw = parseInt(document.getElementById("maxseg-effort")?.value, 10);
  const effort = Number.isFinite(effortRaw) ? Math.min(8, Math.max(1, effortRaw)) : 1;

  const minCellM = Math.min(dxM, dyM);
  const pick = pickMaxsegFactor(H, W, minCellM, targetLenM, cellM);
  if (!pick || pick.steps < 4) { say(t("maxseg.too_short")); return; }
  const f = pick.f;

  // Terrain mask (nodata + water + drawn barriers) — deliberately NOT the
  // network constraint: off-network cells carry zero density, so crossing
  // them adds length without reward and the DP avoids them on its own.
  const mask = buildComputeGrid({ maskOnly: true }).mask;
  const { density, allowed, Hc, Wc } = coarsenFieldForMaxseg(field, mask, H, W, f);

  // Fixed point (v93): the search cell it falls in — or, where that cell is
  // water / a barrier / nodata, the nearest open one, said in the result.
  let anchor = null, anchorNote = "";
  if (state.maxsegAnchor) {
    const px = latLngToPixel(L.latLng(state.maxsegAnchor.lat, state.maxsegAnchor.lng));
    if (!px) { say(t("maxseg.anchor.outside")); return; }
    const cellDx = dxM * f, cellDy = dyM * f;
    const hit = nearestAllowedCell(
      allowed, Hc, Wc, Math.min(Hc - 1, (px[0] / f) | 0), Math.min(Wc - 1, (px[1] / f) | 0),
      cellDx, cellDy, Math.max(ANCHOR_SNAP_M, ANCHOR_SNAP_CELLS * Math.max(cellDx, cellDy)),
    );
    if (!hit) { say(t("maxseg.anchor.blocked")); return; }
    anchor = hit.idx;
    if (hit.distM > 0) anchorNote = t("maxseg.anchor.snapped", fmtNum(Math.round(hit.distM / 10) * 10, 0));
  }

  // Field-wide mean over allowed coarse cells — the "×N of the field mean"
  // readout (scale-invariant, so raw passes counts and normalised densities
  // read the same).
  let fSum = 0, fCnt = 0;
  for (let i = 0; i < density.length; i++) if (allowed[i]) { fSum += density[i]; fCnt++; }
  const fieldMean = fCnt ? fSum / fCnt : 0;

  const w = new Worker(WORKER_URL);
  state.maxseg = { worker: w, line: null };
  const btn = document.getElementById("maxseg-run");
  if (btn) btn.disabled = true;
  const done = () => {
    if (btn) btn.disabled = false;
    w.terminate();
    if (state.maxseg && state.maxseg.worker === w) state.maxseg.worker = null;
  };
  w.onmessage = (ev) => {
    if (gen !== state.maxsegGen || cgen !== state.computeGen) return;
    const m = ev.data;
    if (m.kind === "progress") { say(t("maxseg.progress", Math.round(m.progress * 100))); return; }
    if (m.kind === "error") {
      done();
      // With a fixed point the two ways a search can find nothing have a
      // plain cause — say it instead of the worker's code.
      say(anchor !== null && m.message === "unreachable" ? t("maxseg.anchor.stuck")
        : anchor !== null && m.message === "anchor_blocked" ? t("maxseg.anchor.blocked")
        : t("maxseg.failed", m.message));
      return;
    }
    if (m.kind !== "maxseg-done") return;
    done();
    renderMaxseg(m, { f, Wc, fieldMean, minCellM, channel, anchored: anchor !== null, anchorNote });
  };
  w.onerror = (err) => {
    if (gen !== state.maxsegGen) return;
    done();
    say(t("maxseg.failed", err?.message || "worker error"));
  };
  w.postMessage(
    {
      kind: "maxseg", density, allowed, H: Hc, W: Wc, dx: dxM * f, dy: dyM * f, targetLenM, turnExp, elongExp,
      elongLookbackM, nSegments, diversityM, effort,
      // absent = the free search (the worker treats a present-but-bad value as an error)
      ...(anchor !== null ? { anchor } : {}),
    },
    [density.buffer, allowed.buffer],
  );
  say(t("maxseg.progress", 0));
}

// Segment colour: the 3C.c palette (default CET-R1) sampled at t = this
// segment's density ratio ÷ the run's best ratio — colour is PROPORTIONAL to
// how many times denser than the field the segment is, with the run's best
// at the palette top. Same anchor-lerp as routeColour.
function maxsegColour(tVal) {
  const name = document.getElementById("maxseg-colormap")?.value || "CET_R1";
  const anchors = COLORMAPS[name] || COLORMAPS.CET_R1;
  const m = anchors.length - 1;
  const fPos = Math.min(1, Math.max(0, tVal)) * m;
  const j = Math.floor(fPos), frac = fPos - j;
  const a = anchors[Math.min(j, m)], b = anchors[Math.min(j + 1, m)];
  const r = Math.round(a[0] + (b[0] - a[0]) * frac);
  const g = Math.round(a[1] + (b[1] - a[1]) * frac);
  const bl = Math.round(a[2] + (b[2] - a[2]) * frac);
  return `rgb(${r},${g},${bl})`;
}

// Palette change → restyle the drawn strokes in place (style layer only —
// same rule as recolorRouteLines: never a recompute, never a raster render).
export function recolorMaxsegStrokes() {
  const ms = state.maxseg;
  if (!ms || !ms.strokes) return;
  for (const s of ms.strokes) s.stroke.setStyle({ color: maxsegColour(s.t) });
}

function renderMaxseg(m, { f, Wc, fieldMean, minCellM, channel, anchored = false, anchorNote = "" }) {
  const { H, W } = state.dem;
  const segs = (m.segments && m.segments.length) ? m.segments : [m];
  // Density ratio (mean along segment ÷ field mean) per segment; the palette
  // position is PROPORTIONAL to it, normalised by the run's best ratio.
  const ratios = segs.map((seg) => {
    const meanD = seg.lengthM > 0 ? seg.sum / seg.lengthM : 0;
    return fieldMean > 0 ? meanD / fieldMean : 0;
  });
  const rMax = Math.max(...ratios);
  const entries = []; // {casing, stroke, ratio} per rank — z-sorted before adding
  const strokes = []; // {stroke, t} — for live palette recolouring
  const metaLines = [];
  let bounds = null;
  for (let si = 0; si < segs.length; si++) {
    const seg = segs[si];
    // Coarse flat indices → fine block-centre fractional cells → lat/lng.
    const pts = [];
    for (let i = 0; i < seg.path.length; i++) {
      const idx = seg.path[i];
      const cr = (idx / Wc) | 0, cc = idx - cr * Wc;
      pts.push(cellFracToLatLng(Math.min(H, cr * f + f / 2), Math.min(W, cc * f + f / 2)));
    }
    const meanD = seg.lengthM > 0 ? seg.sum / seg.lengthM : 0;
    const ratio = ratios[si];
    // Pair-flow channels: the field is a SHARE of the counted trips, so the
    // mean along the segment reads directly as "x % of those trips ride each
    // metre of it" — said in the label instead of a bare density number.
    // On a coarsened grid the block MEAN dilutes a corridor by the factor: a
    // one-cell street carrying share s through an f×f block averages s/f. The
    // trips crossing the search cell are the block's cross-section sum,
    // ≈ mean × f — that is what the label states (v91; f = 1 is unchanged.
    // Approximate where part of a block is masked: the mean is over its
    // allowed cells only).
    const pairLabel = { pairs: "maxseg.result_pairs", terrain: "maxseg.result_terrain", latent: "maxseg.result_latent" }[channel];
    // Certified floor (v91): the line's integral ÷ the worker's ceiling for
    // the field that search read. Rounded DOWN — it is a guarantee.
    // With a fixed point the ceiling is the one for lines FROM that point
    // (the worker's anchored bound), and the label says so.
    const floorTxt = Number.isFinite(seg.floor) && seg.floor > 0
      ? " · " + t(anchored ? "maxseg.floor_anchor" : "maxseg.floor", Math.min(100, Math.floor(100 * seg.floor + 1e-6)))
      : "";
    const label = (segs.length > 1 ? `S${si + 1}: ` : "") + (pairLabel
      ? t(pairLabel,
          fmtNum(seg.lengthM / 1000, 2),
          fmtNum(100 * meanD * f, 2),
          fmtNum(ratio, 1),
          Math.round(f * minCellM),
          Number.isFinite(seg.straightness) ? fmtNum(seg.straightness, 2) : "—")
      : t(
        "maxseg.result",
        fmtNum(seg.lengthM / 1000, 2),
        // a raw per-cell share: tiny, so it keeps the exponent — with the
        // language's decimal mark
        fmtSci(meanD, 2),
        fmtNum(ratio, 1),
        Math.round(f * minCellM),
        Number.isFinite(seg.straightness) ? fmtNum(seg.straightness, 2) : "—",
      )) + floorTxt;
    // Dark casing under each stroke: the segments hug the brightest corridor
    // cells by construction — exactly where a single thin line would vanish
    // into the hot end of the colormap.
    const tPos = rMax > 0 ? ratio / rMax : 1;
    const casing = L.polyline(pts, { color: "#1a1a1a", weight: 7, opacity: 0.8, pane: "routesPane", interactive: false });
    const stroke = L.polyline(pts, {
      color: maxsegColour(tPos), weight: Math.max(2.5, 4 - si * 0.15),
      opacity: Math.max(0.7, 0.95 - si * 0.03), pane: "routesPane",
    });
    stroke.bindTooltip(label, { sticky: true });
    stroke.bindPopup(label);
    entries.push({ casing, stroke, ratio });
    strokes.push({ stroke, t: tPos });
    bounds = bounds ? bounds.extend(stroke.getBounds()) : stroke.getBounds();
    metaLines.push(label);
  }
  // Z-order by density: add in ASCENDING ratio order so the densest segment
  // paints LAST (on top) at crossings, its casing separating it from the
  // lines beneath. The group goes on the map FIRST and layers are added one
  // by one — with the group already on the map each addLayer reaches the
  // pane immediately in call order, which is what fixes the paint order
  // (a pre-filled L.layerGroup(array) replays its members in internal id
  // order on addTo, not array order).
  entries.sort((a, b) => a.ratio - b.ratio);
  const line = L.layerGroup().addTo(map);
  for (const e of entries) { line.addLayer(e.casing); line.addLayer(e.stroke); }
  // Bring the result into view — the best segment is often far from the
  // current viewport, and "found but off-screen" reads as "nothing happened".
  if (bounds) map.fitBounds(bounds, { padding: [40, 40] });
  state.maxseg = { worker: null, line, strokes };
  const metaEl = document.getElementById("maxseg-meta");
  if (anchorNote) metaLines.push(anchorNote);
  if (metaEl) metaEl.innerHTML = metaLines.map(escapeHtml).join("<br/>");
  const clr = document.getElementById("maxseg-clear");
  if (clr) clr.style.display = "";
}

document.getElementById("maxseg-run")?.addEventListener("click", runMaxseg);
document.getElementById("maxseg-clear")?.addEventListener("click", clearMaxseg);
document.getElementById("maxseg-anchor-pick")?.addEventListener("click", () => {
  if (anchorArmed) { armAnchorPick(false); status.textContent = ""; return; }
  const metaEl = document.getElementById("maxseg-meta");
  if (!state.dem) { if (metaEl) metaEl.textContent = t("status.load_dem_first"); return; }
  // Same rule as the search itself: lines are only drawn in latitude/longitude.
  if (!state.dem.isGeographic) { if (metaEl) metaEl.textContent = t("maxseg.need_geo"); return; }
  armAnchorPick(true);
  status.textContent = t("maxseg.anchor.tap");
  sheetAsideForMapTap();
});
document.getElementById("maxseg-anchor-clear")?.addEventListener("click", () => clearMaxsegAnchor({ rerun: true }));
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && anchorArmed) { armAnchorPick(false); status.textContent = ""; }
});
