// Network line overlay, snapToNetwork(), lat/lng ↔ DEM pixel conversion.
import "./water.js"; // evaluation order — see ../app.js
import { t } from "./i18n.js";
import { map } from "./map.js";
import { state } from "./state.js";
import { status } from "./dom.js";
import { maxWorkersOverride, memBudgetBytes } from "./engines.js";
import { graphModeActive } from "./graph-mode.js";

// ---- Optional vector-network rendering (black lines, fixed ground width) --
// Leaflet polyline weights are in CSS pixels, so a fixed ground width needs
// a per-zoom conversion: metres per CSS pixel in Web Mercator at zoom z is
// 156543.03 · cos(lat) / 2^z. Re-applied on zoomend and on width/opacity
// input changes (live setStyle on the existing layers — no rebuild).

export function networkLineWidthM() {
  const v = parseFloat(document.getElementById("vec-render-width")?.value);
  return Number.isFinite(v) && v > 0 ? v : 4;
}

export function networkLineOpacity() {
  const v = parseFloat(document.getElementById("vec-render-opacity")?.value);
  return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1;
}

export function networkLineWeightPx() {
  const zoom = map.getZoom();
  const lat = map.getCenter().lat;
  const mPerPx = 156543.03392 * Math.abs(Math.cos((lat * Math.PI) / 180)) / 2 ** zoom;
  // Floor at 0.75 px so the network stays visible when zoomed far out.
  return Math.max(0.75, networkLineWidthM() / mPerPx);
}

export function applyNetworkLinesOverlay() {
  if (state.networkLinesLayer) { state.networkLinesLayer.remove(); state.networkLinesLayer = null; }
  const on = !!document.getElementById("vec-render")?.checked;
  if (!on) return;
  if (!state.networkLines || !state.networkLines.length) {
    if (state.networkMask) {
      // Mask exists but geometry wasn't kept (over the vertex cap).
      status.textContent = t("status.net_too_large");
    }
    return;
  }
  // One shared canvas renderer — thousands of SVG paths would crawl.
  const renderer = L.canvas({ padding: 0.3, pane: "networkPane" });
  const weight = networkLineWeightPx();
  const opacity = networkLineOpacity();
  // A SINGLE Leaflet MultiPolyline (nested latlngs, one per line) instead of
  // one L.Polyline PER line — a city-scale network is 50k-200k lines, and one
  // layer object per line means seconds of main-thread build time plus
  // Leaflet re-iterating every one of them on every pan/zoom redraw. All
  // lines share the same style, so a single layer renders the identical
  // image.
  state.networkLinesLayer = L.polyline(state.networkLines, {
    color: "#000",
    weight,
    opacity,
    interactive: false,
    renderer,
    pane: "networkPane",
  }).addTo(map);
}

export function updateNetworkLineStyle() {
  if (!state.networkLinesLayer) return;
  const weight = networkLineWeightPx();
  const opacity = networkLineOpacity();
  // state.networkLinesLayer is a single L.Polyline since applyNetworkLinesOverlay
  // was switched to the MultiPolyline form; the eachLayer branch is kept only
  // in case a layerGroup ever occurs again here.
  if (typeof state.networkLinesLayer.setStyle === "function") state.networkLinesLayer.setStyle({ weight, opacity });
  else state.networkLinesLayer.eachLayer((l) => l.setStyle({ weight, opacity }));
}

map.on("zoomend", updateNetworkLineStyle);

// Whether the loaded network actually constrains the NEXT compute. The
// "Constrain compute to network" checkbox lets a network stay loaded —
// e.g. for the vector line rendering — without restricting the search
// graph (or snapping clicks, or gating src/dst).
export function networkConstraintActive() {
  return !!state.networkMask && (document.getElementById("vec-constrain")?.checked ?? true);
}

// ---- What "Comparar" compares (1B, #vec-compare) ----------------------------
// The free terrain, all the streets and the cycling streets, when the loaded
// streets say which are which (state.streetKinds, set with the network). `why`
// = what keeps it to the terrain and the streets in use, or null: "graph" (the
// exact street lines), "unknown" (the source does not tell the road types),
// "same" (every street here is a cycling one), "none" (no street is), "big"
// (three fields of this terrain do not fit). One answer for the run, the
// estimate and the note under the option.
const THREE_WAY_BYTES_PER_CELL = 64; // what the page holds of a three-way result at its peak
// Do three fields of N cells fit this device? (A number typed in #max-workers
// is the person vouching for more memory than the browser reports.)
export const threeFieldsFit = (N) => THREE_WAY_BYTES_PER_CELL * N <= memBudgetBytes() || !!maxWorkersOverride();
export function comparePlan() {
  const graph = graphModeActive();
  const on = (graph || networkConstraintActive()) && !!document.getElementById("vec-compare")?.checked;
  const kinds = state.streetKinds, N = state.dem ? state.dem.H * state.dem.W : 0;
  const why = graph ? "graph" : !kinds ? "unknown" : kinds.why ||
    (threeFieldsFit(N) ? null : "big");
  return { on, why, three: on && !why };
}

export function syncCompareNote() {
  const note = document.getElementById("vec-compare-note");
  if (!note) return;
  const { on, why } = comparePlan();
  note.hidden = !(on && why && state.networkMask);
  if (note.hidden) return;
  note.dataset.i18n = "net.compare_two_" + why;
  note.textContent = t(note.dataset.i18n);
}

// Splits the streets in two (state.streetKinds): `all` of them and the
// `cycling` ones, both rasterised as the network's mask is. `why` as above.
export function streetKindsOf(all, cycling, told) {
  if (!told || !cycling) return { all, cycling: null, why: "unknown" };
  let nAll = 0, nCycling = 0;
  for (let i = 0; i < all.length; i++) { if (all[i]) nAll++; if (cycling[i]) nCycling++; }
  const why = nCycling === nAll ? "same" : nCycling === 0 ? "none" : null;
  return { all, cycling: why ? null : cycling, why, cells: nCycling };
}

// The streets the reference points and the ends of a route have to lie on: in a
// three-way comparison the cycling ones, which all three scenarios can leave from.
export const pointStreets = () => (comparePlan().three ? state.streetKinds.cycling : state.networkMask);

// Puts the controls of 3C under the group of what is on the map. `channels`:
// the scenarios painted (lib/scenarios.js), the main one first, whose controls
// (#passes-primary) go to 3C.a (streets) or, for the terrain alone, to 3C.b.
// The other colours of a difference view have their own: #passes-dual-row (the
// terrain's, 3C.b) and #passes-cycling-row (the cycling streets', 3C.a).
// `networkUsed` must reflect whether THIS result is network-constrained (NOT
// just the scenario, which is "constrained" even for a plain terrain compute).
export function applyDensityChannelGroups(channels, networkUsed) {
  const onTerrain = channels[0] === "unconstrained" || !networkUsed;
  const el = (id) => document.getElementById(id);
  const show = (id, on) => { const x = el(id); if (x) x.style.display = on ? "" : "none"; };
  const primary = el("passes-primary"), host = el(onTerrain ? "density-terrain-body" : "density-net-body");
  if (primary && host && primary.parentElement !== host) host.insertBefore(primary, host.firstChild);
  const others = channels.slice(1);
  show("result-density-net-group", !onTerrain);
  show("result-density-terrain-group", onTerrain || others.includes("unconstrained"));
  show("passes-dual-row", others.includes("unconstrained"));
  show("passes-cycling-row", others.includes("cycling"));
  show("passes-primary-name", others.includes("cycling"));
}

// Snap a (row, col) pixel to the nearest network cell. Expanding-ring
// search with NO hard cutoff (capped only by the grid): the old version
// gave up at the snap-radius input, which on sparse networks turned every
// map click into a rejection — src never set, Compute permanently
// disabled. The radius input is now the "silent zone": snaps within it
// are quiet, snaps beyond it work too but the caller can tell the user
// how far the point moved (see snapToNetwork.lastDistance).
// Returns the original RC when the network is off / not constraining /
// genuinely empty.
export function snapToNetwork(rc, net = pointStreets()) {
  snapToNetwork.lastDistance = 0;
  if (!networkConstraintActive() || !state.dem) return rc;
  const [r, c] = rc;
  const { W, H, mask } = state.dem;
  if (r < 0 || r >= H || c < 0 || c >= W) return rc;
  if (net[r * W + c]) return rc;
  const maxRing = Math.max(H, W);
  for (let ring = 1; ring <= maxRing; ring++) {
    let bestD2 = Infinity, bestRC = null;
    // Walk the square ring at Chebyshev distance `ring`. The first ring
    // containing network cells holds the Euclidean nearest among rings
    // ≤ ring+1; checking one extra ring after a hit keeps it exact enough
    // for snapping purposes (cells, not metres).
    const scanRing = (rg) => {
      for (let dc = -rg; dc <= rg; dc++) {
        for (const dr of (Math.abs(dc) === rg
          ? Array.from({ length: 2 * rg + 1 }, (_, k) => k - rg)
          : [-rg, rg])) {
          const rr = r + dr, cc = c + dc;
          if (rr < 0 || rr >= H || cc < 0 || cc >= W) continue;
          const i = rr * W + cc;
          if (net[i] && mask[i]) {
            const d2 = dr * dr + dc * dc;
            if (d2 < bestD2) { bestD2 = d2; bestRC = [rr, cc]; }
          }
        }
      }
    };
    scanRing(ring);
    if (bestRC) {
      scanRing(Math.min(maxRing, ring + 1));
      snapToNetwork.lastDistance = Math.sqrt(bestD2);
      return bestRC;
    }
  }
  return rc; // empty network — caller handles the message
}

// ------- Map clicks: set points -------
// Convert lat/lon to DEM pixel coords. For a UTM DEM this needs proj4; for
// the prototype we accept WGS84 DEMs OR provide a small UTM helper.
// The cleanest demo path is to show the DEM extent on the map in its native
// units. To keep dependencies minimal, the prototype assumes DEMs in EPSG:4326.
// Production: pull in proj4 and parse the GeoKeys to get the source CRS.

export function latLngToPixel(latlng) {
  if (!state.dem) return null;
  const { originX, originY, dx, dy, W, H, isGeographic } = state.dem;
  // For a geographic DEM (lon = x, lat = y):
  if (isGeographic) {
    const col = Math.floor((latlng.lng - originX) / dx);
    const row = Math.floor((originY - latlng.lat) / dy);
    if (row < 0 || row >= H || col < 0 || col >= W) return null;
    return [row, col];
  }
  // For UTM DEMs we'd need proj4 here. As a fallback, treat the click
  // as if it were in the DEM's native units (only useful for testing
  // against a small DEM you've manually situated).
  return null;
}

export function pixelToLatLng(r, c) {
  if (!state.dem) return null;
  const { originX, originY, dx, dy, isGeographic } = state.dem;
  if (isGeographic) {
    return L.latLng(originY - (r + 0.5) * dy, originX + (c + 0.5) * dx);
  }
  return null;
}
