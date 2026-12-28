// examples/sampa-30m-setup.zip: streets, water, bridges and 100 census points
// for examples/sampa-30m.tif, pulled BY THE APP (its own group 1B/1C/1D/2B
// loaders, in headless Chromium) and saved as a bundle without results.
//
//   (cd e2e && npm ci)
//   node examples/build-setup.mjs            # ~1 min, ~150 MB of range reads
//   node examples/build-setup.mjs --streets-only   # ~70 MB: the streets anew,
//                                 # the water, bridges and points as they are
//
// The pulls are PAID storage (the public credits): run it when the data should
// be refreshed, not in CI. Options: --proxy <url> for a machine that reaches
// the web through one.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "examples", "sampa-30m-setup.zip");
const { chromium } = createRequire(path.join(ROOT, "e2e", "package.json"))("playwright");
const proxyArg = process.argv.indexOf("--proxy");
const old = process.argv.includes("--streets-only") ? fs.readFileSync(OUT).toString("base64") : null;
const proxy = proxyArg > 0 ? { server: process.argv[proxyArg + 1], bypass: "127.0.0.1" } : undefined;

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm" };
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const file = path.join(ROOT, p === "/" ? "index.html" : p);
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));

const browser = await chromium.launch({ proxy });
try {
  const ctx = await browser.newContext({ viewport: { width: 1500, height: 950 }, serviceWorkers: "block" });
  await ctx.addInitScript(() => localStorage.setItem("simu-welcomed", "1"));
  await ctx.route(/atencao\.pedalhidrografi\.co/, (r) => r.abort()); // no visit counted, no balance read
  const page = await ctx.newPage();
  page.on("pageerror", (e) => { throw e; });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  await page.waitForFunction(() => typeof JSZip !== "undefined" && typeof flatgeobuf !== "undefined");

  const b64 = await page.evaluate(async (old) => {
    const [{ state }, { map }, dem, net, water, bridges, points, tiff] = await Promise.all(
      ["state", "map", "dem", "network", "water", "bridges", "points", "geotiff"].map((m) => import(`./app/${m}.js`)));
    const $ = (id) => document.getElementById(id);
    const set = (id, v) => {
      const el = $(id);
      if (el.type === "checkbox") el.checked = v; else el.value = v;
      el.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const need = (ok, what) => { if (!ok) throw new Error(`${what}: ${$("status").textContent}`); };

    await dem.loadDemFromUrl("./examples/sampa-30m.tif", "sampa-30m");
    need(state.dem, "terrain");
    const { bbox, H, W } = state.dem;
    map.fitBounds([[bbox.ymin, bbox.xmin], [bbox.ymax, bbox.xmax]], { animate: false }); // the pulls read view ∩ terrain
    await net.loadFgbNetwork();
    need(state.networkMask && state.streetKinds?.cycling, "streets of both kinds");
    const save = (zip) => zip.generateAsync({ type: "base64", compression: "DEFLATE", compressionOptions: { level: 9 } });
    const streets = (zip) => {
      zip.file("network.tif", tiff.writeRasterAsGeoTIFF(state.streetKinds.all, state.dem, "uint8"));
      zip.file("network_cycling.tif", tiff.writeRasterAsGeoTIFF(state.streetKinds.cycling, state.dem, "uint8"));
    };
    if (old) {
      const zip = await JSZip.loadAsync(old, { base64: true });
      const md = JSON.parse(await zip.file("metadata.jsonld").async("string"));
      md.network.featureCount = state.networkFeatureCount;
      md.streetsUpdated = new Date().toISOString().slice(0, 10);
      zip.file("metadata.jsonld", JSON.stringify(md));
      streets(zip);
      return save(zip);
    }
    await water.loadFgbWater();
    need(state.impassable, "water");
    await bridges.loadFgbBridges();
    need(state.bridges?.length, "bridges");
    set("vec-constrain", true);           // the points snap to the streets
    set("want-density", true);
    set("ref-sampling", "census");
    set("n-refs", "100");
    points.placeRandomRefPoints(100);
    for (let i = 0; i < 600 && !(state.refPopM > 0); i++) await new Promise((r) => setTimeout(r, 100));
    need(state.refPopM > 0 && state.refPoints.length === 100, "census points");

    const round = (v) => Math.round(v * 1e6) / 1e6; // 0.1 m
    const today = new Date().toISOString().slice(0, 10);
    const d = state.dem;
    const md = {
      "@type": "EnergyFieldSetup",
      schemaVersion: 3,
      description: "Setup (no results) of the São Paulo example of Simujaules: streets, water and bridges " +
        "on the grid of examples/sampa-30m.tif, and 100 reference points placed by population.",
      dateCreated: today,
      license: "Streets, water and bridges © OpenStreetMap contributors, ODbL 1.0. Population: IBGE, Censo 2022.",
      dem: {
        H, W, originX: d.originX, originY: d.originY, dx: d.dx, dy: d.dy,
        dxM: d.dxM, dyM: d.dyM, isGeographic: true,
      },
      params: {
        mode: "round", eMax: 150, eMaxMode: "leg", wantTopN: false,
        wantDensity: true, nRefs: 100, refSource: "census",
        refPoints: state.refPoints, refPopM: Math.round(state.refPopM),
      },
      network: {
        enabled: true, constrain: true, compare: true, graphMode: false, wantInterp: true,
        source: "osm", srsId: 4326, featureCount: state.networkFeatureCount,
      },
      impassable: {
        enabled: true, apply: true, corridorOverride: true,
        sourceName: "OpenStreetMap", srcWidth: W, srcHeight: H, srs: 4326,
      },
      bridges: { enabled: true, apply: true, count: state.bridges.length, source: "OpenStreetMap" },
    };
    const fc = {
      type: "FeatureCollection",
      features: state.bridges.map((b) => ({
        type: "Feature",
        properties: { kind: b.kind, layer: b.layer, name: b.name },
        geometry: { type: "LineString", coordinates: b.latlngs.map(([la, lo]) => [round(lo), round(la)]) },
      })),
    };
    const zip = new JSZip();
    zip.file("metadata.jsonld", JSON.stringify(md));
    streets(zip);
    zip.file("impassable.tif", tiff.writeRasterAsGeoTIFF(state.impassable, d, "uint8"));
    zip.file("bridges.geojson", JSON.stringify(fc));
    return save(zip);
  }, old);
  fs.writeFileSync(OUT, Buffer.from(b64, "base64"));
  console.log(`${path.relative(ROOT, OUT)}: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
} finally {
  await browser.close();
  server.close();
}
