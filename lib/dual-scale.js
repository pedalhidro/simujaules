// The automatic ranges of the difference views of the passes, where each
// scenario is painted in its own colour (lib/scenarios.js).
//
// One range for all (until v108) lit the terrain's blue two to four times as
// much as the streets' orange: over free terrain the routes gather in fewer,
// stronger corridors and cover more cells, and the mean filter spreads a
// one-cell street thin. So each scenario gets its own range, and those that
// would stand out have their maximum raised until every colour left on the map
// weighs the same to the eye.
import { mixTable } from "./scenarios.js";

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

// How much of each channel is seen: `samples[k][i]` is painted with the range
// `ranges[k]`. Where all the view's scenarios pass the map is white and counts
// for none; what two of three share counts for both. The sum of the
// intensities is also the opacity (renderScenarioPasses), so faint cells count
// for less.
export function seenPerChannel(samples, ranges, strength) {
  const n = samples.length, all = (1 << n) - 1, seen = new Array(n).fill(0), t = new Array(n);
  for (let i = 0; i < samples[0].length; i++) {
    let sum = 0;
    for (let k = 0; k < n; k++) sum += t[k] = ranges[k] ? intensity(samples[k][i], ranges[k].lo, ranges[k].hi) : 0;
    if (!sum) continue;
    const opacity = Math.min(1, sum);
    for (let step = 0, mask = 0; step < n - 1; step++) {
      let k = -1, next = 0;
      for (let j = 0; j < n; j++) if (!(mask & (1 << j)) && (k < 0 || t[j] > t[k])) k = j;
      mask |= 1 << k;
      for (let j = 0; j < n; j++) if (!(mask & (1 << j)) && t[j] > next) next = t[j];
      const w = (t[k] - next) * strength[mask] * opacity;
      if (w > 0 && mask !== all) for (let j = 0; j < n; j++) if (mask & (1 << j)) seen[j] += w;
      if (!next) break;
    }
  }
  return seen;
}

// `fields`: the passes of each of `channels`, cell by cell (0 or not finite =
// nothing there). Returns [{ lo, hi, top }] (top: the largest value). The
// gammas and the typed ends do not enter: an automatic end does not move when
// another knob does.
export function autoRanges(fields, channels) {
  const n = fields.length, len = fields[0].length;
  const top = fields.map((f) => { let m = 0; for (let i = 0; i < len; i++) if (f[i] > m && f[i] < Infinity) m = f[i]; return m; });
  // The values of a cell are sampled together: where the scenarios coincide
  // decides what is seen.
  const cap = n > 2 ? SAMPLE_CAP * 0.4 : SAMPLE_CAP; // three take several rounds
  let samples = fields.map(() => new Float32Array(cap)), lit = 0;
  const rand = reservoirRng(), v = new Array(n);
  for (let i = 0; i < len; i++) {
    let any = false;
    for (let k = 0; k < n; k++) {
      const x = fields[k][i];
      v[k] = x > top[k] * SPECK && x < Infinity ? x : 0;
      if (v[k]) any = true;
    }
    if (!any) continue;
    const j = lit < cap ? lit : Math.floor(rand() * (lit + 1));
    if (j < cap) for (let k = 0; k < n; k++) samples[k][j] = v[k];
    lit++;
  }
  samples = samples.map((s) => s.subarray(0, Math.min(lit, cap)));
  const own = samples.map(ownRange), live = own.flatMap((r, k) => (r ? [k] : []));
  if (live.length > 1) {
    const strength = mixTable(channels).map(seenStrength), base = own.map((r) => r && r.hi);
    const first = seenPerChannel(samples, own, strength);
    const weak = live.reduce((a, k) => (first[k] < first[a] ? k : a));
    // The weakest keeps its own range; the others come down to it. With three,
    // moving one moves what is seen of the others: a few rounds settle it.
    const others = live.filter((k) => k !== weak).sort((a, b) => first[b] - first[a]);
    for (let round = 0; round < (others.length > 1 ? 3 : 1); round++) {
      for (const k of others) {
        const r = own[k];
        const tooStrong = (hi) => { r.hi = hi; const s = seenPerChannel(samples, own, strength); return s[k] > s[weak]; };
        let hi = r.cap;
        if (!tooStrong(r.cap)) {
          let lo = base[k];
          for (let step = 0; step < (others.length > 1 ? 12 : 20); step++) {
            const mid = (lo + hi) / 2;
            if (tooStrong(mid)) lo = mid; else hi = mid;
          }
        }
        r.hi = hi;
      }
    }
  }
  return own.map((r, k) => (r ? { lo: r.lo, hi: r.hi, top: top[k] } : { lo: 0, hi: 1, top: top[k] }));
}

// The end of a range whose minimum was typed at or above its maximum: the
// largest value there is, so that what passes the minimum shows; with none, ten
// times the minimum (nothing shows, and the number still reads like the others).
export const maxAbove = (lo, top) => (top > lo ? top : lo > 0 ? lo * 10 : lo + 1);

// The ranges to paint with: [{ lo, hi }]. `typed[k]` = { min, max } (null =
// automatic). An end typed for the first channel also moves the others', in the
// proportion of the automatic maxima, unless they have their own typed.
export function scenarioRanges(fields, channels, typed) {
  const auto = autoRanges(fields, channels);
  return auto.map((a, k) => {
    const by = k ? a.hi / auto[0].hi : 1, own = typed[k] || {}, main = typed[0] || {};
    let lo = own.min ?? (main.min != null ? main.min * by : a.lo);
    const hi = own.max ?? (main.max != null ? main.max * by : a.hi);
    if (!Number.isFinite(lo)) lo = 0;
    return { lo, hi: Number.isFinite(hi) && hi > lo ? hi : maxAbove(lo, a.top) };
  });
}
