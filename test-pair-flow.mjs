// Tests for lib/pair-flow.js — the pure half of the PAIR FLOW analysis (v86) —
// and for what the app builds from it and the engine together.
//
// Part 1: the helpers on hand-made matrices (exclusion mask, row slicing,
//         shares, reach counts, the network-vs-terrain gap, recoverable trips).
// Part 2: the compare run the app performs (app/run.js startDensityCompare),
//         replayed on the real engine: scenario A = a street network cut into
//         a hilly DEM, scenario B = the free terrain with A's served trips
//         excluded. Asserts the identities that tie the two FIELDS to the two
//         MATRICES — if any of them broke, the map and the KPI lines would
//         tell different stories about the same run:
//   (a) trips counted on the network  = matrix entries within the budget;
//   (b) trips counted as latent demand = recoverableTrips() of the matrices;
//   (c) no trip is counted in both (the exclusion removes the served trips
//       and only them), and both fit K·(K−1);
//   (d) at a reference's own cell the flow is exactly the trips that start
//       or end there (every counted trip crosses both of its ends);
//   (e) a larger slack never adds latent trips; slack 1 is the plain gap;
//   (f) the terrain never does worse than the network (efficiency ≤ 1);
//   (g) the terrain's own within-budget count (v90, the second count of the
//       terrain run) = the terrain matrix's entries within the budget
//       = served by the network + latent at slack 1, and leaves the latent
//       count untouched.
// The engine's own invariants (flow ≡ brute-force route tracing, pooled ≡
// single, 16 directions) are in test-worker-pool.mjs, section 6.
// Run: node test-pair-flow.mjs
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import {
  maskRows, pairExcludeMask, pairFlowShare, reachCounts, reachGap, recoverableTrips,
} from "./lib/pair-flow.js";

const here = dirname(fileURLToPath(import.meta.url));

let failures = 0;
function assert(cond, label) {
  console.log(`  ${cond ? "✓" : "✗ FAIL:"} ${label}`);
  if (!cond) failures++;
}
const throws = (fn) => { try { fn(); return false; } catch { return true; } };
const INF = Infinity;

// ---------------------------------------------------------------------------
console.log("1. helpers");
{
  // 3 references. Row = origin.
  const net = new Float32Array([
    0,   50,  INF,
    60,  0,   120,
    INF, 110, 0,
  ]);
  const ter = new Float32Array([
    0,  40, 70,
    45, 0,  90,
    80, 85, 0,
  ]);

  const ex = pairExcludeMask(net, 60);
  assert(ex instanceof Uint8Array && ex.join() === "1,1,0,1,1,0,0,0,1",
    "pairExcludeMask: 1 where the entry is within the budget (inclusive), 0 beyond and at Infinity");
  assert(pairExcludeMask(new Float32Array([NaN, 0, 5]), 5).join() === "0,1,1",
    "pairExcludeMask: NaN is never within the budget");

  const rows = maskRows(ex, 3, 1, 3);
  assert(rows.join() === "1,1,0,0,0,1" && rows.buffer !== ex.buffer,
    "maskRows: rows [lo, hi) as a COPY (own buffer — a view would clone the whole mask per worker)");
  assert(maskRows(ex, 3, 2, 2).length === 0, "maskRows: empty range → empty mask");

  const counts = new Uint32Array([0, 3, 6, 12]);
  const share = pairFlowShare(counts, 12, false);
  assert(share instanceof Float32Array && share.join() === "0,0.25,0.5,1",
    "pairFlowShare: counts ÷ counted trips");
  assert(pairFlowShare(counts, 12, true).join() === "0,0.125,0.25,0.5",
    "pairFlowShare: a round trip has two legs — counts ÷ (2 × trips)");
  assert(pairFlowShare(counts, 0, false).every((v) => v === 0),
    "pairFlowShare: nothing counted → all zero (no division by zero)");

  const cNet = reachCounts(net, 3, 60), cTer = reachCounts(ter, 3, 60);
  assert(cNet.join() === "2,2,1" && cTer.join() === "2,2,1",
    "reachCounts: references within E per origin, itself included");
  const cNet100 = reachCounts(net, 3, 100), cTer100 = reachCounts(ter, 3, 100);
  assert(cNet100.join() === "2,2,1" && cTer100.join() === "3,3,3", "reachCounts at a larger E");

  const gap = reachGap(cNet100, cTer100);
  assert(Math.abs(gap.meanNet - 5 / 3) < 1e-12 && gap.meanTer === 3 && Math.abs(gap.efficiency - 5 / 9) < 1e-12,
    "reachGap: mean reach on each scenario, efficiency = Σ network ÷ Σ terrain");
  assert(reachGap(new Int32Array(3), new Int32Array(3)).efficiency === null,
    "reachGap: the terrain reaches nobody → efficiency null, not NaN");

  // Within 100 on the terrain and beyond 100 on the network:
  // 0→2 (70 vs ∞), 1→2 (90 vs 120), 2→0 (80 vs ∞), 2→1 (85 vs 110).
  assert(recoverableTrips(net, ter, 100, 100) === 4, "recoverableTrips: terrain within, network beyond");
  // Slack 1.25 → the terrain budget drops to 80: only 0→2 and 2→0 are left.
  assert(recoverableTrips(net, ter, 100, 80) === 2, "recoverableTrips: a tighter terrain budget keeps fewer");
  assert(recoverableTrips(net, ter, 1e9, 1e9) === 2,
    "recoverableTrips: only the trips the network cannot make at all survive a huge budget");

  // A reference OFF the network: its whole network row is Infinity, the
  // diagonal included. It is still not a trip to itself.
  const netOff = new Float32Array([0, 50, INF, 60, 0, INF, INF, INF, INF]);
  assert(recoverableTrips(netOff, ter, 100, 100) === 4,
    "recoverableTrips: the diagonal never counts, even for a reference off the network");
  assert(throws(() => recoverableTrips(net, ter.subarray(0, 4), 1, 1)) &&
         throws(() => recoverableTrips(new Float32Array(5), new Float32Array(5), 1, 1)),
    "recoverableTrips: refuses matrices that are not the same K×K");
}

// ---------------------------------------------------------------------------
// The JS engine, hosted like test-worker-pool.mjs does.
function loadWorker() {
  const src = readFileSync(join(here, "energy-worker.js"), "utf8");
  const messages = [];
  let settle = null;
  const sandbox = {
    postMessage: (m) => {
      messages.push(m);
      if (settle && (m.kind === "done" || m.kind === "error")) settle();
    },
    self: {}, performance, console,
  };
  new Function(...Object.keys(sandbox), src)(...Object.values(sandbox));
  return async (msg) => {
    messages.length = 0;
    const finished = new Promise((r) => (settle = r));
    sandbox.self.onmessage({ data: msg });
    await finished;
    const err = messages.find((m) => m.kind === "error");
    if (err) throw new Error("worker error: " + err.message);
    return messages.find((m) => m.kind === "done");
  };
}
const run = loadWorker();

// A hilly DEM and a sparse street grid cut into it: the network forces
// detours, so some trips fit the budget on the terrain and not on the streets.
const H = 96, W = 120, N = H * W;
const height = new Float32Array(N);
for (let r = 0; r < H; r++)
  for (let c = 0; c < W; c++)
    height[r * W + c] = 760 + 35 * Math.sin(r * 0.11) * Math.cos(c * 0.09) + 12 * Math.sin(r * 0.31 + c * 0.23);
const mask = new Uint8Array(N).fill(1);
const streetRows = [8, 47, 88], streetCols = [10, 58, 109];
const network = new Uint8Array(N);
for (const r of streetRows) for (let c = streetCols[0]; c <= streetCols[2]; c++) network[r * W + c] = 1;
for (const c of streetCols) for (let r = streetRows[0]; r <= streetRows[2]; r++) network[r * W + c] = 1;
const cost = { aRoll: 1, aAero: 0.5, beta: 30, climbThr: 0.05, abRatio: 0.05, epsOffset: 0.13 };
// On streets, away from the intersections so trips have a real detour to make.
const refs = [[8, 30], [8, 85], [47, 20], [47, 95], [88, 34], [88, 80], [30, 58], [70, 10], [65, 109]];
const K = refs.length;
const cells = Int32Array.from(refs, ([r, c]) => r * W + c);
if (!refs.every(([r, c]) => network[r * W + c])) throw new Error("fixture: every reference must sit on a street");

const scenario = (dmode, useNetwork, pairBudget, pairExclude, pairBudget2 = 0) => run({
  kind: "run", H, W, dx: 30, dy: 30, cost,
  height: new Float32Array(height), mask: new Uint8Array(mask),
  networkMask: useNetwork ? new Uint8Array(network) : null,
  wantDensity: true, refPoints: refs, densityMode: dmode, mode: dmode,
  densityPartial: true, goalR: -1, goalC: -1,
  wantMatrix: true, matrixCells: new Int32Array(cells), pairBudget, pairExclude, pairBudget2,
});

// Trips within `budget` in a matrix, in the engine's own row orientation
// (row k = the search from reference k), the diagonal left out.
const within = (mat, budget) => {
  let n = 0;
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) if (i !== j && mat[i * K + j] <= budget) n++;
  return n;
};

for (const dmode of ["from", "to", "round"]) {
  console.log(`2. compare run on the engine — mode=${dmode}`);
  // A budget that splits the trips: the median of the terrain's finite
  // off-diagonal energies, so both sides of every comparison are populated.
  const probe = await scenario(dmode, false, 0, null);
  const finite = [];
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) if (i !== j) finite.push(probe.matrix[i * K + j]);
  finite.sort((a, b) => a - b);
  const B = finite[finite.length >> 1];
  const slack = 1.15;

  const A = await scenario(dmode, true, B, null);
  const exclude = pairExcludeMask(A.matrix, B);
  const Bt = await scenario(dmode, false, B / slack, exclude);

  const servedByNet = within(A.matrix, B);
  assert(A.pairCount === servedByNet,
    `(a) network trips counted (${A.pairCount}) = matrix entries within ${B.toFixed(1)} kJ (${servedByNet})`);
  const rec = recoverableTrips(A.matrix, Bt.matrix, B, B / slack);
  assert(Bt.pairCount === rec, `(b) latent trips counted (${Bt.pairCount}) = recoverableTrips of the two matrices (${rec})`);
  assert(A.pairCount > 0 && Bt.pairCount > 0,
    "    the fixture has both: trips the network serves and trips only the terrain allows");
  assert(A.pairCount + Bt.pairCount <= K * (K - 1), "(c) served + latent ≤ K·(K−1)");
  // The exclusion takes out exactly the served trips: against the same
  // terrain run WITHOUT it, the count drops by the trips that are within the
  // budget on both, and no cell's flow goes up.
  const Bfree = await scenario(dmode, false, B / slack, null);
  let servedBoth = 0;
  for (let i = 0; i < K; i++) for (let j = 0; j < K; j++)
    if (i !== j && A.matrix[i * K + j] <= B && Bt.matrix[i * K + j] <= B / slack) servedBoth++;
  let grew = 0;
  for (let i = 0; i < N; i++) if (Bt.pairFlow[i] > Bfree.pairFlow[i]) grew++;
  assert(Bfree.pairCount - Bt.pairCount === servedBoth && grew === 0,
    `(c) no trip is both served and latent: the exclusion removes the ${servedBoth} served trips and nothing else`);

  // (d) the flow at each reference's own cell, against the matrices.
  const legs = dmode === "round" ? 2 : 1;
  const endsOk = (res, counted) => {
    for (let i = 0; i < K; i++) {
      let n = 0;
      for (let j = 0; j < K; j++) {
        if (j === i) continue;
        if (counted(i, j)) n++; // a trip of row i: it leaves / returns to cell i
        if (counted(j, i)) n++; // a trip of row j that ends at cell i
      }
      if (res.pairFlow[cells[i]] !== n * legs) return false;
    }
    return true;
  };
  assert(endsOk(A, (i, j) => A.matrix[i * K + j] <= B),
    "(d) network flow at a reference's cell = the trips that start or end there");
  assert(endsOk(Bt, (i, j) => !exclude[i * K + j] && Bt.matrix[i * K + j] <= B / slack),
    "(d) latent flow at a reference's cell = the latent trips that start or end there");
  const share = pairFlowShare(A.pairFlow, A.pairCount, dmode === "round");
  let maxShare = 0;
  for (let i = 0; i < N; i++) if (share[i] > maxShare) maxShare = share[i];
  assert(maxShare > 0 && maxShare <= 1, `    the share field stays within (0, 1] (max ${maxShare.toFixed(3)})`);
  let offNet = 0;
  for (let i = 0; i < N; i++) if (A.pairFlow[i] && !network[i]) offNet++;
  assert(offNet === 0, "    the network scenario's flow never leaves the network");

  // (e) slack: monotone, and slack 1 is the plain gap between the matrices.
  const B1 = await scenario(dmode, false, B, exclude);
  const B2 = await scenario(dmode, false, B / 1.6, exclude);
  assert(B1.pairCount >= Bt.pairCount && Bt.pairCount >= B2.pairCount,
    `(e) a larger slack never adds latent trips (${B1.pairCount} ≥ ${Bt.pairCount} ≥ ${B2.pairCount})`);
  assert(B1.pairCount === recoverableTrips(A.matrix, B1.matrix, B, B), "(e) slack 1 = the plain gap");

  // (f) the terrain is the ceiling.
  const gap = reachGap(reachCounts(A.matrix, K, B), reachCounts(Bt.matrix, K, B));
  assert(gap.efficiency !== null && gap.efficiency <= 1 && gap.meanNet <= gap.meanTer,
    `(f) the network delivers ${(100 * gap.efficiency).toFixed(1)}% of the terrain's reach — never more than 100%`);
  let worse = 0;
  for (let i = 0; i < K * K; i++) if (Bt.matrix[i] > A.matrix[i]) worse++;
  assert(worse === 0, "(f) no trip costs more on the free terrain than on the network");

  // (g) the terrain scenario as the app sends it (v90): the latent demand
  // AND, as a second count in the same run, every trip the budget allows
  // over the terrain — no slack, nothing excluded.
  const Bg = await scenario(dmode, false, B / slack, exclude, B);
  let sameLatent = Bg.pairCount === Bt.pairCount;
  for (let i = 0; i < N; i++) if (Bg.pairFlow[i] !== Bt.pairFlow[i]) sameLatent = false;
  assert(sameLatent, "(g) the latent count is the same with the terrain count riding along");
  const onTerrain = within(Bt.matrix, B);
  assert(Bg.pairFlow2 instanceof Uint32Array && Bg.pairCount2 === onTerrain,
    `(g) terrain trips counted (${Bg.pairCount2}) = terrain-matrix entries within ${B.toFixed(1)} kJ (${onTerrain})`);
  // At a reference's cell: at least the trips that start or end there. (Not
  // "exactly", unlike (d): with this many trips over open terrain, a third
  // pair's route does cross another reference's cell on this fixture.)
  let short = 0;
  for (let i = 0; i < K; i++) {
    let n = 0;
    for (let j = 0; j < K; j++) {
      if (j === i) continue;
      if (Bt.matrix[i * K + j] <= B) n++;
      if (Bt.matrix[j * K + i] <= B) n++;
    }
    if (Bg.pairFlow2[cells[i]] < n * legs) short++;
  }
  assert(short === 0, "(g) terrain flow at a reference's cell ≥ the terrain trips that start or end there");
  // Every trip the network serves the terrain serves too (f), so the
  // terrain's trips are the served ones plus the plain gap (slack 1).
  assert(Bg.pairCount2 === A.pairCount + B1.pairCount,
    `(g) terrain trips = served by the network (${A.pairCount}) + latent at slack 1 (${B1.pairCount})`);
  let below = 0;
  for (let i = 0; i < N; i++) if (Bg.pairFlow2[i] < B1.pairFlow[i]) below++;
  assert(below === 0, "(g) the latent flow at slack 1 is part of the terrain flow, cell by cell");
}

console.log(failures ? `\n${failures} FAILURE(S)` : "\nall pair-flow checks passed");
process.exit(failures ? 1 : 0);
