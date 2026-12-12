// The first-run path and the panel's signposts: the three steps, one-line
// group summaries, remembered open groups, "?" explanations, the welcome
// card with its one-tap example, and the phone's sheet-height variable.
// Display only — nothing here feeds a computation.
import "./bundle.js"; // evaluation order — see ../app.js
import { fmtNum, t, tAll } from "./i18n.js";
import { setGroupOpen } from "./panel.js";
import { map } from "./map.js";
import { state } from "./state.js";
import { computeMode } from "./compute-source.js";
import { runBtn, status } from "./dom.js";
import { DEM_EXAMPLES, loadDemFromUrl } from "./dem.js";
import { pixelToLatLng } from "./network-view.js";
import { setEndpoint, syncPointDisplays, updateRunButtonState } from "./points.js";
import { shareLinkAvailable } from "./share.js";

const GROUPS_KEY = "simu-groups";
const WELCOMED_KEY = "simu-welcomed";

// localStorage may throw (private mode, blocked storage) — never let that
// stop the page.
function store(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch { /* not persisted — fine */ }
  return null;
}

// ---- Steps + group summaries ----------------------------------------------
// Called from panel.js's syncLoadedHighlights(), i.e. on every state change
// the panel already reacts to. It may run before this module's top-level
// code, so it reads only the DOM and `state` (no module-level bindings).
function setText(id, txt) {
  const el = document.getElementById(id);
  if (el && el.textContent !== txt) el.textContent = txt;
}

function coverageKm() {
  const d = state.dem;
  if (!d) return null;
  let xKm, yKm;
  if (d.isGeographic) {
    const latRef = d.originY - (d.H * d.dy) / 2;
    xKm = (d.W * d.dx * 111320 * Math.cos((latRef * Math.PI) / 180)) / 1000;
    yKm = (d.H * d.dy * 110574) / 1000;
  } else {
    xKm = (d.W * d.dx) / 1000;
    yKm = (d.H * d.dy) / 1000;
  }
  return [xKm, yKm];
}

function loadedSummary(loaded, toggleId, drawn) {
  if (drawn) return t("sum.drawn");
  if (!loaded) return "";
  return document.getElementById(toggleId)?.checked ? t("sum.loaded_on") : t("sum.loaded_off");
}

export function syncGuide() {
  const density = !!document.getElementById("want-density")?.checked;
  const nRefs = state.refPoints ? state.refPoints.length : 0;
  const hasResult = !!(state.lastResult || state.lastGraphResult);

  // -- the three steps
  const done = {
    terrain: !!state.dem,
    points: density ? nRefs > 0 : !!state.src,
    run: hasResult,
  };
  let next = null;
  for (const btn of document.querySelectorAll("#steps .step")) {
    const key = btn.dataset.step;
    const isDone = !!done[key];
    const isNext = !isDone && next === null;
    if (isNext) next = key;
    btn.classList.toggle("is-done", isDone);
    btn.classList.toggle("is-next", isNext);
    if (isNext) btn.setAttribute("aria-current", "step"); else btn.removeAttribute("aria-current");
    const num = btn.querySelector(".step-n");
    if (num) {
      if (!num.dataset.n) num.dataset.n = num.textContent;
      const mark = isDone ? "✓" : num.dataset.n;
      if (num.textContent !== mark) num.textContent = mark;
    }
    const lab = btn.querySelector("[data-i18n]");
    if (lab) {
      if (key === "points") {
        const k = density ? "step.points_refs" : "step.points";
        if (lab.dataset.i18n !== k) { lab.dataset.i18n = k; lab.textContent = t(k); }
      }
      btn.setAttribute("aria-label", t(isDone ? "step.done" : "step.todo", lab.textContent));
    }
  }

  // -- one line per closed group
  const cov = coverageKm();
  setText("sum-terrain", cov ? t("sum.terrain", fmtNum(cov[0], 1), fmtNum(cov[1], 1)) : "");
  setText("sum-streets", loadedSummary(!!state.networkMask, "vec-constrain", false));
  const drawnImp = !!((state.drawnImpassable && state.drawnImpassable.length) ||
                      (state.drawnPassable && state.drawnPassable.length));
  setText("sum-water", loadedSummary(!!state.impassable, "imp-enabled", drawnImp && !state.impassable));
  const nBridges = state.bridges ? state.bridges.length : 0;
  const drawnPortals = !!(state.drawnPortals && state.drawnPortals.length);
  setText("sum-bridges", nBridges
    ? (document.getElementById("bridge-enabled")?.checked ? t("sum.bridges", fmtNum(nBridges)) : t("sum.loaded_off"))
    : (drawnPortals ? t("sum.drawn") : ""));
  const mass = parseFloat(document.getElementById("mass")?.value);
  const pflat = parseFloat(document.getElementById("pflat")?.value);
  setText("sum-params", Number.isFinite(mass) && Number.isFinite(pflat)
    ? t("sum.params", fmtNum(mass), fmtNum(pflat)) : "");
  let pts = "";
  if (state.dem) {
    if (density) pts = nRefs ? t("sum.points_refs", fmtNum(nRefs)) : t("sum.points_none");
    else pts = !state.src ? t("sum.points_none") : t(state.dst ? "sum.points_ab" : "sum.points_a");
  }
  setText("sum-points", pts);
  setText("sum-exec", t("sum.exec_" + computeMode()));
  // The reach range counts only while 3D shows it (the reach layer is on).
  const reachRow = document.getElementById("reach-range-row");
  const rangeIds = reachRow && !reachRow.hidden ? ["vmin", "vmax", "reach-min", "reach-max"] : ["vmin", "vmax"];
  const pinned = rangeIds.some((id) => (document.getElementById(id)?.value || "").trim() !== "");
  setText("sum-legend", hasResult ? t(pinned ? "sum.scale_fixed" : "sum.scale_auto") : "");

  // -- sharing appears with a result
  const shareRow = document.getElementById("share-row");
  if (shareRow) shareRow.hidden = !hasResult;
  const linkBtn = document.getElementById("share-link");
  if (linkBtn) linkBtn.hidden = !shareLinkAvailable();
}

// A step opens the group where it is done (and the sheet, on a phone).
function wireSteps() {
  document.getElementById("steps")?.addEventListener("click", (e) => {
    const btn = e.target.closest(".step");
    if (!btn) return;
    window.__simuDrawer?.open();
    if (btn.dataset.step === "run") {
      runBtn.scrollIntoView({ block: "nearest" });
      runBtn.focus({ preventScroll: true });
      return;
    }
    const id = btn.dataset.open;
    const group = id && document.getElementById(id);
    if (!group) return;
    setGroupOpen(id, true);
    rememberGroup(group);
    group.scrollIntoView({ block: "start", behavior: "auto" });
  });
}

// ---- Remembered groups ------------------------------------------------------
// Only what the PERSON opened or closed is remembered (a click on a summary);
// the app's own openings (a terrain loaded, a result ready) are not.
function readGroups() {
  try {
    const o = JSON.parse(store(GROUPS_KEY) || "{}");
    return o && typeof o === "object" ? o : {};
  } catch { return {}; }
}
function rememberGroup(details) {
  if (!details.id) return;
  const o = readGroups();
  o[details.id] = !!details.open;
  store(GROUPS_KEY, JSON.stringify(o));
}
function wireGroupMemory() {
  const cols = document.querySelector(".panel-cols");
  if (!cols) return;
  const saved = readGroups();
  for (const [id, open] of Object.entries(saved)) {
    const el = document.getElementById(id);
    if (el && el.tagName === "DETAILS" && cols.contains(el)) el.open = !!open;
  }
  cols.addEventListener("click", (e) => {
    const sum = e.target.closest("summary");
    const details = sum && sum.parentElement;
    if (!details || details.tagName !== "DETAILS" || !details.id) return;
    // The click toggles the <details> after this handler — read it next tick.
    setTimeout(() => rememberGroup(details), 0);
  });
}

// ---- "?" explanations --------------------------------------------------------
// The longer explanations lived only in title="" tooltips, which a finger
// never sees. Each gets a small "?" that unfolds the same text below the row.
// The text node carries data-i18n, so a language switch retranslates it.
function wireTips() {
  const cols = document.querySelector(".panel-cols");
  if (!cols) return;
  let n = 0;
  const seen = new Set();
  for (const el of cols.querySelectorAll("[data-i18n-title]")) {
    if (el.matches("button, summary, option") || el.closest("summary")) continue;
    const key = el.dataset.i18nTitle;
    // Where the "?" goes and where the text unfolds:
    //   a checkbox row  → "?" at the end of the row, text under the row;
    //   a field's label → "?" beside the label, text under the field.
    let anchor, after;
    const check = el.closest(".check-row");
    if (check) {
      anchor = check; after = check;
    } else {
      const label = el.tagName === "LABEL" ? el
        : (el.id ? cols.querySelector(`label[for="${el.id}"]`) : null);
      if (!label) continue;
      anchor = label;
      after = (label.htmlFor && document.getElementById(label.htmlFor)) || label;
    }
    if (seen.has(anchor)) continue; // label and field often carry the same text
    seen.add(anchor);
    const id = `tip-${++n}`;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "tip-btn";
    btn.textContent = "?";
    btn.dataset.i18nAria = "tip.open";
    btn.setAttribute("aria-label", t("tip.open"));
    btn.setAttribute("aria-expanded", "false");
    btn.setAttribute("aria-controls", id);
    const text = document.createElement("div");
    text.className = "tip-text";
    text.id = id;
    text.hidden = true;
    text.dataset.i18n = key;
    text.textContent = t(key);
    if (check) check.appendChild(btn);
    else { anchor.classList.add("has-tip"); anchor.after(btn); }
    after.after(text);
    btn.addEventListener("click", (e) => {
      e.preventDefault(); // inside a checkbox row: never toggle the checkbox
      e.stopPropagation();
      const open = text.hidden;
      text.hidden = !open;
      btn.setAttribute("aria-expanded", open ? "true" : "false");
    });
  }
}

// A "?" written in the markup, for a block that is neither a label nor a check
// row (the A/B rows of 2B): <button class="tip-btn" data-tip="<id>"> beside a
// <div class="tip-text" id="<id>" hidden data-i18n="…">.
function wireStaticTips() {
  document.addEventListener("click", (e) => {
    const btn = e.target.closest?.(".tip-btn[data-tip]");
    if (!btn) return;
    const text = document.getElementById(btn.dataset.tip);
    if (!text) return;
    e.preventDefault();
    const open = text.hidden;
    text.hidden = !open;
    btn.setAttribute("aria-expanded", open ? "true" : "false");
  });
}

// ---- Empty-state lines -------------------------------------------------------
// "Nenhuma rua carregada.", "0 portal(is) desenhado(s)", "nenhum ponto de
// referência marcado": lines that only say nothing is there, under buttons that
// already say what can be loaded. Each stays in the page with its text (the
// modules that write them are untouched, and the harness reads them) and is
// simply not shown while it holds its empty sentence — in either language,
// since some of them are not rewritten on a language switch.
const EMPTY_NOTES = [
  ["dem-meta", () => tAll("dem.no_dem")],
  ["vec-meta", () => tAll("net.no_network")],
  ["imp-meta", () => tAll("imp.none")],
  ["bridge-meta", () => tAll("bridge.none")],
  ["draw-impassable-meta", () => tAll("draw.imp_meta", 0, 0)],
  ["draw-portal-meta", () => tAll("draw.portal_meta", 0)],
  ["ref-display", () => tAll("ref.none")],
  ["maxseg-meta", () => ["—"]],
];
function wireEmptyNotes() {
  for (const [id, empties] of EMPTY_NOTES) {
    const el = document.getElementById(id);
    if (!el) continue;
    const sync = () => {
      const text = el.textContent.replace(/\s+/g, " ").trim();
      el.classList.toggle("empty-note", text === "" || empties().includes(text));
    };
    new MutationObserver(sync).observe(el, { childList: true, characterData: true, subtree: true });
    sync();
  }
}

// ---- Welcome card + the one-tap example -------------------------------------
const welcomeCard = document.getElementById("welcome-card");
function hideWelcome(remember = true) {
  if (welcomeCard) welcomeCard.hidden = true;
  if (remember) store(WELCOMED_KEY, "1");
}
export function showWelcome() {
  if (!welcomeCard) return;
  welcomeCard.hidden = false;
  document.getElementById("welcome-try")?.focus({ preventScroll: true });
}
// For a first visit that arrived with a link that could not be read.
export function showWelcomeIfNew() {
  if (store(WELCOMED_KEY) !== "1" && !state.dem) showWelcome();
}

// A cell to start from: the one nearest the centre that is inside the terrain
// (and, with a street/water constraint, passable — setEndpoint's caller snaps).
function centreCell() {
  const d = state.dem;
  if (!d) return null;
  const r0 = d.H >> 1, c0 = d.W >> 1;
  const ok = (r, c) => r >= 0 && c >= 0 && r < d.H && c < d.W && (!d.mask || d.mask[r * d.W + c]);
  const maxRing = Math.max(d.H, d.W);
  for (let ring = 0; ring < maxRing; ring++) {
    for (let dr = -ring; dr <= ring; dr++) {
      for (let dc = -ring; dc <= ring; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
        if (ok(r0 + dr, c0 + dc)) return [r0 + dr, c0 + dc];
      }
    }
  }
  return null;
}

// Load a hosted example, then run `after` once its terrain is in place.
export async function loadExampleThen(exampleId, after) {
  const ex = DEM_EXAMPLES.find((e) => e.id === exampleId);
  if (!ex) return false;
  const p = loadDemFromUrl(ex.url, ex.label);
  const gen = state.demLoadGen;
  await p;
  // loadDemFromUrl reports its own failures on the status line and resolves.
  const ok = !!state.dem && state.demLoadGen === gen && state.demSourceUrl === ex.url &&
    !status.querySelector('span[style*="ff6b6b"]');
  if (ok) await after();
  return ok;
}

export async function runExampleTour() {
  hideWelcome();
  const ok = await loadExampleThen("ex-aguapreta", async () => {
    const rc = centreCell();
    if (!rc) return;
    const ll = pixelToLatLng(rc[0], rc[1]);
    state.src = rc;
    setEndpoint("src", rc, ll);
    syncPointDisplays();
    updateRunButtonState();
    if (!runBtn.disabled) runBtn.click();
  });
  if (!ok && !status.querySelector('span[style*="ff6b6b"]')) {
    status.innerHTML = `<span style="color:#ff6b6b">${t("welcome.failed")}</span>`;
  }
}

function wireWelcome() {
  if (!welcomeCard) return;
  document.getElementById("welcome-try")?.addEventListener("click", runExampleTour);
  // The same tour from the help window's opening.
  document.getElementById("help-try-example")?.addEventListener("click", () => {
    document.getElementById("help-modal")?.classList.remove("active");
    runExampleTour();
  });
  document.getElementById("welcome-own")?.addEventListener("click", () => {
    hideWelcome();
    window.__simuDrawer?.open();
    setGroupOpen("load-dem-group", true);
    document.getElementById("load-dem-group")?.scrollIntoView({ block: "start" });
  });
  welcomeCard.addEventListener("keydown", (e) => { if (e.key === "Escape") hideWelcome(); });
  // Any terrain arriving by another road (a file, a bundle, a link) makes the
  // card moot.
  const obs = new MutationObserver(() => { if (state.dem && !welcomeCard.hidden) hideWelcome(); });
  const demMeta = document.getElementById("dem-meta");
  if (demMeta) obs.observe(demMeta, { childList: true, characterData: true, subtree: true });
  // A link that carries a computation shows its own card (share.js) instead.
  const shared = /^#(?:.*&)?ex=/.test(location.hash);
  if (!shared && store(WELCOMED_KEY) !== "1") showWelcome();
}

// ---- Phone: how tall the sheet is -------------------------------------------
// The legend, the welcome card and the terrain fit all sit ABOVE the sheet;
// CSS reads --sheet-h, and fitAboveSheet() pads Leaflet's fit with it.
const panelEl = document.getElementById("panel");
const isPhone = () => window.matchMedia("(max-width: 860px)").matches;
function syncSheetHeight() {
  const h = isPhone() && panelEl ? Math.round(panelEl.getBoundingClientRect().height) : 0;
  document.documentElement.style.setProperty("--sheet-h", h + "px");
}
export function sheetHeightPx() {
  return isPhone() && panelEl ? Math.round(panelEl.getBoundingClientRect().height) : 0;
}
// Fit bounds in the part of the map the sheet does not cover.
export function fitAboveSheet(bounds, opts = {}) {
  const pad = opts.padding || [20, 20];
  map.fitBounds(bounds, {
    ...opts,
    padding: undefined,
    paddingTopLeft: [pad[0], pad[1]],
    paddingBottomRight: [pad[0], pad[1] + sheetHeightPx()],
  });
}
// "Now tap the map": on a phone the sheet steps down to its handle so the
// terrain is in reach.
export function sheetAsideForMapTap() {
  if (isPhone()) window.__simuDrawer?.close();
}

if (panelEl && "ResizeObserver" in window) new ResizeObserver(syncSheetHeight).observe(panelEl);
window.addEventListener("resize", syncSheetHeight);

document.addEventListener("DOMContentLoaded", () => {
  wireSteps();
  wireGroupMemory();
  wireTips();
  wireStaticTips();
  wireEmptyNotes();
  wireWelcome();
  syncSheetHeight();
  syncGuide();
  for (const id of ["mass", "pflat", "vmin", "vmax", "reach-min", "reach-max", "vec-constrain", "imp-enabled", "bridge-enabled"]) {
    document.getElementById(id)?.addEventListener("change", syncGuide);
  }
  document.querySelectorAll('input[name="compute-source"]').forEach((el) => el.addEventListener("change", syncGuide));
});
