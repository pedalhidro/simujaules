// Usage counting: tells ../lib/atencao.js what the person is doing, which it
// adds up as anonymous daily totals (no cookie, no identifier; the switch is in
// the help modal). Display-free: nothing here changes the app's behaviour.
//   HELP    the help modal is open
//   WAIT    a compute is running
//   PLAN    a point, parameter or terrain changed, until Compute or a minute still
//   MODVIZ  a display or metric setting changed, until the map is touched again
//   RESULT  a result is on screen (computed, or loaded from a file)
//   BROWSE  anything else
import "./share.js"; // evaluation order — see ../app.js
import { Atencao } from "../lib/atencao.js";
import { map } from "./map.js";
import { state } from "./state.js";

const STILL_S = 60;
let changed = null; // "PLAN" | "MODVIZ": what the person changed last
let points = [state.dem, state.src, state.dst];
let result = null;

function onChange(e) {
  if (!e.isTrusted) return; // the app sets its own fields too (configs, examples)
  if (e.type === "click" && !e.target.closest("button")) return;
  if (e.target.closest("#result-group")) changed = "MODVIZ";
  else if (e.target.closest("#group-1, #group-3")) changed = "PLAN";
}
// Not "change": a number field fires it on losing focus, which is already the next thing done.
for (const type of ["input", "click"]) document.addEventListener(type, onChange, true);
map.getContainer().addEventListener("pointerdown", () => { if (changed === "MODVIZ") changed = null; }, true);

Atencao.start({
  site: "SIMUJAULES",
  hosts: ["simujaules.pedalhidrografi.co"],
  idle: { HELP: 180, WAIT: null },
  activity(still) {
    const now = [state.dem, state.src, state.dst];
    const moved = now.some((v, i) => v !== points[i]);
    points = now;
    // A quick compute can start and finish between two readings: a new result says so.
    const shown = state.lastResult || state.lastGraphResult, arrived = shown && shown !== result;
    result = shown;
    if (document.getElementById("help-modal")?.classList.contains("active")) return "HELP";
    if (state.computeStartedAt) { changed = null; return "WAIT"; }
    if (arrived) changed = null;
    else if (moved) changed = "PLAN";
    else if (still > STILL_S) changed = null;
    if (changed) return changed;
    return shown ? "RESULT" : "BROWSE";
  },
});
