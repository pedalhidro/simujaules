// Which of the cloud's FlatGeobufs hold a given area. Pure: no DOM, no fetch.
//
// South America is one file of each kind (amora's scripts/build-viario.py, every
// week); the rest of the world is cut into parts (amora's scripts/build-mundo.py,
// every month): a part holds what lies inside BOTH that script's PARTES box and
// the outline of its continent's extract (Geofabrik's <continent>.poly). The boxes
// below follow the two, in steps, and never leave out a street the file holds; they
// may hold some more. Too large, and a place asks for a file that has nothing for
// it, and has no streets while that file cannot be read. At a border two files are
// opened for one area: a street that crosses the cut is whole in both, and the
// reader (fgbStreamArea in app/network.js) drops the repeated one.

export const CLOUD_FILES = "https://fabdem.pedalhidrografi.co/viario/";

// part → boxes [west, south, east, north]
export const CLOUD_PARTS = {
  // The Pacific (Galápagos, Easter Island), then the continent.
  "south-america": [[-123, -60.5, -82.7, 9], [-82.7, -60.5, -23, 17]],
  "central-america": [[-100, 3, -77, 28.5], [-77, 10.9, -44.5, 28.5], [-62, 9.9, -60, 11]],
  // Hawaii and the mainland; Mexico's Pacific; the Aleutians past 180.
  "north-america-w": [[-180, 18.5, -95, 85.5], [-120, 5.5, -100, 18.5], [-100, 14.4, -95, 18.5], [170.5, 50, 180, 56.5]],
  // Mexico's border with Guatemala and Belize in steps; Florida without Cuba and
  // the Bahamas; the mainland; Greenland without Iceland.
  "north-america-e": [[-95, 14.4, -91.95, 85.5], [-91.95, 15.6, -90.3, 85.5], [-90.3, 17.75, -88.25, 85.5], [-88.25, 18.1, -85.3, 85.5],
    [-85.3, 23.9, -79.5, 85.5], [-79.5, 27.9, -42, 85.5], [-42, 58, -34, 85.5], [-34, 62.5, -25, 85.5], [-25, 66.8, -16, 85.5], [-16, 72, -5, 85.5]],
  // Without North Africa: Madeira, the mainland, Ceuta, Melilla; then the mainland
  // and the islands off Tunisia; then Crete and Cyprus, and Turkey without Syria.
  "europe-w": [[-33, 29.5, -10.5, 36], [-33, 35.9, -1.6, 82], [-1.6, 37.3, 6, 82], [-5.45, 35.7, -4.9, 36], [-3.2, 35.2, -2.1, 35.9]],
  "europe-c": [[6, 37.6, 16, 82], [11.5, 33.9, 16, 37.6]],
  "europe-e": [[16, 33.9, 34.9, 82], [34.9, 35.5, 45.5, 82]],
  "africa-w": [[-27.5, -60.5, 20, 38]],
  "africa-e": [[20, -60.5, 67, 38]],
  // Yemen and Socotra without Africa, the Red Sea in steps, the Levant without
  // Cyprus, the Caucasus, Russia from the Volga on.
  "asia-1": [[56.4, -11.3, 78, 2], [51.5, 2, 78, 12.5], [42.4, 12.5, 78, 13.7], [41.1, 13.7, 78, 15.6], [40.3, 15.6, 78, 16.8], [38.9, 16.8, 78, 19.1],
    [36.5, 19.1, 78, 23.8], [35, 23.8, 78, 26.5], [32.4, 26.5, 78, 30], [31.5, 30, 78, 34], [34.6, 34, 78, 38.1], [42.9, 38.1, 78, 41.3],
    [36.1, 41.3, 78, 47], [37.4, 47, 78, 48.5], [39.4, 48.5, 78, 85]],
  "asia-2": [[78, -11.2, 95, 85], [95, -9.2, 105, 85]],
  "asia-3": [[105, -9, 122, 85], [112, -11.9, 122, -9]],
  // Japan and Siberia; the Philippines without Palau; Indonesia without Papua New
  // Guinea and Australia; Chukotka past 180.
  "asia-4": [[122, 22, 180, 85], [131, 10, 142.1, 22], [122, 3.6, 131, 22], [122, -10.3, 141.15, 3.7], [122, -11.9, 128, -10.3], [-180, 58, -168, 78]],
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
