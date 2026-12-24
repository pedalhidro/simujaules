// The ready-made examples of the welcome card, the help window and 1A: one tap
// loads a terrain, everything the picture needs, and presses Calcular.
//
//   sampa      São Paulo's urban site at 30 m, WITH its streets, water and
//              bridges and 100 reference points placed by the census, compared
//              with and without the streets under a 150 kJ limit. Two files of
//              this site, examples/sampa-30m.tif and examples/sampa-30m-setup.zip
//              (about 5 MB): pulling the same streets live reads 67 MB twice,
//              and costs the public credits. The setup is an ordinary bundle
//              with no result in it — the comparison itself runs here, on the
//              device. How both files are made: examples/README.md.
//   ariquemes  FABDEM around Ariquemes (Rondônia), read live from the
//              collective's cloud, and the energy field from the centre.
//
// Display and orchestration only: every computation goes through the ordinary
// Calcular button, with the ordinary controls set.
import "./bundle.js"; // evaluation order — see ../app.js
import { t } from "./i18n.js";
import { lendControls } from "./panel.js";
import { state } from "./state.js";
import { runBtn, status } from "./dom.js";
import { loadDemFromUrl, loadFabdemForView } from "./dem.js";
import { latLngToPixel } from "./network-view.js";
import { setEndpoint, syncPointDisplays, updateRunButtonState } from "./points.js";
import { applyMetadataToUI, readBundleArchive } from "./bundle.js";
import { hideWelcome } from "./guide.js";
import { creditsRefuse } from "./credits.js";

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
  "mode": "from", "e-max": "150", "e-max-mode": "leg",
  "want-topn": false, "want-pairflow": false,
  "n-refs": "100", "ref-sampling": "census", "want-density": true,
  "vec-graph-mode": false, "vec-constrain": true, "vec-compare": true,
  "net-interp": true, "energy-source": "constrained",
  "imp-enabled": true, "bridge-enabled": true,
};
const ARIQUEMES_CONTROLS = {
  "mode": "from", "e-max": "0", "want-topn": false, "want-density": false,
  "vec-graph-mode": false,
};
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
function failed() {
  if (!hasError()) status.innerHTML = `<span style="color:#ff6b6b">${t("welcome.failed")}</span>`;
}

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
    applyMetadataToUI(md, bin);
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

function compute() {
  updateRunButtonState();
  if (!runBtn.disabled) runBtn.click();
}

const RUNNERS = { sampa, ariquemes };

export async function runExample(id) {
  // The Ariquemes terrain is read from the collective's cloud: with the public
  // credits empty it is refused before anything moves (the card stays, with
  // the other example on it).
  if (id === "ariquemes" && creditsRefuse()) return;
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
    ["help-try-example", "sampa"], // the help window's opening
  ]) document.getElementById(btn)?.addEventListener("click", () => runExample(id));
});
