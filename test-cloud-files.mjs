// Which cloud files hold an area (lib/cloud-files.js), and the people of two
// sources over one area (lib/census-sampler.js cellsOutside).
// Run: node test-cloud-files.mjs
import { CLOUD_FILES, CLOUD_PARTS, cloudFiles, featureKey } from "./lib/cloud-files.js";
import { cellsOutside } from "./lib/census-sampler.js";

let failures = 0;
const assert = (ok, what) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures++; };
const parts = (lon, lat, what = "viario") => cloudFiles(what, { minX: lon - 0.05, maxX: lon + 0.05, minY: lat - 0.05, maxY: lat + 0.05 })
  .map((u) => u.replace(CLOUD_FILES, "").replace(".fgb", "").replace(`world-${what}-`, "")).join(" ");

console.log("which files");
const places = {
  "São Paulo": [-46.63, -23.55, "south-america-viario"], "Bogotá": [-74.07, 4.71, "south-america-viario"],
  "Caracas": [-66.9, 10.49, "south-america-viario"], "Galápagos": [-90.31, -0.74, "south-america-viario"],
  "Tokyo": [139.76, 35.68, "asia-4"], "Paris": [2.35, 48.86, "europe-w"], "Berlin": [13.4, 52.52, "europe-c"],
  "Lagos": [3.39, 6.5, "africa-w"], "New York": [-73.99, 40.73, "north-america-e"], "Sydney": [151.21, -33.87, "oceania"],
  "Honolulu": [-157.86, 21.31, "north-america-w"], "Papeete": [-149.57, -17.54, "south-america-viario oceania"],
};
for (const [name, [lon, lat, want]] of Object.entries(places)) {
  const got = parts(lon, lat).split(" ");
  assert(want.split(" ").some((w) => got.includes(w)), `${name}: ${got.join(", ")}`);
}
assert(["São Paulo", "Bogotá", "Caracas", "Paris", "Tokyo", "New York"].every((n) => !parts(...places[n]).includes(" ")), "a place far from the cuts opens one file");
assert(parts(-46.63, -23.55, "water-areas") === "south-america-water-areas" && parts(2.35, 48.86, "water-rivers") === "europe-w", "the same table for lakes and rivers");
// The parts of one continent leave no gap: they share the meridian they are cut at.
const cuts = [["africa-w", "africa-e"], ["asia-1", "asia-2"], ["asia-2", "asia-3"], ["asia-3", "asia-4"], ["europe-w", "europe-c"], ["europe-c", "europe-e"], ["north-america-w", "north-america-e"]];
assert(cuts.every(([w, e]) => CLOUD_PARTS[w][0][2] === CLOUD_PARTS[e][0][0] && CLOUD_PARTS[w][0][3] === CLOUD_PARTS[e][0][3]), "no gap between two parts");
// Every square degree of land north of 60° S has a file.
let bare = 0;
for (let x = -180; x < 180; x += 1) for (let y = -60; y < 81; y += 1) {
  const n = cloudFiles("viario", { minX: x, maxX: x + 1, minY: y, maxY: y + 1 }).length;
  if (!n) bare++;
}
assert(bare > 0 && bare < 0.12 * 360 * 141, `the squares without a file are few, and at sea (${bare})`);

console.log("the same street in two files");
const way = (pts, properties = { highway: "residential" }) => ({ geometry: { type: "LineString", coordinates: pts }, properties });
const street = [[1, 2], [3, 4], [5, 6], [7, 8]];
assert(featureKey(way(street)) === featureKey(way(street.map((p) => p.slice()))), "a copy has the same key");
const others = [way(street.slice(0, 3)), way([[1, 2], [3, 4], [5, 6.1], [7, 8]]), way(street, { highway: "residential", bridge: "yes" }), way([...street].reverse()),
  { geometry: { type: "Polygon", coordinates: [street] }, properties: { natural: "water" } }];
assert(new Set([way(street), ...others].map(featureKey)).size === 6, "another shape or other tags have another");

console.log("people of two sources");
const square = (x, y, d, w = 1) => ({ parts: [[[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]]], box: { minx: x, miny: y, maxx: x + d, maxy: y + d }, w });
const sectors = [square(0, 0, 0.1), square(0, 0.1, 0.1, 0)]; // the second holds nobody, and still is Brazil
const cells = [square(0.02, 0.02, 0.01), square(0.095, 0.05, 0.01), square(0.05, 0.15, 0.01), square(0.12, 0.05, 0.01), square(0.3, 0.3, 0.01)];
assert(cellsOutside(cells, sectors).map((c) => cells.indexOf(c)).join() === "3,4", "inside, astride the border and over an empty sector: the census's; beyond it: Kontur's");
assert(cellsOutside(cells, []) === cells, "no census: every cell stays");
assert(cellsOutside([square(-0.06, -0.06, 0.3)], [square(-0.02, -0.02, 0.2)]).length === 0, "a cell around a whole sector is the census's too (its centre)");

if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log("all passed");
