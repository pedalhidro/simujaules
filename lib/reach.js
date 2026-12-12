// lib/reach.js — the reach layer's arithmetic. Pure (no DOM, no state); shared
// by app/run.js, app/render.js, app/legend.js, app/bundle.js and
// test-pool-merge.mjs.
//
// Every density run already counts, per cell, how many reference points'
// searches arrived there under the run's energy limit: the engines'
// `energyCount`, the divisor of the mean-energy field (in round mode a point
// counts only when BOTH legs arrive within the limit — the same predicate as
// the mean). The page used to drop that count after the division. The reach
// layer is that count, shown as a share of the run's reference points:
//
//   reach % of a cell = 100 × count / refs
//
// `refs` is every reference point of the run, including one the engine had
// to skip (off the terrain, on a blocked cell): it arrives nowhere, so it
// honestly counts against the share.

// The merged Int32 count of the density pool, in the smallest unsigned type
// that holds 0…refs — 1 byte per cell up to 255 points, 2 up to 65 535. The
// count is kept for as long as the result is, so its size matters on a
// 100M-cell terrain. A value above `refs` cannot come out of the engines;
// it is clamped rather than wrapped, so a bad input can never read as a
// small share.
export function packReachCount(count, refs) {
  const K = Math.max(0, refs | 0);
  const N = count.length;
  const out = K <= 0xff ? new Uint8Array(N) : K <= 0xffff ? new Uint16Array(N) : new Uint32Array(N);
  for (let i = 0; i < N; i++) {
    const v = count[i];
    out[i] = v > K ? K : v > 0 ? v : 0;
  }
  return out;
}

// Compare runs: how many MORE points arrive over the free terrain than
// along the streets, per cell (never negative: a cell the streets serve
// better than the terrain reads 0, like the energy difference).
export function reachDiffCount(constrained, unconstrained) {
  const N = constrained.length;
  const out = new unconstrained.constructor(N);
  for (let i = 0; i < N; i++) {
    const d = unconstrained[i] - constrained[i];
    out[i] = d > 0 ? d : 0;
  }
  return out;
}

// One cell's share, 0…100.
export function reachPercent(count, refs) {
  return refs > 0 ? (100 * count) / refs : 0;
}

// Export: the share of each cell as a Float32 raster in percent (what a GIS
// reads directly). 0 = no reference point arrives.
export function reachPercentRaster(count, refs) {
  const N = count.length;
  const out = new Float32Array(N);
  if (!(refs > 0)) return out;
  for (let i = 0; i < N; i++) out[i] = (100 * count[i]) / refs;
  return out;
}

// Import: the count back from a percent raster and the run's number of
// reference points. Exact for any count ≤ refs ≤ 65 535 (the Float32 rounding
// of 100·c/refs is far below half a point). Returns null when the raster is
// not one this page wrote for that many points: a non-finite or out-of-range
// value, or one that is not a whole number of points.
export function reachCountFromPercent(pct, refs) {
  const K = refs | 0;
  if (!(K > 0) || K > 0xffff) return null;
  const N = pct.length;
  const out = K <= 0xff ? new Uint8Array(N) : new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    const p = pct[i];
    if (!(p >= 0 && p <= 100.0001)) return null;
    const x = (p * K) / 100;
    const c = Math.round(x);
    // Float32 rounding moves x by at most ~0.004 of a point at K = 65 535.
    if (c > K || Math.abs(x - c) > 0.01) return null;
    out[i] = c;
  }
  return out;
}
