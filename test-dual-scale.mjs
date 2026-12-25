// The automatic ranges of the passes' difference view (lib/dual-scale.js):
// streets in orange, free terrain in blue, each with its own range, as much of
// one as of the other left on the map. Run: node test-dual-scale.mjs
import { STREETS_RGB, TERRAIN_RGB, dualAutoRanges, dualRanges, intensity, maxAbove, reservoirRng, seenStrength } from "./lib/dual-scale.js";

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
// What renderDualPassesToDataURL leaves on the map: colour × intensity, times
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

if (failures) { console.error(`\n${failures} assertion(s) FAILED`); process.exit(1); }
console.log("\nall dual-scale tests passed");
