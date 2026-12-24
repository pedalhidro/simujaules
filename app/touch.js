// Phones and tablets, Safari on the iPhone first: what the stylesheet alone
// cannot do. Display and comfort only — nothing here feeds a computation.
//   - a field being typed in stays above the on-screen keyboard;
//   - the screen does not lock in the middle of a computation or a download
//     (a locked iPhone stops the workers);
//   - number fields open the number keypad.
import "./attention.js"; // evaluation order — see ../app.js
import { PHONE_LAYOUT, progress } from "./dom.js";

// ---- The keyboard ------------------------------------------------------------
// Safari does not shrink the page for the keyboard, it slides it: a field in
// the lower half of the sheet ends up hidden, or the whole map is pushed off
// and sometimes stays there. So the sheet opens fully and the field is brought
// to its upper part, which the keyboard never reaches.
const TYPED = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="file"]), textarea';
const panelBody = document.querySelector("#panel .panel-body");
const onTouch = window.matchMedia("(pointer: coarse)");

function liftField(el) {
  if (document.activeElement !== el) return;
  const box = panelBody.getBoundingClientRect();
  panelBody.scrollTop += el.getBoundingClientRect().top - box.top - box.height * 0.22;
  window.scrollTo(0, 0);
}
panelBody?.addEventListener("focusin", (e) => {
  if (!onTouch.matches || !PHONE_LAYOUT.matches || !e.target.matches(TYPED)) return;
  document.body.classList.add("typing");
  window.__simuDrawer?.full();
  requestAnimationFrame(() => liftField(e.target)); // the sheet may be full already
});
// …and again as the sheet slides up and as the keyboard arrives, however long
// either takes on this device.
const lifted = () => {
  const el = document.activeElement;
  if (document.body.classList.contains("typing") && panelBody.contains(el) && el.matches(TYPED)) liftField(el);
};
if (panelBody && "ResizeObserver" in window) new ResizeObserver(lifted).observe(panelBody);
window.visualViewport?.addEventListener("resize", lifted);
document.addEventListener("focusout", (e) => {
  if (!onTouch.matches || !e.target.matches?.(TYPED)) return;
  // Not at once: the tap that ended the typing may be on a button, which must
  // not move from under the finger.
  setTimeout(() => {
    if (document.activeElement?.matches?.(TYPED)) return;
    document.body.classList.remove("typing");
    window.scrollTo(0, 0);
  }, 400);
});

// ---- Number keypads ------------------------------------------------------------
// The decimal keypad has no minus sign: only for fields that cannot go below 0.
for (const el of document.querySelectorAll('input[type="number"][min]')) {
  if (parseFloat(el.min) < 0 || el.inputMode) continue;
  const step = el.getAttribute("step");
  el.inputMode = step && step !== "any" && Number.isInteger(parseFloat(step)) ? "numeric" : "decimal";
}

// ---- The screen stays on --------------------------------------------------------
// The progress bar is up exactly while something runs or downloads.
let lock = null;
async function syncWakeLock() {
  const want = progress.classList.contains("active") && document.visibilityState === "visible";
  if (want && !lock && navigator.wakeLock) {
    try {
      const got = await navigator.wakeLock.request("screen");
      got.addEventListener("release", () => { if (lock === got) lock = null; });
      lock = got;
      // Over before the lock arrived.
      if (!progress.classList.contains("active")) syncWakeLock();
    } catch { /* low battery, or not allowed: the run goes on as before */ }
  } else if (!want && lock) {
    const old = lock;
    lock = null;
    old.release().catch(() => {});
  }
}
if (onTouch.matches) {
  new MutationObserver(syncWakeLock).observe(progress, { attributes: true, attributeFilter: ["class"] });
  document.addEventListener("visibilitychange", syncWakeLock);
  // Safari shows :active only on pages that listen for touches.
  document.addEventListener("touchstart", () => {}, { passive: true });
}
