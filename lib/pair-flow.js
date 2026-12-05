// lib/pair-flow.js — pure helpers for the PAIR FLOW analysis (v86): which
// existing corridors carry the trips that fit an energy budget, and where the
// terrain would allow trips the network does not. No DOM, no state; shared by
// app/run.js, app/kpi.js, app/render.js and test-pair-flow.mjs.
//
// Vocabulary. A TRIP is an ordered pair of reference points (i → j, i ≠ j);
// with census sampling every reference stands for the same number of people,
// so a count of trips is a count of person pairs up to a constant. The
// density engines return the K×K MATRIX of trip energies (row i = origin i).
// A trip is WITHIN the budget B when its matrix entry is ≤ B. The engine's
// pair flow (energy-worker.js densityField `pair`) is, per cell, the number of
// within-budget trips whose optimal route crosses it.

// Trips already within `budget` in a matrix (same row orientation the engine
// produced): 1 = do not count them again. Used for the terrain scenario of a
// compare run — the trips the NETWORK already serves are excluded, so what is
// left are the trips only the terrain allows.
export function pairExcludeMask(matrix, budget) {
  const out = new Uint8Array(matrix.length);
  for (let i = 0; i < matrix.length; i++) out[i] = matrix[i] <= budget ? 1 : 0;
  return out;
}

// Rows [lo, hi) of a K-column mask, COPIED: a subarray view would make
// postMessage clone the whole K×K buffer for every pool worker.
export function maskRows(mask, K, lo, hi) {
  return mask.slice(lo * K, hi * K);
}

// Raw Uint32 trip counts → Float32 SHARE of the counted trip legs (a round
// trip has two legs: out and back). 0.02 at a cell reads "2 % of the counted
// trips ride through here". All zero when nothing was counted.
export function pairFlowShare(counts, pairCount, round) {
  const out = new Float32Array(counts.length);
  const legs = pairCount * (round ? 2 : 1);
  if (!(legs > 0)) return out;
  for (let i = 0; i < counts.length; i++) out[i] = counts[i] / legs;
  return out;
}

// count_i(E) = |{ j : mat[i·K + j] ≤ E }| over an OUTBOUND matrix — the
// number of references origin i reaches within E (itself included).
export function reachCounts(mat, K, E) {
  const counts = new Int32Array(K);
  for (let i = 0; i < K; i++) {
    let n = 0;
    const row = i * K;
    for (let j = 0; j < K; j++) if (mat[row + j] <= E) n++;
    counts[i] = n;
  }
  return counts;
}

// Network reach against the terrain's, from two count vectors of the same
// references. `efficiency` = Σ network / Σ terrain: the share of the reach the
// relief allows that the network actually delivers (1 = the network costs
// nothing; null when the terrain reaches nobody).
export function reachGap(countsNet, countsTer) {
  const K = countsNet.length;
  let sNet = 0, sTer = 0;
  for (let i = 0; i < K; i++) { sNet += countsNet[i]; sTer += countsTer[i]; }
  return {
    meanNet: K ? sNet / K : 0,
    meanTer: K ? sTer / K : 0,
    efficiency: sTer > 0 ? sNet / sTer : null,
  };
}

// The trips only the terrain allows, counted from the two OUTBOUND matrices:
// terrain entry ≤ terBudget AND network entry > netBudget. This is the upper
// bound on what any new link can add at that budget (terBudget = netBudget /
// slack keeps only trips that stay within budget on a real, less-than-ideal
// alignment). The diagonal is skipped: a reference is not a trip to itself
// (and one that lies off the network has an all-Infinity network row, its
// own entry included, which would otherwise count).
export function recoverableTrips(matNet, matTer, netBudget, terBudget) {
  const K = Math.round(Math.sqrt(matNet.length));
  if (K * K !== matNet.length || matTer.length !== matNet.length) {
    throw new Error(`recoverableTrips: expected two K×K matrices, got ${matNet.length} and ${matTer.length} entries`);
  }
  let n = 0;
  for (let i = 0; i < K; i++) {
    const row = i * K;
    for (let j = 0; j < K; j++) {
      if (j === i) continue;
      if (matTer[row + j] <= terBudget && !(matNet[row + j] <= netBudget)) n++;
    }
  }
  return n;
}
