// Which of the cloud's FlatGeobufs hold a given area. Pure: no DOM, no fetch.
//
// South America is one file of each kind (amora's scripts/build-viario.py, every
// week); the rest of the world is cut into parts (amora's scripts/build-mundo.py,
// every month). The boxes below are that script's PARTES table: change both
// together. A box covers everything its file holds, and some more, so at a border
// two files may be opened for one area: a street that crosses the cut is whole in
// both, and the reader (fgbStreamArea in app/network.js) drops the repeated one.

export const CLOUD_FILES = "https://fabdem.pedalhidrografi.co/viario/";

// part → boxes [west, south, east, north]
export const CLOUD_PARTS = {
  // The Pacific (Galápagos, Easter Island), then the continent.
  "south-america": [[-123, -60.5, -82.7, 9], [-82.7, -60.5, -23, 17]],
  "central-america": [[-100, 3, -77, 28.5], [-77, 10.9, -44.5, 28.5], [-62, 9.9, -60, 11]],
  "north-america-w": [[-180, 5.5, -95, 85.5], [170.5, 50, 180, 56.5]],
  "north-america-e": [[-95, 13.5, -86, 85.5], [-86, 24, -5, 85.5]],
  "europe-w": [[-33, 29.5, 6, 82]],
  "europe-c": [[6, 29.5, 16, 82]],
  "europe-e": [[16, 29.5, 45.5, 82]],
  "africa-w": [[-27.5, -60.5, 20, 38]],
  "africa-e": [[20, -60.5, 67, 38]],
  "asia-1": [[31.5, -13.5, 78, 85]],
  "asia-2": [[78, -13.5, 105, 85]],
  "asia-3": [[105, -13.5, 122, 85]],
  "asia-4": [[122, -13.5, 180, 85], [-180, 58, -168, 78]],
  "oceania": [[62, -57.5, 180, 26.5], [-180, -46, -104, 12]],
};

// what: "viario" | "water-areas" | "water-rivers". rect: {minX, minY, maxX, maxY}
// in degrees. The addresses to read, South America's first; none = open sea.
export function cloudFiles(what, rect) {
  return Object.keys(CLOUD_PARTS)
    .filter((part) => CLOUD_PARTS[part].some(([w, s, e, n]) =>
      rect.minX <= e && rect.maxX >= w && rect.minY <= n && rect.maxY >= s))
    .map((part) => CLOUD_FILES + (part === "south-america" ? `south-america-${what}` : `world-${what}-${part}`) + ".fgb");
}

// Tells a feature from its copy in another part: same tags, same shape. (The
// files carry no OSM id.) Corners of the coordinate list are enough: two
// different ways do not share length, first, middle and last vertex.
export function featureKey(f) {
  const flat = (f?.geometry?.coordinates || []).flat(Infinity);
  const n = flat.length, mid = (n >> 2) * 2;
  return [n, flat[0], flat[1], flat[mid], flat[mid + 1], flat[n - 2], flat[n - 1], JSON.stringify(f?.properties ?? null)].join(" ");
}
