// The main-road option of 1B (lib/road-filter.js): which ways stay out, and which
// sources can tell. Run: node test-road-filter.mjs
import { ROAD_TAG_COLUMNS, canTellRoads, isMainRoadWithoutCycling } from "./lib/road-filter.js";

let failures = 0;
const assert = (ok, what) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures++; };
const out = (tags) => isMainRoadWithoutCycling((k) => tags[k]);
const each = (list, want, what) => {
  const bad = list.filter((tags) => out(tags) !== want).map((tags) => JSON.stringify(tags));
  assert(!bad.length, `${what} (${list.length})${bad.length ? ` — wrong for ${bad.join(", ")}` : ""}`);
};

console.log("road type");
const main = ["motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link"];
each(main.map((highway) => ({ highway })), true, "main roads and their ramps stay out");
each(["secondary", "secondary_link", "tertiary", "residential", "living_street", "service", "track", "path", "footway",
  "cycleway", "unclassified", "primary_something", ""].map((highway) => ({ highway })), false, "every other street stays in");
assert(!out({}) && !out({ bicycle: "no" }) && !isMainRoadWithoutCycling(() => null), "no road type: stays in");

console.log("cycling infrastructure");
const lanes = ["lane", "track", "opposite_lane", "opposite_track", "shared_lane", "share_busway"];
const keys = ["cycleway", "cycleway:left", "cycleway:right", "cycleway:both"];
each(keys.flatMap((k) => lanes.map((v) => ({ highway: "primary", [k]: v }))), false, "a lane, a track or a shared lane, on either side: stays in");
each(keys.map((k) => ({ highway: "trunk", [k.replace(":", "_")]: "lane" })), false, "the same under GDAL's column names");
each([{ highway: "primary", bicycle: "designated" }, { highway: "primary", cycleway: "no", "cycleway:right": "track" },
  { highway: "primary", cycleway: "lane;shared_lane" }, { highway: "primary", "cycleway:left": "no; lane" }], false, "signed for bicycles, one side only, several values in one tag");
each([{ bicycle: "yes" }, { bicycle: "use_sidepath" }, { bicycle: "permissive" }, { cycleway: "no" }, { cycleway: "none" }, { cycleway: "separate" },
  { cycleway: "opposite" }, { cycleway: "" }, { "cycleway:right": "shoulder" }, { "cycleway:both": "separate" }].map((tags) => ({ highway: "primary", ...tags })),
true, "allowed, on the shoulder, or mapped apart: the road itself stays out");
assert(out({ highway: "motorway", cycleway: null, "cycleway:left": undefined }), "empty columns are no infrastructure");

console.log("sources");
assert(canTellRoads(["fid", "geom", "highway", "other_tags"]), "GDAL's default OSM layer");
assert(canTellRoads(["bridge", "tunnel", "layer", "highway", "bicycle", "cycleway", "cycleway_left"]), "the streets file with the columns added");
assert(!canTellRoads(["bridge", "tunnel", "layer"]), "the streets file without them");
assert(!canTellRoads(["fid", "geom", "highway"]) && !canTellRoads(["cycleway"]) && !canTellRoads([]), "half of what it needs is not enough");
assert(ROAD_TAG_COLUMNS.includes("cycleway:left") && ROAD_TAG_COLUMNS.includes("cycleway_left") && new Set(ROAD_TAG_COLUMNS).size === ROAD_TAG_COLUMNS.length, "both spellings of a column, once each");

if (failures) { console.error(`\n${failures} assertion(s) FAILED`); process.exit(1); }
console.log("\nall road-filter tests passed");
