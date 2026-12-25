// "Leave out main roads without cycling infrastructure" (group 1B): which ways
// of a street pull or file stay out. Pure functions over OSM tags, shared by the
// Overpass pull, the FlatGeobuf pull and the .gpkg loader (app/network.js).
//
// Main roads: highway = motorway, trunk or primary, and their ramps (_link): a
// ramp left alone leads nowhere.
//
// Cycling infrastructure: the values amora's "Cicloinfra OSM" layer counts
// (CYCLEWAY_LANE_VALUES in its build-viario.py: lane, track, shared lane, bus
// lane shared with bicycles), or a road signed for bicycles
// (bicycle=designated). bicycle=yes only says it is allowed. A cycleway mapped
// as a way of its own (cycleway=separate) stays in by itself, as
// highway=cycleway; the road beside it goes.

const MAIN = /^(motorway|trunk|primary)(_link)?$/;
const LANES = new Set(["lane", "track", "opposite_lane", "opposite_track", "shared_lane", "share_busway"]);
const CYCLEWAY_KEYS = ["cycleway", "cycleway:left", "cycleway:right", "cycleway:both"];

// Every tag the rule reads. GDAL writes "cycleway:left" as "cycleway_left".
const KEYS = ["highway", "bicycle", ...CYCLEWAY_KEYS];
export const ROAD_TAG_COLUMNS = [...new Set(KEYS.flatMap((k) => [k, k.replace(":", "_")]))];

// `tag(key)`: the way's value for that key, or null. True: leave the way out.
export function isMainRoadWithoutCycling(tag) {
  const get = (k) => tag(k) ?? tag(k.replace(":", "_"));
  // OSM packs several values in one tag with ";".
  const values = (k) => String(get(k) ?? "").split(";").map((v) => v.trim());
  if (!values("highway").some((v) => MAIN.test(v))) return false;
  if (values("bicycle").includes("designated")) return false;
  return !CYCLEWAY_KEYS.some((k) => values(k).some((v) => LANES.has(v)));
}

// Can the rule be applied to a source with these columns? It needs the road type
// and somewhere to read the cycling tags from ("other_tags" is where GDAL packs
// the tags that got no column of their own). Without them every main road would
// look like one with no cycling infrastructure, or none would look like one.
export function canTellRoads(columns) {
  const has = new Set(columns);
  if (has.has("other_tags")) return true;
  return has.has("highway") && CYCLEWAY_KEYS.some((k) => has.has(k) || has.has(k.replace(":", "_")));
}
