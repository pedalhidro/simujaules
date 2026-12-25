// Public credits: the shared pool that pays the cloud these sites use.
// ../lib/creditos.js reads the pool's balance and shows the alert bar, the Pix
// recharge dialog and the balance badge; ../lib/creditos.css styles them. Both
// are byte-for-byte copies of client/creditos.js and client/creditos.css in
// pedalhidro/atencao (change them there and copy), loaded by index.html: the
// script is a classic one that sets window.Creditos before the modules run.
//
// This module starts the widget and decides what the page switches off while
// the pool is EMPTY: only what spends cloud money.
//   - the four loaders that read the elevation store (fabdem.pedalhidrografi.co):
//     loadFabdemForView (1A), loadFgbNetwork (1B), loadFgbWater (1C),
//     loadFgbBridges (1D);
//   - a compute on the collective's cloud: the run that would start the VM.
// Computing on this device or on a local server, opening files, the hosted
// examples, viewing and exporting stay on. When the level leaves "empty" (a Pix
// was confirmed) everything is back at once. If the pool cannot be read,
// nothing is switched off; without the script (window.Creditos missing) this
// module does nothing at all.
import "./touch.js"; // evaluation order — see ../app.js
import { t, tAll } from "./i18n.js";
import { state } from "./state.js";
import { PHONE_LAYOUT, status } from "./dom.js";

// The gate: the first line of each of the four loaders, and of the cloud
// branch of the Run handler. True = refused, with the reason on the status
// line. The controls are disabled as well (syncCreditsUi), but that alone is
// not enough: each loader flips its own button's `disabled`, and a share link
// or the example tour presses Calcular without a click from the person.
// `hintKey` adds a sentence after the reason (the Run handler says where the
// same run still works). It reads `state` only, so it may be called before
// this module's own top-level code has run.
export function creditsRefuse(hintKey) {
  if (!state.creditsEmpty) return false;
  status.innerHTML = `<span style="color:#ff6b6b">${t("credits.empty")}${hintKey ? " " + t(hintKey) : ""}</span>`;
  return true;
}

// The controls that go off: the four loader buttons and the cloud option of
// 2C. Each gets a note right under it: the reason, and a button that opens
// the recharge dialog. The notes carry data-i18n, so applyTranslations()
// keeps them in the page's language.
const OFF_IDS = ["ex-ariquemes", "flow-standard", "flow-segments", "welcome-ariquemes",
  "ex-fabdem-view", "vec-fgb", "impassable-fgb", "bridge-fgb", "cs-cloud"];
// Group 0 lists three of them in a row: one note, after the last, is enough.
const NOTE_BELOW = new Set(["ex-ariquemes", "flow-standard"]);
let pool = null;
const notes = [];
for (const id of OFF_IDS) {
  const el = document.getElementById(id);
  if (!el || NOTE_BELOW.has(id)) continue;
  const note = document.createElement("div");
  note.className = "credits-note";
  note.hidden = true;
  const why = document.createElement("span");
  why.dataset.i18nHtml = "credits.empty"; // it carries a link
  why.innerHTML = t("credits.empty");
  const go = document.createElement("button");
  go.type = "button";
  go.className = "credits-recharge";
  go.dataset.i18n = "credits.recharge";
  go.textContent = t("credits.recharge");
  go.addEventListener("click", () => pool?.open());
  note.append(why, " ", go);
  // The cloud option is a radio inside its label: the note goes after the row.
  (el.closest("label") || el).insertAdjacentElement("afterend", note);
  notes.push(note);
}

let shown = null; // what the page reflects now (null: nothing yet)
function syncCreditsUi() {
  const empty = !!state.creditsEmpty;
  if (empty === shown) return;
  shown = empty;
  document.body.classList.toggle("credits-empty", empty);
  for (const id of OFF_IDS) {
    const el = document.getElementById(id);
    if (el) el.disabled = empty;
  }
  for (const n of notes) n.hidden = !empty;
  // A refusal still on the status line would be stale once things are back.
  if (!empty && tAll("credits.empty").some((s) => status.textContent.startsWith(s.replace(/<[^>]+>/g, "")))) status.textContent = "";
}

// The badge ("🪙 restam R$ 4,75") lives under Calcular: in the sidebar's
// pinned foot on a wide screen, in the sheet head on a phone. The widget
// makes ONE button, so it moves between the two slots when the stylesheet
// switches layouts. (The inline sheet controller, which moves
// Calcular itself, is CSP-hashed and is left alone.)
const phone = PHONE_LAYOUT;
const badgeSlot = () => document.getElementById(phone.matches ? "credits-badge-sheet" : "credits-badge-run");
let badgeWasShown = false;
function placeBadge() {
  const badge = document.querySelector(".creditos-badge");
  if (!badge) return;
  const home = badgeSlot();
  if (home && badge.parentElement !== home) home.append(badge);
  // The sheet controller sizes the phone's peek from the sheet head's height,
  // and only on "resize": say so when the badge appears or goes (as
  // announceResult() does for the result line).
  const isShown = !badge.hidden;
  if (isShown !== badgeWasShown) {
    badgeWasShown = isShown;
    window.dispatchEvent(new Event("resize"));
  }
}

// What this browser last saw (up to a day old) decides before the network
// answers: the gate above refuses from the first moment.
state.creditsEmpty = window.Creditos?.cached()?.level === "empty";

// The rest waits for DOMContentLoaded, and — this module being the last of
// the chain — for every listener registered before this one. That order
// matters for one control: boot.js restores the remembered "where to compute"
// there and skips a DISABLED radio, so disabling the cloud option any earlier
// would quietly turn a remembered "cloud" into "this device" and save it so.
// This way the choice stays (shown off, with the note), the run that would
// start the VM is refused, and when the pool is recharged it is simply back.
document.addEventListener("DOMContentLoaded", () => {
  syncCreditsUi();
  // The widget calls onLevel with the level it knows (the same cached one,
  // right away), and again each time it changes.
  pool = window.Creditos?.start({
    badge: badgeSlot(),
    onLevel(level) {
      state.creditsEmpty = level === "empty";
      syncCreditsUi();
    },
    onState: placeBadge,
  }) ?? null;
  if (!pool) return;
  placeBadge();
  phone.addEventListener("change", placeBadge);
  // Two heights the stylesheet (index.html, "Public credits") places things
  // with. --credits-bar-h: the alert bar's, 0 while it is hidden — on the
  // phone the key on the map and the welcome card sit above the bar.
  // --credits-status-h: the status pill's while it shows — on a wide screen
  // the bar sits above the pill, however many lines it has.
  const root = document.documentElement;
  const bar = document.querySelector(".creditos-bar");
  const pill = document.getElementById("status-float");
  if (!bar || !("ResizeObserver" in window)) return;
  new ResizeObserver(() => {
    const h = bar.offsetHeight;
    root.style.setProperty("--credits-bar-h", h + "px");
    document.body.classList.toggle("credits-bar-on", h > 0);
  }).observe(bar);
  if (pill) {
    const syncPill = () => root.style.setProperty("--credits-status-h", (pill.classList.contains("show") ? pill.offsetHeight : 0) + "px");
    new ResizeObserver(syncPill).observe(pill);
    new MutationObserver(syncPill).observe(pill, { attributes: true, attributeFilter: ["class"] });
  }
});
