// lib/maxseg-coarsen.js — block-mean coarsening of a field for the max-cost
// segment search (3D). Pure; shared by app.js and test-maxseg.mjs.

// Coarse cells the search may run on — under the worker's 16 M guard.
export const MAXSEG_CELL_BUDGET = 4 * 1024 * 1024;

// The coarsening factor of a search: the LARGER of
//  - fAuto, the smallest integer factor that brings the coarse grid under the
//    cell budget (the search's cost is a fixed pass over the cells plus
//    per-start work independent of grid size, so runs stay in the seconds
//    range on any DEM; 1 on small DEMs), and
//  - the factor the user's "search cell" asks for (`cellM` metres, 0/blank =
//    none): round(cellM / minCellM). Averaging more pixels per cell smooths
//    the field the rope is laid on — parallel lanes and one-pixel noise merge
//    into one corridor — at the price of a coarser line.
// A request FINER than fAuto cannot be met (the budget wins); the result
// line states the cell actually used. `steps` ≈ path cells at the target
// length — the caller's resolution sanity check (< 4 cannot be searched).
// null when no factor fits (never on a real DEM).
export function pickMaxsegFactor(H, W, minCellM, targetLenM, cellM = 0, budget = MAXSEG_CELL_BUDGET) {
  let fAuto = 0;
  for (let f = 1; f <= 8192; f++) {
    if (Math.ceil(H / f) * Math.ceil(W / f) <= budget) { fAuto = f; break; }
  }
  if (!fAuto) return null;
  const fAsk = Number.isFinite(cellM) && cellM > 0 ? Math.max(1, Math.round(cellM / minCellM)) : 1;
  const f = Math.max(fAuto, fAsk);
  return { f, fAuto, steps: targetLenM / (f * minCellM) };
}

// Block-mean coarsening: coarse cell = mean of its allowed, finite fine cells;
// allowed iff ≥ 1 such cell.
export function coarsenFieldForMaxseg(field, mask, H, W, f) {
  const Hc = Math.ceil(H / f), Wc = Math.ceil(W / f);
  const sum = new Float64Array(Hc * Wc);
  const cnt = new Int32Array(Hc * Wc);
  for (let r = 0; r < H; r++) {
    const rowBase = r * W;
    const cBase = ((r / f) | 0) * Wc;
    for (let c = 0; c < W; c++) {
      if (!mask[rowBase + c]) continue;
      const v = field[rowBase + c];
      if (!Number.isFinite(v)) continue;
      const ci = cBase + ((c / f) | 0);
      sum[ci] += v;
      cnt[ci]++;
    }
  }
  const density = new Float32Array(Hc * Wc);
  const allowed = new Uint8Array(Hc * Wc);
  for (let i = 0; i < Hc * Wc; i++) {
    if (cnt[i] > 0) { density[i] = sum[i] / cnt[i]; allowed[i] = 1; }
  }
  return { density, allowed, Hc, Wc };
}
