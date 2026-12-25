// The difference views of the passes: the automatic ranges (lib/dual-scale.js:
// each scenario in its colour with its own range, as much of one as of the
// other left on the map) and the scenarios, views and mixed colours
// (lib/scenarios.js). Run: node test-dual-scale.mjs
import { autoRanges, intensity, maxAbove, reservoirRng, scenarioRanges, seenStrength } from "./lib/dual-scale.js";
import { DIFFERENCE_VIEWS, ENERGY_DIFFERENCE, SCENARIO_RGB, channelsOf, fieldOf, isDifference, mixInto, mixTable, suffixOf } from "./lib/scenarios.js";

const STREETS_RGB = SCENARIO_RGB.constrained, TERRAIN_RGB = SCENARIO_RGB.unconstrained, TWO = DIFFERENCE_VIEWS.difference;
const dualAutoRanges = (a, b) => { const [ra, rb] = autoRanges([a, b], TWO); return { a: ra, b: rb }; };
const dualRanges = (a, b, u) => {
  const [ra, rb] = scenarioRanges([a, b], TWO, [{ min: u.userMin, max: u.userMax }, { min: u.userMinB, max: u.userMaxB }]);
  return { lo: ra.lo, hi: ra.hi, loB: rb.lo, hiB: rb.hi };
};

let failures = 0;
const assert = (ok, what) => { console.log(`  ${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failures++; };
const near = (x, y, tol) => Math.abs(x / y - 1) <= tol;

// A long-tailed field: `n` cells lit, the strongest `scale` times the weakest.
const rand = reservoirRng();
function field(N, share, unit) {
  const f = new Float32Array(N);
  for (let i = 0; i < N; i++) if (rand() < share) f[i] = unit * Math.exp(9 * rand() ** 2);
  return f;
}
// What renderScenarioPasses leaves on the map: colour × intensity, times
// the opacity, one hue against the other.
function seen(a, b, r) {
  let orange = 0, blue = 0;
  for (let i = 0; i < a.length; i++) {
    const ta = intensity(a[i], r.a.lo, r.a.hi), tb = intensity(b[i], r.b.lo, r.b.hi), d = (tb - ta) * Math.min(1, ta + tb);
    if (d > 0) blue += d * seenStrength(TERRAIN_RGB); else orange -= d * seenStrength(STREETS_RGB);
  }
  return { orange, blue, ratio: blue / orange };
}

console.log("colours");
assert(STREETS_RGB.every((v, i) => v + TERRAIN_RGB[i] === 255), "orange and blue add up to white");
assert(Math.abs(seenStrength([255, 255, 255]) - 100) < 0.2 && seenStrength([0, 0, 0]) < 1e-9, "white is 100, black is 0");
assert(near(seenStrength(STREETS_RGB) / seenStrength(TERRAIN_RGB), 1.36, 0.01), "at the same intensity the orange is about a third stronger than the blue");

console.log("balance");
{
  const N = 90_000;
  const streets = field(N, 0.35, 1e-12), terrain = field(N, 0.9, 3e-12);
  const r = dualAutoRanges(streets, terrain);
  const s = seen(streets, terrain, r);
  assert(near(s.ratio, 1, 0.01), `terrain with more and stronger cells: blue/orange ${s.ratio.toFixed(3)}`);
  // One range for both, as until v108.
  const all = Float32Array.from([...streets, ...terrain].filter((v) => v > 0)).sort();
  const one = { lo: all[Math.floor(all.length * 0.1)], hi: all[Math.floor(all.length * 0.9)] };
  const old = seen(streets, terrain, { a: one, b: one });
  assert(old.ratio > 3, `the same fields on one range: blue/orange ${old.ratio.toFixed(1)}`);
  const wide = field(N, 0.7, 1e-12), back = dualAutoRanges(wide, streets), t = seen(wide, streets, back);
  assert(near(t.ratio, 1, 0.01) && back.a.hi > back.b.hi, `streets with more cells than the terrain: blue/orange ${t.ratio.toFixed(3)}`);
  const lit = Float32Array.from(streets.filter((v) => v > 0)).sort();
  assert(near(r.a.lo, lit[Math.floor(lit.length * 0.1)], 0.02) && r.a.hi <= lit[Math.floor(lit.length * 0.92)], "the weaker colour keeps its own p10 … p90");
  const again = dualAutoRanges(streets, terrain);
  assert(JSON.stringify(again) === JSON.stringify(r), "the same fields give the same ranges");
}
{
  // More cells than the sample holds.
  const N = 400_000, streets = field(N, 0.35, 1e-12), terrain = field(N, 0.9, 3e-12);
  const s = seen(streets, terrain, dualAutoRanges(streets, terrain));
  assert(near(s.ratio, 1, 0.05), `sampled, 400,000 cells: blue/orange ${s.ratio.toFixed(3)}`);
}
{
  // Very few streets: the terrain must not be put out to match them.
  const N = 90_000, streets = field(N, 0.002, 1e-12), terrain = field(N, 0.9, 1e-12);
  const r = dualAutoRanges(streets, terrain), lit = Float32Array.from(terrain.filter((v) => v > 0)).sort();
  assert(r.b.hi === lit[Math.floor(lit.length * 0.99)], "the maximum is raised to p99 at the most");
}

console.log("edges");
{
  const zero = new Float32Array(50), one = new Float32Array(50).fill(3), few = Float32Array.from({ length: 50 }, (_, i) => (i < 5 ? i + 1 : 0));
  const fine = (r) => [r.a, r.b].every((x) => Number.isFinite(x.lo) && x.hi > x.lo);
  assert(fine(dualAutoRanges(zero, zero)) && fine(dualAutoRanges(few, zero)) && fine(dualAutoRanges(zero, few)), "nothing in one or both: still a range");
  const r = dualAutoRanges(one, few);
  assert(fine(r) && intensity(3, r.a.lo, r.a.hi) > 0, "one single value everywhere is painted, not lost");
  const specks = Float32Array.from(few, (v) => v || 1e-17);
  assert(JSON.stringify(dualAutoRanges(specks, one)) === JSON.stringify(dualAutoRanges(few, one)), "the specks the mean filter leaves count as nothing");
  const holes = Float32Array.from(few, (v, i) => (i === 40 ? Infinity : i === 41 ? NaN : v));
  assert(JSON.stringify(dualAutoRanges(holes, one)) === JSON.stringify(dualAutoRanges(few, one)) && intensity(Infinity, 0, 1) === 0 && intensity(NaN, 0, 1) === 0, "infinite and missing values count as nothing");
}

console.log("typed ends");
{
  const N = 20_000, a = field(N, 0.35, 1e-12), b = field(N, 0.9, 3e-12);
  const auto = dualRanges(a, b, {}), free = dualAutoRanges(a, b);
  assert(auto.lo === free.a.lo && auto.hi === free.a.hi && auto.loB === free.b.lo && auto.hiB === free.b.hi, "nothing typed: the automatic ranges");
  const dim = dualRanges(a, b, { userMax: auto.hi * 4 });
  assert(dim.hi === auto.hi * 4 && near(dim.hiB, auto.hiB * 4, 1e-12) && dim.lo === auto.lo && dim.loB === auto.loB, "the streets' maximum typed: the terrain's follows in proportion");
  const both = dualRanges(a, b, { userMin: 1e-12, userMax: 5e-10, userMinB: 1e-12, userMaxB: 5e-10 });
  assert(both.lo === 1e-12 && both.hi === 5e-10 && both.loB === 1e-12 && both.hiB === 5e-10, "all four typed: exactly those, one scale for both if wanted");
  const terr = dualRanges(a, b, { userMaxB: 7e-10 });
  assert(terr.hiB === 7e-10 && terr.hi === auto.hi && terr.loB === auto.loB, "only the terrain's typed: the streets stay automatic");
  const low = dualRanges(a, b, { userMin: 1 });
  assert(low.hi > low.lo && low.hiB > low.loB, "a minimum above the maximum still gives a range");
  // A minimum between the automatic maximum and the largest value: what passes
  // it is painted (before v110 the maximum became the minimum + 1, and the
  // whole colour went away).
  const min = auto.hiB * 1.01, top = b.reduce((m, v) => Math.max(m, v), 0);
  const peaks = dualRanges(a, b, { userMinB: min });
  assert(top > min && peaks.loB === min && peaks.hiB === top && intensity(top, peaks.loB, peaks.hiB) === 1, "a minimum above the automatic maximum leaves the peaks in sight");
  assert(maxAbove(1e-7, 1e-9) === 1e-6 && maxAbove(0, 0) === 1, "nothing above the minimum: ten times it");
}

console.log("three scenarios");
{
  // Painted apart from the library's own count: the pixel (colour × intensity,
  // opacity), taken back to what each scenario adds to it.
  const three = DIFFERENCE_VIEWS["difference-all"], mix = mixTable(three);
  const seen3 = (f, r) => {
    const seen = [0, 0, 0];
    for (let i = 0; i < f[0].length; i++) {
      const t = f.map((x, k) => intensity(x[i], r[k].lo, r[k].hi)), order = [0, 1, 2].sort((a, b) => t[b] - t[a]), opacity = Math.min(1, t[0] + t[1] + t[2]);
      const one = (t[order[0]] - t[order[1]]) * seenStrength(SCENARIO_RGB[three[order[0]]]) * opacity;
      const pair = (t[order[1]] - t[order[2]]) * seenStrength(mix[(1 << order[0]) | (1 << order[1])]) * opacity;
      seen[order[0]] += one + pair; seen[order[1]] += pair;
    }
    return seen;
  };
  const N = 120_000, all = field(N, 0.35, 1e-12), cycling = Float32Array.from(all, (v) => (rand() < 0.8 ? v * 1.3 : 0)), terrain = field(N, 0.9, 3e-12);
  const f = [all, cycling, terrain], r = autoRanges(f, three), s = seen3(f, r), top = Math.max(...s), low = Math.min(...s);
  assert(top / low < 1.06, `as much of each: ${s.map((v) => (v / low).toFixed(3)).join(" / ")}`);
  assert(r.every((x) => x.hi > x.lo && x.lo > 0), "each with its own range");
  const own = scenarioRanges(f, three, [{ max: r[0].hi * 2 }, {}, { max: 7e-10 }]);
  assert(own[0].hi === r[0].hi * 2 && near(own[1].hi, r[1].hi * 2, 1e-12) && own[2].hi === 7e-10 && own[2].lo === r[2].lo, "a maximum typed for the first takes along those without their own");
  const none = new Float32Array(N);
  assert(autoRanges([all, none, terrain], three).every((x) => Number.isFinite(x.lo) && x.hi > x.lo), "one of the three with nothing: still a range");
}

console.log("views and colours");
{
  const px = (view, t) => mixInto([0, 0, 0], t, mixTable(channelsOf(view))).map(Math.round).join();
  const white = "255,255,255", orange = STREETS_RGB.join(), green = SCENARIO_RGB.cycling.join(), blue = TERRAIN_RGB.join();
  for (const [view, channels] of Object.entries(DIFFERENCE_VIEWS)) {
    const only = channels.map((_, k) => channels.map((_, j) => (j === k ? 1 : 0)));
    assert(px(view, channels.map(() => 1)) === white, `${view}: white where all pass`);
    assert(only.every((t, k) => px(view, t) === SCENARIO_RGB[channels[k]].join()), `${view}: each alone in its own colour`);
    assert(px(view, channels.map(() => 0)) === "0,0,0", `${view}: nothing where none passes`);
  }
  assert(px("difference", [0.5, 0.25]) === STREETS_RGB.map((v, i) => Math.round(0.5 * v + 0.25 * TERRAIN_RGB[i])).join(), "orange and blue: the sum of the two colours, as before the third scenario");
  const seven = [1, 2, 3, 4, 5, 6, 7].map((m) => px("difference-all", [m & 1, (m >> 1) & 1, m >> 2]));
  assert(new Set(seven).size === 7 && seven[0] === orange && seven[1] === green && seven[3] === blue && seven[6] === white, "all three: seven colours, one per combination");
  assert(px("difference-all", [0.6, 0.6, 0.6]) === "153,153,153", "all three alike and weaker: the same white, dimmer");
  assert(JSON.stringify(["constrained", "cycling", "unconstrained"].map((s) => [channelsOf(s), isDifference(s), fieldOf(s)])) ===
    JSON.stringify([["constrained"], ["cycling"], ["unconstrained"]].map((c) => [c, false, c[0]])), "a scenario alone is its own only channel");
  assert(Object.keys(DIFFERENCE_VIEWS).every((v) => isDifference(v) && ENERGY_DIFFERENCE[fieldOf(v)]), "every difference view has an energy difference to show");
  assert(["constrained", "cycling", "unconstrained"].map((k) => suffixOf(DIFFERENCE_VIEWS["difference-all"], k)).join() === ",-c,-b" &&
    suffixOf(DIFFERENCE_VIEWS["difference-cycling"], "cycling") === "", "the first channel answers to 3C.a's fields, the others to their own");
}

if (failures) { console.error(`\n${failures} assertion(s) FAILED`); process.exit(1); }
console.log("\nall dual-scale tests passed");
