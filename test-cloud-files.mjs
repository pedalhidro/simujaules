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
// A place needs the files that hold its streets and no other: one too many, and it
// has no streets while that file cannot be read (Nairobi used to ask for Asia's).
const only = {
  "africa-e": { Nairobi: [36.82, -1.29], Cairo: [31.24, 30.04], "Addis Ababa": [38.75, 9], Mogadishu: [45.3, 2.05], Mahé: [55.45, -4.65], Mauritius: [57.5, -20.2] },
  "africa-w": { Casablanca: [-7.6, 33.6], Algiers: [3.05, 36.75], Tunis: [10.18, 36.8], Tripoli: [13.19, 32.89] },
  "central-america": { "Guatemala City": [-90.51, 14.63], "Belize City": [-88.2, 17.5], Havana: [-82.37, 23.13], Nassau: [-77.35, 25.05], "San Juan": [-66.06, 18.4] },
  "oceania": { Darwin: [130.84, -12.46], "Port Moresby": [147.15, -9.44], Guam: [144.79, 13.47], Koror: [134.48, 7.34], "Christmas Island": [105.68, -10.42] },
};
for (const [file, list] of Object.entries(only)) {
  const more = Object.entries(list).filter(([, [lon, lat]]) => parts(lon, lat) !== file).map(([n, [lon, lat]]) => `${n}: ${parts(lon, lat)}`);
  assert(!more.length, `${Object.keys(list).join(", ")}: ${file} and nothing else ${more.join("; ")}`);
}
// Towns by an edge that the stepped boxes must not cut off.
const edges = { "europe-w": [[-1.82, 37.18], [-5.31, 35.89], [-2.94, 35.29], [-16.9, 32.65], [-5.6, 36.01]], "europe-c": [[12.6, 35.5], [14.4, 35.9], [11.95, 36.8]],
  "europe-e": [[24.08, 34.83], [33.0, 34.6], [36.16, 36.2]], "asia-1": [[43.25, 13.32], [54, 12.5], [34.33, 27.91], [35.5, 33.89], [36.3, 41.4], [72.4, -7.3]],
  "asia-3": [[115.1, -8.8], [120.2, -10.3]], "asia-4": [[123.1, -10.8], [140.7, -2.5], [125.6, 7.07], [-173.2, 64.4]],
  "north-america-e": [[-81.8, 24.55], [-92.26, 14.9], [-88.3, 18.5], [-64.75, 32.3], [-43.9, 60.1], [-21.97, 70.48]], "north-america-w": [[-155.6, 18.95], [-96.5, 15.7], [173.2, 52.9]] };
for (const [file, list] of Object.entries(edges)) {
  const lost = list.filter(([lon, lat]) => !parts(lon, lat).split(" ").includes(file));
  assert(!lost.length, `${file} reaches the towns by its edge ${lost.join("; ")}`);
}
// The parts of one continent leave no gap: at the meridian they are cut at, both go on.
const cuts = [["africa-w", "africa-e", 20], ["asia-1", "asia-2", 78], ["asia-2", "asia-3", 105], ["asia-3", "asia-4", 122], ["europe-w", "europe-c", 6], ["europe-c", "europe-e", 16], ["north-america-w", "north-america-e", -95]];
const holds = (part, x, y) => CLOUD_PARTS[part].some(([w, s, e, n]) => x >= w && x <= e && y >= s && y <= n);
const gaps = cuts.flatMap(([w, e, x]) => Array.from({ length: 146 }, (_, k) => k - 60).filter((y) => holds(w, x - 0.01, y) !== holds(e, x + 0.01, y)).map((y) => `${w}|${e} at ${y}`));
assert(!gaps.length, `no gap between two parts ${gaps.slice(0, 6).join("; ")}`);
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
