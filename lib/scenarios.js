// The scenarios a comparison puts side by side — the free terrain, all the
// streets and the cycling streets (all minus the main roads without cycling
// infrastructure, lib/road-filter.js) — and the views that show them: one
// alone, or a difference between two or all three. The keys are the values of
// #energy-source and of the result's own maps (energyAlt, passesAlt, reach).

// Each scenario keeps its colour in every view and on its route.
export const SCENARIO_RGB = {
  constrained: [255, 165, 60],  // all the streets: orange
  cycling: [40, 165, 95],       // the cycling streets: green
  unconstrained: [0, 90, 195],  // free terrain: blue; with the orange, white
};
export const cssOf = (key) => `rgb(${SCENARIO_RGB[key].join(", ")})`;

// The passes painted together in each difference view. The first one is the
// view's main channel: 3C.a's fields, the segment search, the route on top.
export const DIFFERENCE_VIEWS = {
  "difference-all": ["constrained", "cycling", "unconstrained"],
  difference: ["constrained", "unconstrained"],
  "difference-cycling": ["cycling", "unconstrained"],
  "difference-streets": ["constrained", "cycling"],
};
export const isDifference = (sel) => Object.hasOwn(DIFFERENCE_VIEWS, sel);
export const channelsOf = (sel) => DIFFERENCE_VIEWS[sel] || [sel];
// Which of the controls of 3C a channel answers to: the main channel's have no
// suffix, the terrain's "-b", the cycling streets' "-c".
export const suffixOf = (channels, key) =>
  (key === channels[0] ? "" : key === "unconstrained" ? "-b" : "-c");

// The energy and reach differences: [the one that costs more, the other]. With
// all three on the map the colour is the widest one, first to last.
export const ENERGY_DIFFERENCE = {
  difference: ["constrained", "unconstrained"],
  "difference-cycling": ["cycling", "unconstrained"],
  "difference-streets": ["cycling", "constrained"],
};
export const fieldOf = (sel) => (sel === "difference-all" ? "difference-cycling" : sel);

// What the map shows where scenarios coincide: white where all of the view's
// do. With three, the pairs have colours of their own, chosen so that the seven
// stay apart to the eye, also with red-green colour-blindness (the closest two,
// pink and light blue, differ by 26 in CIELAB; every single one by 31 or more).
const BOTH_STREETS = [232, 250, 150]; // light yellow
const STREETS_AND_TERRAIN = [225, 85, 165]; // pink: where only a main road follows the terrain's way
const CYCLING_AND_TERRAIN = [70, 200, 235]; // light blue
const WHITE = [255, 255, 255];

// mix[mask]: the colour of a set of channels, bit k = the k-th channel.
export function mixTable(channels) {
  const mix = [[0, 0, 0]];
  for (let mask = 1; mask < 1 << channels.length; mask++) {
    const set = channels.filter((_, k) => mask & (1 << k));
    mix.push(set.length === channels.length && set.length > 1 ? WHITE
      : set.length === 1 ? SCENARIO_RGB[set[0]]
      : !set.includes("unconstrained") ? BOTH_STREETS
      : set.includes("cycling") ? CYCLING_AND_TERRAIN : STREETS_AND_TERRAIN);
  }
  return mix;
}

// The colour of one cell from the channels' intensities (0 … 1), into `out`:
// what the strongest has above the next is its own colour, what the two
// strongest share above the third is the pair's, and what all share is white.
// For the orange and the blue, which add up to white, that is their sum.
export function mixInto(out, t, mix) {
  let mask = 0;
  out[0] = out[1] = out[2] = 0;
  for (let step = 0; step < t.length; step++) {
    let k = -1;
    for (let j = 0; j < t.length; j++) if (!(mask & (1 << j)) && (k < 0 || t[j] > t[k])) k = j;
    if (t[k] <= 0) break;
    mask |= 1 << k;
    let next = 0;
    for (let j = 0; j < t.length; j++) if (!(mask & (1 << j)) && t[j] > next) next = t[j];
    const w = t[k] - next, c = mix[mask];
    if (w > 0) { out[0] += w * c[0]; out[1] += w * c[1]; out[2] += w * c[2]; }
  }
  return out;
}
