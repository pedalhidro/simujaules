// Sharing a result: one PNG of the map as shown (with the colour key, the
// figure and the data credits written on it), and — for the hosted example
// terrains — a link that reopens the same computation.
// Display only: the image is composed from what is already drawn, and a link
// re-runs the engine on open; no second "estimated" number exists anywhere.
import "./immersive.js"; // evaluation order — see ../app.js
import { t } from "./i18n.js";
import { map } from "./map.js";
import { escapeHtml, state } from "./state.js";
import { runBtn, status } from "./dom.js";
import { DEM_EXAMPLES } from "./dem.js";
import { latLngToPixel, pixelToLatLng } from "./network-view.js";
import { scheduleStatusClear, setEndpoint, syncPointDisplays, updateRunButtonState } from "./points.js";
import { mapKey, passesColours } from "./legend.js";
import { COLORMAPS, activeColormap } from "./colormaps.js";
import { loadExampleThen, sheetHeightPx, showWelcomeIfNew } from "./guide.js";

// ============================================================================
// The link
// ============================================================================
// #ex=<example>&a=<lat,lng>&b=<lat,lng>&mode=<from|to|round>&<param>=<value>…
// Only what a hosted example can reproduce: its terrain, the two points and
// the rider/cost parameters that differ from the defaults. A link is input
// from outside, so every value is checked against the control it sets, and
// nothing but these controls is ever touched (no URLs, no compute source).
const LINK_PARAMS = ["mass", "crr", "cda", "rho", "keff", "pflat", "climb-thr", "ksmooth", "deadband", "e-max", "e-max-mode", "n-dirs"];
// Examples small enough to open without asking first.
const AUTO_OPEN = new Set(["ex-aguapreta"]);

function exampleOfLoadedDem() {
  return state.demSourceUrl ? DEM_EXAMPLES.find((e) => e.url === state.demSourceUrl) || null : null;
}

// May run before this module's top-level code (guide.js calls it from the
// panel sync) — it reads `state` and the DOM only.
export function shareLinkAvailable() {
  if (!(state.lastResult || state.lastGraphResult) || !state.src) return false;
  if (document.getElementById("want-density")?.checked) return false;
  if (!state.demSourceUrl || !DEM_EXAMPLES.some((e) => e.url === state.demSourceUrl)) return false;
  const drawn = (a) => !!(a && a.length);
  return !state.networkMask && !state.impassable && !(state.bridges && state.bridges.length) &&
    !drawn(state.drawnImpassable) && !drawn(state.drawnPassable) && !drawn(state.drawnPortals);
}

function buildShareLink() {
  const ex = exampleOfLoadedDem();
  if (!ex || !state.src) return null;
  const q = new URLSearchParams();
  q.set("ex", ex.id.replace(/^ex-/, ""));
  const pt = (rc) => {
    const ll = pixelToLatLng(rc[0], rc[1]);
    return ll ? `${ll.lat.toFixed(5)},${ll.lng.toFixed(5)}` : null;
  };
  const a = pt(state.src);
  if (!a) return null;
  q.set("a", a);
  if (state.dst) { const b = pt(state.dst); if (b) q.set("b", b); }
  const mode = document.getElementById("mode")?.value;
  if (mode && mode !== "from") q.set("mode", mode);
  for (const id of LINK_PARAMS) {
    const el = document.getElementById(id);
    if (!el) continue;
    const def = el.tagName === "SELECT"
      ? (Array.from(el.options).find((o) => o.defaultSelected) || el.options[0])?.value
      : el.defaultValue;
    if (String(el.value) !== String(def)) q.set(id, el.value);
  }
  // Commas stay readable; everything else is encoded by URLSearchParams.
  return location.origin + location.pathname + "#" + q.toString().replace(/%2C/g, ",");
}

async function copyShareLink() {
  const link = buildShareLink();
  if (!link) { status.textContent = t("share.link_only_examples"); return; }
  let copied = false;
  try { await navigator.clipboard.writeText(link); copied = true; } catch { /* shown instead */ }
  const msg = copied ? t("share.link_copied") : t("share.link_shown", link);
  status.textContent = msg;
  scheduleStatusClear(msg, copied ? 6000 : 30000);
}

// A value from a link, accepted only if the control itself would accept it.
function acceptParam(el, raw) {
  if (el.tagName === "SELECT") return Array.from(el.options).some((o) => o.value === raw) ? raw : null;
  if (el.type !== "number") return null;
  if (!/^-?\d+(\.\d+)?$/.test(raw)) return null;
  const v = Number(raw);
  if (!Number.isFinite(v)) return null;
  if (el.min !== "" && v < Number(el.min)) return null;
  if (el.max !== "" && v > Number(el.max)) return null;
  return raw;
}
function parseLatLng(raw) {
  const m = /^(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)$/.exec(raw || "");
  if (!m) return null;
  const lat = Number(m[1]), lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? L.latLng(lat, lng) : null;
}

function readShareHash() {
  if (!/^#(?:.*&)?ex=/.test(location.hash)) return null;
  const q = new URLSearchParams(location.hash.slice(1));
  const ex = DEM_EXAMPLES.find((e) => e.id === "ex-" + q.get("ex"));
  const a = parseLatLng(q.get("a"));
  if (!ex || !a) return { error: t("share.bad_link") };
  const b = q.has("b") ? parseLatLng(q.get("b")) : null;
  if (q.has("b") && !b) return { error: t("share.bad_link") };
  const mode = q.get("mode");
  return { ex, a, b, mode: ["from", "to", "round"].includes(mode) ? mode : null, q };
}

async function openSharedComputation(link) {
  status.textContent = t("share.opening");
  let problem = null;
  const ok = await loadExampleThen(link.ex.id, async () => {
    // Parameters first (they change what Compute will run), then the points.
    const set = (id, raw) => {
      const el = document.getElementById(id);
      const v = el && raw != null ? acceptParam(el, raw) : null;
      if (v == null || el.value === v) return;
      el.value = v;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    if (link.mode) set("mode", link.mode);
    for (const id of LINK_PARAMS) if (link.q.has(id)) set(id, link.q.get(id));
    const a = latLngToPixel(link.a);
    const b = link.b ? latLngToPixel(link.b) : null;
    if (!a || (link.b && !b)) { problem = t("share.outside"); return; }
    setEndpoint("src", a, link.a);
    if (b) setEndpoint("dst", b, link.b);
    syncPointDisplays();
    updateRunButtonState();
    if (!runBtn.disabled) runBtn.click();
  });
  if (problem) {
    status.innerHTML = `<span style="color:#ff6b6b">${escapeHtml(t("share.open_failed", problem))}</span>`;
  } else if (!ok && !status.querySelector('span[style*="ff6b6b"]')) {
    status.innerHTML = `<span style="color:#ff6b6b">${escapeHtml(t("welcome.failed"))}</span>`;
  }
  // The link did its job — a reload should not run it again.
  try { history.replaceState(null, "", location.pathname + location.search); } catch { /* keep the hash */ }
}

// A larger example asks before downloading tens of megabytes.
function askBeforeOpening(link) {
  const card = document.createElement("section");
  card.className = "welcome-card";
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-labelledby", "shared-title");
  const h = document.createElement("h2");
  h.id = "shared-title";
  h.textContent = t("welcome.shared_title");
  const p = document.createElement("p");
  const size = document.querySelector(`#${link.ex.id} .ex-tag`)?.textContent || "";
  const name = document.querySelector(`#${link.ex.id} [data-i18n]`)?.textContent || link.ex.label;
  p.textContent = t("welcome.shared_lead", name, size);
  const go = document.createElement("button");
  go.type = "button";
  go.className = "welcome-primary";
  go.textContent = t("welcome.shared_open");
  const skip = document.createElement("button");
  skip.type = "button";
  skip.className = "secondary";
  skip.textContent = t("welcome.shared_skip");
  card.append(h, p, go, skip);
  document.getElementById("welcome-card")?.after(card);
  go.addEventListener("click", () => { card.remove(); openSharedComputation(link); });
  skip.addEventListener("click", () => {
    card.remove();
    try { history.replaceState(null, "", location.pathname + location.search); } catch { /* keep the hash */ }
  });
  go.focus({ preventScroll: true });
}

// ============================================================================
// The image
// ============================================================================
const BLEND_TO_CANVAS = { "plus-lighter": "lighter" }; // every other CSS name is a canvas name too
const canvasBlend = (b) => BLEND_TO_CANVAS[b] || (b === "normal" ? "source-over" : b);
const zOf = (cs) => { const z = parseInt(cs.zIndex, 10); return Number.isFinite(z) ? z : 0; };

// The map as the browser composes it: a tree of what Leaflet has on screen,
// in paint order, keeping which elements are stacking contexts. A blend mode
// only reaches what is inside its own stacking context (Leaflet's tiles are
// "plus-lighter" inside their container, which is what hides the seams; drawn
// straight onto the picture they would wash it out), so each context that
// blends or fades is painted on its own sheet first — see paintNode().
function buildTree(el) {
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return null;
  const opacity = parseFloat(cs.opacity);
  if (!(opacity > 0.004)) return null;
  const blend = cs.mixBlendMode || "normal";
  if (el.tagName === "IMG" || el.tagName === "CANVAS") {
    if (el.tagName === "IMG" && (!el.complete || !el.naturalWidth)) return null;
    if (el.classList.contains("leaflet-tile") && !el.classList.contains("leaflet-tile-loaded")) return null;
    return { el, opacity, blend, leaf: true };
  }
  const kids = Array.from(el.children).map((k, i) => ({ k, i, z: zOf(getComputedStyle(k)) }));
  kids.sort((p, q) => p.z - q.z || p.i - q.i);
  const nodes = [];
  for (const { k } of kids) { const n = buildTree(k); if (n) nodes.push(n); }
  if (!nodes.length) return null;
  const context = opacity < 1 || blend !== "normal" || cs.transform !== "none" || cs.filter !== "none" ||
    cs.isolation === "isolate" || (cs.position !== "static" && cs.zIndex !== "auto");
  return { el, opacity, blend, context, kids: nodes };
}
function leavesOf(node, out) {
  if (node.leaf) out.push(node); else for (const k of node.kids) leavesOf(k, out);
  return out;
}
// Does anything that paints straight into this context ask for a blend?
function blendsInside(node) {
  return node.kids.some((k) => k.blend !== "normal" || (!k.leaf && !k.context && blendsInside(k)));
}

// A cross-origin tile can only be copied from a CORS load of it. The four
// tile hosts send Access-Control-Allow-Origin on every response, so this is
// normally served from the browser's cache.
function corsCopy(img) {
  return new Promise((resolve) => {
    const c = new Image();
    c.crossOrigin = "anonymous";
    const timer = setTimeout(() => resolve(null), 6000);
    c.onload = () => { clearTimeout(timer); resolve(c); };
    c.onerror = () => { clearTimeout(timer); resolve(null); };
    c.src = img.currentSrc || img.src;
  });
}
const sameOriginImage = (img) => {
  const src = img.currentSrc || img.src || "";
  return src.startsWith("data:") || src.startsWith("blob:") || src.startsWith(location.origin + "/");
};

function mapCredits() {
  const seen = new Set();
  const out = [];
  map.eachLayer((layer) => {
    const a = layer.getAttribution && layer.getAttribution();
    if (!a) return;
    const txt = String(a).replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
    if (txt && !seen.has(txt)) { seen.add(txt); out.push(txt); }
  });
  // Streets pulled from OpenStreetMap are OSM data even over a blank basemap.
  if (state.networkMask && !out.some((s) => /OpenStreetMap/i.test(s))) out.push("© OpenStreetMap contributors");
  // The points, where they stand for Kontur's population (CC BY 4.0).
  if (state.refPopM != null && state.refPopFrom !== "census") out.push("© Kontur (CC BY 4.0)");
  return out;
}

function shareCaption() {
  if (state.lastSummary && state.dst) return t("share.caption_route", state.lastSummary);
  if (state.lastResultKind && state.lastResultKind.density) {
    return t("share.caption_density", state.refPoints ? state.refPoints.length : 0);
  }
  return t("share.caption_field");
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Wrap text to a width; returns the lines.
function wrapText(ctx, text, maxW) {
  const lines = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const trial = line ? line + " " + word : word;
    if (line && ctx.measureText(trial).width > maxW) { lines.push(line); line = word; }
    else line = trial;
  }
  if (line) lines.push(line);
  return lines;
}

async function composeShareImage() {
  const container = map.getContainer();
  const box = container.getBoundingClientRect();
  const W = Math.round(box.width);
  const H = Math.max(120, Math.round(box.height - sheetHeightPx())); // what the phone sheet covers is not "as shown"
  const scale = Math.min(2, window.devicePixelRatio || 1);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext("2d");
  ctx.scale(scale, scale);
  ctx.fillStyle = getComputedStyle(container).backgroundColor || "#000";
  ctx.fillRect(0, 0, W, H);

  // -- the map, layer by layer
  const mapPane = container.querySelector(".leaflet-map-pane");
  const tree = mapPane ? buildTree(mapPane) : null;
  let skipped = 0;
  if (tree) {
    // Only what is on screen, and every cross-origin copy at once: one at a
    // time, sixty tiles took longer than the tap that asked for the image
    // stays valid.
    const rectOf = new Map();
    const leaves = leavesOf(tree, []).filter((n) => {
      const r = n.el.getBoundingClientRect();
      rectOf.set(n, r);
      return !(r.right < box.left || r.bottom < box.top || r.left > box.left + W || r.top > box.top + H);
    });
    const sourceOf = new Map();
    await Promise.all(leaves.map(async (n) => {
      const cross = n.el.tagName === "IMG" && !sameOriginImage(n.el) && n.el.crossOrigin == null;
      sourceOf.set(n, cross ? await corsCopy(n.el) : n.el);
    }));
    const sheet = () => {
      const c = document.createElement("canvas");
      c.width = canvas.width;
      c.height = canvas.height;
      const x = c.getContext("2d");
      x.scale(scale, scale);
      return x;
    };
    const paintNode = (node, into) => {
      if (node.leaf) {
        if (!sourceOf.has(node)) return;                // off screen
        const src = sourceOf.get(node);
        if (!src) { skipped++; return; }
        const r = rectOf.get(node);
        into.globalAlpha = node.opacity;
        into.globalCompositeOperation = canvasBlend(node.blend);
        try { into.drawImage(src, r.left - box.left, r.top - box.top, r.width, r.height); } catch { skipped++; }
        into.globalAlpha = 1;
        into.globalCompositeOperation = "source-over";
        return;
      }
      const ownSheet = node.context && (node.opacity < 1 || node.blend !== "normal" || blendsInside(node));
      if (!ownSheet) { for (const k of node.kids) paintNode(k, into); return; }
      const g = sheet();
      for (const k of node.kids) paintNode(k, g);
      into.globalAlpha = node.opacity;
      into.globalCompositeOperation = canvasBlend(node.blend);
      into.drawImage(g.canvas, 0, 0, W, H);
      into.globalAlpha = 1;
      into.globalCompositeOperation = "source-over";
      g.canvas.width = g.canvas.height = 0;             // give the memory back now
    };
    paintNode(tree, ctx);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = "source-over";

  // -- the points (HTML markers are not pictures: draw them)
  const font = getComputedStyle(document.body).fontFamily || "sans-serif";
  // Same look as on the page: a white disc, black border, black letter.
  const dot = (latlng, label, r) => {
    const p = map.latLngToContainerPoint(latlng);
    if (p.x < -20 || p.y < -20 || p.x > W + 20 || p.y > H + 20) return;
    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = "#fff";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#000";
    ctx.stroke();
    ctx.fillStyle = "#000";
    ctx.font = `700 ${Math.round(r)}px ui-monospace, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, p.x, p.y + 0.5);
  };
  if (document.getElementById("refs-visible")?.checked ?? true) {
    (state.refMarkers || []).forEach((m, i) => { if (map.hasLayer(m)) dot(m.getLatLng(), String(i + 1), 10); });
  }
  if (state.srcMarker && map.hasLayer(state.srcMarker)) dot(state.srcMarker.getLatLng(), "A", 15);
  if (state.dstMarker && map.hasLayer(state.dstMarker)) dot(state.dstMarker.getLatLng(), "B", 15);

  // -- the card: figure, colour key, credits
  const pad = 12;
  const cardW = Math.min(W - 2 * pad, 420);
  const textW = cardW - 2 * pad;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 17px ${font}`;
  const capLines = wrapText(ctx, shareCaption(), textW);
  ctx.font = `400 11px ${font}`;
  const credit = t("share.credit", mapCredits().join(" · ") || "—");
  const creditLines = wrapText(ctx, credit, textW);
  // The same key the map shows (energy in kJ, or the reach layer's %).
  const key = mapKey();
  const hasKey = !!key;
  const keyCap = key ? key.cap : "";
  const colours = passesColours() || []; // whose passes each colour is, three to a line
  const cardH = pad + capLines.length * 21 + (hasKey ? 46 : 0) + Math.ceil(colours.length / 3) * 18 + 4 + creditLines.length * 14 + pad - 4;
  const cx = pad, cy = H - cardH - pad;
  ctx.fillStyle = "rgba(20, 23, 28, 0.9)";
  roundRect(ctx, cx, cy, cardW, cardH, 10);
  ctx.fill();
  let y = cy + pad + 14;
  ctx.fillStyle = "#fff";
  ctx.font = `600 17px ${font}`;
  for (const ln of capLines) { ctx.fillText(ln, cx + pad, y); y += 21; }
  if (hasKey) {
    const anchors = COLORMAPS[activeColormap] || COLORMAPS.cmo_phase;
    const g = ctx.createLinearGradient(cx + pad, 0, cx + pad + textW, 0);
    anchors.forEach((c, i) => g.addColorStop(i / (anchors.length - 1), `rgb(${c[0]},${c[1]},${c[2]})`));
    ctx.fillStyle = g;
    roundRect(ctx, cx + pad, y - 8, textW, 10, 3);
    ctx.fill();
    ctx.fillStyle = "#e6e8ec";
    ctx.font = `500 12px ${font}`;
    ctx.fillText(key.lo, cx + pad, y + 16);
    ctx.textAlign = "right";
    ctx.fillText(key.hi, cx + pad + textW, y + 16);
    ctx.textAlign = "left";
    ctx.fillStyle = "#b9bfc9";
    ctx.font = `400 12px ${font}`;
    ctx.fillText(keyCap, cx + pad, y + 32, textW);
    y += 46;
  }
  ctx.font = `400 12px ${font}`;
  colours.forEach((c, i) => {
    const x = cx + pad + (i % 3) * (textW / 3);
    ctx.fillStyle = `rgb(${c.rgb.join(",")})`;
    ctx.beginPath();
    ctx.arc(x + 5, y - 4, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#e6e8ec";
    ctx.fillText(c.text, x + 14, y, textW / 3 - 18);
    if (i % 3 === 2 || i === colours.length - 1) y += 18;
  });
  y += 4;
  ctx.fillStyle = "#b9bfc9";
  ctx.font = `400 11px ${font}`;
  for (const ln of creditLines) { ctx.fillText(ln, cx + pad, y); y += 14; }

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  return { blob, skipped };
}

function downloadBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

async function shareImage() {
  const btn = document.getElementById("share-image");
  if (btn) btn.disabled = true;
  status.textContent = t("share.preparing");
  try {
    const { blob, skipped } = await composeShareImage();
    if (!blob) throw new Error("no image");
    const name = "simujaules.png";
    const file = new File([blob], name, { type: "image/png" });
    let shared = false;
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: t("share.title"), text: shareCaption() });
        shared = true;
      } catch (err) {
        if (err && err.name === "AbortError") { status.textContent = ""; return; } // the person closed the sheet
        // No longer inside the tap (the image took too long), or refused: save it instead.
      }
    }
    if (!shared) downloadBlob(blob, name);
    const msg = skipped ? t("share.image_partial") : shared ? t("share.image_done") : t("share.image_saved", name);
    status.textContent = msg;
    scheduleStatusClear(msg, 8000);
  } catch (err) {
    console.error("[share]", err);
    status.innerHTML = `<span style="color:#ff6b6b">${escapeHtml(t("share.image_failed"))}</span>`;
  } finally {
    if (btn) btn.disabled = false;
  }
}

document.addEventListener("DOMContentLoaded", () => {
  document.getElementById("share-image")?.addEventListener("click", shareImage);
  document.getElementById("share-link")?.addEventListener("click", copyShareLink);
  const link = readShareHash();
  if (!link) return;
  if (link.error) {
    status.innerHTML = `<span style="color:#ff6b6b">${escapeHtml(t("share.open_failed", link.error))}</span>`;
    showWelcomeIfNew();
    return;
  }
  if (AUTO_OPEN.has(link.ex.id)) openSharedComputation(link);
  else askBeforeOpening(link);
});
