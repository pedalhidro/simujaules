#!/usr/bin/env node
// Simujaules end-to-end browser smoke harness — dev tooling (like census/ and
// mcp/), never deployed.
//
// WHAT IT IS FOR
//   1. Equivalence proof for refactors: run it on the tree before and after a
//      change and diff the two JSON reports. Every step records a deterministic
//      digest (UI text with durations stripped, SHA-256 of every map overlay
//      image and vector layer, SHA-256 of every file of an exported bundle), so
//      identical behaviour gives byte-identical reports:
//        node e2e/smoke.mjs --root <old-tree> --out old.json
//        node e2e/smoke.mjs --root <new-tree> --out new.json
//        diff old.json new.json            # empty = no observable change
//      Compare reports only from the SAME machine / Chromium build: overlay
//      hashes are PNG data URLs and PNG encoding is not portable across builds.
//      Never commit a golden report.
//   2. Pass/fail smoke (CI): exit 0 only if there was no page error, no
//      non-whitelisted console error, no failed same-origin request (a 404 for
//      a module or worker) and every step's own invariants held (pool-of-3 ≡
//      pool-of-1, style change ≠ recompute, bundle/config/dataset round trips,
//      drawn barrier cells unreachable, ...).
//
// RUN
//   cd e2e && npm ci && npx playwright install --with-deps chromium   # CI
//   node smoke.mjs [--root <dir>] [--out <report.json>] [--only <prefixes>]
//                  [--no-cdn-cache] [--chromium <path>] [--headed]
//   --root   tree to serve (default: the parent of this script's directory)
//   --out    write the full JSON report (default: print a summary only)
//   --only   comma-separated step-name prefixes; runs every GROUP containing a
//            matching step (groups share browser state, so they run whole):
//            a–l core · m raster network · n graph mode · o drawing tools ·
//            p config · q GPX overlay · r mask + dataset I/O · s Overpass (canned) ·
//            t water pulls on a coastal DEM (OSM + FGB, canned) ·
//            u first visit (the welcome card and its two examples; every other
//              group is a returning visitor) ·
//            v phone and tablet layouts (touch, sheet, keyboard room) ·
//            w free terrain × all streets × cycling streets
//   --no-cdn-cache   fetch CDN libraries live instead of via ./cdn-cache/
//   --chromium <path> (or env SMOKE_CHROMIUM)   explicit Chromium executable
//   Exit code: 0 clean · 1 problems (listed in the report / on stderr) · 2 crash.
//
// DETERMINISM
//   Fixed viewport (1400x900 @1), locale en-US, tz America/Sao_Paulo, service
//   worker blocked, navigator.hardwareConcurrency=4 / deviceMemory=8 pinned,
//   all inputs generated in fixtures.mjs, every wait is a condition (no sleeps).
//   Since v83 the app merges density-pool slices in SLOT order, so a pool of 3
//   is bit-reproducible: the g.density-pool3-equivalence steps run it twice,
//   require identical bytes, and record its hashes. (On a tree older than v83
//   those two steps can fail or flip — slices were summed in completion
//   order.) The other hashed density runs keep #max-workers=1, which makes
//   their digests comparable across any pair of trees; a pool of 3 only
//   matches a pool of 1 to ~1e-7 (different association of the same sum).
//
// NETWORK
//   Allowed: our own 127.0.0.1 server and the CDN hosts unpkg.com,
//   cdn.jsdelivr.net, cdnjs.cloudflare.com (cached under ./cdn-cache/ — optional,
//   gitignored, safe to delete; SRI still checked by the page). Overpass is
//   answered with canned fixtures (groups s and t). Everything else (tiles,
//   fonts, geocoder, FABDEM, FlatGeobuf, census) is ABORTED — group t feeds the
//   FGB water pull by replacing flatgeobuf.deserialize in the page instead.
//
// WHITELIST (these two)
//   1. A console error is tolerated only if its text is exactly
//   "Failed to load resource: net::ERR_BLOCKED_BY_CLIENT" (optionally
//   ".Inspector") AND its location URL is one this harness aborted (always an
//   external host). The tolerated hosts are listed in the report.
//   2. A worker script whose request was cancelled (net::ERR_ABORTED) because
//   the PAGE stopped that worker before it had answered anything — the app drops
//   a timing probe when the grid changes under it, and on a slow machine that
//   falls inside the worker's importScripts. One cancelled request per worker
//   stopped, at the same moment (settleCancelled); any other one is a problem.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

// createRequire resolves from THIS directory first (e2e/node_modules), then
// the global module paths — so a local `npm ci` Playwright wins, and a
// preinstalled global one is the fallback.
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const JSZip = require("jszip");
const { fromArrayBuffer } = await import("geotiff");
const fx = await import("./fixtures.mjs");
const { DEM, cellLL, makeDemTiff } = fx;

const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------- arguments
const argv = process.argv.slice(2);
const arg = (name, dflt = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && i + 1 < argv.length ? argv[i + 1] : dflt;
};
const ROOT = path.resolve(arg("--root") || path.join(HERE, ".."));
const OUT = arg("--out");
const HEADED = argv.includes("--headed");
const NO_CDN_CACHE = argv.includes("--no-cdn-cache");
const CHROMIUM = arg("--chromium") || process.env.SMOKE_CHROMIUM || null;
const ONLY = arg("--only") ? arg("--only").split(",").map((x) => x.trim()).filter(Boolean) : null;
if (!fs.existsSync(path.join(ROOT, "index.html"))) {
  console.error(`smoke: no index.html under ${ROOT}\nusage: node smoke.mjs [--root <tree>] [--out <report.json>] [--only a,m,...] [--no-cdn-cache] [--chromium <path>]`);
  process.exit(2);
}
// Step groups (see header). A group runs if --only is absent or any prefix's
// first letter is one of its step letters.
const GROUPS = { core: "abcdefghijkl", net: "m", graph: "n", draw: "o", config: "p", refgeom: "q", mask: "r", osm: "s", water: "t", first: "u", phone: "v", scenarios: "w" };
const wantGroup = (g) => !ONLY || ONLY.some((p) => GROUPS[g].includes(p[0]));

// ---------------------------------------------------------------- constants
// External hosts the page may load from (scripts/styles with SRI). Everything
// else that is not our own server is ABORTED (tiles, geocoder, FABDEM,
// Overpass, FlatGeobuf, census, Google Fonts, ...).
const CDN_HOSTS = new Set(["unpkg.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com"]);
const CDN_CACHE = path.join(HERE, "cdn-cache");
// Per-wait timeout. Generous while everything passes; once any step has failed
// the run is already red, so later waits drop to DEGRADED_TIMEOUT to keep a
// broken tree's run short while still recording what else breaks.
const NORMAL_TIMEOUT = 90_000;
const DEGRADED_TIMEOUT = 5_000;
let STEP_TIMEOUT = NORMAL_TIMEOUT;

// Click targets (cell row/col). Picked inside the DEM, away from the edges and
// from the bottom-centre floating status pill.
const PT_SRC = [60, 50];
const PT_DST = [130, 190];
const PT_REFS = [[40, 40], [50, 200], [100, 120], [140, 60], [150, 170], [80, 160]];
// Energy limit for the reach-layer steps: low enough that part of the fixture
// terrain is out of reach of some reference points (without a limit every
// connected cell reads 100 %).
const REACH_EMAX = 60;
// A cell between the reference points (not under a marker) for the pointer readout.
const REACH_PROBE = [70, 100];

// ---------------------------------------------------------------- helpers
const sha = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
// Strip run-time-dependent numbers (durations) from UI text; keep the rest.
function stripTimings(s) {
  if (s == null) return s;
  return String(s)
    .replace(/\d+(?:[.,]\d+)?\s*(?:ms|s|min)\b/g, "<t>")
    .replace(/\s+/g, " ")
    .trim();
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".jsonld": "application/ld+json",
  ".md": "text/markdown; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".tif": "image/tiff",
};

function startServer(root) {
  const server = http.createServer((req, res) => {
    let p;
    try { p = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { p = "/"; }
    if (p.endsWith("/")) p += "index.html";
    const file = path.normalize(path.join(root, p));
    if (!file.startsWith(root + path.sep) && file !== root) { res.writeHead(403); res.end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404, { "content-type": "text/plain" }); res.end("not found"); return; }
      res.writeHead(200, {
        "content-type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "cache-control": "no-store",
      });
      res.end(data);
    });
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// ---------------------------------------------------------------- in-page instrumentation
// Runs before any page script: captures the Leaflet map instance (the app keeps
// it in a module-scoped const), counts Workers (live = created - terminated) and
// result-meta writes, and pins navigator.hardwareConcurrency / deviceMemory so the
// worker-pool sizes (and so the pooled float sums) are machine-independent.
const INIT_SCRIPT = `(() => {
  // A returning visitor — the first-visit card has its own step (a2).
  try { if (!window.__smokeFirstVisit) localStorage.setItem("simu-welcomed", "1"); } catch (e) {}
  const S = window.__smoke = { created: 0, live: 0, workerUrls: [], metaWrites: 0, maxsegWrites: 0, statusWrites: 0, estimateWrites: 0, slices: [], fallbacks: [] };
  try {
    Object.defineProperty(Navigator.prototype, "hardwareConcurrency", { configurable: true, get: () => 4 });
    Object.defineProperty(Navigator.prototype, "deviceMemory", { configurable: true, get: () => 8 });
  } catch (e) {}
  let _L;
  Object.defineProperty(window, "L", {
    configurable: true,
    get() { return _L; },
    set(v) {
      _L = v;
      try { if (v && v.Map && !v.__smokeHooked) { v.__smokeHooked = true; v.Map.addInitHook(function () { window.__smokeMap = this; }); } } catch (e) {}
    },
  });
  const RW = window.Worker;
  if (RW) {
    window.Worker = class SmokeWorker extends RW {
      constructor(url, opts) {
        super(url, opts);
        S.created++; S.live++;
        S.workerUrls.push(String(url).replace(location.origin, ""));
        this.__smokeDead = false; this.__smokeAnswered = false;
        // Which engine served each density-pool slice ("wasm32" / "wasm64",
        // or "js" — energy-worker.js replies carry no engine tag), and any
        // wasm → JS hand-over. Read by the steps that must know.
        this.addEventListener("message", (ev) => {
          const d = ev.data;
          this.__smokeAnswered = true;
          if (!d) return;
          if (d.kind === "done" && d.partial) S.slices.push(d.engine || "js");
          else if (d.kind === "engine-fallback") S.fallbacks.push(String(d.reason));
        });
      }
      terminate() {
        if (!this.__smokeDead) {
          this.__smokeDead = true; S.live--;
          if (!this.__smokeAnswered) window.__smokeWorkerStopped(Date.now());
        }
        return super.terminate();
      }
    };
  }
  document.addEventListener("DOMContentLoaded", () => {
    const watch = (id, key) => {
      const el = document.getElementById(id);
      if (el) new MutationObserver(() => { S[key]++; }).observe(el, { childList: true, characterData: true, subtree: true });
    };
    watch("result-meta", "metaWrites");
    watch("maxseg-meta", "maxsegWrites");
    watch("status", "statusWrites");
    watch("time-estimate", "estimateWrites");
  });
})();`;

// ---------------------------------------------------------------- the run
const problems = [];            // fatal findings (exit 1)
const cancelled = [];           // worker scripts whose request was cancelled: {url, error, t}
const stopped = [];             // when the page stopped a worker that had not answered yet
// See WHITELIST 2. Both clocks are this machine's; the slack is for a busy one
// delivering the event late.
function settleCancelled() {
  let n = 0;
  for (const { t, ...problem } of cancelled) {
    const i = stopped.findIndex((s) => Math.abs(t - s) <= 2000);
    if (i < 0) problems.push(problem); else { stopped.splice(i, 1); n++; }
  }
  return n;
}
const whitelisted = [];         // tolerated console errors (pattern + count)
const report = {
  harness: "simujaules-smoke/2",
  viewport: "1400x900@1",
  dem: { W: DEM.W, H: DEM.H, lon0: DEM.lon0, lat0: DEM.lat0, cellDeg: DEM.d },
  steps: [],
};

const abortedUrls = new Set();

async function newContext(browser, port, opts = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1400, height: 900 },
    deviceScaleFactor: 1,
    locale: "en-US",
    timezoneId: "America/Sao_Paulo",
    serviceWorkers: "block",
    acceptDownloads: true,
    colorScheme: "light",
    reducedMotion: "reduce",
    ...(opts.device || {}),
  });
  if (opts.firstVisit) await ctx.addInitScript("window.__smokeFirstVisit = true;");
  await ctx.addInitScript(INIT_SCRIPT);
  const ownOrigin = `http://127.0.0.1:${port}`;
  await ctx.route("**/*", async (route) => {
    const url = route.request().url();
    let u;
    try { u = new URL(url); } catch { return route.abort(); }
    if (url.startsWith(ownOrigin + "/")) return route.continue();
    if (opts.overpass && url.startsWith("https://overpass-api.de/api/interpreter")) {
      // A fixed answer, or a function of the Overpass QL query the page sent.
      const body = typeof opts.overpass === "function"
        ? opts.overpass(new URLSearchParams(route.request().postData() || "").get("data") || "")
        : opts.overpass;
      return route.fulfill({ status: 200, headers: { "content-type": "application/json", "access-control-allow-origin": "*" }, body: JSON.stringify(body) });
    }
    if (u.protocol === "https:" && CDN_HOSTS.has(u.hostname) && route.request().method() === "GET") {
      if (NO_CDN_CACHE) return route.continue();
      const key = sha(url);
      const bodyF = path.join(CDN_CACHE, key + ".body");
      const metaF = path.join(CDN_CACHE, key + ".json");
      try {
        if (!fs.existsSync(bodyF)) {
          const resp = await route.fetch();
          if (resp.status() !== 200) { problems.push({ type: "cdn-fetch", url, status: resp.status() }); return route.fulfill({ response: resp }); }
          fs.mkdirSync(CDN_CACHE, { recursive: true });
          fs.writeFileSync(bodyF, await resp.body());
          fs.writeFileSync(metaF, JSON.stringify({ url, contentType: resp.headers()["content-type"] || "application/octet-stream" }));
        }
        const meta = JSON.parse(fs.readFileSync(metaF, "utf8"));
        return route.fulfill({
          status: 200,
          headers: { "content-type": meta.contentType, "access-control-allow-origin": "*", "cache-control": "no-store" },
          body: fs.readFileSync(bodyF),
        });
      } catch (e) {
        problems.push({ type: "cdn-fetch", url, error: String(e.message || e) });
        return route.abort();
      }
    }
    abortedUrls.add(url);
    return route.abort("blockedbyclient");
  });
  await ctx.exposeBinding("__smokeWorkerStopped", (_, t) => { stopped.push(t); });
  ctx.on("requestfailed", (req) => {
    const url = req.url();
    if (!url.startsWith(ownOrigin + "/")) return;
    const problem = { type: "same-origin-request-failed", url: url.slice(ownOrigin.length), error: req.failure()?.errorText || "" };
    if (problem.error === "net::ERR_ABORTED" && /^\/(graph-engine|energy-worker|wasm-worker)\.js(\?|$)/.test(problem.url)) cancelled.push({ ...problem, t: Date.now() });
    else problems.push(problem);
  });
  ctx.on("response", (resp) => {
    const url = resp.url();
    if (url.startsWith(ownOrigin + "/") && resp.status() >= 400) {
      problems.push({ type: "same-origin-http-error", url: url.slice(ownOrigin.length), status: resp.status() });
    }
  });
  return ctx;
}

function wirePage(page, label) {
  page.on("pageerror", (err) => {
    problems.push({ type: "pageerror", page: label, message: String(err.message || err), stack: String(err.stack || "").split("\n").slice(0, 4).join(" | ") });
    if (onPageError) onPageError(err);
  });
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const loc = msg.location() || {};
    const text = msg.text();
    // WHITELIST (the only one): Chromium's network-level "Failed to load
    // resource" line for a request THIS HARNESS aborted on purpose (an
    // external tile/font/... URL). Matched on the exact aborted URL, never on a
    // same-origin URL.
    if (/^Failed to load resource: net::ERR_BLOCKED_BY_CLIENT(?:\.Inspector)?$/.test(text) && loc.url && abortedUrls.has(loc.url)) {
      whitelisted.push(new URL(loc.url).hostname);
      return;
    }
    problems.push({ type: "console-error", page: label, text: text.slice(0, 500), url: loc.url || "", line: loc.lineNumber ?? null });
  });
  page.on("worker", (w) => {
    w.on("console", (msg) => {
      if (msg.type() === "error") problems.push({ type: "worker-console-error", page: label, worker: w.url(), text: msg.text().slice(0, 500) });
    });
  });
}

// ----- page-side helpers (evaluated in the page)
async function waitIdle(page, timeout = STEP_TIMEOUT) {
  // (default parameter is evaluated per call, so it follows degraded mode)
  // no live workers, no progress bar, no map animation; then two frames.
  await page.waitForFunction(() => {
    const m = window.__smokeMap;
    const prog = document.getElementById("progress");
    return window.__smoke.live === 0 && !(prog && prog.classList.contains("active")) &&
      !(m && (m._animatingZoom || (m._panAnim && m._panAnim._inProgress)));
  }, null, { timeout, polling: 50 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function setValue(page, id, value) {
  await page.evaluate(([id, value]) => {
    const el = document.getElementById(id);
    if (!el) throw new Error("missing #" + id);
    el.value = String(value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }, [id, value]);
}

async function setChecked(page, id, on) {
  await page.evaluate(([id, on]) => {
    const el = document.getElementById(id);
    if (!el) throw new Error("missing #" + id);
    if (el.checked !== on) el.click(); // click = real toggle + input/change events
  }, [id, on]);
}

async function clickId(page, id) {
  await page.evaluate((id) => {
    const el = document.getElementById(id);
    if (!el) throw new Error("missing #" + id);
    el.click();
  }, id);
}

// Real mouse click on the map at a DEM cell centre (lat/lng -> container point
// via the captured Leaflet map). Refuses to click if something other than the
// map's own panes would receive it.
async function clickCell(page, [r, c]) {
  const [lat, lng] = cellLL(r, c);
  const pt = await page.evaluate(([lat, lng]) => {
    const m = window.__smokeMap;
    if (!m) throw new Error("Leaflet map instance not captured");
    const p = m.latLngToContainerPoint([lat, lng]);
    const rect = m.getContainer().getBoundingClientRect();
    const x = rect.left + p.x, y = rect.top + p.y;
    const hit = document.elementFromPoint(x, y);
    const ok = !!hit && m.getContainer().contains(hit) && !hit.closest(".leaflet-marker-icon, .leaflet-control");
    return { x, y, ok, hit: hit ? (hit.id || hit.className || hit.tagName) : null };
  }, [lat, lng]);
  if (!pt.ok) throw new Error(`map click at cell ${r},${c} would hit ${pt.hit}`);
  await page.mouse.click(pt.x, pt.y);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
}

// The eye: what is on the screen, seen by asking what is under a fine grid of
// points: with it on, nothing but the map's own panes and the eye.
async function eyeState(page) {
  return page.evaluate(async () => {
    const map = document.getElementById("map"), eye = document.getElementById("eye-btn"), others = new Set();
    for (let y = 4; y < innerHeight; y += 12) for (let x = 4; x < innerWidth; x += 12) {
      const e = document.elementFromPoint(x, y);
      if (e !== eye && !(map.contains(e) && !e.closest(".leaflet-control-container"))) others.add(e?.id || e?.getAttribute("class") || String(e?.tagName));
    }
    const { state } = await import("./app/state.js");
    const box = (e) => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round).join(","); };
    const at = window.__smokeMap.latLngToContainerPoint(state.demRect.getBounds().getCenter());
    return {
      on: document.body.classList.contains("immersive"), pressed: eye.getAttribute("aria-pressed"), others: [...others].sort(),
      eye: box(eye), map: box(map), panel: box(document.getElementById("panel")), terrainAt: [at.x, at.y],
      points: JSON.stringify([state.src, state.dst, state.refPoints.map((p) => [p.row, p.col])]), window: `0,0,${innerWidth},${innerHeight}`,
    };
  });
}
function checkEye(before, on, after) {
  if (!before.others.length) throw new Error("no controls to hide: the check sees nothing");
  if (!on.on || on.pressed !== "true" || on.others.length) throw new Error("still in sight: " + on.others.join(", "));
  if (on.map !== on.window) throw new Error(`the map is ${on.map}, the window ${on.window}`);
  if (on.eye !== before.eye) throw new Error(`the eye moved: ${before.eye} -> ${on.eye}`);
  if (on.points !== before.points) throw new Error("a tap changed the points");
  const same = (k) => k === "terrainAt" // Leaflet rounds the view it puts back to a whole pixel
    ? before[k].every((v, i) => Math.abs(v - after[k][i]) <= 1) : JSON.stringify(after[k]) === JSON.stringify(before[k]);
  const changed = Object.keys(before).filter((k) => !same(k));
  if (changed.length) throw new Error("not back as it was: " + changed.map((k) => `${k} ${JSON.stringify(before[k])} -> ${JSON.stringify(after[k])}`).join("; "));
}

// Digest of everything on the Leaflet map (overlay images + vectors + markers),
// hashed in the page. Sorted so creation order of unrelated layers can't matter.
// compact: vectors collapsed to {count, sha} (graph mode draws one polyline
// per edge — hundreds of entries).
// The passes picture of the difference view, unmixed: how much orange (streets)
// and how much blue (free terrain) is left once what both share, white, is
// taken out. Weighed as the eye does: the orange counts 1.36 times the blue.
async function orangeAndBlue(page) {
  return await page.evaluate(async () => {
    const img = window.__smokeMap.getPane("passesPane").querySelector("img");
    if (!img) return null;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    let orange = 0, blue = 0;
    for (let i = 0; i < d.length; i += 4) {
      const streets = d[i] / 255, terrain = (d[i + 2] - 60 * streets) / 195, left = (terrain - streets) * d[i + 3] / 255;
      if (left > 0) blue += left; else orange -= 1.36 * left;
    }
    return { orange: Math.round(orange), blue: Math.round(blue), ratio: +(blue / orange).toFixed(2) };
  });
}

const near1 = (ratio) => ratio > 0.85 && ratio < 1.18;

async function mapDigest(page, { compact = false } = {}) {
  const d = await page.evaluate(async () => {
    const m = window.__smokeMap;
    const enc = new TextEncoder();
    const h = async (s) => {
      const d = await crypto.subtle.digest("SHA-256", enc.encode(s));
      return Array.from(new Uint8Array(d), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 24);
    };
    const r7 = (x) => Math.round(x * 1e7) / 1e7;
    const flat = (ll) => Array.isArray(ll) ? ll.flatMap(flat) : [[r7(ll.lat), r7(ll.lng)]];
    const images = [], vectors = [], markers = [];
    const layers = [];
    m.eachLayer((l) => layers.push(l));
    for (const l of layers) {
      if (l instanceof L.ImageOverlay) {
        const b = l.getBounds();
        images.push({
          pane: l.options.pane, opacity: l.options.opacity,
          bounds: [r7(b.getSouth()), r7(b.getWest()), r7(b.getNorth()), r7(b.getEast())],
          srcSha: await h(String(l._url || "")),
          srcLen: String(l._url || "").length,
        });
      } else if (l instanceof L.Polyline) {
        const pts = flat(l.getLatLngs());
        vectors.push({
          kind: l instanceof L.Polygon ? "polygon" : "polyline",
          pane: l.options.pane, color: l.options.color ?? null, weight: l.options.weight ?? null,
          dash: l.options.dashArray ?? null, n: pts.length, geomSha: await h(JSON.stringify(pts)),
        });
      } else if (l instanceof L.CircleMarker) {
        const p = l.getLatLng();
        vectors.push({ kind: "circle", pane: l.options.pane, at: [r7(p.lat), r7(p.lng)], radius: l.getRadius?.() ?? null, color: l.options.color ?? null });
      } else if (l instanceof L.Marker) {
        const p = l.getLatLng();
        const html = l.options.icon && l.options.icon.options ? String(l.options.icon.options.html || "") : "";
        markers.push({ at: [r7(p.lat), r7(p.lng)], iconSha: await h(html) });
      }
    }
    const byJson = (a, b) => (JSON.stringify(a) < JSON.stringify(b) ? -1 : JSON.stringify(a) > JSON.stringify(b) ? 1 : 0);
    images.sort(byJson); vectors.sort(byJson); markers.sort(byJson);
    return { images, vectors, markers };
  });
  if (compact) d.vectors = { count: d.vectors.length, sha: sha(JSON.stringify(d.vectors)) };
  return d;
}

// The grid cell ("row,col") behind a start / end display — the text itself
// shows latitude and longitude since v92.
async function cellOf(page, id) {
  return await page.evaluate((id) => document.getElementById(id)?.dataset.cell ?? null, id);
}

async function uiText(page, ids) {
  return await page.evaluate((ids) => {
    const o = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      o[id] = el ? el.textContent.replace(/\s+/g, " ").trim() : null;
    }
    return o;
  }, ids);
}

// Volatile metadata.jsonld fields: wall-clock stamps and durations.
const VOLATILE_MD_KEYS = new Set(["schema:dateCreated", "timestamp", "elapsedMs"]);
function stripVolatile(o) {
  if (Array.isArray(o)) return o.map(stripVolatile);
  if (o && typeof o === "object") {
    const r = {};
    for (const k of Object.keys(o)) if (!VOLATILE_MD_KEYS.has(k)) r[k] = stripVolatile(o[k]);
    return r;
  }
  return o;
}

async function digestZip(buf) {
  const zip = await JSZip.loadAsync(buf);
  const files = {};
  for (const name of Object.keys(zip.files).sort()) {
    const f = zip.files[name];
    if (f.dir) continue;
    let data = await f.async("nodebuffer");
    if (name === "metadata.jsonld") data = Buffer.from(JSON.stringify(stripVolatile(JSON.parse(data.toString("utf8"))), null, 1));
    files[name] = { bytes: data.length, sha256: sha(data) };
  }
  return files;
}

// The reach raster of a bundle as counts: every value must be 100·c/K for a
// whole c in 0…K. Returns how many cells hold each count.
function reachHistogram(pct, K, what) {
  const hist = new Array(K + 1).fill(0);
  for (let i = 0; i < pct.length; i++) {
    const x = pct[i] * K / 100, c = Math.round(x);
    if (!(c >= 0 && c <= K) || Math.abs(x - c) > 1e-3) throw new Error(`${what}: cell ${i} holds ${pct[i]} %, not a count of ${K} points`);
    hist[c]++;
  }
  return hist;
}

// The ends of the map key for a reach raster shown with automatic colours:
// its smallest and largest share above 0, as the page writes them (PT).
function reachKeyEnds(pct) {
  let lo = Infinity, hi = 0;
  for (const v of pct) if (v > 0) { if (v < lo) lo = v; if (v > hi) hi = v; }
  if (lo === hi) lo = 0; // one single value: from 0, so that it takes the top colour
  const show = (v) => String(Math.round(v * 10) / 10).replace(".", ",") + "%";
  return { lo: show(lo), hi: show(hi) };
}

// The reach overlay on the map (the layer's own pane), or null.
async function reachImage(page) {
  const imgs = (await mapDigest(page, { compact: true })).images.filter((i) => i.pane === "reachPane");
  if (imgs.length > 1) throw new Error(`${imgs.length} reach overlays on the map`);
  return imgs[0] || null;
}

// The reach overlay's pixels (RGBA, row-major, one pixel per cell on the
// small test terrains), decoded in the page from the image on the map.
async function reachPixels(page) {
  const r = await page.evaluate(async () => {
    let src = null;
    window.__smokeMap.eachLayer((l) => { if (l instanceof L.ImageOverlay && l.options.pane === "reachPane") src = l._url; });
    if (!src) return null;
    const im = new Image();
    await new Promise((ok, ko) => { im.onload = ok; im.onerror = ko; im.src = src; });
    const c = document.createElement("canvas");
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    const ctx = c.getContext("2d");
    ctx.drawImage(im, 0, 0);
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    let bin = "";
    for (let i = 0; i < d.length; i += 0x8000) bin += String.fromCharCode.apply(null, d.subarray(i, i + 0x8000));
    return { w: c.width, h: c.height, b64: btoa(bin) };
  });
  return r ? { w: r.w, h: r.h, px: new Uint8Array(Buffer.from(r.b64, "base64")) } : null;
}

// The key over the map: caption and the two ends of the scale.
async function mapKey(page) {
  const k = await uiText(page, ["map-legend-cap", "map-legend-lo", "map-legend-hi"]);
  return { cap: k["map-legend-cap"], lo: k["map-legend-lo"], hi: k["map-legend-hi"] };
}

// Decode one GeoTIFF from two bundles and compare numerically: same shape,
// same finite/infinite cells, max deviation <= 1e-6 of the field max (JS slices accumulate density in Float32, so re-partitioning the refs moves the ~7th digit).
async function compareTifs(zipA, zipB, name) {
  const read = async (buf) => {
    const z = await JSZip.loadAsync(buf);
    const f = z.file(name);
    if (!f) return null;
    const ab = await f.async("arraybuffer");
    const img = await (await fromArrayBuffer(ab)).getImage();
    return (await img.readRasters())[0];
  };
  const a = await read(zipA), b = await read(zipB);
  if (!a || !b) return { equivalent: false, reason: "missing" };
  if (a.length !== b.length) return { equivalent: false, reason: "length" };
  let maxAbs = 0, maxDev = 0, finMismatch = 0, identical = true;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (Number.isFinite(x) !== Number.isFinite(y)) { finMismatch++; continue; }
    if (!Number.isFinite(x)) continue;
    if (x !== y) identical = false;
    maxAbs = Math.max(maxAbs, Math.abs(x));
    maxDev = Math.max(maxDev, Math.abs(x - y));
  }
  const rel = maxAbs > 0 ? maxDev / maxAbs : 0;
  if (process.env.SMOKE_DEBUG) console.error("[smoke] compare", name, rel);
  return { equivalent: finMismatch === 0 && rel <= 1e-6, finiteMismatch: finMismatch, relDevWithin1e6: rel <= 1e-6 };
}

async function exportBundle(page, tag) {
  const [dl] = await Promise.all([
    page.waitForEvent("download", { timeout: STEP_TIMEOUT }),
    clickId(page, "download-bundle"),
  ]);
  const p = await dl.path();
  const buf = fs.readFileSync(p);
  const keep = path.join(WORK, `bundle-${tag}.zip`);
  fs.writeFileSync(keep, buf);
  return { buf, file: keep, files: await digestZip(buf) };
}

// Click Compute and wait for a rendered result (result-meta rewritten, no live
// workers, progress bar off). Fails fast if the status line turns into an error.
async function runCompute(page) {
  await waitIdle(page);
  const before = await page.evaluate(() => {
    const b = document.getElementById("run");
    return { writes: window.__smoke.metaWrites, created: window.__smoke.created, disabled: b.disabled };
  });
  if (before.disabled) throw new Error("Compute button is disabled: " + (await page.evaluate(() => document.getElementById("run").title)));
  await clickId(page, "run");
  await page.waitForFunction((w0) => {
    const st = document.getElementById("status");
    if (st && st.querySelector('span[style*="ff6b6b"]')) return true;
    const prog = document.getElementById("progress");
    return window.__smoke.metaWrites > w0 && window.__smoke.live === 0 && !prog.classList.contains("active");
  }, before.writes, { timeout: STEP_TIMEOUT, polling: 50 });
  const errSpan = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
  if (errSpan) throw new Error("compute failed: " + errSpan);
  const status = await page.evaluate(() => document.getElementById("status").textContent);
  await waitIdle(page);
  return { status: stripTimings(status) };
}

async function resultDigest(page, extra = {}) {
  // innerHTML with <br> turned into " | " so line boundaries survive (and the
  // timing regex sees "48 ms" as its own token).
  const meta = await page.evaluate(() => {
    const html = document.getElementById("result-meta").innerHTML.replace(/<br\s*\/?>/gi, " | ");
    const d = document.createElement("div"); d.innerHTML = html; return d.textContent;
  });
  return { resultMeta: stripTimings(meta), ...extra, map: await mapDigest(page) };
}

class SkipRest extends Error {}
let WORK;
let onPageError = null; // set while a step runs: a page error fails it at once
async function step(name, fn) {
  const t0 = Date.now();
  const entry = { name };
  try {
    const pageErr = new Promise((_, reject) => { onPageError = (e) => reject(new Error("page error: " + (e.message || e))); });
    entry.digest = await Promise.race([fn(), pageErr]);
    entry.ok = true;
  } catch (err) {
    entry.ok = false;
    entry.error = String(err && err.message || err).split("\n")[0].slice(0, 400);
    problems.push({ type: "step-failed", step: name, error: entry.error });
    STEP_TIMEOUT = DEGRADED_TIMEOUT;
  } finally {
    onPageError = null;
  }
  report.steps.push(entry);
  console.error(`[smoke] ${entry.ok ? "ok  " : "FAIL"} ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)${entry.ok ? "" : " — " + entry.error}`);
  return entry.ok;
}

async function loadApp(page, port) {
  await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "load", timeout: STEP_TIMEOUT });
  // app.js is a module: wait until it has wired the UI (colormap options
  // populated + map captured).
  await page.waitForFunction(() => !!window.__smokeMap && document.getElementById("colormap")?.options.length > 0 &&
    document.querySelector(".leaflet-control-zoom-in"), null, { timeout: STEP_TIMEOUT });
  await waitIdle(page);
}

async function loadDem(page, demFile) {
  await page.setInputFiles("#dem-file", demFile);
  await page.waitForFunction(() => {
    const m = document.getElementById("dem-meta");
    if (document.getElementById("status").querySelector('span[style*="ff6b6b"]')) return true;
    return m && !m.hasAttribute("data-i18n") && /\d/.test(m.textContent);
  }, null, { timeout: STEP_TIMEOUT });
  const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
  if (err) throw new Error("DEM load failed: " + err);
  await waitIdle(page);
}

// ---------------------------------------------------------------- groups
// Each group runs in its own fresh browser context, so groups are independent
// and the core (a–l) digests do not depend on the newer groups.
async function groupCore(browser, port, F) {
  {
    const ctx = await newContext(browser, port);
    const page = await ctx.newPage();
    wirePage(page, "main");

    // a. page load
    const loaded = await step("a.page-load", async () => {
      await loadApp(page, port);
      const ids = ["run", "dem-file", "mode", "n-dirs", "want-topn", "want-density", "string-pull", "use-wasm",
        "colormap", "download-bundle", "bundle-file", "help-btn", "lang-tag", "result-meta", "maxseg-run", "kpi-group", "map"];
      const present = await page.evaluate((ids) => ids.filter((id) => document.getElementById(id)), ids);
      const missing = ids.filter((i) => !present.includes(i));
      if (missing.length) throw new Error("missing controls: " + missing.join(","));
      return await page.evaluate(() => ({
        title: document.title,
        lang: document.documentElement.lang,
        runDisabled: document.getElementById("run").disabled,
        colormap: document.getElementById("colormap").value,
        colormapOptions: document.getElementById("colormap").options.length,
        nDirs: document.getElementById("n-dirs").value,
        useWasm: document.getElementById("use-wasm").checked,
        detailsGroups: document.querySelectorAll("details.group, details.group-parent").length,
      }));
    });
    if (!loaded) throw new SkipRest("page did not load — remaining steps skipped");

    // b. language toggle PT -> EN -> PT
    await step("b.language-toggle", async () => {
      const probe = async () => page.evaluate(() => ({
        lang: document.documentElement.lang,
        title: document.title,
        run: document.getElementById("run").textContent.trim(),
        group3: document.querySelector("#group-3 > summary").textContent.trim(),
        modeFrom: document.querySelector('#mode option[value="from"]').textContent.trim(),
        pill: document.getElementById("lang-tag").textContent.trim(),
        // every translated label/option/hint in the side panel, minus the
        // (timing-derived) run estimate — catches a STRINGS key gone missing
        panelText: (() => {
          const c = document.getElementById("panel").cloneNode(true);
          c.querySelector("#time-estimate")?.remove();
          return c.textContent.replace(/\s+/g, " ").trim();
        })(),
        titles: [...document.querySelectorAll("#panel [data-i18n-title]")].map((e) => e.title).join("\n"),
      }));
      const pt1 = await probe();
      await clickId(page, "lang-tag");
      const en = await probe();
      await clickId(page, "lang-tag");
      const pt2 = await probe();
      if (JSON.stringify(pt1) !== JSON.stringify(pt2)) throw new Error("PT labels did not come back");
      if (en.run === pt1.run || en.group3 === pt1.group3) throw new Error("EN toggle did not change labels");
      for (const o of [pt1, en]) {
        o.panelTextLen = o.panelText.length; o.panelText = sha(o.panelText);
        o.titles = sha(o.titles);
      }
      return { pt: pt1, en };
    });

    // c. DEM load
    await step("c.dem-load", async () => {
      await loadDem(page, F.dem);
      const txt = await uiText(page, ["dem-meta", "src-display", "dst-display"]);
      return { ...txt, map: await mapDigest(page) };
    });

    // The time estimate must follow the move-directions select on its own:
    // they scale the cost model, the per-worker memory and so the engine and
    // pool size. (Until v83 nothing refreshed it; the stale estimate stayed
    // until some other input changed.) Counted as DOM writes, never read as
    // text — the number itself is machine-dependent.
    await step("c.estimate-follows-ndirs", async () => {
      // Let the load-time calibration probe finish first: it writes the
      // estimate itself, which would otherwise count as the refresh.
      await page.waitForFunction(() => /≈/.test(document.getElementById("time-estimate").textContent) && window.__smoke.live === 0, null, { timeout: STEP_TIMEOUT });
      const refreshed = {};
      for (const v of ["64", "16"]) {
        const w0 = await page.evaluate(() => window.__smoke.estimateWrites);
        await setValue(page, "n-dirs", v);
        await page.waitForFunction((w0) => window.__smoke.estimateWrites > w0, w0, { timeout: 5000 })
          .catch(() => { throw new Error(`changing #n-dirs to ${v} did not refresh the time estimate`); });
        refreshed[v] = true;
      }
      return { refreshed };
    });

    // d. single-source "from" field (passes are always computed since v68)
    await step("d.from-field", async () => {
      await setValue(page, "mode", "from");
      await clickCell(page, PT_SRC);
      const src = await cellOf(page, "src-display");
      if (src !== "60,50") throw new Error("src not set at expected cell: " + src);
      const run = await runCompute(page);
      const bundle = await exportBundle(page, "d-from");
      return { srcCell: src, ...(await uiText(page, ["src-display"])), ...run, ...(await resultDigest(page)), bundle: bundle.files };
    });

    await step("d.from-field-wasm-off", async () => {
      await setChecked(page, "use-wasm", false);
      const run = await runCompute(page);
      const bundle = await exportBundle(page, "d-from-js");
      await setChecked(page, "use-wasm", true);
      return { ...run, ...(await resultDigest(page)), bundle: bundle.files };
    });

    // e. "to" and "round" (passes/corridors always on)
    // A single start point has no "share of the reference points": switched on
    // over such a result, the reach layer draws nothing and says why (v94).
    await step("d.reach-says-so", async () => {
      await setChecked(page, "reach-visible", true);
      await waitIdle(page);
      const said = (await uiText(page, ["status"])).status;
      const img = await reachImage(page);
      await setChecked(page, "reach-visible", false);
      if (img) throw new Error("a reach overlay over a single-source result");
      if (!/não traz o alcance|carries no reach/.test(said)) throw new Error("no notice in the status line: " + said);
      return { said };
    });
    for (const mode of ["to", "round"]) {
      await step(`e.${mode}-field`, async () => {
        await setValue(page, "mode", mode);
        const run = await runCompute(page);
        const bundle = await exportBundle(page, "e-" + mode);
        return { ...run, ...(await resultDigest(page)), bundle: bundle.files };
      });
    }

    // f. destination path, string pulling off/on, top-N (N=3) on/off pulling
    await step("f.path-dst", async () => {
      await setValue(page, "mode", "from");
      await setChecked(page, "string-pull", false);
      await clickCell(page, PT_DST);
      const dst = await cellOf(page, "dst-display");
      if (dst !== "130,190") throw new Error("dst not set at expected cell: " + dst);
      const run = await runCompute(page);
      const bundle = await exportBundle(page, "f-path");
      return { dstCell: dst, ...(await uiText(page, ["dst-display"])), ...run, ...(await resultDigest(page)), bundle: bundle.files };
    });
    await step("f.path-dst-stringpull", async () => {
      await setChecked(page, "string-pull", true);
      const run = await runCompute(page);
      const bundle = await exportBundle(page, "f-path-pull");
      return { ...run, ...(await resultDigest(page)), bundle: bundle.files };
    });
    for (const pull of [true, false]) {
      await step(`f.topn3-stringpull-${pull ? "on" : "off"}`, async () => {
        await setChecked(page, "want-topn", true);
        await setValue(page, "n-routes", 3);
        await setChecked(page, "string-pull", pull);
        const run = await runCompute(page);
        const bundle = await exportBundle(page, "f-topn-" + pull);
        return { ...run, ...(await resultDigest(page)), bundle: bundle.files };
      });
    }

    // g. multi-reference density: wasm on/off x move directions 16/8, with
    //    i. the accessibility KPI block after each run.
    const densityOk = await step("g.density-place-refs", async () => {
      await setChecked(page, "want-topn", false);
      await setChecked(page, "string-pull", false);
      await clickId(page, "clear-points");
      await setChecked(page, "want-density", true);
      await setValue(page, "mode", "from");
      await setValue(page, "n-refs", PT_REFS.length);
      // Pool size 1 for the hashed per-configuration density runs (their
      // digests then compare across any two trees). The 3-worker pool is
      // covered by the equivalence steps below: tolerance against the pool
      // of 1, plus bit-reproducibility of the pool of 3 itself (v83).
      await setValue(page, "max-workers", 1);
      for (const rc of PT_REFS) await clickCell(page, rc);
      const txt = await uiText(page, ["ref-display", "src-display", "dst-display"]);
      if (!new RegExp("\\b" + PT_REFS.length + "\\b").test(txt["ref-display"])) throw new Error("refs not placed: " + txt["ref-display"]);
      return { ...txt, map: await mapDigest(page) };
    });
    if (densityOk) {
      // Pool-of-3 vs pool-of-1 equivalence (wasm on/off, 16 dirs): recorded
      // as booleans + the max relative deviation bucket. Then the pool of 3
      // runs a SECOND time and must reproduce its own bytes (slot-order
      // merge, v83) — its energy/passes hashes go into the report.
      for (const wasm of [true, false]) {
        await step(`g.density-pool3-equivalence-wasm-${wasm ? "on" : "off"}`, async () => {
          await setValue(page, "n-dirs", "16");
          await setChecked(page, "use-wasm", wasm);
          await setValue(page, "max-workers", 1);
          const r1 = await runCompute(page);
          const b1 = await exportBundle(page, `pool1-${wasm}`);
          await setValue(page, "max-workers", 3);
          const created0 = await page.evaluate(() => window.__smoke.created);
          const r3 = await runCompute(page);
          const spawned = (await page.evaluate(() => window.__smoke.created)) - created0;
          const b3 = await exportBundle(page, `pool3-${wasm}`);
          const created1 = await page.evaluate(() => window.__smoke.created);
          await runCompute(page);
          const spawnedAgain = (await page.evaluate(() => window.__smoke.created)) - created1;
          const b3b = await exportBundle(page, `pool3b-${wasm}`);
          await setValue(page, "max-workers", 1);
          for (const name of ["energy.tif", "passes.tif"]) {
            const h1 = b3.files[name]?.sha256, h2 = b3b.files[name]?.sha256;
            if (!h1 || h1 !== h2) throw new Error(`${name}: two identical pool-3 runs gave different bytes (${h1} vs ${h2})`);
          }
          if (spawnedAgain < 3) throw new Error(`second pool-3 run spawned only ${spawnedAgain} worker(s)`);
          const cmp = {};
          for (const name of ["energy.tif", "passes.tif"]) cmp[name] = await compareTifs(b1.buf, b3.buf, name);
          for (const [n, c] of Object.entries(cmp)) if (!c.equivalent) throw new Error(`${n}: pool-3 deviates from pool-1 (${JSON.stringify(c)})`);
          // The reach count (v94) is a whole number of points per cell: however
          // the points are split among workers, the bytes are the same.
          const reach = [b1, b3, b3b].map((b) => b.files["reach.tif"]?.sha256);
          if (!reach[0] || reach[1] !== reach[0] || reach[2] !== reach[0]) throw new Error(`reach.tif differs between pool sizes or runs: ${reach.join(" / ")}`);
          if (spawned < 3) throw new Error(`pool-3 run spawned only ${spawned} worker(s)`);
          return {
            pool1Status: r1.status, pool3Status: r3.status, pool3SpawnedAtLeast3: true, compare: cmp,
            pool3Reproducible: true, pool3: { "energy.tif": b3.files["energy.tif"].sha256, "passes.tif": b3.files["passes.tif"].sha256 },
          };
        });
      }
      // Reach layer (v94): the share of the reference points that arrive at
      // each place, drawn from the count the density engines already keep —
      // a view over the cached result (no worker, no recompute), with its own
      // key (smallest to largest share, or what 3D fixes) and pointer readout, and its raster in the bundle. Runs
      // with an energy limit (without one there is nothing to tell apart) on
      // both engines, which must count the same; the limit goes back to none
      // for the steps that follow.
      await step("g.reach-layer", async () => {
        const K = PT_REFS.length;
        await setValue(page, "n-dirs", "16");
        await setValue(page, "e-max", REACH_EMAX);
        const counted = {};
        for (const wasm of [false, true]) {
          await setChecked(page, "use-wasm", wasm);
          await runCompute(page);
          const b = await exportBundle(page, `g-reach-${wasm ? "wasm" : "js"}`);
          const pct = await readTifFromZip(b.buf, "reach.tif"), energy = await readTifFromZip(b.buf, "energy.tif");
          if (!pct || !energy || pct.length !== energy.length) throw new Error("the density bundle lacks reach.tif (or its shape is off)");
          const hist = reachHistogram(pct, K, "reach.tif");
          // A cell has a mean energy exactly when at least one point arrives.
          let mism = 0;
          for (let i = 0; i < pct.length; i++) if ((pct[i] > 0) !== Number.isFinite(energy[i])) mism++;
          if (mism) throw new Error(`${mism} cell(s) where "some point arrives" and "has a mean energy" disagree`);
          if (!hist.slice(1, K).some((n) => n > 0)) throw new Error(`limit ${REACH_EMAX} kJ leaves no partly reached cell: ${hist}`);
          counted[wasm ? "wasm" : "js"] = { bundle: b, hist, sha: b.files["reach.tif"].sha256 };
        }
        if (counted.js.sha !== counted.wasm.sha) throw new Error(`the two engines count different reach: ${counted.js.hist} vs ${counted.wasm.hist}`);
        const md = JSON.parse(await (await JSZip.loadAsync(counted.wasm.bundle.buf)).file("metadata.jsonld").async("string"));
        const out = md.outputs?.reach;
        if (!out || out.referencePoints !== K || out.energyLimited !== true || out.unit !== "percent") throw new Error("metadata.outputs.reach is off: " + JSON.stringify(out));

        // Off by default: nothing drawn, the key is the energy one, and 3D
        // does not offer the reach range.
        if (await reachImage(page)) throw new Error("reach overlay drawn while the layer is off");
        if (!(await page.evaluate(() => document.getElementById("reach-range-row").hidden))) throw new Error("3D shows the reach range while the layer is off");
        const keyEnergy = await mapKey(page);
        const c0 = await page.evaluate(() => ({ created: window.__smoke.created, writes: window.__smoke.metaWrites }));
        await setChecked(page, "reach-visible", true);
        await waitIdle(page);
        const img = await reachImage(page);
        if (!img) throw new Error("switching the reach layer on drew nothing");
        const keyReach = await mapKey(page);
        const auto = reachKeyEnds(await readTifFromZip(counted.wasm.bundle.buf, "reach.tif"));
        if (keyReach.lo !== auto.lo || keyReach.hi !== auto.hi || keyReach.cap === keyEnergy.cap) throw new Error("the map key did not turn into the reach one: " + JSON.stringify({ keyReach, auto }));
        const hints = await page.evaluate(() => ["reach-min", "reach-max"].map((id) => document.getElementById(id).placeholder.replace(".", ",") + "%"));
        if (hints[0] !== auto.lo || hints[1] !== auto.hi) throw new Error("3D's empty fields do not show the automatic range: " + hints);
        // Pointer readout: a percentage and "c of K points".
        const pt = await cellPoint(page, REACH_PROBE);
        await page.mouse.move(pt.x - 6, pt.y - 6);
        await page.mouse.move(pt.x, pt.y, { steps: 3 });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        const read = (await uiText(page, ["map-legend-read"]))["map-legend-read"];
        const m = /^(\d+(?:[.,]\d+)?)% · (\d+) \D+ (\d+) /.exec(read) || (/^0% · /.test(read) ? ["", "0", "0", String(K)] : null);
        if (!m || +m[3] !== K || Math.abs(parseFloat(m[1].replace(",", ".")) - 100 * m[2] / K) > 0.06) throw new Error("pointer readout is not a share of the points: " + read);
        // The colormap restyles it (a repaint, not a compute).
        const cm0 = await page.evaluate(() => document.getElementById("colormap").value);
        await setValue(page, "colormap", "CET_L4");
        await clickId(page, "refresh-style");
        await waitIdle(page);
        const recolored = await reachImage(page);
        if (!recolored || recolored.srcSha === img.srcSha) throw new Error("the colormap did not restyle the reach overlay");
        await setValue(page, "colormap", cm0);
        await clickId(page, "refresh-style");
        await waitIdle(page);
        const back = await reachImage(page);
        if (!back || back.srcSha !== img.srcSha) throw new Error("restoring the colormap did not restore the reach overlay");
        // 3D narrows the reach colours (a repaint, not a compute): the key
        // marks the fixed ends with ≤ / ≥, every cell beyond an end takes the
        // end colour, a cell no point reaches stays clear, and the readout
        // under the pointer still reads the run's own share.
        const range = await (async () => {
          const pct = await readTifFromZip(counted.wasm.bundle.buf, "reach.tif");
          const rowShown = () => page.evaluate(() => !document.getElementById("reach-range-row").hidden);
          if (!(await rowShown())) throw new Error("3D does not show the reach range while the layer is on");
          const apply = async (lo, hi) => {
            await setValue(page, "reach-min", lo);
            await setValue(page, "reach-max", hi);
            await clickId(page, "refresh-style");
            await waitIdle(page);
            return { img: await reachImage(page), key: await mapKey(page), pix: await reachPixels(page) };
          };
          const base = await reachPixels(page);
          if (!base || base.w * base.h !== pct.length) throw new Error("the reach overlay is not one pixel per cell on this terrain");
          const rgb = (pix, i) => (pix.px[4 * i] << 16) | (pix.px[4 * i + 1] << 8) | pix.px[4 * i + 2];
          const colours = (pix, pred) => {
            const set = new Set();
            for (let i = 0; i < pct.length; i++) if (pred(pct[i])) set.add(rgb(pix, i));
            return set;
          };
          const sameClear = (pix) => {
            let bad = 0;
            for (let i = 0; i < pct.length; i++) if ((pix.px[4 * i + 3] > 0) !== (pct[i] > 0)) bad++;
            return bad;
          };
          if (sameClear(base)) throw new Error("the overlay is not clear exactly where no point arrives");
          const topColour = [...colours(base, (v) => v >= 99.99)];
          if (topColour.length !== 1) throw new Error("cells every point reaches do not share one colour");

          const hi30 = await apply("", "30");
          if (!hi30.img || hi30.img.srcSha === img.srcSha) throw new Error("reach max 30 % did not restyle the overlay");
          if (hi30.key.lo !== auto.lo || hi30.key.hi !== "≥ 30%") throw new Error("key for reach max 30 %: " + JSON.stringify(hi30.key));
          if (sameClear(hi30.pix)) throw new Error("reach max 30 % changed which cells are clear");
          const above30 = [...colours(hi30.pix, (v) => v >= 30)];
          if (above30.length !== 1 || above30[0] !== topColour[0]) throw new Error("cells at or above 30 % do not all take the top colour");
          const read30 = (await uiText(page, ["map-legend-read"]))["map-legend-read"];

          const mid = await apply("20", "60");
          if (mid.key.lo !== "≤ 20%" || mid.key.hi !== "≥ 60%") throw new Error("key for reach 20–60 %: " + JSON.stringify(mid.key));
          if (sameClear(mid.pix)) throw new Error("reach 20–60 % changed which cells are clear");
          const low = [...colours(mid.pix, (v) => v > 0 && v <= 20)], high = [...colours(mid.pix, (v) => v >= 60)];
          const inside = [...colours(mid.pix, (v) => v > 20 && v < 60)];
          if (low.length !== 1 || high.length !== 1 || low[0] === high[0]) throw new Error("the ends of reach 20–60 % do not each take one colour");
          if (inside.some((c) => c === low[0] || c === high[0])) throw new Error("a share inside 20–60 % took an end colour");

          // The whole scale, fixed by hand: nothing lies beyond its ends.
          const whole = await apply("0", "100");
          if (whole.key.lo !== "0%" || whole.key.hi !== "100%" || whole.img.srcSha === img.srcSha) throw new Error("reach 0–100 % by hand: " + JSON.stringify(whole.key));

          // A range that does not go up is ignored: automatic again.
          const upside = await apply("50", "30");
          if (upside.img.srcSha !== img.srcSha || upside.key.lo !== auto.lo || upside.key.hi !== auto.hi) throw new Error("an upside-down reach range was not ignored: " + JSON.stringify(upside.key));
          // "Voltar ao automático" clears it as well.
          await setValue(page, "reach-max", "30");
          await clickId(page, "refresh-style");
          await waitIdle(page);
          await clickId(page, "range-reset");
          await waitIdle(page);
          const cleared = await page.evaluate(() => [document.getElementById("reach-min").value, document.getElementById("reach-max").value]);
          const reset = await reachImage(page);
          if (cleared.join("") !== "" || reset.srcSha !== img.srcSha) throw new Error("Voltar ao automático did not clear the reach range");
          const keyReset = await mapKey(page);
          if (keyReset.lo !== auto.lo || keyReset.hi !== auto.hi) throw new Error("key after the reset: " + JSON.stringify(keyReset));
          return { rowShownWithLayer: true, key30: hi30.key, key2060: mid.key, read30,
            colours2060: { low: low.length, inside: inside.length, high: high.length }, upsideIgnored: true, resetClears: true };
        })();
        if (range.read30 !== read) throw new Error("the readout changed with the colour range: " + range.read30 + " vs " + read);

        // The key follows the colour field drawn on top: with reach moved
        // under the energy layer it is the energy key again.
        const moveReach = async (arrow) => {
          await page.evaluate((arrow) => {
            const b = [...document.querySelectorAll("#layer-order-list button")].find((b) => b.textContent === arrow && /Alcance|Reach/.test(b.getAttribute("aria-label") || ""));
            if (!b) throw new Error("no " + arrow + " button on the reach row");
            b.click();
          }, arrow);
          await waitIdle(page);
        };
        await clickId(page, "layer-ctrl-btn");
        const rowName = await page.evaluate(() => [...document.querySelectorAll("#layer-order-list > div")].map((r) => r.textContent.trim()).find((t) => /Alcance|Reach/.test(t)) || null);
        if (!rowName) throw new Error("no reach row in the layers dialog");
        await moveReach("↓");
        const keyUnder = await mapKey(page);
        await moveReach("↑");
        const keyOver = await mapKey(page);
        await clickId(page, "layer-ctrl-btn");
        if (keyUnder.cap !== keyEnergy.cap || keyOver.cap !== keyReach.cap) throw new Error("the map key does not follow the layer drawn on top: " + JSON.stringify({ keyUnder, keyOver }));
        const c1 = await page.evaluate(() => ({ created: window.__smoke.created, writes: window.__smoke.metaWrites }));
        if (c1.created !== c0.created || c1.writes !== c0.writes) throw new Error("the reach layer started a compute");

        // Bundle round trip with the layer on and a narrowed range: the count
        // comes back exact (same overlay, same raster bytes on re-export), the
        // layer comes back on and the range with it.
        await setValue(page, "reach-max", "30");
        await clickId(page, "refresh-style");
        await waitIdle(page);
        const img30 = await reachImage(page);
        const b1 = await exportBundle(page, "g-reach-on");
        const vizReach = JSON.parse(await (await JSZip.loadAsync(b1.buf)).file("metadata.jsonld").async("string")).viz?.reach;
        if (!vizReach || vizReach.max !== 30 || vizReach.min !== null) throw new Error("metadata.viz.reach is off: " + JSON.stringify(vizReach));
        await setValue(page, "reach-max", "");
        await setChecked(page, "reach-visible", false);
        await waitIdle(page);
        if (await reachImage(page)) throw new Error("switching the reach layer off left its overlay");
        if (!(await page.evaluate(() => document.getElementById("reach-range-row").hidden))) throw new Error("the reach range stayed in 3D with the layer off");
        const w0 = await page.evaluate(() => window.__smoke.metaWrites);
        await page.setInputFiles("#bundle-file", b1.file);
        await page.waitForFunction((w0) => window.__smoke.metaWrites > w0 || !!document.getElementById("status").querySelector('span[style*="ff6b6b"]'),
          w0, { timeout: STEP_TIMEOUT, polling: 50 });
        const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
        if (err) throw new Error("bundle import failed: " + err);
        await waitIdle(page);
        const restored = await reachImage(page);
        if (!restored || restored.srcSha !== img30.srcSha) throw new Error("the reach layer did not come back from the bundle as exported");
        if ((await mapKey(page)).hi !== "≥ 30%") throw new Error("the reach range did not come back from the bundle");
        const b2 = await exportBundle(page, "g-reach-reexport");
        if (b2.files["reach.tif"]?.sha256 !== b1.files["reach.tif"].sha256) throw new Error("reach.tif does not survive a bundle round trip");
        // Back to the state the next steps start from.
        await setValue(page, "reach-max", "");
        await clickId(page, "refresh-style");
        await setChecked(page, "reach-visible", false);
        await setValue(page, "e-max", 0);
        await waitIdle(page);
        return { hist: counted.wasm.hist, enginesAgree: true, reachSha: counted.wasm.sha, keyEnergy, keyReach, read, rowName, overlay: img, range, bundleRoundTrip: true };
      });
      // The colours panel over the map (app/palette.js): one tab per layer
      // shown, every change drawn at once and written to the control of 3C / 3D
      // it stands for, never a compute.
      await step("g.colours-over-the-map", async () => {
        const image = async (pane) => (await mapDigest(page, { compact: true })).images.find((i) => i.pane === pane)?.srcSha || null;
        const ui = () => page.evaluate(() => ({
          open: !document.getElementById("map-colors").hidden, keyShown: document.getElementById("map-legend").offsetParent !== null || getComputedStyle(document.getElementById("map-legend")).display !== "none",
          tabs: [...document.querySelectorAll("#mc-tabs button:not([hidden])")].map((b) => b.dataset.layer + (b.getAttribute("aria-pressed") === "true" ? "*" : "")).join(" "),
          chip: document.querySelector('#mc-chips [aria-pressed="true"]')?.dataset.palette || null,
          palette: document.getElementById("mc-palettes").offsetParent !== null, passes: document.getElementById("mc-passes").offsetParent !== null,
          min: document.getElementById("mc-min").value, max: document.getElementById("mc-max").value,
          dirty: document.getElementById("refresh-style").dataset.dirty || "",
        }));
        const real = (id) => page.evaluate((id) => document.getElementById(id).value, id);
        const expect = (got, want, what) => { if (got !== want) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
        // What a change does: the new picture, without "Aplicar".
        const redrawn = async (pane, change, what) => {
          const was = await image(pane);
          await change();
          await page.waitForTimeout(100);
          await waitIdle(page);
          const now = await image(pane);
          if (!now || now === was) throw new Error(what + " did not redraw the layer");
          return now;
        };
        const created = await page.evaluate(() => window.__smoke.created);
        const auto = { energy: await image("energyPane"), passes: await image("passesPane"), palette: await real("colormap") };

        await page.click("#map-legend-edit");
        let s = await ui();
        expect(s.open && !s.keyShown, true, "the panel in the key's place");
        expect(s.tabs, "energy* passes", "tabs");
        expect(s.chip, auto.palette, "marked palette");

        await redrawn("energyPane", () => page.click('#mc-chips [data-palette="CET_L20"]'), "a palette");
        expect(await real("colormap"), "CET_L20", "3D's palette");
        expect((await ui()).chip, "CET_L20", "marked palette");
        expect(await page.evaluate(() => localStorage.getItem("simu-colormap-chosen")), "1", "the choice remembered");
        // One the short list does not have: from the full one, behind "…".
        expect(await page.isVisible("#mc-palette"), false, "the full list at first");
        await page.click("#mc-more");
        await redrawn("energyPane", () => page.selectOption("#mc-palette", "CET_L1"), "a palette of the full list");
        s = await ui();
        expect(s.chip, null, "marked palette outside the short list");
        await redrawn("energyPane", () => page.click(`#mc-chips [data-palette="${auto.palette}"]`), "the default palette");
        expect(await image("energyPane"), auto.energy, "the picture, back to the default palette");

        await redrawn("energyPane", async () => { await page.fill("#mc-max", "3"); await page.press("#mc-max", "Enter"); }, "a typed maximum");
        expect(await real("vmax"), "3", "3D's maximum");
        s = await ui();
        expect(s.dirty, "", "nothing left for Aplicar");

        // Each layer's own fields; "auto" clears the range of the tab in view only.
        await page.click('#mc-tabs [data-layer="passes"]');
        s = await ui();
        expect(s.tabs, "energy passes*", "tabs");
        expect(s.palette || !s.passes, false, "the passes' own fields");
        expect(s.max, "", "the passes' maximum");
        await redrawn("passesPane", async () => { await page.fill("#mc-gamma", "0.5"); await page.press("#mc-gamma", "Enter"); }, "gamma");
        expect(await real("passes-gamma"), "0.5", "3C's gamma");
        await page.fill("#mc-gamma", "1"); await page.press("#mc-gamma", "Enter");
        await page.waitForTimeout(100);
        await waitIdle(page);
        expect(await image("passesPane"), auto.passes, "the passes, back to gamma 1");
        await page.selectOption("#mc-blend", "normal");
        await page.waitForTimeout(100);
        await waitIdle(page);
        expect(await real("passes-blend"), "normal", "3C's blend");
        await page.selectOption("#mc-blend", "plus-lighter");
        await page.waitForTimeout(100);
        await waitIdle(page);
        expect(await page.isDisabled("#mc-auto"), true, "auto with nothing to clear");
        await page.click('#mc-tabs [data-layer="energy"]');
        await redrawn("energyPane", () => page.click("#mc-auto"), "auto");
        expect(await image("energyPane"), auto.energy, "the picture, back to the automatic range");

        // The layers dialog has the same panel, on each layer that is drawn.
        await clickId(page, "layer-ctrl-btn");
        expect((await ui()).open, false, "the panel with the layers dialog open");
        const inDialog = () => page.evaluate(() => [...document.querySelectorAll("#layer-order-list [data-colors]:not([hidden])")].map((b) => b.dataset.colors).join(" "));
        expect(await inDialog(), "passes energy", "layers with colours to adjust");
        await setChecked(page, "reach-visible", true);
        await waitIdle(page);
        expect(await inDialog(), "passes reach energy", "layers with colours to adjust");
        await page.click('#layer-order-list [data-colors="reach"]');
        s = await ui();
        expect(s.tabs, "energy reach* passes", "tabs with the reach on");
        await redrawn("reachPane", async () => { await page.fill("#mc-max", "40"); await page.press("#mc-max", "Enter"); }, "the reach maximum");
        expect(await real("reach-max"), "40", "3D's reach maximum");
        await clickId(page, "lang-tag");
        const en = await page.evaluate(() => [document.querySelector('#mc-tabs [data-layer="reach"]').textContent, document.querySelector("#mc-chips button").title, document.getElementById("map-legend-cap").textContent]);
        await clickId(page, "lang-tag");
        if (en[0] !== "Reach" || !/Blue/.test(en[1]) || /pontos/.test(en[2])) throw new Error("not in English after the language switch: " + JSON.stringify(en));
        await page.click("#mc-auto");
        await setChecked(page, "reach-visible", false); // its tab goes with it
        await waitIdle(page);
        expect((await ui()).tabs, "energy* passes", "tabs without the reach");
        await page.keyboard.press("Escape");
        s = await ui();
        expect(!s.open && s.keyShown, true, "Escape brings the key back");
        expect(await page.evaluate(() => window.__smoke.created), created, "workers started by the colours");
        expect(await image("energyPane"), auto.energy, "the picture in the end");
        return { ok: true, en };
      });
      // The eye: only the map in sight, and back as it was — the colours panel
      // open and the picture included.
      await step("g.eye-only-the-map", async () => {
        const picture = async () => (await mapDigest(page, { compact: true })).images.map((i) => i.pane + i.srcSha).join();
        await clickId(page, "map-legend-edit");
        const created = await page.evaluate(() => window.__smoke.created), before = await eyeState(page), drawn = await picture();
        await clickId(page, "draw-barrier"); // an armed drawing does not survive it: the next tap would draw
        await page.click("#eye-btn");
        await page.waitForTimeout(400);
        await page.mouse.click(300, 420);
        await page.waitForTimeout(200);
        const on = await eyeState(page);
        const armed = await page.evaluate(async () => (await import("./app/draw.js")).drawMode);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(400);
        checkEye(before, on, await eyeState(page));
        if (armed) throw new Error("the drawing is still armed: " + armed);
        if (await page.evaluate(() => document.getElementById("map-colors").hidden)) throw new Error("Escape closed the colours too");
        if ((await picture()) !== drawn) throw new Error("the picture changed");
        if ((await page.evaluate(() => window.__smoke.created)) !== created) throw new Error("the eye started a worker");
        await page.click("#mc-close");
        return { hidden: before.others.length };
      });
      for (const [nDirs, wasm] of [["16", true], ["16", false], ["8", true], ["8", false]]) {
        await step(`g.density-ndirs${nDirs}-wasm-${wasm ? "on" : "off"}`, async () => {
          await setValue(page, "n-dirs", nDirs);
          await setChecked(page, "use-wasm", wasm);
          const run = await runCompute(page);
          const kpi = await uiText(page, ["kpi-out1", "kpi-out2", "kpi-meta", "kpi-warn"]);
          const bundle = await exportBundle(page, `g-${nDirs}-${wasm}`);
          return { ...run, ...(await resultDigest(page)), kpi, bundle: bundle.files };
        });
      }
      // i. KPI threshold edit re-evaluates the cache only (no compute).
      await step("i.kpi-threshold-edit", async () => {
        const c0 = await page.evaluate(() => window.__smoke.created);
        await setValue(page, "kpi-pop", 2000000);
        await setValue(page, "kpi-ek", 50);
        await setValue(page, "kpi-ej", 150);
        await waitIdle(page);
        const kpi = await uiText(page, ["kpi-out1", "kpi-out2", "kpi-meta", "kpi-warn"]);
        const c1 = await page.evaluate(() => window.__smoke.created);
        if (c1 !== c0) throw new Error(`KPI edit spawned ${c1 - c0} worker(s)`);
        await setValue(page, "kpi-pop", "");
        await setValue(page, "kpi-ek", 200);
        await setValue(page, "kpi-ej", 600);
        await waitIdle(page);
        return { kpi };
      });
      // j. style-only changes: overlay must change, no compute may start.
      await step("j.style-only", async () => {
        const before = await mapDigest(page);
        const c0 = await page.evaluate(() => ({ created: window.__smoke.created, writes: window.__smoke.metaWrites }));
        const cm0 = await page.evaluate(() => document.getElementById("colormap").value);
        await setValue(page, "colormap", "CET_L4");
        await setValue(page, "passes-gamma", "0.5");
        await setValue(page, "vmax", "40");
        await clickId(page, "refresh-style");
        await waitIdle(page);
        const after = await mapDigest(page);
        const c1 = await page.evaluate(() => ({ created: window.__smoke.created, writes: window.__smoke.metaWrites }));
        if (c1.created !== c0.created) throw new Error(`style change spawned ${c1.created - c0.created} worker(s)`);
        if (c1.writes !== c0.writes) throw new Error("style change rewrote result-meta (recompute?)");
        if (JSON.stringify(before.images) === JSON.stringify(after.images)) throw new Error("overlay did not change");
        const cm = await page.evaluate(() => document.getElementById("colormap").value);
        // restore
        await setValue(page, "colormap", cm0);
        await setValue(page, "passes-gamma", "1");
        await setValue(page, "vmax", "");
        await clickId(page, "refresh-style");
        await waitIdle(page);
        const restored = await mapDigest(page);
        return { colormap: cm, styled: after, restoredEqualsBefore: JSON.stringify(restored.images) === JSON.stringify(before.images) };
      });
      // i. max-density segment (3C.c) on the last density result.
      await step("i.maxseg", async () => {
        const w0 = await page.evaluate(() => window.__smoke.maxsegWrites);
        await setValue(page, "maxseg-len", "3");
        await setValue(page, "maxseg-nseg", "2");
        await clickId(page, "maxseg-run");
        await page.waitForFunction((w0) => {
          const el = document.getElementById("maxseg-meta");
          return window.__smoke.maxsegWrites > w0 && window.__smoke.live === 0 && /L = /.test(el.textContent);
        }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
        await waitIdle(page);
        return { ...(await uiText(page, ["maxseg-meta"])), map: await mapDigest(page) };
      });
      // Geographic diversity (v89): with a spacing, segment 1 is the same and
      // a later one moves. Ends on the i.maxseg search again, so the lines
      // and the view the next steps see are unchanged.
      await step("i.maxseg-spacing", async () => {
        const search = async (len, nseg, spacing) => {
          const w0 = await page.evaluate(() => window.__smoke.maxsegWrites);
          await setValue(page, "maxseg-len", len);
          await setValue(page, "maxseg-nseg", nseg);
          await setValue(page, "maxseg-spacing", spacing);
          await clickId(page, "maxseg-run");
          await page.waitForFunction((w0) => {
            const el = document.getElementById("maxseg-meta");
            return window.__smoke.maxsegWrites > w0 && window.__smoke.live === 0 && /L = /.test(el.textContent);
          }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
          await waitIdle(page);
          const lines = await page.evaluate(() => document.querySelector("#maxseg-meta .maxseg-lines").innerHTML.split(/<br\s*\/?>/));
          return { lines, vectors: JSON.stringify((await mapDigest(page, { compact: true })).vectors) };
        };
        const plain = await search("1", "4", "0");
        const spread = await search("1", "4", "4");
        if (plain.lines.length !== 4 || spread.lines.length !== 4) throw new Error(`expected 4 segments: ${plain.lines.length} / ${spread.lines.length}`);
        if (spread.lines[0] !== plain.lines[0]) throw new Error("the spacing changed segment 1: " + spread.lines[0] + " vs " + plain.lines[0]);
        if (spread.vectors === plain.vectors) throw new Error("the spacing moved no segment on this fixture");
        await search("3", "2", "0");
        return { plain: plain.lines, spread: spread.lines, vectorsSha: sha(spread.vectors) };
      });
      // Search cell + effort + the certified floor (v91). Every result line
      // carries "≥ N%"; a search cell twice the DEM's coarsens the grid (the
      // line says so and the strokes move); more effort still returns a
      // result. Ends on the i.maxseg search again, like the step above.
      await step("i.maxseg-cell-effort", async () => {
        const search = async (cell, effort) => {
          const w0 = await page.evaluate(() => window.__smoke.maxsegWrites);
          await setValue(page, "maxseg-cell", cell);
          await setValue(page, "maxseg-effort", effort);
          await clickId(page, "maxseg-run");
          await page.waitForFunction((w0) => {
            const el = document.getElementById("maxseg-meta");
            return window.__smoke.maxsegWrites > w0 && window.__smoke.live === 0 && /L = /.test(el.textContent);
          }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
          await waitIdle(page);
          const lines = await page.evaluate(() => document.querySelector("#maxseg-meta .maxseg-lines").innerHTML.split(/<br\s*\/?>/));
          return { lines, vectors: JSON.stringify((await mapDigest(page, { compact: true })).vectors) };
        };
        const cellOf = (line) => Number((/~(\d+) m/.exec(line) || [])[1]);
        const floorOf = (line) => Number((/≥ (\d+)%/.exec(line) || [])[1]);
        const base = await search("", "1");
        const cell0 = cellOf(base.lines[0]);
        if (!(cell0 > 0)) throw new Error("no cell size in the result line: " + base.lines[0]);
        for (const l of base.lines) {
          const fl = floorOf(l);
          if (!(fl >= 1 && fl <= 100)) throw new Error("no certified floor in the result line: " + l);
        }
        const coarse = await search(String(2 * cell0), "1");
        if (Math.abs(cellOf(coarse.lines[0]) - 2 * cell0) > 1) throw new Error(`asked for a ${2 * cell0} m cell: ` + coarse.lines[0]);
        if (coarse.vectors === base.vectors) throw new Error("the coarser search cell drew the same strokes");
        const hard = await search("", "4");
        if (cellOf(hard.lines[0]) !== cell0 || !(floorOf(hard.lines[0]) >= 1)) throw new Error("effort 4: " + hard.lines[0]);
        const again = await search("", "1");
        if (again.vectors !== base.vectors || again.lines.join("|") !== base.lines.join("|")) throw new Error("the default search did not come back after the controls were reset");
        return { base: base.lines, coarse: coarse.lines, hard: hard.lines, coarseSha: sha(coarse.vectors), hardSha: sha(hard.vectors) };
      });
      // Fixed point (v93): "choose a point", ONE map tap, and every stretch
      // starts (or ends) within a search cell of it — the result line says the
      // guarantee is "from the point", and the tap moves no A / B / reference
      // point. Taking the point away brings the free search back to the bit,
      // so the steps after this one see the same lines and the same view.
      await step("i.maxseg-anchor", async () => {
        const settled = async (act) => {
          const w0 = await page.evaluate(() => window.__smoke.maxsegWrites);
          await act();
          await page.waitForFunction((w0) => {
            const el = document.getElementById("maxseg-meta");
            return window.__smoke.maxsegWrites > w0 && window.__smoke.live === 0 && /L = /.test(el.textContent);
          }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
          await waitIdle(page);
          return await page.evaluate(() => {
            const m = window.__smokeMap, ends = [];
            let marker = null;
            m.eachLayer((l) => {
              // the dark casing under each stretch: one per stretch, same points as its stroke
              if (l instanceof L.Polyline && !(l instanceof L.Polygon) && l.options.pane === "routesPane" && l.options.weight === 7 && l.options.color === "#1a1a1a") {
                const ll = l.getLatLngs();
                ends.push([[ll[0].lat, ll[0].lng], [ll[ll.length - 1].lat, ll[ll.length - 1].lng]]);
              } else if (l instanceof L.Marker && /rotate\(45deg\)/.test(String(l.options.icon?.options?.html || ""))) {
                marker = [l.getLatLng().lat, l.getLatLng().lng];
              }
            });
            const d = document.getElementById("maxseg-anchor-display"), pick = document.getElementById("maxseg-anchor-pick");
            return { lines: document.querySelector("#maxseg-meta .maxseg-lines").innerHTML.split(/<br\s*\/?>/), ends, marker,
              display: d.textContent, set: d.classList.contains("set"), pressed: pick.getAttribute("aria-pressed"),
              picking: m.getContainer().classList.contains("picking-point"),
              clearShown: document.getElementById("maxseg-anchor-clear").style.display !== "none" };
          });
        };
        const vectorsNow = async () => JSON.stringify((await mapDigest(page, { compact: true })).vectors);
        const points = () => uiText(page, ["src-display", "dst-display", "ref-display"]);
        const free = await settled(() => clickId(page, "maxseg-run"));
        const freeVectors = await vectorsNow(), pts0 = await points();
        if (free.set || free.marker || free.clearShown) throw new Error("a fixed point before one was chosen: " + JSON.stringify(free));
        // Arm, and Escape puts it back.
        await clickId(page, "maxseg-anchor-pick");
        let st = await page.evaluate(() => [document.getElementById("maxseg-anchor-pick").getAttribute("aria-pressed"), window.__smokeMap.getContainer().classList.contains("picking-point")]);
        if (st[0] !== "true" || !st[1]) throw new Error("choosing did not arm: " + st);
        await page.keyboard.press("Escape");
        st = await page.evaluate(() => [document.getElementById("maxseg-anchor-pick").getAttribute("aria-pressed"), window.__smokeMap.getContainer().classList.contains("picking-point")]);
        if (st[0] !== "false" || st[1]) throw new Error("Escape did not cancel the choosing: " + st);
        // Arm again and tap the middle of the map (the view was fitted to the
        // stretches, so that is inside the terrain) — a little off-centre if a
        // marker or a control sits there.
        await clickId(page, "maxseg-anchor-pick");
        const tap = await page.evaluate(() => {
          const m = window.__smokeMap, rect = m.getContainer().getBoundingClientRect();
          for (const [fx, fy] of [[0.5, 0.5], [0.45, 0.42], [0.56, 0.6], [0.4, 0.55], [0.6, 0.4]]) {
            const x = rect.left + rect.width * fx, y = rect.top + rect.height * fy;
            const hit = document.elementFromPoint(x, y);
            if (!hit || !m.getContainer().contains(hit) || hit.closest(".leaflet-marker-icon, .leaflet-control")) continue;
            const ll = m.containerPointToLatLng([x - rect.left, y - rect.top]);
            return { x, y, lat: ll.lat, lng: ll.lng };
          }
          return null;
        });
        if (!tap) throw new Error("no free spot on the map to tap");
        const fixed = await settled(() => page.mouse.click(tap.x, tap.y));
        const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
        if (!fixed.set || !fixed.marker || !fixed.clearShown || fixed.pressed !== "false" || fixed.picking) throw new Error("the tap did not set the point: " + JSON.stringify(fixed));
        if (metres(fixed.marker, [tap.lat, tap.lng]) > 1) throw new Error("the marker is not where the tap was");
        if (JSON.stringify(await points()) !== JSON.stringify(pts0)) throw new Error("the tap moved a start / end / reference point");
        if (fixed.lines.length !== free.lines.length || fixed.ends.length !== free.ends.length) throw new Error(`stretches: ${fixed.ends.length} (${fixed.lines.length} lines) vs ${free.ends.length} free`);
        const cell = Number((/~(\d+) m/.exec(fixed.lines[0]) || [])[1]);
        const off = [];
        for (let i = 0; i < fixed.lines.length; i++) {
          if (!/a partir do ponto/.test(fixed.lines[i]) || !/≥ (\d+)%/.test(fixed.lines[i])) throw new Error("no from-the-point guarantee in the result line: " + fixed.lines[i]);
          const d = Math.min(metres(fixed.ends[i][0], fixed.marker), metres(fixed.ends[i][1], fixed.marker));
          // the line starts at the CENTRE of the search cell the point is in
          if (!(d <= cell * Math.SQRT1_2 + 2)) throw new Error(`stretch ${i + 1} starts ${d.toFixed(1)} m from the point (search cell ${cell} m)`);
          off.push(Math.round(d));
        }
        for (const l of free.lines) if (/a partir do ponto/.test(l)) throw new Error("the free search claims a fixed point: " + l);
        const fixedVectors = await vectorsNow();
        if (fixedVectors === freeVectors) throw new Error("the fixed point drew the free search's strokes");
        // Take the point away: the free search comes back by itself, to the bit.
        const back = await settled(() => clickId(page, "maxseg-anchor-clear"));
        if (back.set || back.marker || back.clearShown) throw new Error("the point is still there after removing it");
        if (back.lines.join("|") !== free.lines.join("|") || (await vectorsNow()) !== freeVectors) throw new Error("the free search did not come back after the point was removed");
        return { free: free.lines, fixed: fixed.lines, display: fixed.display, startsWithinM: off, fixedSha: sha(fixedVectors) };
      });
      // Fixed end (v97): with the start set, "and ending at" offers the same
      // point (every stretch a circuit through it) or another point (every
      // stretch joins the two; ONE map tap sets it, an inverted diamond holds
      // it). Escape while choosing the end puts the choice back; "anywhere"
      // brings the start-only search back to the bit; removing the start takes
      // the end with it, and the free search comes back as the steps after
      // this one expect.
      await step("i.maxseg-ends", async () => {
        const read = () => page.evaluate(() => {
          const m = window.__smokeMap, ends = [], markers = {};
          m.eachLayer((l) => {
            if (l instanceof L.Polyline && !(l instanceof L.Polygon) && l.options.pane === "routesPane" && l.options.weight === 7 && l.options.color === "#1a1a1a") {
              const ll = l.getLatLngs();
              ends.push([[ll[0].lat, ll[0].lng], [ll[ll.length - 1].lat, ll[ll.length - 1].lng]]);
            } else if (l instanceof L.Marker) {
              const k = /data-maxseg-point="(\w+)"/.exec(String(l.options.icon?.options?.html || ""));
              if (k) markers[k[1]] = [l.getLatLng().lat, l.getLatLng().lng];
            }
          });
          const row = document.getElementById("maxseg-end-row"), sel = document.getElementById("maxseg-end-mode");
          const ep = document.getElementById("maxseg-end-pick");
          return { lines: document.querySelector("#maxseg-meta .maxseg-lines").innerHTML.split(/<br\s*\/?>/), ends, markers,
            rowShown: row.style.display !== "none", mode: sel.value, label: document.getElementById("maxseg-anchor-label").textContent,
            endPickShown: ep.style.display !== "none", endPressed: ep.getAttribute("aria-pressed"),
            picking: m.getContainer().classList.contains("picking-point"),
            endDisplay: document.getElementById("maxseg-end-display").textContent };
        });
        const settled = async (act) => {
          const w0 = await page.evaluate(() => window.__smoke.maxsegWrites);
          await act();
          await page.waitForFunction((w0) => {
            const el = document.getElementById("maxseg-meta");
            return window.__smoke.maxsegWrites > w0 && window.__smoke.live === 0 && /L = /.test(el.textContent);
          }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
          await waitIdle(page);
          return read();
        };
        const vectorsNow = async () => JSON.stringify((await mapDigest(page, { compact: true })).vectors);
        const metres = (a, b) => Math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * Math.cos(a[0] * Math.PI / 180));
        // A free spot on the map at least `apart` px from `from` (container px).
        const spot = (fracs, from = null, apart = 0) => page.evaluate(([fracs, from, apart]) => {
          const m = window.__smokeMap, rect = m.getContainer().getBoundingClientRect();
          for (const [fx, fy] of fracs) {
            const x = rect.left + rect.width * fx, y = rect.top + rect.height * fy;
            if (from && Math.hypot(x - from.x, y - from.y) < apart) continue;
            const hit = document.elementFromPoint(x, y);
            if (!hit || !m.getContainer().contains(hit) || hit.closest(".leaflet-marker-icon, .leaflet-control")) continue;
            const ll = m.containerPointToLatLng([x - rect.left, y - rect.top]);
            return { x, y, lat: ll.lat, lng: ll.lng };
          }
          return null;
        }, [fracs, from, apart]);
        const pre = await read();
        if (pre.rowShown) throw new Error("the end row shows with no start set");
        // The start.
        await clickId(page, "maxseg-anchor-pick");
        const tapS = await spot([[0.45, 0.5], [0.5, 0.45], [0.4, 0.55], [0.55, 0.42]]);
        if (!tapS) throw new Error("no free spot on the map for the start");
        const started = await settled(() => page.mouse.click(tapS.x, tapS.y));
        if (!started.rowShown || started.mode !== "free" || started.endPickShown) throw new Error("the end row after setting the start: " + JSON.stringify(started));
        if (!/ou terminando/.test(started.label)) throw new Error("with no end the start reads " + started.label);
        const startVectors = await vectorsNow();
        const S = started.markers.start;
        const cell = Number((/~(\d+) m/.exec(started.lines[0]) || [])[1]);
        const near = (a, b) => metres(a, b) <= cell * Math.SQRT1_2 + 2;
        // A circuit.
        const loop = await settled(() => setValue(page, "maxseg-end-mode", "loop"));
        if (loop.label !== "Começando em") throw new Error("with a circuit the start reads " + loop.label);
        if (loop.markers.end) throw new Error("a circuit drew an end marker");
        for (let i = 0; i < loop.lines.length; i++) {
          if (!/circuito pelo ponto/.test(loop.lines[i]) || !/≥ \d+% do máximo possível num circuito/.test(loop.lines[i])) throw new Error("the circuit's result line: " + loop.lines[i]);
          if (!near(loop.ends[i][0], S) || !near(loop.ends[i][1], S)) throw new Error(`circuit ${i + 1} does not start and end at the point`);
        }
        const loopVectors = await vectorsNow();
        // Another point: choosing it waits for a tap; Escape puts "circuit" back.
        await setValue(page, "maxseg-end-mode", "point");
        let st = await read();
        if (st.mode !== "point" || !st.picking || st.endPressed !== "true" || !st.endPickShown) throw new Error("choosing another point did not wait for a tap: " + JSON.stringify(st));
        await page.keyboard.press("Escape");
        st = await read();
        if (st.mode !== "loop" || st.picking || st.markers.end) throw new Error("Escape did not put the circuit back: " + JSON.stringify(st));
        if ((await vectorsNow()) !== loopVectors) throw new Error("cancelling the end changed the circuit on screen");
        // Again, and tap a second point well away from the start.
        await setValue(page, "maxseg-end-mode", "point");
        const tapE = await spot([[0.7, 0.5], [0.3, 0.5], [0.5, 0.75], [0.5, 0.25], [0.68, 0.7], [0.3, 0.3]], tapS, 120);
        if (!tapE) throw new Error("no free spot on the map for the end");
        const between = await settled(() => page.mouse.click(tapE.x, tapE.y));
        const E = between.markers.end;
        if (!E || metres(E, [tapE.lat, tapE.lng]) > 1 || between.picking || between.mode !== "point") throw new Error("the tap did not set the end: " + JSON.stringify(between));
        if (metres(between.markers.start, S) > 1) throw new Error("the end tap moved the start");
        for (let i = 0; i < between.lines.length; i++) {
          if (!/liga os dois pontos/.test(between.lines[i]) || !/≥ \d+% do máximo possível entre os dois pontos/.test(between.lines[i])) throw new Error("the result line between two points: " + between.lines[i]);
          const [a, b] = between.ends[i];
          if (!((near(a, S) && near(b, E)) || (near(a, E) && near(b, S)))) throw new Error(`stretch ${i + 1} does not join the two points`);
        }
        const betweenVectors = await vectorsNow();
        if (betweenVectors === loopVectors || betweenVectors === startVectors) throw new Error("the line between the points drew the same strokes as another search");
        // "Anywhere": the start-only search, to the bit; the end point is kept but hidden.
        const anywhere = await settled(() => setValue(page, "maxseg-end-mode", "free"));
        if (anywhere.markers.end || anywhere.lines.join("|") !== started.lines.join("|") || (await vectorsNow()) !== startVectors) throw new Error("\"anywhere\" did not bring the start-only search back");
        const kept = await settled(() => setValue(page, "maxseg-end-mode", "point"));
        if (!kept.markers.end || metres(kept.markers.end, E) > 1 || (await vectorsNow()) !== betweenVectors) throw new Error("the end point did not come back as it was");
        // Removing the start takes the end with it; the free search comes back.
        const gone = await settled(() => clickId(page, "maxseg-anchor-clear"));
        if (gone.rowShown || gone.markers.start || gone.markers.end || gone.mode !== "free") throw new Error("the end outlived the start: " + JSON.stringify(gone));
        if (gone.lines.join("|") !== pre.lines.join("|")) throw new Error("the free search did not come back after the start was removed");
        return { loop: loop.lines, between: between.lines, endDisplay: between.endDisplay, loopSha: sha(loopVectors), betweenSha: sha(betweenVectors) };
      });
    }

    // k. help modal + changelog
    await step("k.help-changelog", async () => {
      await clickId(page, "help-btn");
      await page.waitForFunction(() => document.getElementById("help-modal").classList.contains("active"), null, { timeout: STEP_TIMEOUT });
      await page.evaluate(() => document.querySelector("#changelog > summary").click());
      // Entries may be static HTML or fetched lazily on first open (a
      // "loading…" placeholder <p> first): wait until the first <p> is a
      // version entry ("vNN — …"), which only real entries are.
      await page.waitForFunction(() => {
        const d = document.getElementById("changelog");
        const p0 = d && d.querySelector("p");
        return d.open && !!p0 && /^\s*v\d+/.test(p0.textContent);
      }, null, { timeout: STEP_TIMEOUT });
      const cl = await page.evaluate(() => {
        const ps = [...document.querySelectorAll("#changelog p")];
        const norm = (p) => p.textContent.replace(/\s+/g, " ").trim();
        return { entries: ps.length, versionEntries: ps.filter((p) => /^v\d+/.test(norm(p))).length,
          first80: norm(ps[0]).slice(0, 80), allSha: ps.map(norm).join("\n") };
      });
      cl.allSha = sha(cl.allSha);
      cl.helpTextSha = sha(await page.evaluate(() => {
        const c = document.getElementById("help-modal").cloneNode(true);
        c.querySelector("#changelog")?.remove();
        return c.textContent.replace(/\s+/g, " ").trim();
      }));
      await clickId(page, "help-close");
      return cl;
    });

    // l. bundle export (density, wasm off, nDirs 8 = last run) + re-import into a fresh context.
    let lastBundle = null;
    await step("l.bundle-export", async () => {
      lastBundle = await exportBundle(page, "l-final");
      const md = JSON.parse((await (await JSZip.loadAsync(lastBundle.buf)).file("metadata.jsonld").async("string")));
      const volatilePresent = Object.keys(md).filter((k) => VOLATILE_MD_KEYS.has(k)).sort();
      return { files: lastBundle.files, volatileKeysStripped: volatilePresent };
    });
    if (lastBundle) {
      await step("l.bundle-import-fresh-page", async () => {
        const ctx2 = await newContext(browser, port);
        try {
          const p2 = await ctx2.newPage();
          wirePage(p2, "import");
          await loadApp(p2, port);
          await loadDem(p2, F.dem);
          const w0 = await p2.evaluate(() => window.__smoke.metaWrites);
          await p2.setInputFiles("#bundle-file", lastBundle.file);
          await p2.waitForFunction((w0) => window.__smoke.metaWrites > w0 || !!document.getElementById("status").querySelector('span[style*="ff6b6b"]'),
            w0, { timeout: STEP_TIMEOUT, polling: 50 });
          const err = await p2.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
          if (err) throw new Error("import failed: " + err);
          await waitIdle(p2);
          const ui = await p2.evaluate(() => ({
            mode: document.getElementById("mode").value,
            nDirs: document.getElementById("n-dirs").value,
            wantDensity: document.getElementById("want-density").checked,
            useWasm: document.getElementById("use-wasm").checked,
            colormap: document.getElementById("colormap").value,
            refDisplay: document.getElementById("ref-display").textContent.trim(),
          }));
          const d = await resultDigest(p2, { ui, status: stripTimings(await p2.evaluate(() => document.getElementById("status").textContent)) });
          // re-export from the imported state: the raw rasters must round-trip.
          const re = await exportBundle(p2, "l-reexport");
          const same = {};
          for (const [n, f] of Object.entries(lastBundle.files)) same[n] = re.files[n] ? re.files[n].sha256 === f.sha256 : "missing";
          d.reexport = { files: re.files, sameAsExported: same };
          await p2.close();
          return d;
        } finally {
          await ctx2.close();
        }
      });
    }

    // Worker scripts the app spawned (unique, sorted) — a renamed/moved worker
    // file shows up here.
    report.workerScripts = [...new Set(await page.evaluate(() => window.__smoke.workerUrls).catch(() => ["<page gone>"]))].sort();
  }
}

// ---------------------------------------------------------------- helpers for groups m–s
async function freshPage(browser, port, label, opts = {}) {
  const ctx = await newContext(browser, port, opts);
  const page = await ctx.newPage();
  wirePage(page, label);
  return { ctx, page };
}

// Group prologue: fresh page with the app loaded (and the DEM, unless noDem).
// Recorded as a step so a load failure is reported in the right group.
async function openGroup(browser, port, F, label, opts = {}) {
  const g = await freshPage(browser, port, label, opts);
  const ok = await step(`${label}.open`, async () => {
    await loadApp(g.page, port);
    if (!opts.noDem) await loadDem(g.page, opts.dem || F.dem);
    return { demMeta: opts.noDem ? null : (await uiText(g.page, ["dem-meta"]))["dem-meta"] };
  });
  if (!ok) { await g.ctx.close(); throw new SkipRest(`${label}: app/DEM did not load — group skipped`); }
  return g;
}

// Graph-mode computes write no #result-meta; they finish on the
// "status.graph_done" line, "(grafo: N nós, M arestas)" / "(graph: …)".
// With only the passes on the map after a comparison, the key keeps the choice
// of scenario, with words in the place of the scale: each choice is another
// picture, and none a computation. With nothing drawn there is no key.
async function scenariosOfThePassesAlone(page) {
  const c0 = await page.evaluate(() => window.__smoke.created);
  await setChecked(page, "energy-visible", false);
  await waitIdle(page);
  const caps = {}, pictures = new Set();
  for (const src of ["unconstrained", "difference", "constrained"]) {
    if (!(await page.isVisible(`#map-legend-src [data-src="${src}"]`))) throw new Error("no streets / terrain switch on the map with only the passes on");
    await page.click(`#map-legend-src [data-src="${src}"]`);
    await waitIdle(page);
    const s = await page.evaluate(() => {
      const pane = window.__smokeMap.getPane("passesPane"), sees = (q) => !!document.querySelector(q)?.offsetParent || getComputedStyle(document.querySelector(q)).display !== "none";
      return {
        select: document.getElementById("energy-source").value, cap: document.getElementById("map-legend-cap").textContent,
        colours: [...document.querySelectorAll("#map-legend-mix:not([hidden]) > *")].map((e) => e.textContent.trim()).join(", "),
        scale: sees("#map-legend .map-legend-bar") || sees("#map-legend .map-legend-ticks"), edit: sees("#map-legend-edit"),
        picture: [...pane.querySelectorAll("img")].map((i) => i.src).join() + [...pane.querySelectorAll("canvas")].map((c) => c.toDataURL()).join(),
      };
    });
    if (s.select !== src || s.scale || !s.edit) throw new Error("the key with the passes alone: " + JSON.stringify({ src, ...s, picture: 0 }));
    caps[src] = s.cap;
    if (s.colours !== (src === "difference" ? "ruas, terreno livre, os dois juntos" : "")) throw new Error(`the colours named in ${src}: ${s.colours}`);
    pictures.add(sha(s.picture));
  }
  if (pictures.size !== 3) throw new Error(`three scenarios, ${pictures.size} picture(s)`);
  if (!caps.difference || caps.difference === caps.constrained || caps.constrained !== caps.unconstrained || !caps.constrained) throw new Error("captions: " + JSON.stringify(caps));
  await setChecked(page, "passes-visible", false);
  await waitIdle(page);
  if (await page.isVisible("#map-legend")) throw new Error("a key with nothing on the map");
  await setChecked(page, "passes-visible", true);
  await setChecked(page, "energy-visible", true);
  await waitIdle(page);
  if ((await page.evaluate(() => window.__smoke.created)) !== c0) throw new Error("switching the scenario started a computation");
  return caps;
}

async function runGraphCompute(page) {
  await waitIdle(page);
  const w0 = await page.evaluate(() => {
    if (document.getElementById("run").disabled) throw new Error("Compute button is disabled: " + document.getElementById("run").title);
    return window.__smoke.statusWrites;
  });
  await clickId(page, "run");
  await page.waitForFunction((w0) => {
    const st = document.getElementById("status");
    if (st.querySelector('span[style*="ff6b6b"]')) return true;
    return window.__smoke.statusWrites > w0 && /\((grafo|graph): \d+/.test(st.textContent) &&
      window.__smoke.live === 0 && !document.getElementById("progress").classList.contains("active");
  }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
  const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
  if (err) throw new Error("graph compute failed: " + err);
  const status = await page.evaluate(() => document.getElementById("status").textContent);
  await waitIdle(page);
  return { status: stripTimings(status) };
}

// Map point (viewport px) of a DEM cell centre, or of an arbitrary lat/lng.
async function cellPoint(page, [r, c]) {
  const [lat, lng] = cellLL(r, c);
  return await page.evaluate(([lat, lng]) => {
    const m = window.__smokeMap;
    const p = m.latLngToContainerPoint([lat, lng]);
    const rect = m.getContainer().getBoundingClientRect();
    return { x: rect.left + p.x, y: rect.top + p.y };
  }, [lat, lng]);
}
// Raw real click (no hit check) — for Geoman vertex markers.
async function rawClickCell(page, rc) {
  const pt = await cellPoint(page, rc);
  await page.mouse.move(pt.x, pt.y, { steps: 4 });
  await page.mouse.click(pt.x, pt.y);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
}
// Finish a Geoman shape the way a user does: a real click ON a vertex marker
// (Line: any vertex; Polygon: the first). Aim at the marker's own DOM icon and
// verify nothing (hint marker, its tooltip) covers it, then wait until Geoman
// has left draw mode.
async function finishOnVertex(page, shape, idx) {
  const pt = await page.evaluate(([shape, idx]) => {
    const mk = window.__smokeMap.pm.Draw[shape]._markers;
    const el = mk[idx < 0 ? mk.length + idx : idx]._icon;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, [shape, idx]);
  await page.mouse.move(pt.x + 30, pt.y + 30, { steps: 3 });
  await page.mouse.move(pt.x, pt.y, { steps: 3 });
  const hit = await page.evaluate(([shape, idx, x, y]) => {
    const mk = window.__smokeMap.pm.Draw[shape]._markers;
    const el = mk[idx < 0 ? mk.length + idx : idx]._icon;
    const h = document.elementFromPoint(x, y);
    return h === el || el.contains(h) ? null : (h ? h.tagName + "." + h.className : "nothing");
  }, [shape, idx, pt.x, pt.y]);
  if (hit) throw new Error(`Geoman ${shape}: vertex marker covered by ${hit}`);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForFunction(() => !window.__smokeMap.pm.globalDrawModeEnabled(), null, { timeout: STEP_TIMEOUT });
}
// Place one Geoman vertex with a real click and wait until the working shape
// has n vertices (a lost click fails here, not as a wrong shape later).
//
// Geoman puts the new vertex at its HINT MARKER, not at the click. The marker
// follows mousemove through a THROTTLED handler (and snaps onto nearby
// geometry), so the last move of a quick gesture can be dropped and the marker
// left at an earlier pointer position — e.g. snapped to the edge of the wall
// the portal line crosses. The vertex then lands there, ~1 run in 10, and
// every digest after it differs. So: keep nudging the pointer (one frame
// apart, so a move falls outside the throttle window) until the hint marker
// is under it, click, and then check where the vertex actually went.
async function placeVertex(page, shape, rc, n) {
  const pt = await cellPoint(page, rc);
  const hintOffset = () => page.evaluate(([shape, x, y]) => {
    const map = window.__smokeMap, hint = map.pm.Draw[shape]?._hintMarker;
    if (!hint) return null;
    const p = map.latLngToContainerPoint(hint.getLatLng()), box = map.getContainer().getBoundingClientRect();
    return Math.hypot(p.x + box.left - x, p.y + box.top - y);
  }, [shape, pt.x, pt.y]);
  await page.mouse.move(pt.x, pt.y, { steps: 4 });
  let off = await hintOffset();
  const frames = (k) => page.evaluate((k) => new Promise((done) => { const tick = () => (--k <= 0 ? done() : requestAnimationFrame(tick)); requestAnimationFrame(tick); }), k);
  for (let tries = 0; off !== null && off > 1.5 && tries < 40; tries++) {
    await page.mouse.move(pt.x + 3, pt.y + 3);
    await frames(3);                       // let the throttle window pass…
    await page.mouse.move(pt.x, pt.y);     // …so THIS move is the one handled
    await frames(1);
    off = await hintOffset();
  }
  if (off === null || off > 1.5) throw new Error(`Geoman ${shape}: hint marker is ${off === null ? "missing" : off.toFixed(1) + " px from the pointer"} at cell ${rc} (snapped to a nearby shape?)`);
  await page.mouse.click(pt.x, pt.y);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(r)));
  await page.waitForFunction(([shape, n]) => {
    const l = window.__smokeMap.pm.Draw[shape]?._layer;
    const ll = l && l.getLatLngs();
    return !!ll && ll.length === n;
  }, [shape, n], { timeout: STEP_TIMEOUT }).catch(async () => {
    const got = await page.evaluate((shape) => window.__smokeMap.pm.Draw[shape]?._layer?.getLatLngs().length ?? null, shape);
    throw new Error(`Geoman ${shape}: expected ${n} vertices after clicking cell ${rc}, have ${got}`);
  });
  const placed = await page.evaluate(([shape, n, x, y]) => {
    const map = window.__smokeMap, ll = map.pm.Draw[shape]._layer.getLatLngs()[n - 1];
    const p = map.latLngToContainerPoint(ll), box = map.getContainer().getBoundingClientRect();
    return Math.hypot(p.x + box.left - x, p.y + box.top - y);
  }, [shape, n, pt.x, pt.y]);
  if (placed > 1.5) throw new Error(`Geoman ${shape}: vertex ${n} landed ${placed.toFixed(1)} px from the click at cell ${rc}`);
}

// Capture one download triggered by clicking #id.
async function downloadFrom(page, id) {
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: STEP_TIMEOUT }), clickId(page, id)]);
  return { name: dl.suggestedFilename(), buf: fs.readFileSync(await dl.path()) };
}

// Every input/select in the side panel + the hidden layer-control store
// (id → value/checked), plus language. File inputs excluded.
async function panelState(page) {
  return await page.evaluate(() => {
    const o = { __lang: document.documentElement.lang };
    for (const el of document.querySelectorAll("#panel input[id], #panel select[id], #layer-inputs-store input[id], #layer-inputs-store select[id]")) {
      if (el.type === "file") continue;
      o[el.id] = (el.type === "checkbox" || el.type === "radio") ? el.checked : el.value;
    }
    return o;
  });
}
const stateSha = (o) => sha(JSON.stringify(Object.keys(o).sort().map((k) => [k, o[k]])));
function stateDiff(a, b) {
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => a[k] !== b[k]).sort();
}

async function readTifFromZip(zipBuf, name) {
  const f = (await JSZip.loadAsync(zipBuf)).file(name);
  if (!f) return null;
  return await readTif(await f.async("nodebuffer"));
}
async function readTif(buf) {
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const img = await (await fromArrayBuffer(ab)).getImage();
  return (await img.readRasters())[0];
}
// Count non-finite cells of a raster inside the inclusive cell box.
function nonFiniteIn(arr, r0, r1, c0, c1) {
  let n = 0, tot = 0;
  for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) { tot++; if (!Number.isFinite(arr[r * DEM.W + c])) n++; }
  return { nonFinite: n, cells: tot };
}
function countNonFinite(arr) { let n = 0; for (const v of arr) if (!Number.isFinite(v)) n++; return n; }

// Wait until #id's text matches `re` (and not `notRe`). Regexes, not
// functions: the app's CSP forbids eval, so predicates can't be shipped as text.
async function waitText(page, id, re, what, notRe = null) {
  await page.waitForFunction(([id, src, flags, nsrc]) => {
    const el = document.getElementById(id);
    if (!el) return false;
    const t = el.textContent;
    return new RegExp(src, flags).test(t) && !(nsrc && new RegExp(nsrc).test(t));
  }, [id, re.source, re.flags, notRe ? notRe.source : null], { timeout: STEP_TIMEOUT, polling: 50 }).catch(async (e) => {
    throw new Error(`waiting for #${id} (${what}) failed: "${(await uiText(page, [id]))[id]}" — ${String(e.message).split("\n")[0]}`);
  });
}

async function singleDigest(page, tag, { compact = false } = {}) {
  const bundle = await exportBundle(page, tag);
  const meta = await page.evaluate(() => {
    const html = document.getElementById("result-meta").innerHTML.replace(/<br\s*\/?>/gi, " | ");
    const d = document.createElement("div"); d.innerHTML = html; return d.textContent;
  });
  return { resultMeta: stripTimings(meta), map: await mapDigest(page, { compact }), bundle: bundle.files, _buf: bundle.buf };
}
const drop = (o, ...keys) => { const r = { ...o }; for (const k of keys) delete r[k]; return r; };

const NET_SRC = [60, 50];          // snaps onto the network
const NET_DST = [130, 190];
const NET_REFS = [[40, 45], [50, 195], [90, 95], [160, 50], [165, 195], [130, 140]];
// Trip budget (kJ) for m.net-density-pairflow: splits the 30 trips between
// these references into some that fit on the network, some that fit only
// over the terrain, and some that fit neither way.
const PAIR_BUDGET = "40";

// (Re)place source + destination. Toggling density mode drops src/dst, so the
// first click after it sets the SOURCE; verify both displays.
async function setSrcDst(page, src, dst) {
  for (const rc of [src, dst]) await clickCell(page, rc);
  const t = { src: await cellOf(page, "src-display"), dst: await cellOf(page, "dst-display") };
  if (!/^\d+,\d+$/.test(t.src || "") || !/^\d+,\d+$/.test(t.dst || "")) {
    throw new Error(`src/dst not set: ${t.src} / ${t.dst}`);
  }
}

async function loadNetwork(page, file) {
  const w0 = await page.evaluate(() => document.getElementById("vec-meta").textContent);
  await page.setInputFiles("#vector-file", file);
  await page.waitForFunction((w0) => {
    const m = document.getElementById("vec-meta");
    return (m.textContent !== w0 && /EPSG:/.test(m.textContent)) || !!document.getElementById("status").querySelector('span[style*="ff6b6b"]');
  }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
  const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
  if (err) throw new Error("network load failed: " + err);
  await waitIdle(page);
}

// ---------------------------------------------------------------- m. raster network (GeoPackage)
async function groupNet(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "m.net");
  try {
    await step("m.net-load-gpkg", async () => {
      await setChecked(page, "vec-render", true);
      await loadNetwork(page, F.gpkg);
      return { ...(await uiText(page, ["vec-meta", "status"])),
        bridgeFromNetworkEnabled: await page.evaluate(() => !document.getElementById("bridge-from-network").disabled),
        map: await mapDigest(page, { compact: true }) };
    });
    await step("m.net-from-nointerp", async () => {
      await setValue(page, "mode", "from");
      await setChecked(page, "net-interp", false);
      await clickCell(page, NET_SRC);
      const src = await cellOf(page, "src-display");
      if (!/^\d+,\d+$/.test(src || "")) throw new Error("src not set: " + src);
      const run = await runCompute(page);
      const d = await singleDigest(page, "m-from");
      const e = await readTifFromZip(d._buf, "energy.tif");
      return { src, ...run, ...drop(d, "_buf"), unreachableCells: countNonFinite(e) };
    });
    await step("m.net-from-interp", async () => {
      await setChecked(page, "net-interp", true);
      const run = await runCompute(page);
      const d = await singleDigest(page, "m-from-interp");
      const e = await readTifFromZip(d._buf, "energy.tif");
      const n = countNonFinite(e);
      // IDW fills off-network cells within the max distance: far fewer gaps.
      return { ...run, ...drop(d, "_buf"), unreachableCells: n };
    });
    await step("m.net-density", async () => {
      await setChecked(page, "want-density", true);
      await setValue(page, "max-workers", 1);
      await setValue(page, "n-refs", NET_REFS.length);
      for (const rc of NET_REFS) await clickCell(page, rc);
      const refs = (await uiText(page, ["ref-display"]))["ref-display"];
      const run = await runCompute(page);
      const kpi = await uiText(page, ["kpi-out1", "kpi-out2", "kpi-meta", "kpi-warn"]);
      return { refs, ...run, kpi, ...drop(await singleDigest(page, "m-density"), "_buf") };
    });
    // The passes of a compare run in the difference view: on automatic, as much
    // orange (streets) as blue (terrain). A maximum typed for the streets takes
    // the terrain's along; the same ends typed for both are one scale.
    await step("m.net-difference-commensurate", async () => {
      await setChecked(page, "vec-compare", true);
      const run = await runCompute(page);
      const c0 = await page.evaluate(() => window.__smoke.created);
      const ENDS = ["passes-vmin", "passes-vmax", "passes-vmin-b", "passes-vmax-b"];
      const ends = () => page.evaluate((ids) => ids.map((id) => { const e = document.getElementById(id); return Number(e.value || e.placeholder); }), ENDS);
      const type = async (values) => {
        for (const [k, id] of ENDS.entries()) await setValue(page, id, values[k] ?? "");
        await clickId(page, "refresh-style");
        await waitIdle(page);
        return { ...(await orangeAndBlue(page)), ends: await ends() };
      };
      await setValue(page, "energy-source", "difference");
      await waitIdle(page);
      const auto = await type([]);
      const [min, max, , maxB] = auto.ends;
      if (!auto.ends.every(Number.isFinite)) throw new Error("the ends are not shown: " + auto.ends);
      if (!near1(auto.ratio)) throw new Error("orange and blue differ: " + JSON.stringify(auto));
      const dimmer = await type([, 3 * max]);
      if (Math.abs(dimmer.ends[3] / (3 * maxB) - 1) > 0.05) throw new Error("the terrain did not follow the streets: " + JSON.stringify({ auto, dimmer }));
      const oneScale = await type([min, max, min, max]);
      if (near1(oneScale.ratio)) throw new Error("the same ends typed for both were not used: " + JSON.stringify(oneScale));
      const back = await type([]);
      if (JSON.stringify(back) !== JSON.stringify(auto)) throw new Error("the automatic ranges did not come back: " + JSON.stringify({ auto, back }));
      if ((await page.evaluate(() => window.__smoke.created)) !== c0) throw new Error("a colour range started a computation");
      await setValue(page, "energy-source", "constrained");
      return { ...run, auto, dimmer, oneScale };
    });
    await step("m.net-scenarios-of-the-passes-alone", async () => {
      const caps = await scenariosOfThePassesAlone(page);
      await setChecked(page, "vec-compare", false);
      return caps;
    });
    // The same view through the colours panel on the map: one set of fields per
    // colour, and an end typed as 1e-7 stays written that way.
    await step("m.net-difference-colours-apart", async () => {
      await setChecked(page, "vec-compare", true);
      const run = await runCompute(page);
      const c0 = await page.evaluate(() => window.__smoke.created);
      await page.click("#map-legend-edit");
      await page.click('#mc-tabs [data-layer="passes"]');
      if (await page.isVisible("#mc-side")) throw new Error("two colours to adjust with one on the map");
      await setValue(page, "energy-source", "difference");
      await waitIdle(page);
      if (!(await page.isVisible("#mc-side"))) throw new Error("no choice between streets and terrain in the difference view");
      const REAL = ["passes-vmin", "passes-vmax", "passes-gamma", "passes-vmin-b", "passes-vmax-b", "passes-gamma-b"];
      const real = () => page.evaluate((ids) => ids.map((id) => document.getElementById(id).value).join("|"), REAL);
      const image = () => page.evaluate(() => window.__smokeMap.getPane("passesPane").querySelector("img").src);
      const type = async (id, text, key = "Enter") => {
        const was = await image();
        await page.click("#" + id, { clickCount: 3 });
        await page.keyboard.type(text);
        await page.keyboard.press(key);
        await page.waitForTimeout(100);
        await waitIdle(page);
        return { real: await real(), shown: await page.inputValue("#" + id), redrawn: (await image()) !== was };
      };
      const expect = (got, want, what) => { if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error(`${what}: ${JSON.stringify(got)}, not ${JSON.stringify(want)}`); };
      const auto = await image();
      expect(await real(), "||1|||", "at first");
      const hint = await page.getAttribute("#mc-max", "placeholder");
      await page.click('#mc-side [data-side="unconstrained"]');
      if ((await page.getAttribute("#mc-max", "placeholder")) === hint) throw new Error("the terrain's fields show the streets' range");
      expect(await type("mc-min", "1e-7"), { real: "||1|1e-7||", shown: "1e-7", redrawn: true }, "the terrain's minimum");
      expect(await type("mc-gamma", "0.5"), { real: "||1|1e-7||0.5", shown: "0.5", redrawn: true }, "the terrain's gamma");
      // The other colour: nothing of the terrain's in its fields. A decimal
      // comma is a number; what is not a number is automatic.
      await page.click('#mc-side [data-side="constrained"]');
      expect([await page.inputValue("#mc-min"), await page.inputValue("#mc-gamma")], ["", "1"], "the streets' fields");
      expect(await type("mc-min", "2,5e-7"), { real: "2.5e-7||1|1e-7||0.5", shown: "2.5e-7", redrawn: true }, "the streets' minimum");
      expect((await type("mc-min", "abc")).real, "||1|1e-7||0.5", "text that is not a number");
      // Left without Enter, by a tap on the other colour: it goes where it was typed.
      await page.click("#mc-max", { clickCount: 3 });
      await page.keyboard.type("1e-2");
      await page.click('#mc-side [data-side="unconstrained"]');
      await page.waitForTimeout(100);
      await waitIdle(page);
      expect([await real(), await page.inputValue("#mc-min")], ["|1e-2|1|1e-7||0.5", "1e-7"], "a value left half-way");
      // "auto" clears the colour in view only.
      await page.click("#mc-auto");
      expect(await real(), "|1e-2|1|||0.5", "auto, on the terrain");
      await setValue(page, "passes-gamma-b", "");
      await page.click('#mc-side [data-side="constrained"]');
      await page.click("#mc-auto");
      await page.waitForTimeout(100);
      await waitIdle(page);
      expect([await real(), (await image()) === auto], ["||1|||", true], "back to automatic");
      // The sum of the data is one field in one palette: one set of ends.
      await page.selectOption("#mc-blend", "sum-data");
      await page.waitForTimeout(100);
      await waitIdle(page);
      if (await page.isVisible("#mc-side")) throw new Error("two colours to adjust in the sum of the data");
      await page.selectOption("#mc-blend", "plus-lighter");
      await page.waitForTimeout(100);
      await waitIdle(page);
      await page.click("#mc-close");
      if ((await page.evaluate(() => window.__smoke.created)) !== c0) throw new Error("the colours started a computation");
      await setValue(page, "energy-source", "constrained");
      await setChecked(page, "vec-compare", false);
      return { ...run, sidesApart: true };
    });
    // Pair flow (v86) on a density COMPARE run: the trips between references
    // that fit a budget, summed along their routes (importance), the same
    // count over free terrain (v90), and the trips only the terrain allows
    // (latent demand). Both scenarios then
    // carry the accessibility matrix, so 3B also reads the terrain. The
    // channel picker is a view over cached arrays; the segment search runs on
    // the channel shown. Restores the plain density state afterwards.
    await step("m.net-density-pairflow", async () => {
      await setChecked(page, "vec-compare", true);
      await setChecked(page, "want-pairflow", true);
      await setValue(page, "pair-budget", PAIR_BUDGET);
      await setValue(page, "pair-slack", "1.1");
      // The WebAssembly pool serves the pair flow (v87): every slice of both
      // scenarios, with no hand-over to the JS engine.
      await setChecked(page, "use-wasm", true);
      const sliceLog = () => page.evaluate(() => ({ slices: window.__smoke.slices.length, fallbacks: window.__smoke.fallbacks.length }));
      const servedBy = async (from) => page.evaluate((from) => ({
        slices: window.__smoke.slices.slice(from.slices), fallbacks: window.__smoke.fallbacks.slice(from.fallbacks),
      }), from);
      const log0 = await sliceLog();
      const run = await runCompute(page);
      const wasmRun = await servedBy(log0);
      if (wasmRun.slices.length < 2 || wasmRun.slices.some((e) => e !== "wasm32") || wasmRun.fallbacks.length) {
        throw new Error("the pair-flow run was not served by the wasm engine: " + JSON.stringify(wasmRun));
      }
      const ui = await uiText(page, ["pairflow-meta", "kpi-terrain", "kpi-out2", "kpi-meta"]);
      const picker = await page.evaluate(() => ({
        shown: document.getElementById("passes-source-row").style.display !== "none",
        latent: !document.querySelector('#passes-source option[value="latent"]').disabled,
        terrain: !document.querySelector('#passes-source option[value="terrain"]').disabled,
        terrainShown: document.getElementById("kpi-terrain").style.display !== "none",
      }));
      if (!picker.shown || !picker.latent || !picker.terrain || !picker.terrainShown) throw new Error("pair-flow UI not shown: " + JSON.stringify(picker));
      // The highlighted numbers, whatever the language: trips within the
      // budget on the network, the same over free terrain, then the latent
      // ones; in 3B the last two are the network's share of the terrain's
      // reach and the recoverable trips.
      const spans = (id) => page.evaluate((id) => [...document.querySelectorAll(`#${id} span.v`)].map((e) => e.textContent), id);
      // ...written in the page's language: "1.234,5" in Portuguese, "1,234.5" in English.
      const ptNums = /^pt/i.test(await page.evaluate(() => document.documentElement.lang));
      const num = (x) => {
        const d = String(x).replace(/[^\d.,]/g, "");
        return parseFloat(ptNums ? d.replace(/\./g, "").replace(",", ".") : d.replace(/,/g, ""));
      };
      const flow = (await spans("pairflow-meta")).map(num);
      const pairs = NET_REFS.length * (NET_REFS.length - 1);
      if (flow.length !== 3) throw new Error("expected three counts (network, terrain, latent): " + ui["pairflow-meta"]);
      const [onNet, onTerrain, latent] = flow;
      if (!(onNet > 0 && onNet < pairs)) throw new Error(`the budget should split the ${pairs} trips: ` + ui["pairflow-meta"]);
      // The terrain serves every trip the network serves, plus the latent
      // ones (which, with slack > 1, are only some of the rest).
      if (!(latent > 0 && onNet + latent <= onTerrain && onTerrain <= pairs)) {
        throw new Error("network / terrain / latent counts do not nest: " + ui["pairflow-meta"]);
      }
      // The network can only cost reach: it delivers ≤ 100 % of the terrain's,
      // and with slack > 1 the latent trips are among the recoverable ones.
      const terr = (await spans("kpi-terrain")).map(num);
      const eff = terr[terr.length - 2], recoverable = terr[terr.length - 1];
      if (!(eff > 0 && eff <= 100)) throw new Error("network efficiency out of range: " + ui["kpi-terrain"]);
      // Channel picker: four different overlays, no worker.
      const views = {};
      const c0 = await page.evaluate(() => window.__smoke.created);
      for (const v of ["pairs", "terrain", "latent", "all"]) {
        await setValue(page, "passes-source", v);
        await waitIdle(page);
        views[v] = (await mapDigest(page, { compact: true })).images;
      }
      // A trips channel alone on the map is one field, whatever the scenario:
      // the key names it and offers no choice that would change nothing.
      await setChecked(page, "energy-visible", false);
      await setValue(page, "passes-source", "latent");
      await waitIdle(page);
      const alone = [await page.isVisible("#map-legend-src"), (await uiText(page, ["map-legend-cap"]))["map-legend-cap"]];
      if (alone[0] || !/demanda latente/.test(alone[1])) throw new Error("the key of a trips channel: " + JSON.stringify(alone));
      await setChecked(page, "energy-visible", true);
      await setValue(page, "passes-source", "all");
      await waitIdle(page);
      const c1 = await page.evaluate(() => window.__smoke.created);
      if (c1 !== c0) throw new Error(`channel picker spawned ${c1 - c0} worker(s)`);
      const j = (v) => JSON.stringify(views[v]);
      if (new Set(["pairs", "terrain", "latent", "all"].map(j)).size !== 4) throw new Error("channels render the same overlay");
      // The same run on the JS engine counts the same trips along the same
      // routes: identical numbers and identical overlays for every channel.
      await setChecked(page, "use-wasm", false);
      const log1 = await sliceLog();
      await runCompute(page);
      const jsRun = await servedBy(log1);
      if (jsRun.slices.length !== wasmRun.slices.length || jsRun.slices.some((e) => e !== "js")) {
        throw new Error("with the wasm engine off the slices must run on JS: " + JSON.stringify(jsRun));
      }
      const flowJs = (await spans("pairflow-meta")).map(num);
      if (JSON.stringify(flowJs) !== JSON.stringify(flow)) throw new Error(`wasm and JS count different trips: ${flow} vs ${flowJs}`);
      for (const v of ["pairs", "terrain", "latent"]) {
        await setValue(page, "passes-source", v);
        await waitIdle(page);
        const img = JSON.stringify((await mapDigest(page, { compact: true })).images);
        if (img !== j(v)) throw new Error(`channel "${v}" renders differently on the JS engine than on wasm`);
      }
      await setChecked(page, "use-wasm", true);
      // Segment search on each pair channel (it fits the map to the segment:
      // the view is put back below, the next steps click by cell).
      const view0 = await page.evaluate(() => { const m = window.__smokeMap; const c = m.getCenter(); return { lat: c.lat, lng: c.lng, zoom: m.getZoom() }; });
      const segs = {};
      for (const v of ["pairs", "terrain", "latent"]) {
        await setValue(page, "passes-source", v);
        await waitIdle(page);
        const w0 = await page.evaluate(() => window.__smoke.maxsegWrites);
        await setValue(page, "maxseg-len", "2");
        await setValue(page, "maxseg-nseg", "1");
        await clickId(page, "maxseg-run");
        await page.waitForFunction((w0) => {
          const el = document.getElementById("maxseg-meta");
          return window.__smoke.maxsegWrites > w0 && window.__smoke.live === 0 && /L = /.test(el.textContent);
        }, w0, { timeout: STEP_TIMEOUT, polling: 50 });
        await waitIdle(page);
        segs[v] = { ...(await uiText(page, ["maxseg-meta"])), map: (await mapDigest(page, { compact: true })).vectors };
        // The pair-flow label reads as a share of trips ("… 12.34% …" — two
        // decimals; the certified floor at the end of the line is a whole %).
        if (!/\d[.,]\d\d%/.test(segs[v]["maxseg-meta"])) throw new Error("segment label is not the pair-flow one: " + segs[v]["maxseg-meta"]);
      }
      // The per-reference CSV gains the terrain columns.
      const csv = (await downloadFrom(page, "kpi-export-csv")).buf.toString("utf8");
      if (!/terrain_count_E1/.test(csv)) throw new Error("per-reference CSV lacks the terrain columns");
      // Back to the plain density state the next steps start from.
      await clickId(page, "maxseg-clear");
      await page.evaluate((v) => window.__smokeMap.setView([v.lat, v.lng], v.zoom, { animate: false }), view0);
      await setValue(page, "passes-source", "all");
      await setChecked(page, "want-pairflow", false);
      await setChecked(page, "vec-compare", false);
      await waitIdle(page);
      return { ...run, ui, flow, recoverable, views, segs, csvSha: sha(csv), slices: wasmRun.slices.length, enginesAgree: true };
    });
    // Reach on a density COMPARE run (v94): one count over the streets, one
    // over the free terrain, and "arrive only over the free terrain" — the
    // scenario picker switches the layer between them, without a compute.
    // With the energy interpolated off the streets, so is the reach (v106).
    await step("m.net-density-reach", async () => {
      const K = NET_REFS.length;
      await setChecked(page, "vec-compare", true);
      await setValue(page, "e-max", REACH_EMAX);
      const run = await runCompute(page);
      const b = await exportBundle(page, "m-reach");
      const net = await readTifFromZip(b.buf, "reach.tif"), ter = await readTifFromZip(b.buf, "reach_unconstrained.tif");
      if (!net || !ter || net.length !== ter.length) throw new Error("the compare bundle lacks reach.tif / reach_unconstrained.tif");
      const hist = { streets: reachHistogram(net, K, "reach.tif"), terrain: reachHistogram(ter, K, "reach_unconstrained.tif") };
      if (!hist.streets.slice(1, K).some((n) => n > 0)) throw new Error(`limit ${REACH_EMAX} kJ leaves no partly reached street cell: ${hist.streets}`);
      // Off the streets nothing arrives in the streets scenario; the terrain reaches further.
      let terrainOnly = 0, streetsOnly = 0;
      for (let i = 0; i < net.length; i++) { if (ter[i] > net[i]) terrainOnly++; else if (ter[i] < net[i]) streetsOnly++; }
      if (!terrainOnly) throw new Error("the free terrain reaches no cell better than the streets do");
      const fill = await readTifFromZip(b.buf, "reach_interpolated.tif"), diffFill = await readTifFromZip(b.buf, "reach_difference_interpolated.tif");
      const streets = await readTifFromZip(b.buf, "network.tif"), energy = await readTifFromZip(b.buf, "energy.tif");
      if (!fill || !diffFill) throw new Error("the energy was interpolated and the reach was not");
      let filled = 0;
      for (let i = 0; i < fill.length; i++) {
        if (streets[i]) {
          if (Math.abs(fill[i] - net[i]) > 1e-4 || Math.abs(diffFill[i] - Math.max(0, ter[i] - net[i])) > 1e-4) throw new Error(`the interpolation changed street cell ${i}`);
        } else if (fill[i] > 0) {
          filled++;
          if (!Number.isFinite(energy[i])) throw new Error(`cell ${i} has an interpolated reach and no energy`);
        }
      }
      if (!filled) throw new Error("no cell off the streets has an interpolated reach");
      const shown = { constrained: fill, unconstrained: ter, difference: diffFill };
      await setChecked(page, "reach-visible", true);
      const c0 = await page.evaluate(() => ({ created: window.__smoke.created, writes: window.__smoke.metaWrites }));
      const views = {}, keys = {};
      for (const v of ["unconstrained", "difference", "constrained"]) {
        await setValue(page, "energy-source", v);
        await waitIdle(page);
        views[v] = await reachImage(page);
        keys[v] = await mapKey(page);
        if (!views[v]) throw new Error(`no reach overlay for the "${v}" scenario`);
        const auto = reachKeyEnds(shown[v]);
        if (keys[v].lo !== auto.lo || keys[v].hi !== auto.hi) throw new Error(`"${v}": the key does not span what is shown: ` + JSON.stringify({ key: keys[v], auto }));
      }
      const c1 = await page.evaluate(() => ({ created: window.__smoke.created, writes: window.__smoke.metaWrites }));
      if (c1.created !== c0.created) throw new Error(`the scenario picker spawned ${c1.created - c0.created} worker(s) with the reach layer on`);
      if (new Set(Object.values(views).map((v) => v.srcSha)).size !== 3) throw new Error("the three scenarios draw the same reach overlay");
      if (keys.difference.cap === keys.constrained.cap) throw new Error("the difference view keeps the plain caption: " + keys.difference.cap);
      // The pointer says when the value is an estimate from the streets around.
      const W = 240;
      const probe = fill.findIndex((v, i) => v > 0 && !streets[i] && !streets[i - 1] && !streets[i + 1] && !streets[i - W] && !streets[i + W] && i > 60 * W && i % W > 60 && i % W < 180);
      if (probe < 0) throw new Error("no interpolated cell to point at");
      const pt = await cellPoint(page, [Math.floor(probe / W), probe % W]);
      await page.mouse.move(pt.x - 6, pt.y - 6);
      await page.mouse.move(pt.x, pt.y, { steps: 3 });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const read = (await uiText(page, ["map-legend-read"]))["map-legend-read"];
      if (!/^≈ \d+(,\d+)?% · /.test(read)) throw new Error("the readout off the streets does not say it is an estimate: " + read);
      // Without the interpolation: the count alone, clear off the streets.
      await setChecked(page, "net-interp", false);
      await runCompute(page);
      const plain = await exportBundle(page, "m-reach-nointerp");
      if (plain.files["reach_interpolated.tif"] || plain.files["reach_difference_interpolated.tif"]) throw new Error("reach interpolated with the option off");
      if (plain.files["reach.tif"].sha256 !== b.files["reach.tif"].sha256) throw new Error("the interpolation changed the count itself");
      const pix = await reachPixels(page);
      for (let i = 0; i < net.length; i++) if ((pix.px[4 * i + 3] > 0) !== (net[i] > 0)) throw new Error(`without interpolation, cell ${i} is not drawn as counted`);
      await setChecked(page, "net-interp", true);
      // The interpolated picture comes back from its bundle as it was.
      const w0 = await page.evaluate(() => window.__smoke.metaWrites);
      await page.setInputFiles("#bundle-file", b.file);
      await page.waitForFunction((w0) => window.__smoke.metaWrites > w0 || !!document.getElementById("status").querySelector('span[style*="ff6b6b"]'),
        w0, { timeout: STEP_TIMEOUT, polling: 50 });
      await waitIdle(page);
      await setChecked(page, "reach-visible", true);
      await waitIdle(page);
      const back = await reachImage(page);
      if (!back || back.srcSha !== views.constrained.srcSha) throw new Error("the interpolated reach did not come back from the bundle as exported");
      const again = await exportBundle(page, "m-reach-reexport");
      for (const f of ["reach.tif", "reach_interpolated.tif", "reach_difference_interpolated.tif"]) {
        if (again.files[f]?.sha256 !== b.files[f].sha256) throw new Error(f + " does not survive a bundle round trip");
      }
      // Back to the plain density state the next steps start from.
      await setChecked(page, "reach-visible", false);
      await setValue(page, "e-max", 0);
      await setChecked(page, "vec-compare", false);
      await waitIdle(page);
      return { ...run, hist, terrainOnly, streetsOnly, filled, read, views, keys, files: Object.keys(b.files).sort() };
    });
    await step("m.net-path", async () => {
      await setChecked(page, "want-density", false);
      await setSrcDst(page, NET_SRC, NET_DST);
      const dst = (await uiText(page, ["dst-display"]))["dst-display"];
      const run = await runCompute(page);
      return { dst, ...run, ...drop(await singleDigest(page, "m-path"), "_buf") };
    });
    await step("m.net-topn3", async () => {
      await setChecked(page, "want-topn", true);
      await setValue(page, "n-routes", 3);
      const run = await runCompute(page);
      const d = drop(await singleDigest(page, "m-topn"), "_buf");
      await setChecked(page, "want-topn", false);
      return { ...run, ...d };
    });
    await step("m.net-compare-difference", async () => {
      await setChecked(page, "vec-compare", true);
      const run = await runCompute(page);
      const d = drop(await singleDigest(page, "m-compare"), "_buf");
      if (!d.bundle["energy_difference.tif"] || !d.bundle["energy_unconstrained.tif"]) throw new Error("compare bundle lacks the unconstrained/difference rasters");
      // The displayed-scenario picker is a style switch: re-render, never recompute.
      const views = {};
      const c0 = await page.evaluate(() => window.__smoke.created);
      for (const v of ["unconstrained", "difference", "constrained"]) {
        await setValue(page, "energy-source", v);
        await waitIdle(page);
        views[v] = (await mapDigest(page, { compact: true })).images;
      }
      const c1 = await page.evaluate(() => window.__smoke.created);
      if (c1 !== c0) throw new Error(`scenario picker spawned ${c1 - c0} worker(s)`);
      if (JSON.stringify(views.unconstrained) === JSON.stringify(views.difference)) throw new Error("difference view identical to unconstrained");
      await setChecked(page, "vec-compare", false);
      return { ...run, ...d, views };
    });
    await step("m.net-bridges-from-network", async () => {
      const m0 = (await uiText(page, ["bridge-meta"]))["bridge-meta"];
      await clickId(page, "bridge-from-network");
      await waitText(page, "bridge-meta", /\d/, "bridge count");
      const meta = (await uiText(page, ["bridge-meta"]))["bridge-meta"];
      if (meta === m0) throw new Error("bridge meta unchanged");
      const run = await runCompute(page);
      return { bridgeMeta: meta, ...run, ...drop(await singleDigest(page, "m-bridges"), "_buf") };
    });
    await step("m.net-clear", async () => {
      await clickId(page, "vec-clear");
      await waitIdle(page);
      return { ...(await uiText(page, ["vec-meta", "bridge-meta"])), map: await mapDigest(page, { compact: true }) };
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- n. graph mode
async function groupGraph(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "n.graph");
  const g = async (tag) => {
    const run = await runGraphCompute(page);
    const d = await singleDigest(page, tag, { compact: true });
    if (!d.bundle["graph_edges.geojson"]) throw new Error("graph bundle has no graph_edges.geojson");
    return { ...run, ...drop(d, "_buf", "resultMeta") };
  };
  try {
    await step("n.graph-enable", async () => {
      await loadNetwork(page, F.gpkg);
      await setChecked(page, "vec-graph-mode", true);
      const ui = await page.evaluate(() => ({
        constrainChecked: document.getElementById("vec-constrain").checked,
        constrainLocked: document.getElementById("vec-constrain").disabled,
      }));
      if (!ui.constrainChecked || !ui.constrainLocked) throw new Error("graph mode did not lock 'constrain' on");
      return ui;
    });
    await step("n.graph-from", async () => {
      await setValue(page, "mode", "from");
      await clickCell(page, NET_SRC);
      return { src: (await uiText(page, ["src-display"]))["src-display"], ...(await g("n-from")) };
    });
    for (const mode of ["to", "round"]) {
      await step(`n.graph-${mode}`, async () => { await setValue(page, "mode", mode); return await g("n-" + mode); });
    }
    await step("n.graph-density", async () => {
      await setValue(page, "mode", "from");
      await setChecked(page, "want-density", true);
      await setValue(page, "n-refs", NET_REFS.length);
      for (const rc of NET_REFS) await clickCell(page, rc);
      return { refs: (await uiText(page, ["ref-display"]))["ref-display"], ...(await g("n-density")) };
    });
    // The same on a street-graph result, with the streets as an image (mean
    // filter on) and as lines (off), where the blue is an image of its own.
    await step("n.graph-difference-commensurate", async () => {
      await setChecked(page, "vec-compare", true);
      const run = await runGraphCompute(page);
      await setValue(page, "energy-source", "difference");
      await waitIdle(page);
      const image = await orangeAndBlue(page);
      if (!near1(image.ratio)) throw new Error("orange and blue differ: " + JSON.stringify(image));
      await setValue(page, "passes-mean-window", "");
      await clickId(page, "refresh-style");
      await waitIdle(page);
      const lines = await page.evaluate(() => {
        const pane = window.__smokeMap.getPane("passesPane"), c = pane.querySelector("canvas");
        const d = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
        let orange = 0;
        for (let i = 0; i < d.length; i += 4) if (d[i + 3] && d[i] > d[i + 2]) orange++;
        return { orange, terrainImage: !!pane.querySelector("img") };
      });
      const terrain = await orangeAndBlue(page);
      // Until v108 every cell a route touched was at least 30 % blue.
      if (!lines.orange || !lines.terrainImage || terrain.orange || !terrain.blue || terrain.blue > 3 * image.blue) {
        throw new Error("lines: " + JSON.stringify({ lines, terrain, image }));
      }
      await setValue(page, "passes-mean-window", "5");
      await setValue(page, "energy-source", "constrained");
      return { ...run, image, lines, terrain };
    });
    await step("n.graph-scenarios-of-the-passes-alone", async () => {
      const caps = await scenariosOfThePassesAlone(page);
      await setChecked(page, "vec-compare", false);
      await runGraphCompute(page);
      if (await page.isVisible("#map-legend-src")) throw new Error("a choice of scenario without a comparison");
      return caps;
    });
    // The colours panel serves the street-graph result too: it takes the
    // same palette, range and blend.
    await step("n.graph-colours-over-the-map", async () => {
      await clickId(page, "layer-ctrl-btn");
      const offered = await page.evaluate(() => [...document.querySelectorAll("#layer-order-list [data-colors]:not([hidden])")].map((b) => b.dataset.colors).join(" "));
      if (!/passes/.test(offered)) throw new Error("no colours to adjust on a street-graph result: " + offered);
      const before = JSON.stringify((await mapDigest(page)).images);
      await page.click('#layer-order-list [data-colors="passes"]');
      const pane = () => page.evaluate(() => {
        const pane = window.__smokeMap.getPane("passesPane"), img = pane.querySelector("img"); // an image while the mean filter is on, else vectors
        return getComputedStyle(img || pane).mixBlendMode;
      });
      const was = await pane();
      await page.selectOption("#mc-blend", "screen");
      await page.waitForTimeout(100);
      await waitIdle(page);
      const now = await pane();
      if (now !== "screen" || was === "screen") throw new Error(`the blend did not reach the passes of the street graph: ${was} -> ${now}`);
      await page.selectOption("#mc-blend", "plus-lighter");
      await page.waitForTimeout(100);
      await waitIdle(page);
      await page.keyboard.press("Escape");
      if (JSON.stringify((await mapDigest(page)).images) !== before) throw new Error("the picture did not come back");
      return { offered };
    });
    // Pair flow and the segment search are raster-engine features. In graph
    // mode the app must say so (v88) — a note under the pair-flow option, and
    // a segment-search message that names graph mode — never run a search on
    // a field the map is not showing, and never start a worker.
    await step("n.graph-pairflow-says-so", async () => {
      await setChecked(page, "want-pairflow", true);
      const shown = (id) => page.evaluate((id) => {
        const el = document.getElementById(id);
        return !!el && el.offsetParent !== null && el.textContent.trim().length > 1;
      }, id);
      if (!(await shown("pair-graph-note"))) throw new Error("no graph-mode note under the pair-flow option");
      const run = await runGraphCompute(page);
      const picker = await page.evaluate(() => document.getElementById("passes-source-row").style.display !== "none");
      if (picker) throw new Error("the channel picker is shown for a graph-mode result");
      const c0 = await page.evaluate(() => window.__smoke.created);
      await clickId(page, "maxseg-run");
      await page.waitForFunction(() => /1B/.test(document.getElementById("maxseg-meta").textContent), null, { timeout: STEP_TIMEOUT, polling: 50 });
      const c1 = await page.evaluate(() => window.__smoke.created);
      if (c1 !== c0) throw new Error(`the segment search started ${c1 - c0} worker(s) on a graph-mode result`);
      const ui = await uiText(page, ["maxseg-meta", "pair-graph-note"]);
      // Off again when graph mode goes off; back on with it.
      await setChecked(page, "vec-graph-mode", false);
      const hidden = !(await shown("pair-graph-note"));
      await setChecked(page, "vec-graph-mode", true);
      if (!hidden || !(await shown("pair-graph-note"))) throw new Error("the note does not follow the graph-mode checkbox");
      await setChecked(page, "want-pairflow", false);
      return { ...run, ...ui };
    });
    // The street-graph engine keeps no per-cell count: over a graph-mode
    // density the reach layer draws nothing and says why (v94).
    await step("n.graph-reach-says-so", async () => {
      await setChecked(page, "reach-visible", true);
      await waitIdle(page);
      const said = (await uiText(page, ["status"])).status;
      const img = await reachImage(page);
      await setChecked(page, "reach-visible", false);
      if (img) throw new Error("a reach overlay over a graph-mode result");
      if (!/não traz o alcance|carries no reach/.test(said)) throw new Error("no notice in the status line: " + said);
      return { said };
    });
    await step("n.graph-path", async () => {
      await setChecked(page, "want-density", false);
      await setSrcDst(page, NET_SRC, NET_DST);
      return { dst: (await uiText(page, ["dst-display"]))["dst-display"], ...(await g("n-path")) };
    });
    await step("n.graph-topn3", async () => {
      await setChecked(page, "want-topn", true);
      await setValue(page, "n-routes", 3);
      return await g("n-topn");
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- o. drawing tools (Leaflet-Geoman)
// A north-south wall (barrier) rows 20..180 x cols 100..110 between a western
// source and the east; a drawn portal bridge spans it at row 100. Vertices are
// kept > 20 px apart (~3.2 px per cell here): Geoman snaps a click within its
// 20 px snapDistance onto an existing vertex/layer, which silently eats it.
const DRAW_SRC = [100, 20];
const WALL = { r0: 20, r1: 180, c0: 100, c1: 110 };
const PORTAL = [[100, 86], [100, 124]];
const PROBE_EAST = [100, 126];       // a cell just east of the wall / portal end
async function groupDraw(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "o.draw");
  const fromRun = async (tag) => {
    const run = await runCompute(page);
    const d = await singleDigest(page, tag);
    const e = await readTifFromZip(d._buf, "energy.tif");
    return { run, d, e };
  };
  let base = null;
  try {
    await step("o.draw-baseline", async () => {
      await setValue(page, "mode", "from");
      await clickCell(page, DRAW_SRC);
      base = await fromRun("o-base");
      return { ...base.run, ...drop(base.d, "_buf"), probeEastKJ: base.e[PROBE_EAST[0] * DEM.W + PROBE_EAST[1]] };
    });
    let wallE = null;
    await step("o.draw-barrier", async () => {
      const m0 = (await uiText(page, ["draw-impassable-meta"]))["draw-impassable-meta"];
      await clickId(page, "draw-barrier");
      await page.waitForFunction(() => window.__smokeMap.pm && window.__smokeMap.pm.globalDrawModeEnabled(), null, { timeout: STEP_TIMEOUT });
      const corners = [[WALL.r0, WALL.c0], [WALL.r0, WALL.c1], [WALL.r1, WALL.c1], [WALL.r1, WALL.c0]];
      for (let i = 0; i < corners.length; i++) await placeVertex(page, "Polygon", corners[i], i + 1);
      await finishOnVertex(page, "Polygon", 0);        // click the first vertex = finish
      await waitText(page, "draw-impassable-meta", /\b1\b/, "1 barrier");
      const meta = (await uiText(page, ["draw-impassable-meta"]))["draw-impassable-meta"];
      if (meta === m0) throw new Error("barrier not registered");
      const r = await fromRun("o-barrier");
      wallE = r.e;
      // every cell strictly inside the drawn wall must be unreachable
      const inside = nonFiniteIn(r.e, WALL.r0 + 2, WALL.r1 - 2, WALL.c0 + 1, WALL.c1 - 1);
      if (inside.nonFinite !== inside.cells) throw new Error(`barrier: ${inside.cells - inside.nonFinite} interior cell(s) still reachable`);
      const east = r.e[PROBE_EAST[0] * DEM.W + PROBE_EAST[1]];
      if (!(east > base.e[PROBE_EAST[0] * DEM.W + PROBE_EAST[1]])) throw new Error("barrier did not make the east side costlier");
      return { meta, ...r.run, ...drop(r.d, "_buf"), interior: inside, unreachableCells: countNonFinite(r.e), probeEastKJ: east };
    });
    await step("o.draw-portal", async () => {
      await clickId(page, "draw-portal");
      await page.waitForFunction(() => window.__smokeMap.pm && window.__smokeMap.pm.globalDrawModeEnabled(), null, { timeout: STEP_TIMEOUT });
      await placeVertex(page, "Line", PORTAL[0], 1);
      await placeVertex(page, "Line", PORTAL[1], 2);
      await finishOnVertex(page, "Line", -1);          // click the last vertex = finish
      await waitText(page, "draw-portal-meta", /\b1\b/, "1 portal");
      const r = await fromRun("o-portal");
      const east = r.e[PROBE_EAST[0] * DEM.W + PROBE_EAST[1]];
      if (!(east < wallE[PROBE_EAST[0] * DEM.W + PROBE_EAST[1]])) throw new Error("portal not used: east side not cheaper than with the wall alone");
      return { meta: (await uiText(page, ["draw-portal-meta"]))["draw-portal-meta"], ...r.run, ...drop(r.d, "_buf"), probeEastKJ: east };
    });
    await step("o.draw-clear-restores", async () => {
      await clickId(page, "draw-impassable-clear");
      await clickId(page, "draw-portal-clear");
      await waitIdle(page);
      const r = await fromRun("o-cleared");
      const same = {};
      for (const n of ["energy.tif", "passes.tif"]) same[n] = r.d.bundle[n]?.sha256 === base.d.bundle[n]?.sha256;
      same.overlays = JSON.stringify(r.d.map.images) === JSON.stringify(base.d.map.images);
      for (const [k, v] of Object.entries(same)) if (!v) throw new Error(`after clearing, ${k} differs from the undrawn baseline`);
      return { meta: await uiText(page, ["draw-impassable-meta", "draw-portal-meta"]), sameAsBaseline: same };
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- p. config export / reset / import
async function groupConfig(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "p.config", { noDem: true });
  try {
    let before = null, cfg = null;
    await step("p.config-change-export", async () => {
      const defaults = await panelState(page);
      for (const [id, v] of [["mass", 82], ["crr", "0.006"], ["n-dirs", "32"], ["e-max", 120], ["n-routes", 4],
        ["passes-gamma", "0.7"], ["vec-width", 2], ["net-interp-max-dist", 30], ["colormap", "CET_L4"], ["mode", "round"]]) await setValue(page, id, v);
      await setChecked(page, "want-topn", true);
      await setChecked(page, "string-pull", true);
      await setChecked(page, "use-wasm", false);
      await clickId(page, "lang-tag");                  // -> EN
      before = await panelState(page);
      const changed = stateDiff(defaults, before);
      const dl = await downloadFrom(page, "config-export");
      cfg = dl;
      const json = JSON.parse(dl.buf.toString("utf8"));
      return { file: dl.name, sha256: sha(dl.buf), keys: Object.keys(json).sort(), lang: json.lang,
        changedControls: changed, panelSha: stateSha(before) };
    });
    await step("p.config-reset", async () => {
      page.once("dialog", (d) => d.accept());
      await Promise.all([page.waitForEvent("load", { timeout: STEP_TIMEOUT }), clickId(page, "config-reset")]);
      await page.waitForFunction(() => !!window.__smokeMap && document.getElementById("colormap")?.options.length > 0, null, { timeout: STEP_TIMEOUT });
      await waitIdle(page);
      const after = await panelState(page);
      const diff = stateDiff(before, after);
      if (!diff.length) throw new Error("reset changed nothing");
      return { panelSha: stateSha(after), differsFromChanged: diff };
    });
    await step("p.config-import", async () => {
      const f = path.join(WORK, "config.json");
      fs.writeFileSync(f, cfg.buf);
      const w0 = await page.evaluate(() => window.__smoke.statusWrites);
      await page.setInputFiles("#config-file", f);
      await page.waitForFunction((w0) => window.__smoke.statusWrites > w0, w0, { timeout: STEP_TIMEOUT });
      await waitIdle(page);
      const st = (await uiText(page, ["status"])).status;
      const after = await panelState(page);
      // Everything the step changed must come back. A control that changed
      // but is not in the config file is a hole in the export — fail on it,
      // unless it is on this allow-list of deliberately per-device settings
      // (kept out of configs and bundles on purpose; see app/boot.js).
      const PER_DEVICE = ["use-wasm"];
      const carried = Object.keys(JSON.parse(cfg.buf.toString("utf8")).params || {});
      const diff = stateDiff(before, after).filter((k) => carried.includes(k) || k === "__lang");
      if (diff.length) throw new Error("imported config differs from the exported state in: " + diff.join(", "));
      const notCarried = stateDiff(before, after).filter((k) => !carried.includes(k) && k !== "__lang");
      const holes = notCarried.filter((k) => !PER_DEVICE.includes(k));
      if (holes.length) throw new Error("changed controls the config export does not carry: " + holes.join(", "));
      return { status: st, carriedControls: carried.length, panelShaCarried: stateSha(Object.fromEntries(carried.map((k) => [k, after[k]]))), changedButNotInConfig: notCarried };
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- q. reference geometry (GPX)
async function groupRefgeom(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "q.refgeom");
  // Hover the middle of the track's 2nd segment; read the sticky tooltip.
  const hoverMetrics = async () => {
    await page.mouse.move(5, 450);                                  // leave the line (closes the tooltip)
    await page.waitForFunction(() => !document.querySelector(".leaflet-tooltip-pane .leaflet-tooltip"), null, { timeout: STEP_TIMEOUT });
    const [a, b] = [fx.GPX_CELLS[1], fx.GPX_CELLS[2]];
    const p = await cellPoint(page, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    await page.mouse.move(p.x - 3, p.y);
    await page.mouse.move(p.x, p.y);
    await page.waitForSelector(".leaflet-tooltip-pane .leaflet-tooltip", { timeout: STEP_TIMEOUT });
    return await page.evaluate(() => {
      const el = document.querySelector(".leaflet-tooltip-pane .leaflet-tooltip");
      const d = document.createElement("div"); d.innerHTML = el.innerHTML.replace(/<br\s*\/?>/gi, " | ");
      return d.textContent.replace(/\s+/g, " ").trim();
    });
  };
  const load = async (file) => {
    const w0 = await page.evaluate(() => window.__smoke.statusWrites);
    await page.setInputFiles("#refgeom-file", file);
    await page.waitForFunction((w0) => window.__smoke.statusWrites > w0 && /km/.test(document.getElementById("status").textContent) ||
      !!document.getElementById("status").querySelector('span[style*="ff6b6b"]'), w0, { timeout: STEP_TIMEOUT });
    const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
    if (err) throw new Error("GPX load failed: " + err);
    await waitIdle(page);
    return (await uiText(page, ["status"])).status;
  };
  try {
    let m1 = null;
    await step("q.gpx-with-ele", async () => {
      const st = await load(F.gpxEle);
      m1 = await hoverMetrics();
      if (!/kJ/.test(m1)) throw new Error("no energy in metrics: " + m1);
      return { status: st, metrics: m1, map: await mapDigest(page, { compact: true }) };
    });
    await step("q.gpx-mass-change", async () => {
      await setValue(page, "mass", 95);
      const m2 = await hoverMetrics();
      if (m2 === m1) throw new Error("energy did not follow the mass change");
      await setValue(page, "mass", 75);
      const m3 = await hoverMetrics();
      if (m3 !== m1) throw new Error("energy did not return with mass 75: " + m3);
      return { metricsMass95: m2 };
    });
    await step("q.gpx-dem-sampled", async () => {
      const st = await load(F.gpxNoEle);
      const m = await hoverMetrics();
      return { status: st, metrics: m, map: await mapDigest(page, { compact: true }) };
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- r. impassable mask + dataset export/import
const MASK_SRC = [60, 50];
async function groupMask(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "r.mask");
  const exported = {};
  let fullBundle = null;
  try {
    await step("r.mask-load", async () => {
      await page.setInputFiles("#impassable-file", F.mask);
      await waitText(page, "imp-meta", /river-mask\.tif/, "mask meta", /Reading/);
      await waitIdle(page);
      return { ...(await uiText(page, ["imp-meta"])) };
    });
    await step("r.mask-from", async () => {
      await setValue(page, "mode", "from");
      await clickCell(page, MASK_SRC);
      const run = await runCompute(page);
      const d = await singleDigest(page, "r-mask");
      const e = await readTifFromZip(d._buf, "energy.tif");
      const B = fx.MASK_BAND;
      const band = nonFiniteIn(e, B.r0, B.r1, 0, B.cGap - 1);
      if (band.nonFinite !== band.cells) throw new Error(`mask band: ${band.cells - band.nonFinite} cell(s) reachable`);
      const ford = nonFiniteIn(e, B.r0, B.r1, B.cGap + 1, DEM.W - 2);
      if (ford.nonFinite) throw new Error("the ford (gap in the mask) is unreachable");
      if (!d.bundle["impassable.tif"]) throw new Error("bundle lacks impassable.tif");
      return { ...run, ...drop(d, "_buf"), band, fordUnreachable: ford.nonFinite };
    });
    await step("r.full-inputs-from", async () => {
      await loadNetwork(page, F.gpkg);
      await clickId(page, "bridge-from-network");
      await waitText(page, "bridge-meta", /\d/, "bridges");
      const run = await runCompute(page);
      const d = await singleDigest(page, "r-full");
      fullBundle = d;
      return { ...(await uiText(page, ["vec-meta", "imp-meta", "bridge-meta"])), ...run, ...drop(d, "_buf") };
    });
    await step("r.dataset-exports", async () => {
      const out = {};
      for (const [id, key] of [["export-dem", "dem"], ["export-network", "network"], ["export-mask", "mask"], ["export-bridges", "bridges"]]) {
        const dl = await downloadFrom(page, id);
        const f = path.join(WORK, "export-" + dl.name);
        fs.writeFileSync(f, dl.buf);
        exported[key] = f;
        // .gpkg carries a wall-clock gpkg_contents.last_change: hash the rows.
        out[key] = /\.gpkg$/i.test(dl.name)
          ? { file: dl.name.replace(/\d{4}-\d\d-\d\dT[\d-]+Z?/g, "<ts>"), featuresSha256: sha(JSON.stringify(await fx.gpkgFeatureDump(dl.buf))) }
          : { file: dl.name.replace(/\d{4}-\d\d-\d\dT[\d-]+Z?/g, "<ts>"), sha256: sha(dl.buf) };
      }
      return out;
    });
  } finally {
    await ctx.close();
  }
  if (!fullBundle || Object.keys(exported).length !== 4) return;
  // Re-import the four exported datasets through group 0's import buttons into
  // a FRESH page; the same compute must reproduce the same rasters.
  const g2 = await freshPage(browser, port, "r.reimport");
  try {
    await step("r.dataset-reimport", async () => {
      const p = g2.page;
      await loadApp(p, port);
      await p.setInputFiles("#io-dem-file", exported.dem);
      await p.waitForFunction(() => !document.getElementById("dem-meta").hasAttribute("data-i18n"), null, { timeout: STEP_TIMEOUT });
      await waitIdle(p);
      const w0 = await p.evaluate(() => document.getElementById("vec-meta").textContent);
      await p.setInputFiles("#io-network-file", exported.network);
      await p.waitForFunction((w0) => document.getElementById("vec-meta").textContent !== w0 && /EPSG:/.test(document.getElementById("vec-meta").textContent), w0, { timeout: STEP_TIMEOUT });
      await waitIdle(p);
      await p.setInputFiles("#io-mask-file", exported.mask);
      await waitText(p, "imp-meta", /\d/, "mask meta", /Reading/);
      const b0 = (await uiText(p, ["bridge-meta"]))["bridge-meta"];
      await p.setInputFiles("#io-bridges-file", exported.bridges);
      await p.waitForFunction((b0) => document.getElementById("bridge-meta").textContent !== b0, b0, { timeout: STEP_TIMEOUT });
      await waitIdle(p);
      const metas = await uiText(p, ["dem-meta", "vec-meta", "imp-meta", "bridge-meta"]);
      await setValue(p, "mode", "from");
      await clickCell(p, MASK_SRC);
      const run = await runCompute(p);
      const d = await singleDigest(p, "r-reimport");
      const same = {};
      for (const n of ["energy.tif", "passes.tif", "network.tif", "impassable.tif"]) same[n] = d.bundle[n]?.sha256 === fullBundle.bundle[n]?.sha256;
      for (const [k, v] of Object.entries(same)) if (!v) throw new Error(`re-imported datasets: ${k} differs from the original run`);
      return { metas, ...run, sameAsOriginal: same };
    });
  } finally {
    await g2.ctx.close();
  }
}

// ---------------------------------------------------------------- s. Overpass street pull (canned response)
async function groupOsm(browser, port, F) {
  let answer = fx.overpassResponse(), asked = "";
  const { ctx, page } = await openGroup(browser, port, F, "s.osm", { overpass: (q) => { asked = q; return answer; } });
  try {
    await step("s.osm-pull", async () => {
      const w0 = await page.evaluate(() => document.getElementById("vec-meta").textContent);
      await clickId(page, "vec-osm");
      await page.waitForFunction((w0) => {
        const t = document.getElementById("vec-meta").textContent;
        return (t !== w0 && /\d/.test(t)) || !!document.getElementById("status").querySelector('span[style*="ff6b6b"]');
      }, w0, { timeout: STEP_TIMEOUT });
      const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
      if (err) throw new Error("OSM pull failed: " + err);
      await waitIdle(page);
      return { ...(await uiText(page, ["vec-meta"])),
        bridgeFromNetworkEnabled: await page.evaluate(() => !document.getElementById("bridge-from-network").disabled) };
    });
    // West ramp -> east ramp: the only network link is the layer-1 viaduct.
    await step("s.osm-graph-path", async () => {
      await setChecked(page, "vec-graph-mode", true);
      await setValue(page, "mode", "from");
      await clickCell(page, [140, 30]);
      await clickCell(page, [140, 210]);
      const run = await runGraphCompute(page);
      const d = await singleDigest(page, "s-graph", { compact: true });
      return { pts: await uiText(page, ["src-display", "dst-display"]), ...run, ...drop(d, "_buf", "resultMeta") };
    });
    await step("s.osm-raster-path", async () => {
      await setChecked(page, "vec-graph-mode", false);
      await setChecked(page, "net-interp", false);
      const run = await runCompute(page);
      return { ...run, ...drop(await singleDigest(page, "s-raster", { compact: true }), "_buf") };
    });

    // Main roads without cycling infrastructure stay out (#net-skip-main): the
    // two ramps and the viaduct of the canned answer are highway=primary.
    const streets = () => page.evaluate(async () => {
      const { state } = await import("./app/state.js");
      return {
        streets: state.networkLines?.length ?? 0, cells: state.networkMask?.reduce((n, v) => n + v, 0) ?? 0, bridges: state.networkBridgeCandidates?.length ?? 0,
        meta: document.getElementById("vec-meta").textContent, status: document.getElementById("status").textContent,
        error: document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null,
      };
    });
    const get = async (id) => {
      const w0 = await page.evaluate(() => window.__smoke.statusWrites);
      await clickId(page, id);
      await page.waitForFunction(([w0, id]) => window.__smoke.statusWrites > w0 && !document.getElementById(id).disabled &&
        !document.getElementById("progress").classList.contains("active"), [w0, id], { timeout: STEP_TIMEOUT, polling: 50 });
      return streets();
    };
    const want = (r, n, bridges, out) => {
      const said = /([\d.]+) trechos de vias principais sem cicloinfra ficaram de fora/.exec(r.meta)?.[1] ?? null;
      if (r.error || r.streets !== n || r.bridges !== bridges || said !== out) throw new Error(`wanted ${n} streets, ${bridges} bridges, ${out} left out: ${JSON.stringify(r)}`);
      return r;
    };
    await step("s.osm-main-roads-out", async () => {
      const all = await streets();
      await setChecked(page, "net-skip-main", true);
      const ticked = await streets();
      if (!/próxima busca/.test(ticked.status) || ticked.cells !== all.cells) throw new Error("ticking it said nothing, or changed the loaded streets: " + JSON.stringify(ticked));
      const out = want(await get("vec-osm"), 3, 0, "3");
      answer = fx.overpassResponse();
      Object.assign(answer.elements.find((w) => w.id === 1005).tags, { "cycleway:right": "lane" });
      const lane = want(await get("vec-osm"), 4, 0, "2");
      if (!(out.cells < lane.cells && lane.cells < all.cells)) throw new Error("the grid does not follow: " + JSON.stringify([out.cells, lane.cells, all.cells]));
      answer.elements = answer.elements.filter((w) => w.id === 1006);
      const none = await get("vec-osm");
      if (!/Aqui só há vias principais/.test(none.error || "") || none.cells !== lane.cells) throw new Error("nothing left must be said, and must not replace the streets: " + JSON.stringify(none));
      return { out: out.meta, lane: lane.meta, none: none.error };
    });
    // The cloud streets file: without the columns the pull is refused before a
    // street is read; with them it answers like Overpass.
    await step("s.fgb-main-roads-out", async () => {
      await page.evaluate((ways) => {
        window.__fgb = { columns: ["bridge", "tunnel", "layer"], read: 0 };
        window.flatgeobuf.deserialize = async function* (url, rect, onHeader) {
          Object.assign(window.__fgb, { url, rect });
          onHeader?.({ columns: window.__fgb.columns.map((name) => ({ name })) });
          for (const w of ways) {
            window.__fgb.read++;
            const properties = {};
            for (const c of window.__fgb.columns) { const v = w.tags[c.replace("_", ":")]; if (v != null) properties[c] = v; }
            yield { geometry: { type: "LineString", coordinates: w.geometry.map((g) => [g.lon, g.lat]) }, properties };
          }
        };
      }, fx.overpassResponse().elements.map((w) => (w.id === 1005 ? { ...w, tags: { ...w.tags, "cycleway:right": "lane" } } : w)));
      const before = await streets();
      const refused = await get("vec-fgb");
      if (!/Overpass/.test(refused.error || "") || refused.cells !== before.cells || (await page.evaluate(() => window.__fgb.read))) throw new Error("not refused in time: " + JSON.stringify(refused));
      await setChecked(page, "net-skip-main", false);
      const all = want(await get("vec-fgb"), 6, 1, null);
      await setChecked(page, "net-skip-main", true);
      await page.evaluate(() => { window.__fgb.columns.push("highway", "bicycle", "cycleway", "cycleway_left", "cycleway_right", "cycleway_both"); });
      const lane = want(await get("vec-fgb"), 4, 0, "2");
      if (!(lane.cells < all.cells)) throw new Error("the grid does not follow");
      return { refused: refused.error, lane: lane.meta };
    });
    // The cloud files are replaced under one address, and the browser keeps their
    // pieces for a day: each version is read under an address of its own.
    await step("s.fgb-file-replaced", async () => {
      const read = async () => { await get("vec-fgb"); return page.evaluate(() => window.__fgb.url); };
      const plain = await read(); // the harness blocks the host: no version to be had
      await page.evaluate(() => {
        const real = window.fetch;
        window.__fgb.asked = [];
        window.fetch = (url, opts) => {
          if (!String(url).startsWith("https://fabdem.pedalhidrografi.co/")) return real(url, opts);
          window.__fgb.asked.push({ url, range: opts?.headers?.Range, cache: opts?.cache });
          return Promise.resolve(new Response("x", window.__fgb.etag ? { status: 206, headers: { etag: window.__fgb.etag } } : { status: 200 }));
        };
        window.__fgb.etag = '"0a1b-17"';
      });
      const one = await read();
      await page.evaluate(() => { window.__fgb.etag = '"2c3d-18"'; });
      const two = await read();
      await page.evaluate(() => { window.__fgb.etag = ""; });
      const whole = await read(); // the range was ignored: no version either
      const asked = await page.evaluate(() => window.__fgb.asked);
      if (!plain.endsWith("/south-america-viario.fgb") || one !== `${plain}?v=0a1b17` || two !== `${plain}?v=2c3d18` || whole !== plain) throw new Error("addresses: " + JSON.stringify([plain, one, two, whole]));
      if (asked.length !== 3 || !asked.every((a) => a.url === plain && a.range === "bytes=0-0" && a.cache === "no-store")) throw new Error("the version must be asked for with one byte, never from the cache: " + JSON.stringify(asked));
      return { one, two };
    });
    // Both searches cover the whole terrain, wherever the map is. A terrain over
    // the reader's limit gets the part in view, and 1B says so.
    await step("s.streets-of-the-whole-terrain", async () => {
      await setChecked(page, "net-skip-main", false);
      answer = fx.overpassResponse();
      const box = [DEM.lon0, DEM.lat0 - DEM.H * DEM.d, DEM.lon0 + DEM.W * DEM.d, DEM.lat0]; // west, south, east, north
      const same = (got, wanted, what) => { if (got.length !== 4 || !got.every((v, i) => Math.abs(v - wanted[i]) < 2e-6)) throw new Error(`${what}: ${got}, not ${wanted}`); };
      const look = (lat, lng, zoom) => page.evaluate((v) => window.__smokeMap.setView([v[0], v[1]], v[2], { animate: false }), [lat, lng, zoom]);
      const back = await page.evaluate(() => { const m = window.__smokeMap, c = m.getCenter(); return [c.lat, c.lng, m.getZoom()]; });
      const searched = async () => {
        want(await get("vec-osm"), 6, 1, null);
        const [s, w, n, e] = /\(([-\d.,]+)\);out geom/.exec(asked)[1].split(",").map(Number);
        const r = want(await get("vec-fgb"), 6, 1, null);
        return { osm: [w, s, e, n], fgb: await page.evaluate(() => { const r = window.__fgb.rect; return [r.minX, r.minY, r.maxX, r.maxY]; }), meta: r.meta };
      };
      for (const [what, lat, lng] of [["a corner in view", box[3], box[0]], ["the terrain out of view", box[3] + 5, box[0] + 5]]) {
        await look(lat, lng, 17);
        const r = await searched();
        same(r.osm, box, what + ", Overpass");
        same(r.fgb, box, what + ", cloud file");
        if (/grande demais/.test(r.meta)) throw new Error("the whole terrain is said to be a part: " + r.meta);
      }
      // The same grid, 2,000 times as wide: 100 degrees or more.
      const stretch = (k) => page.evaluate(async (k) => { const { state } = await import("./app/state.js"); state.dem.dx *= k; state.dem.dy *= k; }, k);
      await look(box[3] - 0.01, box[0] + 0.01, 12);
      await stretch(2000);
      let part, none;
      try {
        const view = await page.evaluate(() => { const b = window.__smokeMap.getBounds(); return [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]; });
        part = await searched();
        const inView = [Math.max(view[0], box[0]), view[1], view[2], Math.min(view[3], box[3])];
        same(part.osm, inView, "part of a huge terrain, Overpass");
        same(part.fgb, inView, "part of a huge terrain, cloud file");
        if (!/só entraram as da parte que estava à vista/.test(part.meta)) throw new Error("a part passes for the whole: " + part.meta);
        await look(box[3] + 5, box[0] - 5, 12);
        none = (await get("vec-fgb")).error;
        if (!/não está mostrando o terreno/.test(none || "")) throw new Error("nothing of a huge terrain in view: " + none);
      } finally { await stretch(1 / 2000); }
      await look(...back);
      want(await get("vec-fgb"), 6, 1, null); // and the streets of the terrain as it is
      await setChecked(page, "net-skip-main", true); // as the step before left it
      return { box, meta: part.meta, none };
    });
    await step("s.file-main-roads-out", async () => {
      await loadNetwork(page, F.gpkgRoads);
      const r = want(await streets(), 10, 0, "3"); // rua-h0, rua-v0 and the viaduct; rua-h1 has a lane
      await loadNetwork(page, F.gpkg);
      const plain = want(await streets(), 13, 1, null);
      if (!/Este arquivo não diz o tipo das vias/.test(plain.meta)) throw new Error("a file that cannot tell did not say so: " + plain.meta);
      return { tagged: r.meta, plain: plain.meta };
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- t. water pulls on a coastal DEM (canned)
// The coastal scene of fixtures.mjs (sea = valid 0 m terrain north and east of
// a cape). Both pulls must block the whole sea — including the north-east
// corner no scan line of the OSM pull's coastline sweep can see. The OSM pull
// gets the coastline from Overpass; the FGB pull gets the sea as POLYGONS from
// a third FlatGeobuf and must not touch Overpass at all. Off the coastline's
// own cells the two masks must be identical. The FGB pull must survive a sea
// layer that cannot be read, and say so, and must not even ask for it on a DEM
// that holds no shore.
const NO_SEA_RE = /sem o mar|no sea layer|Mar não carregado|Sea not loaded/i; // the app's note/warning, PT or EN
async function waitWaterMask(page, re, what) {
  await page.waitForFunction(([src]) => {
    if (document.getElementById("status").querySelector('span[style*="ff6b6b"]')) return true;
    return new RegExp(src).test(document.getElementById("imp-meta").textContent);
  }, [re.source], { timeout: STEP_TIMEOUT, polling: 50 }).catch(async (e) => {
    throw new Error(`waiting for the ${what} mask failed: "${(await uiText(page, ["imp-meta"]))["imp-meta"]}" — ${String(e.message).split("\n")[0]}`);
  });
  const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
  if (err) throw new Error(`${what} pull failed: ${err}`);
  const ui = await uiText(page, ["imp-meta", "status"]); // the status line as the pull left it
  await waitIdle(page);
  return ui;
}
async function exportedMask(page) {
  const dl = await downloadFrom(page, "export-mask");
  return Buffer.from(await readTif(dl.buf));
}
// The FlatGeobuf host is aborted by this harness: hand the FGB pull its
// features through the library's own entry point instead. `seaFails` makes the
// sea layer's stream throw after its first feature (a file that is missing or
// cut off mid-read). Returns nothing; window.__fgbUrls records what was asked.
async function stubFgb(page, feats, { seaFails = false } = {}) {
  await page.evaluate(([feats, seaFails]) => {
    window.__fgbUrls = [];
    window.flatgeobuf.deserialize = async function* (url) {
      const name = String(url).split("/").pop();
      window.__fgbUrls.push(name);
      if (/sea/.test(name)) {
        if (seaFails) { yield feats.sea[0]; throw new Error("HTTP 404 (simulated)"); }
        yield* feats.sea;
      } else if (/water-areas/.test(name)) yield* feats.areas;
      else if (/water-rivers/.test(name)) yield* feats.rivers;
    };
  }, [feats, seaFails]);
}
const fgbAsked = (page) => page.evaluate(() => window.__fgbUrls.slice().sort());
async function groupWater(browser, port, F) {
  const queries = [];
  const overpass = (q) => { queries.push(q); return fx.overpassWaterResponse(); };
  const { ctx, page } = await openGroup(browser, port, F, "t.water", { overpass, dem: F.coastDem });
  let osmMask = null;
  const checked = (mask, sea) => {
    const chk = fx.checkCoastMask(mask, { sea });
    if (chk.errors.length) throw new Error(chk.errors.join("; "));
    return chk.counts;
  };
  try {
    await step("t.osm-water-sea", async () => {
      await clickId(page, "impassable-osm");
      const ui = await waitWaterMask(page, /OSM water/, "OSM water");
      osmMask = await exportedMask(page);
      return { ...ui, ...checked(osmMask, true), maskSha256: sha(osmMask), overpassQueries: queries.length };
    });
    await step("t.fgb-water-sea", async () => {
      await stubFgb(page, fx.fgbWaterFeatures());
      const q0 = queries.length;
      await clickId(page, "impassable-fgb");
      const ui = await waitWaterMask(page, /FGB água/, "FGB water");
      const mask = await exportedMask(page);
      const counts = checked(mask, true);
      if (queries.length !== q0) throw new Error(`the FGB pull asked Overpass ${queries.length - q0} time(s): ${JSON.stringify(queries.slice(q0))}`);
      const asked = await fgbAsked(page);
      if (asked.length !== 3 || !asked.some((n) => /sea/.test(n))) throw new Error("FGB pull: expected the areas, rivers and sea layers, asked " + JSON.stringify(asked));
      if (NO_SEA_RE.test(ui["imp-meta"] + ui.status)) throw new Error("FGB pull with its sea layer shows the no-sea note: " + JSON.stringify(ui));
      // Same sea as the OSM pull, except on the coastline's own cells (the
      // sweep stamps them; the polygon fill goes by cell centre).
      const diff = osmMask ? fx.coastMaskDiffOffShore(mask, osmMask) : null;
      if (diff && diff.offShore) throw new Error(`FGB pull and OSM pull differ on ${diff.offShore} cell(s) away from the coastline`);
      return { ...ui, ...counts, maskSha256: sha(mask), vsOsmPull: diff, fgbFiles: asked };
    });
    await step("t.fgb-water-sea-unavailable", async () => {
      await stubFgb(page, fx.fgbWaterFeatures(), { seaFails: true });
      await clickId(page, "impassable-fgb");
      const ui = await waitWaterMask(page, /sem o mar|no sea layer/, "FGB water (no sea layer)");
      if (!/Mar não carregado|Sea not loaded/.test(ui.status)) throw new Error("no warning in the status line: " + ui.status);
      const mask = await exportedMask(page);
      // sea:false also proves the one polygon delivered before the failure was dropped
      return { ...ui, ...checked(mask, false), maskSha256: sha(mask) };
    });
    await step("t.fgb-water-inland-skips-sea", async () => {
      await loadDem(page, F.dem); // the ~760 m plateau: no cell near sea level
      const before = (await uiText(page, ["imp-meta"]))["imp-meta"];
      if (/FGB/.test(before)) throw new Error("the DEM swap kept the old mask: " + before);
      await stubFgb(page, fx.fgbWaterFeatures());
      const q0 = queries.length;
      await clickId(page, "impassable-fgb");
      const ui = await waitWaterMask(page, /FGB água/, "FGB water (inland)");
      const asked = await fgbAsked(page);
      if (asked.some((n) => /sea/.test(n))) throw new Error("inland DEM: the FGB pull asked for the sea layer: " + JSON.stringify(asked));
      if (queries.length !== q0) throw new Error(`inland DEM: the FGB pull asked Overpass ${queries.length - q0} time(s)`);
      if (NO_SEA_RE.test(ui["imp-meta"] + ui.status)) throw new Error("inland DEM shows a sea note: " + JSON.stringify(ui));
      const mask = await exportedMask(page);
      let n = 0; for (const v of mask) n += v ? 1 : 0;
      return { ...ui, impassable: n, maskSha256: sha(mask), fgbFiles: asked };
    });
  } finally {
    await ctx.close();
  }
}

// ---------------------------------------------------------------- main
async function writeFixtures() {
  const F = {};
  const put = (name, buf) => { const f = path.join(WORK, name); fs.writeFileSync(f, buf); report.fixtures[name] = sha(buf); return f; };
  report.fixtures = {};
  const demBuf = makeDemTiff();
  report.dem.tiffSha256 = sha(demBuf);
  F.dem = put("synthetic-sp.tif", demBuf);
  F.coastDem = put("synthetic-coast.tif", fx.makeCoastDemTiff());
  F.gpkg = put("streets.gpkg", await fx.makeNetworkGpkg());
  F.gpkgRoads = put("streets-osm.gpkg", await fx.makeNetworkGpkg({
    "rua-h0": { highway: "primary" }, "rua-h1": { highway: "trunk", tags: { surface: "asphalt", "cycleway:right": "lane" } },
    "rua-v0": { highway: "motorway_link", tags: { bicycle: "yes" } }, "viaduto": { highway: "primary" },
  }));
  F.mask = put("river-mask.tif", fx.makeMaskTiff());
  F.gpxEle = put("track-ele.gpx", fx.makeGpx({ withEle: true }));
  F.gpxNoEle = put("track-noele.gpx", fx.makeGpx({ withEle: false }));
  return F;
}

// w. The comparison of three (v114): free terrain × all streets × cycling
// streets, on a street file that says what kind of road each one is.
const DIFFERENCES = ["difference-all", "difference", "difference-cycling", "difference-streets"];
async function groupScenarios(browser, port, F) {
  const { ctx, page } = await openGroup(browser, port, F, "w.scenarios");
  // The scenarios as the result holds them, hashed.
  const fields = () => page.evaluate(async () => {
    const { state } = await import("./app/state.js");
    const L = state.lastResult, kinds = state.streetKinds;
    const hash = async (a) => a && [...new Uint8Array(await crypto.subtle.digest("SHA-256", a.slice()))].slice(0, 8).map((x) => x.toString(16).padStart(2, "0")).join("");
    const maps = { energy: { constrained: L.energy, ...L.energyAlt }, passes: { constrained: L.passes, ...L.passesAlt }, reach: { ...L.reach?.counts }, fills: { ...L.reach?.fills } };
    const out = {};
    for (const [m, of] of Object.entries(maps)) for (const [k, a] of Object.entries(of)) if (a) out[`${m}.${k}`] = await hash(a);
    const outside = (a, streets) => { let n = 0; for (let i = 0; i < streets.length; i++) if (!streets[i] && a[i] > 0) n++; return n; };
    return {
      hashes: out, streets: kinds?.cells ?? null,
      cyclingRoutesOffCyclingStreets: kinds?.cycling && L.passesAlt?.cycling ? outside(L.passesAlt.cycling, kinds.cycling) : null,
      allRoutesOffCyclingStreets: kinds?.cycling && L.passes ? outside(L.passes, kinds.cycling) : null,
      pointsOffCyclingStreets: kinds?.cycling ? state.refPoints.filter(([r, c]) => !kinds.cycling[r * state.dem.W + c]).length : null,
    };
  });
  const passesPicture = () => page.evaluate(() => window.__smokeMap.getPane("passesPane").querySelector("img")?.src ?? "");
  const show = async (sel) => {
    const button = sel.startsWith("difference") ? "difference" : sel;
    await page.click(`#map-legend-src [data-src="${button}"]`);
    if (button === "difference") await page.selectOption("#map-legend-diff", sel);
    await waitIdle(page);
    return {
      picture: sha(await passesPicture()),
      ...(await page.evaluate(() => ({
        select: document.getElementById("energy-source").value, cap: document.getElementById("map-legend-cap").textContent,
        colours: [...document.querySelectorAll("#map-legend-mix:not([hidden]) > *")].map((e) => e.textContent.trim()).join(", "),
      }))),
    };
  };
  const importBundle = async (file) => {
    const w0 = await page.evaluate(() => window.__smoke.metaWrites);
    await page.setInputFiles("#bundle-file", file);
    await page.waitForFunction((w0) => window.__smoke.metaWrites > w0 || !!document.getElementById("status").querySelector('span[style*="ff6b6b"]'), w0, { timeout: STEP_TIMEOUT, polling: 50 });
    const err = await page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
    if (err) throw new Error("bundle import failed: " + err);
    await waitIdle(page);
  };
  const same = (a, b, what) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what}: ${JSON.stringify(a)} vs ${JSON.stringify(b)}`); };
  let three = null, views = null;
  try {
    await step("w.three-scenarios", async () => {
      await loadNetwork(page, F.gpkgRoads);
      await setChecked(page, "vec-compare", true);
      if (await page.isVisible("#vec-compare-note")) throw new Error("something is said to be in the way: " + (await uiText(page, ["vec-compare-note"]))["vec-compare-note"]);
      await setValue(page, "mode", "from");
      await setValue(page, "e-max", 60);
      await setChecked(page, "want-density", true);
      await setValue(page, "max-workers", 1);
      await setValue(page, "n-refs", NET_REFS.length);
      for (const rc of NET_REFS) await clickCell(page, rc);
      const run = await runCompute(page);
      three = await fields();
      const wanted = ["constrained", "cycling", "unconstrained"], pairs = DIFFERENCES.slice(1);
      for (const k of [...wanted, ...pairs]) for (const m of ["energy", "reach"]) if (!three.hashes[`${m}.${k}`]) throw new Error(`no ${m}.${k}: ${Object.keys(three.hashes)}`);
      for (const k of wanted) if (!three.hashes[`passes.${k}`]) throw new Error("no passes." + k);
      if (three.cyclingRoutesOffCyclingStreets !== 0) throw new Error(`routes on the cycling streets left them at ${three.cyclingRoutesOffCyclingStreets} cells`);
      if (!(three.allRoutesOffCyclingStreets > 0)) throw new Error("no route on all the streets took a main road: the fixture compares nothing");
      if (three.pointsOffCyclingStreets !== 0) throw new Error("a point is not on a cycling street");
      return { ...run, ...three, kpi: await uiText(page, ["kpi-terrain"]) };
    });
    await step("w.every-difference", async () => {
      const c0 = await page.evaluate(() => window.__smoke.created);
      views = {};
      for (const sel of ["constrained", "cycling", "unconstrained", ...DIFFERENCES]) {
        views[sel] = await show(sel);
        if (views[sel].select !== sel) throw new Error(`${sel} chosen, ${views[sel].select} shown`);
      }
      if (new Set(Object.values(views).map((v) => v.picture)).size !== 7) throw new Error("two views share a picture: " + JSON.stringify(views));
      same(DIFFERENCES.map((d) => views[d].colours), [
        "todas as vias, vias cicláveis, terreno livre, as duas vias, terreno e todas, terreno e cicláveis, os três juntos",
        "todas as vias, terreno livre, os dois juntos", "vias cicláveis, terreno livre, os dois juntos", "todas as vias, vias cicláveis, os dois juntos",
      ], "the colours named");
      if ((await page.evaluate(() => window.__smoke.created)) !== c0) throw new Error("choosing a view started a computation");
      // One set of fields per colour on the map.
      await show("difference-all");
      await page.click("#map-legend-edit");
      await page.click('#mc-tabs [data-layer="passes"]');
      const sides = await page.evaluate(() => [...document.querySelectorAll("#mc-side button")].filter((b) => b.getClientRects().length).map((b) => b.dataset.side));
      same(sides, ["constrained", "cycling", "unconstrained"], "colours to adjust");
      await page.click('#mc-side [data-side="cycling"]');
      await page.click("#mc-gamma", { clickCount: 3 });
      await page.keyboard.type("0.5");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(100);
      await waitIdle(page);
      same(await page.evaluate(() => ["passes-gamma", "passes-gamma-b", "passes-gamma-c"].map((id) => document.getElementById(id).value)), ["1", "", "0.5"], "the green's gamma");
      if (sha(await passesPicture()) === views["difference-all"].picture) throw new Error("the green's gamma changed nothing");
      await setValue(page, "passes-gamma-c", "");
      await page.click("#mc-close");
      return views;
    });
    // The bundle holds the three; so does the page after reading it back.
    await step("w.three-scenarios-bundle", async () => {
      const b = await exportBundle(page, "w-three");
      for (const f of ["network_cycling.tif", "energy_cycling.tif", "energy_difference_cycling.tif", "energy_difference_streets.tif", "passes_cycling.tif", "reach_cycling.tif"]) if (!b.files[f]) throw new Error("no " + f + ": " + Object.keys(b.files));
      await loadNetwork(page, F.gpkg); // a file that says nothing of the roads: two scenarios, and why
      const note = await uiText(page, ["vec-compare-note"]);
      if (!/não dizem quais são cicláveis/.test(note["vec-compare-note"])) throw new Error("nothing said about a file that cannot tell: " + JSON.stringify(note));
      await importBundle(b.file);
      const back = await fields();
      same(back.hashes, three.hashes, "the fields after the bundle");
      same(back.streets, three.streets, "the streets after the bundle");
      const after = {};
      for (const sel of DIFFERENCES) after[sel] = await show(sel);
      for (const sel of DIFFERENCES) same(after[sel], views[sel], sel + " after the bundle");
      const again = await exportBundle(page, "w-three-again");
      for (const [f, x] of Object.entries(b.files)) if (/tif$/.test(f)) same(again.files[f]?.sha256, x.sha256, f);
      return { files: Object.keys(b.files).sort(), note };
    });
    // Each scenario is what the page computes for those streets alone.
    await step("w.each-scenario-alone", async () => {
      await loadNetwork(page, F.gpkgRoads);
      await setChecked(page, "vec-compare", false);
      const alone = async () => { await runCompute(page); return (await fields()).hashes; };
      const all = await alone();
      await setChecked(page, "net-skip-main", true);
      await loadNetwork(page, F.gpkgRoads);
      const cycling = await alone();
      for (const m of ["energy", "passes", "reach", "fills"]) {
        same(three.hashes[`${m}.constrained`], all[`${m}.constrained`], `all the streets, ${m}`);
        same(three.hashes[`${m}.cycling`], cycling[`${m}.constrained`], `the cycling streets, ${m}`);
      }
      // With the main roads left out, the comparison still has all the streets.
      await setChecked(page, "vec-compare", true);
      await runCompute(page);
      const other = await exportBundle(page, "w-three-skip");
      if (!other.files["network_all.tif"]) throw new Error("the other streets are not in the bundle");
      same((await fields()).hashes, three.hashes, "the comparison with the main roads left out");
      await setChecked(page, "net-skip-main", false);
      return { all, cycling };
    });
    await step("w.three-routes", async () => {
      await loadNetwork(page, F.gpkgRoads);
      await setChecked(page, "want-density", false);
      await setValue(page, "e-max", 0);
      await setSrcDst(page, NET_SRC, NET_DST);
      const run = await runCompute(page);
      const r = await page.evaluate(async () => {
        const { state } = await import("./app/state.js");
        const L = state.lastResult, on = (p, m) => p.filter((i) => !m[i]).length;
        return {
          energy: [L.pathAltEnergy, L.pathEnergy, L.pathCyclingEnergy], cells: [L.pathAlt, L.path, L.pathCycling].map((p) => p?.length ?? 0),
          off: [on(L.path, state.streetKinds.all), on(L.pathCycling, state.streetKinds.cycling)],
        };
      });
      if (r.off.join() !== "0,0" || !r.cells.every((n) => n > 1)) throw new Error("the routes: " + JSON.stringify(r));
      if (!(r.energy[0] <= r.energy[1] && r.energy[1] <= r.energy[2])) throw new Error("more streets cannot cost more: " + r.energy);
      await show("difference-all");
      const lines = await page.evaluate(() => { let n = 0; window.__smokeMap.eachLayer((l) => { if (l instanceof L.Polyline && ["rgb(255, 165, 60)", "rgb(40, 165, 95)", "rgb(0, 90, 195)"].includes(l.options.color)) n++; }); return n; });
      if (lines !== 3) throw new Error(lines + " routes on the map, not 3");
      const b = await exportBundle(page, "w-routes");
      if (!b.files["path_cycling.geojson"]) throw new Error("no path_cycling.geojson");
      return { ...run, ...r, lines };
    });
    await step("w.exact-lines-compare-two", async () => {
      await setChecked(page, "vec-graph-mode", true);
      const note = (await uiText(page, ["vec-compare-note"]))["vec-compare-note"];
      if (!/ainda não são separadas/.test(note)) throw new Error("the note: " + note);
      const run = await runGraphCompute(page);
      const two = await page.evaluate(() => [...document.querySelectorAll("#map-legend-src button")].filter((b) => b.getClientRects().length).map((b) => b.textContent.trim()));
      same(two, ["ruas", "livre", "diferença"], "the scenarios of the exact lines");
      await setChecked(page, "vec-graph-mode", false);
      return { ...run, note };
    });
  } finally {
    await ctx.close();
  }
}

async function runGroup(name, fn) {
  try { await fn(); }
  catch (err) {
    if (!(err instanceof SkipRest)) throw err;
    report.skipped = (report.skipped || []).concat(`${name}: ${err.message}`);
    console.error("[smoke] " + err.message);
  }
}

// u. A first visit: the welcome card offers the example and "my own terrain",
// goes away for good once answered, and any terrain arriving makes it moot.
async function groupFirst(browser, port, F) {
  const welcome = (page) => page.evaluate(() => {
    const card = document.getElementById("welcome-card");
    return {
      shown: !!card && !card.hidden && card.getClientRects().length > 0,
      buttons: [...(card?.querySelectorAll("button") || [])].map((b) => b.id),
      focus: document.activeElement?.id || null,
      remembered: localStorage.getItem("simu-welcomed"),
    };
  });
  {
    const { ctx, page } = await freshPage(browser, port, "u.first", { firstVisit: true });
    try {
      await step("u.first-visit-card", async () => {
        await loadApp(page, port);
        const w = await welcome(page);
        if (!w.shown) throw new Error("no welcome card on a first visit");
        for (const id of ["welcome-try", "welcome-own"]) if (!w.buttons.includes(id)) throw new Error("welcome card lacks #" + id);
        if (w.remembered) throw new Error("the visit was remembered before any answer: " + w.remembered);
        const text = (await uiText(page, ["welcome-card"]))["welcome-card"];
        if (/\b[a-z]+\.[a-z_.]+\b/.test(text) && /welcome\./.test(text)) throw new Error("untranslated text in the card: " + text);
        return { ...w, text };
      });
      await step("u.first-visit-own-terrain", async () => {
        await clickId(page, "welcome-own");
        const w = await welcome(page);
        if (w.shown) throw new Error("the card stayed after \"my own terrain\"");
        if (w.remembered !== "1") throw new Error("the answer was not remembered");
        const open = await page.evaluate(() => {
          const g = document.getElementById("load-dem-group");
          return !!g && g.open === true;
        });
        if (!open) throw new Error("the terrain group did not open");
        return w;
      });
      await step("u.first-visit-not-again", async () => {
        await loadApp(page, port);
        const w = await welcome(page);
        if (w.shown) throw new Error("the card came back on the second visit");
        return w;
      });
      // A layer order saved before the reach layer existed (v93 and earlier)
      // keeps the person's arrangement: the new layer slots in right above
      // the energy layer, and the map's panes stack in that order (v94).
      await step("u.saved-layer-order-gains-reach", async () => {
        const saved = ["relief", "energy", "impassable", "passes", "network", "refgeom", "routes"]; // bottom → top, not the default
        await page.evaluate((o) => localStorage.setItem("simu-layer-order", JSON.stringify(o)), saved);
        await loadApp(page, port);
        const got = await page.evaluate(() => ({
          order: JSON.parse(localStorage.getItem("simu-layer-order")),
          stack: ["relief", "impassable", "energy", "reach", "network", "passes", "refgeom", "routes"]
            .map((k) => [k, +document.querySelector(`.leaflet-${k}-pane`).style.zIndex])
            .sort((a, b) => a[1] - b[1]).map((e) => e[0]),
        }));
        const want = ["relief", "energy", "reach", "impassable", "passes", "network", "refgeom", "routes"];
        if (JSON.stringify(got.order) !== JSON.stringify(want) || JSON.stringify(got.stack) !== JSON.stringify(want)) {
          throw new Error("saved layer order not kept with the reach layer added: " + JSON.stringify(got));
        }
        await page.evaluate(() => localStorage.removeItem("simu-layer-order"));
        return got;
      });
    } finally {
      await ctx.close();
    }
  }
  {
    const { ctx, page } = await freshPage(browser, port, "u.first-terrain", { firstVisit: true });
    try {
      await step("u.first-visit-terrain-dismisses", async () => {
        await loadApp(page, port);
        if (!(await welcome(page)).shown) throw new Error("no welcome card on a first visit");
        await loadDem(page, F.dem);
        await page.waitForFunction(() => document.getElementById("welcome-card").hidden, null, { timeout: STEP_TIMEOUT });
        return await welcome(page);
      });
    } finally {
      await ctx.close();
    }
  }
  // The card's two examples (v100). São Paulo is served by the site itself
  // (examples/), so it runs here for real: terrain + setup + the comparison.
  {
    const { ctx, page } = await freshPage(browser, port, "u.example", { firstVisit: true });
    const LENT = ["e-max", "n-refs", "ref-sampling", "want-density", "vec-compare", "mode"];
    const controls = () => page.evaluate((ids) => Object.fromEntries(ids.map((id) => {
      const el = document.getElementById(id);
      return [id, el.type === "checkbox" ? el.checked : el.value];
    })), LENT);
    let before = null;
    try {
      await step("u.example-sao-paulo", async () => {
        await loadApp(page, port);
        before = await controls();
        await clickId(page, "welcome-try");
        await page.waitForFunction(() => {
          if (document.getElementById("status").querySelector('span[style*="ff6b6b"]')) return true;
          return !document.getElementById("map-legend-src").hidden && !document.getElementById("progress").classList.contains("active");
        }, null, { timeout: 180_000, polling: 100 });
        await waitIdle(page);
        const r = await page.evaluate(async () => {
          const { state } = await import("./app/state.js");
          const count = (a) => { let n = 0; for (const v of a) if (v) n++; return n; };
          const L = state.lastResult;
          return {
            error: document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null,
            grid: [state.dem?.W, state.dem?.H], cellM: Math.round(state.dem?.dyM ?? 0),
            streets: state.networkMask ? count(state.networkMask) : 0, water: state.impassable ? count(state.impassable) : 0,
            bridges: state.bridges?.length ?? 0, points: state.refPoints.length, people: state.refPopM,
            compared: !!(L && L.energyAlt), reach: L?.reach?.refs ?? null,
            saved: JSON.parse(localStorage.getItem("simu-params") || "{}"),
            welcomed: localStorage.getItem("simu-welcomed"),
          };
        });
        if (r.error) throw new Error("the example failed: " + r.error);
        if (r.points !== 100 || r.reach !== 100 || !r.compared) throw new Error("not the 100-point comparison: " + JSON.stringify(r));
        if (r.streets < 1e6 || r.water < 1e5 || r.bridges < 1000) throw new Error("streets, water or bridges missing: " + JSON.stringify(r));
        const now = await controls();
        if (now["mode"] !== "round" || now["e-max"] !== "150" || now["n-refs"] !== "100" || now["ref-sampling"] !== "census" || !now["want-density"] || !now["vec-compare"]) throw new Error("wrong settings: " + JSON.stringify(now));
        // The example's settings are not the visitor's saved ones.
        for (const id of LENT) if (id in r.saved && r.saved[id] !== before[id]) throw new Error(`the example saved its own ${id}: ${r.saved[id]}`);
        delete r.saved;
        return r;
      });
      await step("u.example-map-scenario-buttons", async () => {
        const seen = {};
        // The setup file tells the cycling streets apart: three scenarios, and
        // in the difference the choice of which to compare.
        for (const src of ["unconstrained", "cycling", "difference-all", "difference", "difference-cycling", "difference-streets", "constrained"]) {
          const button = src.startsWith("difference") ? "difference" : src;
          await page.click(`#map-legend-src [data-src="${button}"]`);
          if (button === "difference") await page.selectOption("#map-legend-diff", src);
          else if (await page.isVisible("#map-legend-diff")) throw new Error("what to compare is asked with one scenario on the map");
          await waitIdle(page);
          const s = await page.evaluate(() => ({
            select: document.getElementById("energy-source").value,
            pressed: [...document.querySelectorAll('#map-legend-src [aria-pressed="true"]')].map((b) => b.dataset.src),
            cap: document.getElementById("map-legend-cap").textContent,
          }));
          if (s.select !== src || s.pressed.join() !== button) throw new Error("the button and 3D disagree: " + JSON.stringify(s));
          seen[src] = s.cap;
        }
        if (new Set(Object.values(seen)).size !== 4) throw new Error("captions: " + JSON.stringify(seen)); // one for the energy, one per pair; all three = the widest pair
        return seen;
      });
      await step("u.example-tip-is-about-energy", async () => {
        const tip = () => page.evaluate(() => {
          const box = document.getElementById("map-legend");
          if (!box.querySelector(".map-legend-tip")) { // the step before (or its 30 s) already took it away
            const d = document.createElement("div");
            d.className = "map-legend-tip";
            box.append(d);
          }
        });
        await tip();
        await setChecked(page, "reach-visible", true);
        await waitIdle(page);
        const left = await page.evaluate(() => !!document.querySelector("#map-legend .map-legend-tip"));
        await setChecked(page, "reach-visible", false);
        await waitIdle(page);
        if (left) throw new Error("the sentence about the energy colours stays while the key shows the reach");
        return { gone: true };
      });
      await step("u.example-gives-controls-back", async () => {
        await loadDem(page, F.dem);
        const after = await controls();
        if (JSON.stringify(after) !== JSON.stringify(before)) throw new Error("the example's settings stayed: " + JSON.stringify(after) + " vs " + JSON.stringify(before));
        return after;
      });
    } finally {
      await ctx.close();
    }
  }
  // The standard flows read the terrain and the streets from the collective's
  // cloud and the people from the census file: stand-ins for the three, over a
  // view of 5 × 4 km.
  {
    const { ctx, page } = await freshPage(browser, port, "u.flows");
    const LENT = ["e-max", "n-refs", "ref-sampling", "want-density", "vec-compare", "maxseg-len", "maxseg-nseg"];
    const settings = () => page.evaluate((ids) => ids.map((id) => {
      const el = document.getElementById(id);
      return el.type === "checkbox" ? el.checked : el.value;
    }).join(" "), LENT);
    const look = (lat, lng, zoom) => page.evaluate(([lat, lng, zoom]) => window.__smokeMap.setView([lat, lng], zoom, { animate: false }), [lat, lng, zoom]);
    const errorText = () => page.evaluate(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null);
    const result = () => page.evaluate(async () => {
      const { state } = await import("./app/state.js");
      return {
        grid: [state.dem?.W, state.dem?.H], streets: state.networkLines?.length ?? 0, points: state.refPoints.length, people: Math.round(state.refPopM ?? 0),
        compared: !!state.lastResult?.energyAlt, stretches: state.maxseg?.strokes?.length ?? 0, asked: window.__flow.asked,
      };
    });
    const done = async (what) => {
      await page.waitForFunction((what) => {
        if (document.getElementById("status").querySelector('span[style*="ff6b6b"]')) return true;
        if (document.getElementById("map-legend-src").hidden || document.getElementById("progress").classList.contains("active")) return false;
        return what !== "stretches" || /S\d+:/.test(document.getElementById("maxseg-meta").textContent);
      }, what, { timeout: 180_000, polling: 100 });
      await waitIdle(page);
      const err = await errorText();
      if (err) throw new Error("the flow failed: " + err);
    };
    let before = null;
    try {
      await step("u.flow-too-large-a-view", async () => {
        await loadApp(page, port);
        before = await settings();
        await page.evaluate(() => {
          window.__flow = { asked: [], hold: null };
          // One FABDEM tile a degree wide: hills, 1 arc-second cells.
          window.GeoTIFF.fromUrl = async (url) => {
            const m = /([NS])(\d+)([EW])(\d+)/.exec(url);
            const south = (m[1] === "S" ? -1 : 1) * +m[2], west = (m[3] === "W" ? -1 : 1) * +m[4], d = 1 / 3600;
            window.__flow.asked.push("terrain");
            if (window.__flow.noTerrain) throw new Error("stand-in: no terrain");
            return { getImage: async () => ({
              fileDirectory: { getValue: () => null }, getOrigin: () => [west, south + 1], getResolution: () => [d, -d],
              readRasters: async ({ window: [x0, y0, x1, y1] }) => {
                const out = new Float32Array((x1 - x0) * (y1 - y0));
                for (let y = y0, i = 0; y < y1; y++) for (let x = x0; x < x1; x++) out[i++] = (window.__flow.coast ? 45 : 700) + 40 * Math.sin(x / 23) * Math.cos(y / 31);
                return out;
              },
            }) };
          };
          window.flatgeobuf.deserialize = async function* (url, r) {
            const what = /setores/.test(url) ? "census" : /world-population/.test(url) ? "kontur" : /viario-?/.test(url.split("/").pop()) ? "streets"
              : /water-areas/.test(url) ? "lakes" : /water-rivers/.test(url) ? "rivers" : /world-sea/.test(url) ? "sea" : url;
            window.__flow.asked.push(what);
            (window.__flow.files ||= []).push(url.split("/").pop().split("?")[0]);
            if (window.__flow.broken === what) throw new Error("stand-in: broken");
            if (window.__flow.hold) await window.__flow.hold;
            const w = r.maxX - r.minX, h = r.maxY - r.minY, N = 12;
            if (what === "streets") {
              for (let i = 0; i <= N; i++) {
                const x = r.minX + w * (0.02 + 0.96 * i / N), y = r.minY + h * (0.02 + 0.96 * i / N);
                yield { geometry: { type: "LineString", coordinates: [[x, r.minY], [x, r.maxY]] }, properties: {} };
                yield { geometry: { type: "LineString", coordinates: [[r.minX, y], [r.maxX, y]] }, properties: {} };
              }
            } else if (what === "sea") { // a strait down the middle: a tenth of the view
              const a = r.minX + w * 0.45, b = r.minX + w * 0.55;
              yield { geometry: { type: "Polygon", coordinates: [[[a, r.minY], [b, r.minY], [b, r.maxY], [a, r.maxY], [a, r.minY]]] }, properties: {} };
            } else if (what === "lakes" || what === "rivers") { // none
            } else if (what === "kontur") {
              // 31 × 31 squares of 10 people over the view; none in a desert.
              if (window.__flow.desert) return;
              const N = 31;
              for (let i = 0; i < N * N; i++) {
                const x = r.minX + w * (i % N) / N, y = r.minY + h * Math.floor(i / N) / N, a = w / N, b = h / N;
                yield { geometry: { type: "Polygon", coordinates: [[[x, y], [x + a, y], [x + a, y + b], [x, y + b], [x, y]]] }, properties: { pop: 10 } };
              }
            } else for (let i = 0; i < 4; i++) {
              if (window.__flow.border && i % 2) continue; // the other country's half
              const x = r.minX + w * (i % 2) / 2, y = r.minY + h * (i >> 1) / 2;
              yield { geometry: { type: "Polygon", coordinates: [[[x, y], [x + w / 2, y], [x + w / 2, y + h / 2], [x, y + h / 2], [x, y]]] }, properties: { pop: 1000 * (i + 1) } };
            }
          };
        });
        await look(-23.55, -46.63, 7);
        await clickId(page, "flow-standard");
        await page.waitForTimeout(200);
        const err = await errorText();
        if (!/grande demais/.test(err || "")) throw new Error("a view the loaders refuse was not refused: " + err);
        const r = await result();
        if (r.asked.length || (await page.$(".ask-card")) || (await settings()) !== before) throw new Error("something moved: " + JSON.stringify(r));
        return { err };
      });
      // Large, and still within what the loaders take: the person decides. "No"
      // (and Escape) leaves everything as it was; "yes" goes on to the terrain.
      await step("u.flow-asks-before-a-large-view", async () => {
        const question = () => page.evaluate(() => document.querySelector("dialog.ask-card[open]")?.innerText ?? null);
        const ask = async (btn, zoom) => {
          await look(-23.55, -46.63, zoom);
          await clickId(page, btn);
          await page.waitForSelector("dialog.ask-card[open]", { timeout: STEP_TIMEOUT });
          return question();
        };
        // The same computer everywhere: 8 GB.
        await page.evaluate(() => Object.defineProperty(navigator, "deviceMemory", { value: 8, configurable: true }));
        const said = await ask("flow-standard", 9);
        if (!/\d+ × \d+ km, \d+ milhões de células/.test(said) || !/memória/.test(said) || !/só entre/.test(said)) throw new Error("the question does not say how large: " + said);
        await page.click(".ask-card .secondary");
        const smaller = await ask("flow-segments", 10);
        if (/memória|só entre/.test(smaller)) throw new Error("a warning about memory over a view that fits: " + smaller);
        await page.keyboard.press("Escape");
        await page.waitForTimeout(200);
        const left = await result();
        if (left.asked.length || (await question()) !== null || (await settings()) !== before) throw new Error("something moved after a no: " + JSON.stringify(left));
        await page.evaluate(() => { window.__flow.noTerrain = true; });
        await ask("flow-standard", 10);
        await page.click(".ask-card .welcome-primary");
        await page.waitForFunction(() => window.__flow.asked.includes("terrain"), null, { timeout: STEP_TIMEOUT });
        await page.waitForFunction(() => !!document.getElementById("status").querySelector('span[style*="ff6b6b"]'), null, { timeout: STEP_TIMEOUT });
        await page.evaluate(() => { window.__flow.noTerrain = false; window.__flow.asked = []; delete navigator.deviceMemory; });
        return { said, smaller };
      });
      await step("u.flow-standard", async () => {
        await look(-23.55, -46.63, 15);
        await clickId(page, "flow-standard");
        await done();
        const r = await result();
        if (r.asked.join(" ") !== "terrain streets lakes rivers census" || r.points !== 200 || r.people !== 10000 || !r.compared || r.stretches) throw new Error("not the standard flow: " + JSON.stringify(r));
        const now = await settings();
        if (!now.startsWith("200 200 census true true")) throw new Error("wrong settings: " + now);
        const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("simu-params") || "{}"));
        if (saved["e-max"] === "200" || saved["n-refs"] === "200") throw new Error("the flow saved its own settings");
        return { ...r, now };
      });
      await step("u.flow-stretches", async () => {
        await page.evaluate(() => { window.__flow.asked = []; });
        await look(-23.55, -46.63, 15);
        await clickId(page, "flow-segments");
        await done("stretches");
        const r = await result();
        if (r.points !== 200 || !r.compared || !(r.stretches >= 2)) throw new Error("no stretches at the end of the flow: " + JSON.stringify(r));
        const km = await page.evaluate(() => [...document.getElementById("maxseg-meta").textContent.matchAll(/L = ([\d,]+) km/g)].map((m) => +m[1].replace(",", ".")));
        if (km.length !== r.stretches || km[0] < 4.9 || km[0] > 5.2) throw new Error("not stretches of 5 km: " + km);
        // One short line in the panel, the figures one tap away.
        const panel = () => page.evaluate(() => document.getElementById("maxseg-meta").innerText.trim());
        const short = await panel();
        if (!(await page.isVisible("#maxseg-meta")) || !short.startsWith(r.stretches + " trechos de até 5") || /S1:/.test(short)) throw new Error("not one short line: " + short);
        await page.click("#maxseg-meta summary");
        if (!/S1:/.test(await panel())) throw new Error("the figures do not open");
        await page.click("#maxseg-meta summary");
        const status = await page.evaluate(() => document.getElementById("status").textContent);
        if (!status.startsWith(r.stretches + " trechos de 5 km")) throw new Error("the status line does not say it: " + status);
        return { ...r, km };
      });
      // By the sea: the free terrain does not cross it, the streets' bridges do, and
      // no point stands in it, also for a person who had switched the water off.
      // Without the sea (or the lakes) there is no result to misread.
      await step("u.flow-stays-off-the-water", async () => {
        const water = (on) => page.evaluate((on) => {
          const el = document.getElementById("imp-enabled");
          el.checked = on;
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }, on);
        await water(false);
        await page.evaluate(() => { window.__flow.asked = []; window.__flow.coast = true; });
        await look(-22.91, -43.18, 15);
        await clickId(page, "flow-standard");
        await done();
        const r = await result();
        const sea = await page.evaluate(async () => {
          const { state } = await import("./app/state.js");
          const free = state.lastResult.energyAlt.unconstrained, W = state.dem.W, bridge = state.corridorSet;
          const s = { cells: 0, crossed: 0, bridges: 0, bridgesUsed: 0, land: 0, wet: 0 };
          for (let i = 0; i < free.length; i++) {
            if (!state.impassable[i]) { if (Number.isFinite(free[i])) s.land++; continue; }
            if (bridge.has(i)) { s.bridges++; if (Number.isFinite(free[i])) s.bridgesUsed++; } else { s.cells++; if (Number.isFinite(free[i])) s.crossed++; }
          }
          for (const [y, x] of state.refPoints) if (state.impassable[y * W + x] && !bridge.has(y * W + x)) s.wet++;
          return { ...s, on: document.getElementById("imp-enabled").checked };
        });
        if (r.asked.join(" ") !== "terrain streets lakes rivers sea census" || r.points !== 200 || !r.compared) throw new Error("not the flow with the sea: " + JSON.stringify(r));
        if (!sea.cells || sea.crossed || sea.wet || !sea.bridges || sea.bridgesUsed !== sea.bridges || !sea.land || !sea.on) throw new Error("the sea is not kept: " + JSON.stringify(sea));
        const stops = async (broken, says) => {
          await page.evaluate((broken) => { window.__flow.asked = []; window.__flow.broken = broken; }, broken);
          await clickId(page, "flow-standard");
          await page.waitForFunction((says) => new RegExp(says).test(document.getElementById("status").textContent), says, { timeout: STEP_TIMEOUT });
          await page.waitForTimeout(300);
          await waitIdle(page);
          const r = await result(), said = await page.evaluate(() => document.getElementById("status").textContent);
          if (r.points || r.compared || !new RegExp(says).test(said)) throw new Error(`went on without the ${broken}: ` + JSON.stringify({ r, said }));
          return said;
        };
        const noSea = await stops("sea", "Mar não carregado");
        // The loader logs the cause of this one as an error. It is ours: this step
        // takes that very line, once, and lets any other through to the report.
        await page.evaluate(() => {
          const real = console.error;
          window.__flow.logged = 0;
          window.__flow.unhook = () => { console.error = real; };
          console.error = (...a) => { if (a[0] === "[fgb-water]" && a[1]?.message === "stand-in: broken") window.__flow.logged++; else real.apply(console, a); };
        });
        const noLakes = await stops("lakes", "rios e lagos. Tente de novo");
        const logged = await page.evaluate(() => { window.__flow.unhook(); window.__flow.broken = null; window.__flow.coast = false; return window.__flow.logged; });
        if (logged !== 1) throw new Error("the cause was logged " + logged + " times");
        await water(true);
        return { ...r, ...sea, noSea, noLakes };
      });
      // Outside Brazil: the streets of that part of the world, the people from
      // Kontur, and the page says so. Tokyo reads no South American file.
      await step("u.flow-elsewhere-in-the-world", async () => {
        await page.evaluate(() => { window.__flow.asked = []; window.__flow.files = []; });
        await look(35.68, 139.76, 15);
        await clickId(page, "flow-standard");
        await done();
        const r = await result();
        const more = await page.evaluate(async () => {
          const { state } = await import("./app/state.js");
          return { files: window.__flow.files.join(" "), from: state.refPopFrom, label: document.getElementById("kpi-pop-label").textContent };
        });
        if (r.asked.join(" ") !== "terrain streets lakes rivers kontur" || more.files !== "world-viario-asia-4.fgb world-water-areas-asia-4.fgb world-water-rivers-asia-4.fgb world-population.fgb") throw new Error("wrong files: " + JSON.stringify({ r, more }));
        if (r.points !== 200 || r.people !== 9610 || !r.compared || more.from !== "kontur" || !/Kontur/.test(more.label)) throw new Error("not the flow by Kontur: " + JSON.stringify({ r, more }));
        return { ...r, ...more };
      });
      // Where two parts of the world meet, a street in both files counts once.
      await step("u.streets-from-two-files", async () => {
        const r = await page.evaluate(async () => {
          const { fgbStreamArea } = await import("./app/network.js");
          const read = async (lon) => {
            window.__flow.files = [];
            let n = 0;
            await fgbStreamArea("viario", { minX: lon - 0.02, maxX: lon + 0.02, minY: 50, maxY: 50.02 }, () => n++);
            return { n, files: window.__flow.files.join(" ") };
          };
          return { cut: await read(16), far: await read(13) };
        });
        if (r.cut.files !== "world-viario-europe-c.fgb world-viario-europe-e.fgb" || r.far.files !== "world-viario-europe-c.fgb" || r.cut.n !== r.far.n || !r.cut.n) throw new Error("not once each: " + JSON.stringify(r));
        return r;
      });
      // At Brazil's border: the census on this side, Kontur on the other, nobody
      // counted twice; and the census alone when the world's file is broken.
      await step("u.people-on-both-sides-of-the-border", async () => {
        const place = () => page.evaluate(async () => {
          const { state } = await import("./app/state.js");
          const { placeCensusRefPoints } = await import("./app/points.js");
          window.__flow.asked = [];
          const answer = await placeCensusRefPoints(100);
          const east = state.refPoints.filter(([, c]) => c > state.dem.W / 2).length;
          return { answer, asked: window.__flow.asked.join(" "), people: Math.round(state.refPopM ?? 0), from: state.refPopFrom, points: state.refPoints.length, east, said: document.getElementById("status").textContent };
        });
        await look(-25.52, -54.6, 15);
        await clickId(page, "flow-standard");
        await done();
        await page.evaluate(() => { window.__flow.border = true; });
        const both = await place();
        // The census's west half holds 1000 + 3000; of Kontur's 31 columns, the one
        // astride the border is the census's, and the 15 beyond it hold 15 × 31 × 10.
        if (both.asked !== "census kontur" || both.from !== "both" || both.people !== 8650 || both.points !== 100 || both.east < 40 || both.east > 60) throw new Error("not both sides once: " + JSON.stringify(both));
        await page.evaluate(() => { window.__flow.broken = "kontur"; });
        const alone = await place();
        if (alone.answer !== "placed" || alone.from !== "census" || alone.people !== 4000 || alone.east || !/fronteira/.test(alone.said)) throw new Error("the census alone does not say so: " + JSON.stringify(alone));
        await page.evaluate(() => { window.__flow.border = false; window.__flow.broken = null; });
        return { both, alone };
      });
      // Nobody lives there: the same points, spread along the streets.
      await step("u.flow-where-nobody-lives", async () => {
        await page.evaluate(() => { window.__flow.asked = []; window.__flow.desert = true; });
        await look(24.5, 12.5, 15);
        await clickId(page, "flow-standard");
        await done();
        const r = await result();
        if (r.asked.join(" ") !== "terrain streets lakes rivers kontur" || !(r.points >= 190) || r.people || !r.compared) throw new Error("not the flow without people: " + JSON.stringify(r));
        if ((await settings()).split(" ")[2] !== "sobol") throw new Error("2B does not say how the points were placed");
        await page.evaluate(() => { window.__flow.desert = false; });
        return r;
      });
      // Another terrain, chosen while the streets are on their way: the flow
      // stops there, and leaves the person's own settings.
      await step("u.flow-replaced-by-a-terrain", async () => {
        await page.evaluate(() => { window.__flow.asked = []; window.__flow.hold = new Promise((ok) => { window.__flow.go = ok; }); });
        await look(-23.55, -46.63, 15);
        await clickId(page, "flow-segments");
        await page.waitForFunction(() => window.__flow.asked.includes("streets"), null, { timeout: STEP_TIMEOUT });
        // (Not loadDem(): it waits for an idle page, and the streets are held.)
        const was = await page.evaluate(async () => (await import("./app/state.js")).state.demLoadGen);
        await page.setInputFiles("#dem-file", F.dem);
        await page.waitForFunction(async (was) => {
          const { state } = await import("./app/state.js");
          return state.demLoadGen !== was && state.demLabel && !/FABDEM/.test(state.demLabel);
        }, was, { timeout: STEP_TIMEOUT });
        await page.evaluate(() => window.__flow.go());
        await page.waitForTimeout(500);
        await waitIdle(page);
        const r = await result();
        if (r.streets || r.points || r.compared || r.asked.includes("people")) throw new Error("the flow went on over another terrain: " + JSON.stringify(r));
        const now = await settings();
        if (now !== before) throw new Error(`settings left behind: ${now}, not ${before}`);
        return { now };
      });
    } finally {
      await ctx.close();
    }
  }
  // Ariquemes is read from the collective's cloud, which this harness aborts:
  // it must say so, and leave the page usable with the person's own settings.
  {
    const { ctx, page } = await freshPage(browser, port, "u.example-offline", { firstVisit: true });
    try {
      await step("u.example-ariquemes-offline", async () => {
        await loadApp(page, port);
        await clickId(page, "welcome-ariquemes");
        await page.waitForFunction(() => document.getElementById("status").querySelector('span[style*="ff6b6b"]'), null, { timeout: STEP_TIMEOUT });
        await waitIdle(page);
        const r = await page.evaluate(() => ({ card: !document.getElementById("welcome-card").hidden, eMax: document.getElementById("e-max").value }));
        if (r.card) throw new Error("the card stayed over the error");
        await loadDem(page, F.dem);
        return r;
      });
    } finally {
      await ctx.close();
    }
  }
}

// v. Touch layouts: a phone upright (bottom sheet), the same phone on its side
// and a tablet (sidebar). Chromium stands in for Safari: this checks the
// layout and the scripts, not WebKit itself.
async function groupPhone(browser, port, F) {
  const touch = { isMobile: true, hasTouch: true };
  // Every field a finger can focus: ≥ 16 px, or Safari zooms the page.
  const smallFields = (page) => page.evaluate(() =>
    [...document.querySelectorAll('input[type="number"], input[type="text"], input[type="search"], select')]
      .filter((e) => parseFloat(getComputedStyle(e).fontSize) < 16).map((e) => e.id || e.name || e.type));
  const sideways = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  {
    const { ctx, page } = await freshPage(browser, port, "v.phone", { device: { ...touch, viewport: { width: 393, height: 659 } }, firstVisit: true });
    // Where the sheet stopped, once it has stopped moving.
    const sheet = async () => {
      await page.waitForFunction(() => {
        const p = document.getElementById("panel");
        return Math.abs(p.getBoundingClientRect().height - parseFloat(p.style.height)) < 1;
      }, null, { timeout: STEP_TIMEOUT });
      return page.evaluate(() => ({
        stop: ["peek", "half", "full"].find((s) => document.getElementById("panel").classList.contains("sheet-" + s)) || null,
        top: Math.round(document.getElementById("panel").getBoundingClientRect().top),
      }));
    };
    // One finger on the sheet's handle, `dy` px in `ms`.
    const flick = (dy, ms) => page.evaluate(async ([dy, ms]) => {
      const head = document.getElementById("sheet-head");
      const r = head.getBoundingClientRect();
      const x = r.left + 20, y = r.top + 4;
      const fire = (type, cy) => head.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, pointerType: "touch", clientX: x, clientY: cy }));
      fire("pointerdown", y);
      for (let i = 1; i <= 4; i++) { await new Promise((ok) => setTimeout(ok, ms / 4)); fire("pointermove", y + (dy * i) / 4); }
      fire("pointerup", y + dy);
    }, [dy, ms]);
    try {
      await step("v.phone-welcome-fits", async () => {
        await loadApp(page, port);
        const r = await page.evaluate(() => {
          const c = document.getElementById("welcome-card"), b = c.getBoundingClientRect();
          return { cut: c.scrollHeight - c.clientHeight, bottom: Math.round(b.bottom), sheetTop: Math.round(document.getElementById("panel").getBoundingClientRect().top) };
        });
        if (r.cut > 1 || r.bottom > r.sheetTop) throw new Error("the welcome card does not fit above the sheet: " + JSON.stringify(r));
        const over = await sideways(page);
        if (over > 0) throw new Error("the page scrolls sideways by " + over);
        return { fits: true };
      });
      await step("v.phone-sheet-flick", async () => {
        await clickId(page, "welcome-own");
        const a = await sheet();
        await flick(-90, 60);
        const b = await sheet();
        await flick(90, 60);
        const c = await sheet();
        if (a.stop !== "half" || b.stop !== "full" || c.stop !== "half") throw new Error("a short flick did not move one stop: " + [a.stop, b.stop, c.stop]);
        return [a.stop, b.stop, c.stop];
      });
      await step("v.phone-typing-stays-above-keyboard", async () => {
        await loadDem(page, F.dem);
        await page.evaluate(() => { for (const g of document.querySelectorAll("details.group")) g.open = true; window.__simuDrawer.open(); });
        // This harness asks for reduced motion, where every property has a
        // 0.01 ms transition: for one frame after opening, the sheet's body is
        // still computed as hidden and focus() on a field in it does nothing.
        await sheet();
        await page.waitForFunction(() => getComputedStyle(document.querySelector("#panel .panel-body")).visibility === "visible", null, { timeout: STEP_TIMEOUT });
        const small = await smallFields(page);
        if (small.length) throw new Error("fields under 16 px: " + small.join(", "));
        const got = [];
        const open = await page.evaluate(() => [...document.querySelectorAll('#panel input[type="number"]')].filter((e) => e.checkVisibility()).map((e) => e.id));
        if (open.length < 5) throw new Error("fewer number fields in reach than expected: " + open);
        for (const id of [open[0], open[open.length - 1]]) { // the first and the very last of the panel
          const focused = await page.evaluate((id) => { document.activeElement?.blur(); document.getElementById(id).focus(); return document.activeElement?.id; }, id);
          if (focused !== id) throw new Error(`#${id} did not take the focus`);
          await page.waitForFunction((id) => {
            const r = document.getElementById(id).getBoundingClientRect();
            return r.top > 0 && r.bottom < window.innerHeight * 0.55; // the keyboard takes the lower ~45%
          }, id, { timeout: STEP_TIMEOUT });
          got.push(id, (await sheet()).stop);
        }
        const kb = await page.evaluate(() => Object.fromEntries(["mass", "crr", "imp-offset", "n-refs"].map((id) => [id, document.getElementById(id).inputMode])));
        if (kb.mass !== "numeric" || kb.crr !== "decimal" || kb["imp-offset"] !== "") throw new Error("wrong keypads: " + JSON.stringify(kb));
        await page.evaluate(() => document.activeElement.blur());
        await page.waitForFunction(() => !document.body.classList.contains("typing"), null, { timeout: STEP_TIMEOUT });
        return { got, kb };
      });
    } finally {
      await ctx.close();
    }
  }
  {
    // With the public credits at zero the red bar takes a third of the phone:
    // the key and the result must still have the rest. (The pool host is
    // aborted here; the balance comes from what "this browser last saw".)
    const { ctx, page } = await freshPage(browser, port, "v.phone-empty", { device: { ...touch, viewport: { width: 393, height: 659 } }, firstVisit: true });
    await ctx.addInitScript(() => localStorage.setItem("creditos-publicos-v1", JSON.stringify({ level: "empty", balance: 0, in: 5, pix: true, at: Date.now() })));
    try {
      await step("v.phone-example-with-credits-empty", async () => {
        await loadApp(page, port);
        await clickId(page, "welcome-try");
        await page.waitForFunction(() => {
          if (document.getElementById("status").querySelector('span[style*="ff6b6b"]')) return true;
          return !document.getElementById("map-legend-src").hidden && !document.getElementById("progress").classList.contains("active");
        }, null, { timeout: 180_000, polling: 100 });
        await waitIdle(page);
        const r = await page.evaluate(async () => {
          const { state } = await import("./app/state.js");
          const bar = document.querySelector(".creditos-bar").getBoundingClientRect();
          const at = (lat, lng) => window.__smokeMap.latLngToContainerPoint([lat, lng]);
          const b = state.demRect.getBounds();
          return {
            error: document.getElementById("status").querySelector('span[style*="ff6b6b"]')?.textContent || null,
            ariquemesOff: document.getElementById("ex-ariquemes").disabled,
            flows: [["ex-sampa30", "ex-ariquemes", "flow-standard", "flow-segments"].map((id) => document.getElementById(id).disabled).join(), document.querySelectorAll("#group-0 .credits-note:not([hidden])").length].join(" "), bar: Math.round(bar.height),
            covered: [...document.querySelectorAll("#map-legend-src button")].filter((x) => {
              const q = x.getBoundingClientRect();
              return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) !== x;
            }).map((x) => x.textContent.trim()),
            above: at(b.getSouth(), b.getWest()).y <= bar.top,
          };
        });
        if (r.error) throw new Error("the example failed: " + r.error);
        if (r.flows !== "false,true,true,true 1") throw new Error("group 0 with the credits empty: " + r.flows);
        if (!r.ariquemesOff || !(r.bar > 0)) throw new Error("the credits did not count as empty: " + JSON.stringify(r));
        if (r.covered.length) throw new Error("scenario buttons under something else: " + r.covered.join(", "));
        if (!r.above) throw new Error("the terrain runs under the credits bar");
        return { ariquemesOff: r.ariquemesOff };
      });
      // The colours panel on the phone: whole, reachable by a finger, with most
      // of the result in sight above it.
      await step("v.phone-colours-over-the-map", async () => {
        const out = {};
        for (const bar of [true, false]) {
          if (!bar) {
            await page.evaluate(() => { document.querySelector(".creditos-bar").style.display = "none"; document.body.classList.remove("credits-bar-on"); });
          }
          await page.tap("#map-legend-edit");
          for (const layer of ["energy", "passes"]) {
            await page.tap(`#mc-tabs [data-layer="${layer}"]`);
            const r = await page.evaluate(async () => {
              const { state } = await import("./app/state.js");
              const box = document.getElementById("map-colors"), q = box.getBoundingClientRect(), b = state.demRect.getBounds();
              const at = (lat, lng) => window.__smokeMap.latLngToContainerPoint([lat, lng]);
              const top = at(b.getNorth(), b.getWest()).y, bottom = at(b.getSouth(), b.getWest()).y;
              return {
                seen: Math.min(1, (q.top - top) / (bottom - top)), scrolls: box.scrollHeight > box.clientHeight + 1,
                blocked: [...box.querySelectorAll("button, input, select")].filter((e) => e.offsetParent && !e.disabled).filter((e) => {
                  const p = e.getBoundingClientRect(), hit = document.elementFromPoint(p.left + p.width / 2, p.top + p.height / 2);
                  return !(hit === e || e.contains(hit));
                }).map((e) => e.id || e.textContent.trim()),
              };
            });
            if (r.blocked.length || r.scrolls) throw new Error(`${layer}, credits bar ${bar}: ` + JSON.stringify(r));
            if (r.seen < 0.9) throw new Error(`${layer}, credits bar ${bar}: only ${Math.round(100 * r.seen)}% of the terrain in sight`);
            out[`${layer}${bar ? "-bar" : ""}`] = Math.round(100 * r.seen);
          }
          await page.tap("#mc-close");
          if (!(await page.isVisible("#map-legend"))) throw new Error("the key did not come back");
        }
        return out;
      });
      await step("v.phone-eye-only-the-map", async () => {
        const before = await eyeState(page);
        await page.tap("#eye-btn");
        await page.waitForTimeout(400);
        await page.touchscreen.tap(150, 200);
        await page.waitForTimeout(200);
        const on = await eyeState(page);
        await page.tap("#eye-btn");
        await page.waitForTimeout(400);
        checkEye(before, on, await eyeState(page));
        // The key and the map's buttons: side by side, whatever the sheet does.
        // Nor the credits bar, taller than here where the text is larger (CI's
        // fonts are: that is how the key once got under the eye).
        const met = [];
        for (const [stop, size, bar] of [393, 375].flatMap((w) => ["close", "open"].flatMap((s) => [0, 1, 220].map((b) => [s, [w, w === 393 ? 659 : 548], b])))) {
          await page.setViewportSize({ width: size[0], height: size[1] });
          met.push(...await page.evaluate(async ([stop, bar]) => {
            const strip = document.querySelector(".creditos-bar");
            strip.style.display = bar ? "" : "none";
            strip.style.minHeight = bar > 1 ? bar + "px" : "";
            window.__simuDrawer[stop]();
            await new Promise((r) => setTimeout(r, 400));
            if (document.body.classList.contains("credits-bar-on") !== !!bar) return ["(the credits bar is not as asked)"];
            const k = document.getElementById("map-legend").getBoundingClientRect();
            return ["locate-btn", "layer-ctrl-btn", "eye-btn", "geo-search-btn", "ref-history-bar"].filter((id) => {
              const b = document.getElementById(id).getBoundingClientRect();
              return k.width && b.width && k.left < b.right && b.left < k.right && k.top < b.bottom && b.top < k.bottom;
            }).map((id) => `${id} (${innerHeight} px, ${stop}, credits bar ${Math.round(strip.getBoundingClientRect().height)} px)`);
          }, [stop, bar]));
        }
        if (met.length) throw new Error("the key covers " + met.join(", "));
        return { hidden: before.others.length };
      });
    } finally {
      await ctx.close();
    }
  }
  for (const [name, viewport] of [["phone-sideways", { width: 852, height: 393 }], ["tablet", { width: 1180, height: 820 }]]) {
    const { ctx, page } = await freshPage(browser, port, "v." + name, { device: { ...touch, viewport } });
    try {
      await step(`v.${name}-sidebar`, async () => {
        await loadApp(page, port);
        await loadDem(page, F.dem);
        const r = await page.evaluate(() => {
          const box = (id) => document.getElementById(id).getBoundingClientRect();
          const size = (id) => Math.round(Math.min(box(id).width, box(id).height));
          return {
            sidebar: Math.round(box("panel").right), mapLeft: Math.round(box("map").left),
            runVisible: box("run").bottom <= window.innerHeight && box("run").height > 0,
            targets: Object.fromEntries(["run", "locate-me", "drawer-toggle", "e-max"].filter((id) => document.getElementById(id)).map((id) => [id, size(id)])),
          };
        });
        if (r.sidebar !== r.mapLeft || r.sidebar < 280) throw new Error("no sidebar beside the map: " + JSON.stringify(r));
        if (!r.runVisible) throw new Error("Calcular is off the screen");
        const small = await smallFields(page);
        if (small.length) throw new Error("fields under 16 px: " + small.join(", "));
        const over = await sideways(page);
        if (over > 0) throw new Error("the page scrolls sideways by " + over);
        return r;
      });
    } finally {
      await ctx.close();
    }
  }
}

async function main() {
  const t0 = Date.now();
  WORK = fs.mkdtempSync(path.join(HERE, "work-"));
  if (ONLY) report.only = ONLY;
  const F = await writeFixtures();

  const server = await startServer(ROOT);
  const port = server.address().port;
  const browser = await chromium.launch({ headless: !HEADED, ...(CHROMIUM ? { executablePath: CHROMIUM } : {}) });
  try {
    if (wantGroup("core")) await runGroup("core", () => groupCore(browser, port, F));
    if (wantGroup("net")) await runGroup("net", () => groupNet(browser, port, F));
    if (wantGroup("graph")) await runGroup("graph", () => groupGraph(browser, port, F));
    if (wantGroup("draw")) await runGroup("draw", () => groupDraw(browser, port, F));
    if (wantGroup("config")) await runGroup("config", () => groupConfig(browser, port, F));
    if (wantGroup("refgeom")) await runGroup("refgeom", () => groupRefgeom(browser, port, F));
    if (wantGroup("mask")) await runGroup("mask", () => groupMask(browser, port, F));
    if (wantGroup("osm")) await runGroup("osm", () => groupOsm(browser, port, F));
    if (wantGroup("water")) await runGroup("water", () => groupWater(browser, port, F));
    if (wantGroup("first")) await runGroup("first", () => groupFirst(browser, port, F));
    if (wantGroup("phone")) await runGroup("phone", () => groupPhone(browser, port, F));
    if (wantGroup("scenarios")) await runGroup("scenarios", () => groupScenarios(browser, port, F));
  } finally {
    await browser.close().catch(() => {});
    server.close();
  }

  // whitelist summary: host -> count
  const wl = {};
  for (const h of whitelisted) wl[h] = (wl[h] || 0) + 1;
  report.whitelistedConsoleErrors = {
    pattern: "console 'Failed to load resource: net::ERR_BLOCKED_BY_CLIENT' whose location URL is a request this harness aborted (external host)",
    hosts: Object.keys(wl).sort(),
  };
  const startups = settleCancelled(); // depends on the machine's speed: said below, not in the report
  report.problems = problems;
  report.ok = problems.length === 0;
  if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n");
  fs.rmSync(WORK, { recursive: true, force: true });
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.error(`[smoke] ${report.ok ? "PASS" : "FAIL"} — ${report.steps.filter((s) => s.ok).length}/${report.steps.length} steps ok, ${problems.length} problem(s), ${secs} s${OUT ? " -> " + OUT : ""}`);
  if (startups) console.error(`[smoke]   ${startups} worker(s) stopped by the page while still loading`);
  if (!report.ok) for (const p of problems) console.error("[smoke]   problem:", JSON.stringify(p));
  process.exit(report.ok ? 0 : 1);
}

main().catch((err) => {
  console.error("[smoke] harness crash:", err && err.stack || err);
  try {
    report.problems = problems.concat([{ type: "harness-crash", error: String(err && err.message || err) }]);
    report.ok = false;
    if (OUT) fs.writeFileSync(OUT, JSON.stringify(report, null, 2) + "\n");
    fs.rmSync(WORK, { recursive: true, force: true });
  } catch {}
  process.exit(2);
});
