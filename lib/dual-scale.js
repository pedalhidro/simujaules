// The automatic ranges of the difference view of the passes, where the streets
// are painted in orange and the free terrain in blue, one added to the other.
//
// One range for both (until v108) lit the blue two to four times as much: over
// free terrain the routes gather in fewer, stronger corridors and cover more
// cells, and the mean filter spreads a one-cell street thin. So each scenario
// gets its own range, and the one that would stand out has its maximum raised
// until the orange and the blue left on the map weigh the same to the eye.

export const STREETS_RGB = [255, 165, 60];
// Adds up to white with the orange: where both scenarios pass, the map is white.
export const TERRAIN_RGB = [0, 90, 195];

// How far a colour is from black, to the eye (CIELAB, D65). The orange is about
// a third stronger than the blue at the same intensity.
export function seenStrength([r, g, b]) {
  const lin = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const f = (v) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.9505);
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B);
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.089);
  return Math.hypot(116 * y - 16, 500 * (x - y), 200 * (y - z));
}

// Deterministic RNG for the percentile reservoir samplers. The auto bounds
// ("auto = p90" etc.) must be IDENTICAL across re-renders of the same field —
// with Math.random every render drew a different 100k-cell sample, so the first
// render, a style refresh, and a range reset each showed slightly different
// "auto" numbers. Fixed-seed mulberry32: same field + options → bit-identical
// bounds; statistically equivalent to Math.random for sampling.
export function reservoirRng() {
  let a = 0x9e3779b9;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SAMPLE_CAP = 100_000;
// The running sums of the mean filter leave specks where there is nothing;
// counted as cells, they would pull the percentiles down.
const SPECK = 1e-13;

export const intensity = (v, lo, hi) => (v > 0 && v < Infinity ? Math.min(1, Math.max(0, (v - lo) / (hi - lo))) : 0);

// p10 … p90 of the positive values, p90 among those above p10 (as when a
// scenario is shown alone). `cap` = p99, as far as the maximum may be raised:
// the strongest corridors stay at full colour even next to very few streets.
function ownRange(values) {
  const s = values.filter((v) => v > 0).sort();
  if (!s.length) return null;
  const at = (from, p) => s[from + Math.min(s.length - from - 1, Math.floor((s.length - from) * p / 100))];
  let lo = at(0, 10), above = 0;
  while (above < s.length && s[above] <= lo) above++;
  const hi = above < s.length ? at(above, 90) : lo;
  if (!(hi > lo)) lo = 0; // one single value: full colour, not invisible
  return { lo, hi, cap: Math.max(hi, at(0, 99)) };
}

// `a` = streets, `b` = free terrain, cell by cell (0 or not finite = nothing
// there). Returns { a: {lo, hi, top}, b: {lo, hi, top} } (top: the largest value).
// The gammas and the typed ends do not enter: an automatic end does not move
// when another knob does.
export function dualAutoRanges(a, b) {
  let maxA = 0, maxB = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] > maxA && a[i] < Infinity) maxA = a[i];
    if (b[i] > maxB && b[i] < Infinity) maxB = b[i];
  }
  const inA = (v) => (v > maxA * SPECK && v < Infinity ? v : 0);
  const inB = (v) => (v > maxB * SPECK && v < Infinity ? v : 0);
  // The two values of a cell are sampled together: where both pass, the map is
  // white and counts for neither.
  let sa = new Float32Array(SAMPLE_CAP), sb = new Float32Array(SAMPLE_CAP), seen = 0;
  const rand = reservoirRng();
  for (let i = 0; i < a.length; i++) {
    const va = inA(a[i]), vb = inB(b[i]);
    if (!va && !vb) continue;
    const j = seen < SAMPLE_CAP ? seen : Math.floor(rand() * (seen + 1));
    if (j < SAMPLE_CAP) { sa[j] = va; sb[j] = vb; }
    seen++;
  }
  const n = Math.min(seen, SAMPLE_CAP);
  sa = sa.subarray(0, n);
  sb = sb.subarray(0, n);
  const A = ownRange(sa), B = ownRange(sb);
  if (A && B) {
    const wa = seenStrength(STREETS_RGB), wb = seenStrength(TERRAIN_RGB);
    // Blue minus orange over the map. The sum of the intensities is also the
    // opacity (renderDualPassesToDataURL), so faint cells count for less.
    const blueExcess = (hiA, hiB) => {
      let sum = 0;
      for (let i = 0; i < n; i++) {
        const ta = intensity(sa[i], A.lo, hiA), tb = intensity(sb[i], B.lo, hiB);
        sum += (tb - ta) * (tb > ta ? wb : wa) * Math.min(1, ta + tb);
      }
      return sum;
    };
    const blue = blueExcess(A.hi, B.hi) > 0;
    const strong = blue ? B : A;
    const tooStrong = (hi) => (blue ? blueExcess(A.hi, hi) > 0 : blueExcess(hi, B.hi) < 0);
    if (tooStrong(strong.cap)) strong.hi = strong.cap;
    else {
      let lo = strong.hi, hi = strong.cap;
      for (let k = 0; k < 20; k++) {
        const mid = (lo + hi) / 2;
        if (tooStrong(mid)) lo = mid; else hi = mid;
      }
      strong.hi = hi;
    }
  }
  const out = (r, top) => (r ? { lo: r.lo, hi: r.hi, top } : { lo: 0, hi: 1, top });
  return { a: out(A, maxA), b: out(B, maxB) };
}

// The end of a range whose minimum was typed at or above its maximum: the
// largest value there is, so that what passes the minimum shows; with none, ten
// times the minimum (nothing shows, and the number still reads like the others).
export const maxAbove = (lo, top) => (top > lo ? top : lo > 0 ? lo * 10 : lo + 1);

// The ranges to paint with. An end typed for the streets also moves the
// terrain's, in the proportion of the two automatic maxima, unless the terrain
// has its own typed.
export function dualRanges(a, b, { userMin, userMax, userMinB, userMaxB }) {
  const auto = dualAutoRanges(a, b), k = auto.b.hi / auto.a.hi;
  const pick = (lo, hi, top) => {
    if (!Number.isFinite(lo)) lo = 0;
    return { lo, hi: Number.isFinite(hi) && hi > lo ? hi : maxAbove(lo, top) };
  };
  const A = pick(userMin ?? auto.a.lo, userMax ?? auto.a.hi, auto.a.top);
  const B = pick(
    userMinB ?? (userMin != null ? userMin * k : auto.b.lo),
    userMaxB ?? (userMax != null ? userMax * k : auto.b.hi), auto.b.top);
  return { lo: A.lo, hi: A.hi, loB: B.lo, hiB: B.hi };
}
