// The ready-made flows of group 0 (two of them also on the welcome card, one in
// the help window): one tap loads a terrain and everything the picture needs,
// and presses Calcular.
//
//   sampa      São Paulo's urban site at 30 m, WITH its streets, water and
//              bridges and 100 reference points placed by the census: free
//              terrain, all the streets and the cycling streets compared, under
//              a 150 kJ limit on each leg of a round trip. Two files of this site, examples/sampa-30m.tif
//              and examples/sampa-30m-setup.zip (about 5 MB): pulling the same
//              streets live reads 67 MB twice, and costs the public credits.
//              The setup is an ordinary bundle
//              with no result in it — the comparison itself runs here, on the
//              device. How both files are made: examples/README.md.
//   ariquemes  FABDEM around Ariquemes (Rondônia), read live from the
//              collective's cloud, and the energy field from the centre.
//   standard   the same comparison for the part of the map in view: FABDEM, its
//              streets, its rivers, lakes and sea, 200 points by the census, 200 kJ.
//   segments   the standard flow, then 3C.c's search: the 10 stretches of 5 km
//              that most routes share.
//
// Display and orchestration only: every computation goes through the ordinary
// Calcular (and "Buscar trecho") buttons, with the ordinary controls set.
import "./bundle.js"; // evaluation order — see ../app.js
import { fmtNum, t } from "./i18n.js";
import { lendControls, setGroupOpen } from "./panel.js";
import { map } from "./map.js";
import { state } from "./state.js";
import { runBtn, status } from "./dom.js";
import { FABDEM_ARCSEC, loadDemFromUrl, loadFabdemForView } from "./dem.js";
import { latLngToPixel, threeFieldsFit } from "./network-view.js";
import { FGB_PULL_MAX_DEG2, loadFgbNetwork } from "./network.js";
import { loadFgbWater } from "./water.js";
import {
  placeCensusRefPoints, placeRandomRefPoints, scheduleStatusClear, setEndpoint, syncPointDisplays,
  updateRunButtonState,
} from "./points.js";
import { applyMetadataToUI, readBundleArchive } from "./bundle.js";
import { hideWelcome } from "./guide.js";
import { creditsRefuse } from "./credits.js";
import { densityWorkerBytes, maxWorkersOverride, memBudgetBytes } from "./engines.js";

// Relative to the page: the site serves both files itself (and so does a
// local copy of the repository).
const SAMPA_TERRAIN = "./examples/sampa-30m.tif";
const SAMPA_SETUP = "./examples/sampa-30m-setup.zip";

// Ariquemes: 0.3° a side (33 km), the town in the middle. The box touches four
// 1° FABDEM tiles; only the blocks inside it are read.
const ARIQUEMES = { lat: -9.9133, lng: -63.0408, half: 0.15 };

// What each example decides. Everything else in the panel — the rider's
// weight and power, the palette, where to compute — stays the person's.
const SAMPA_CONTROLS = {
  "mode": "round", "e-max": "150", "e-max-mode": "leg",
  "want-topn": false, "want-pairflow": false,
  "n-refs": "100", "ref-sampling": "census", "want-density": true,
  "vec-graph-mode": false, "vec-constrain": true, "vec-compare": true,
  "net-interp": true, "energy-source": "constrained",
  "net-skip-main": false, // its streets come in the setup file, all of them
  "imp-enabled": true, "bridge-enabled": true,
};
const ARIQUEMES_CONTROLS = {
  "mode": "from", "e-max": "0", "want-topn": false, "want-density": false,
  "vec-graph-mode": false,
};
// The standard flow. Reference points where people live; where nobody does,
// spread evenly along the streets instead.
const STANDARD_CONTROLS = {
  "mode": "from", "e-max": "200", "e-max-mode": "leg",
  "want-topn": false, "want-pairflow": false,
  "n-refs": "200", "ref-sampling": "census", "want-density": true,
  "vec-graph-mode": false, "vec-constrain": true, "vec-compare": true,
  "net-interp": true, "energy-source": "constrained",
  "imp-enabled": true, "imp-rivers": true, "imp-corridor": true,
};
const SEGMENT_CONTROLS = { "maxseg-len": "5", "maxseg-nseg": "10" };
// The largest view the standard flow takes without asking, in square degrees. Up
// to what the loaders accept (FGB_PULL_MAX_DEG2) it is the person's choice.
const FLOW_ASK_DEG2 = 0.5;
// Controls the setup file's own restore writes besides the ones above.
const RESTORE_TOUCHES = ["imp-offset", "imp-opacity", "bridge-opacity"];

function setControls(values) {
  for (const [id, v] of Object.entries(values)) {
    const el = document.getElementById(id);
    if (!el) continue;
    if (el.type === "checkbox") {
      if (el.checked === v) continue;
      el.checked = v;
    } else {
      if (el.value === v) continue;
      el.value = v;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

const hasError = () => !!status.querySelector('span[style*="ff6b6b"]');
const sayError = (txt) => { status.innerHTML = `<span style="color:#ff6b6b">${txt}</span>`; };
function failed() {
  if (!hasError()) sayError(t("welcome.failed"));
}
const until = (cond) => new Promise((ok) => {
  const look = () => { if (cond()) ok(); else setTimeout(look, 100); };
  look();
});

// Waits for a loader that installs a terrain. True when ITS terrain is the one
// on screen; false when it failed (the loader said why) — and null when the
// person chose another terrain meanwhile, which is not a failure.
async function terrainOf(start) {
  const before = state.dem;
  const p = start();
  const gen = state.demLoadGen;
  await p;
  if (gen !== state.demLoadGen) return null;
  return state.dem !== null && state.dem !== before && !hasError();
}

async function sampa() {
  // Both files at once; the terrain is the one with the progress bar.
  const setup = fetch(SAMPA_SETUP).then((r) => {
    if (!r.ok) throw new Error(`HTTP ${r.status} fetching ${SAMPA_SETUP}`);
    return r.arrayBuffer();
  });
  setup.catch(() => { /* reported where it is awaited */ });
  const ok = await terrainOf(() =>
    loadDemFromUrl(new URL(SAMPA_TERRAIN, document.baseURI).href, "Sampa Sítio Urbano, 30 m"));
  if (ok === null) return;
  if (!ok) { failed(); return; }
  const dem = state.dem;
  status.textContent = t("welcome.loading");
  const { md, bin } = await readBundleArchive(await setup);
  if (state.dem !== dem) return;
  await lendControls([...Object.keys(SAMPA_CONTROLS), ...RESTORE_TOUCHES], () => {
    setControls(SAMPA_CONTROLS);
    // The restore writes the file's own mode, and a setup cached from before
    // says "from": the example's is the one above.
    applyMetadataToUI({ ...md, params: { ...md.params, mode: SAMPA_CONTROLS.mode } }, bin);
  });
  if (!state.networkMask || !state.impassable || !state.bridges || !state.refPoints.length) {
    throw new Error("the example's setup does not match its terrain");
  }
  state.example = "sampa";
  compute();
}

async function ariquemes() {
  const { lat, lng, half } = ARIQUEMES;
  const ok = await terrainOf(() => loadFabdemForView({
    south: lat - half, north: lat + half, west: lng - half, east: lng + half, label: "Ariquemes",
  }));
  if (ok === null) return;
  if (!ok) { failed(); return; }
  await lendControls(Object.keys(ARIQUEMES_CONTROLS), () => setControls(ARIQUEMES_CONTROLS));
  const centre = L.latLng(lat, lng);
  const rc = latLngToPixel(centre);
  if (!rc) throw new Error("the centre fell outside the terrain");
  setEndpoint("src", rc, centre);
  syncPointDisplays();
  state.example = "ariquemes";
  compute();
}

// May the standard flow run over the view? Yes up to FLOW_ASK_DEG2, the person's
// answer above it, and no where the loaders themselves refuse. Asked before
// anything moves: "no" leaves the page as it was.
async function viewAccepted() {
  const b = map.getBounds();
  const w = b.getEast() - b.getWest(), h = b.getNorth() - b.getSouth();
  if (w * h <= FLOW_ASK_DEG2) return true;
  const km = [
    fmtNum(w * 111.32 * Math.cos((b.getCenter().lat * Math.PI) / 180), 0), fmtNum(h * 111.32, 0),
  ];
  if (w * h > FGB_PULL_MAX_DEG2) {
    sayError(t("flow.too_big", ...km));
    return false;
  }
  const cells = (w * h) / (FABDEM_ARCSEC * FABDEM_ARCSEC);
  const nDirs = +document.getElementById("n-dirs").value;
  const tight = !maxWorkersOverride() && densityWorkerBytes({ N: cells, round: false, nDirs }) > memBudgetBytes();
  return ask({
    title: t("flow.big_title"),
    lines: [
      t("flow.big_lead", ...km, fmtNum(cells / 1e6, 0)),
      tight ? t("flow.big_memory") : "",
      threeFieldsFit(cells) ? "" : t("flow.big_two"),
    ],
    yes: t("flow.big_yes"), no: t("flow.big_no"),
  });
}

// A question over the page; true for `yes`. Modal, so the view asked about is
// the view computed. Escape is "no".
function ask({ title, lines, yes, no }) {
  const dlg = document.createElement("dialog");
  dlg.className = "ask-card";
  dlg.setAttribute("aria-labelledby", "ask-title");
  const add = (tag, text, props = {}) => dlg.appendChild(Object.assign(document.createElement(tag), { textContent: text, ...props }));
  add("h2", title, { id: "ask-title" });
  for (const line of lines) if (line) add("p", line);
  add("button", yes, { type: "button", className: "welcome-primary", onclick: () => dlg.close("yes") });
  add("button", no, { type: "button", className: "secondary", autofocus: true, onclick: () => dlg.close() });
  document.body.append(dlg);
  dlg.showModal();
  return new Promise((ok) => dlg.addEventListener("close", () => {
    dlg.remove();
    ok(dlg.returnValue === "yes");
  }, { once: true }));
}

// FABDEM of the part of the map in view, its streets and its water, 200 points,
// 200 kJ, with and without the streets. Each step stops the flow with its loader's own
// message; so does another terrain, or another flow, chosen meanwhile. True
// when the comparison was started.
async function standard() {
  const mine = flowGen;
  if (!(await terrainOf(() => loadFabdemForView()))) return false;
  const dem = state.dem;
  const live = () => mine === flowGen && state.dem === dem;
  // The whole terrain's streets, wherever the map has moved meanwhile. (A new
  // terrain has none, so a mask here is this pull's.)
  await loadFgbNetwork();
  if (!live() || !state.networkMask) return false;
  await lendControls(Object.keys(STANDARD_CONTROLS), () => setControls(STANDARD_CONTROLS));
  // Without the water the free terrain would cross rivers and the sea (0 m in
  // FABDEM) as flat ground, so the flow does not go on without it. Before the
  // points: none may stand in the water.
  if (!(await loadFgbWater()) || !live()) return false;
  const n = +STANDARD_CONTROLS["n-refs"];
  await until(() => !state.censusInFlight); // a query for the terrain before this one
  if (!live()) return false;
  const placed = await placeCensusRefPoints(n);
  if (!live()) return false;
  if (placed === "no_people") {
    await lendControls(["ref-sampling"], () => setControls({ "ref-sampling": "sobol" }));
    status.textContent = t("flow.nobody", fmtNum(n));
    placeRandomRefPoints(n);
  }
  if (!state.refPoints.length) return false;
  state.example = "standard";
  compute();
  return true;
}

// The standard flow, then the search of 3C.c on its result.
async function segments() {
  if (!(await standard())) return;
  const gen = state.computeGen; // moves when this run is cancelled, fails or is replaced
  await until(() => state.computeGen !== gen || !state.computeStartedAt);
  if (state.computeGen !== gen || !state.lastResult) return;
  await lendControls(Object.keys(SEGMENT_CONTROLS), () => setControls(SEGMENT_CONTROLS));
  setGroupOpen("maxseg-group", true);
  document.getElementById("maxseg-run").click();
  status.textContent = t("flow.searching");
  await until(() => state.computeGen !== gen || !state.maxseg?.worker);
  if (state.computeGen !== gen) return;
  const found = state.maxseg?.strokes?.length;
  status.textContent = found
    ? t("flow.found", fmtNum(found), fmtNum(+SEGMENT_CONTROLS["maxseg-len"]))
    : document.getElementById("maxseg-meta").textContent;
  scheduleStatusClear(status.textContent, 14000);
}

function compute() {
  updateRunButtonState();
  if (!runBtn.disabled) runBtn.click();
}

const RUNNERS = { sampa, ariquemes, standard, segments };
// What reads the collective's cloud: refused before anything moves while the
// public credits are empty (the welcome card stays, with São Paulo on it).
const CLOUD = new Set(["ariquemes", "standard", "segments"]);
const OF_THE_VIEW = new Set(["standard", "segments"]);
let flowGen = 0; // one flow at a time: a new one leaves the last where it is

export async function runExample(id) {
  if (CLOUD.has(id) && creditsRefuse()) return;
  if (OF_THE_VIEW.has(id) && !(await viewAccepted())) return;
  flowGen++;
  hideWelcome();
  document.getElementById("help-modal")?.classList.remove("active");
  window.__simuDrawer?.close(); // the terrain is framed above the sheet: give it the room
  try {
    await RUNNERS[id]();
  } catch (err) {
    console.error(`[example] ${id}`, err);
    failed();
  }
}

document.addEventListener("DOMContentLoaded", () => {
  for (const [btn, id] of [
    ["welcome-try", "sampa"], ["welcome-ariquemes", "ariquemes"],
    ["ex-sampa30", "sampa"], ["ex-ariquemes", "ariquemes"],
    ["flow-standard", "standard"], ["flow-segments", "segments"],
    ["help-try-example", "sampa"], // the help window's opening
  ]) document.getElementById(btn)?.addEventListener("click", () => runExample(id));
});
