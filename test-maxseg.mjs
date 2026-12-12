// Regression test for the max-density segment search (energy-worker.js kind
// "maxseg") — no DEM file needed. Drives the worker through its real
// onmessage handler and asserts:
//   1. quality against EXACT self-avoiding-path enumeration on small grids
//      (square AND anisotropic cells) — the heuristic must land within a
//      pinned fraction of the true simple-path optimum, and the returned
//      path must be valid (8-neighbour steps, allowed cells, NO revisits,
//      reported sum/length matching the polyline's own recomputed values);
//   2. a ridge field is followed end to end (the intended use);
//   3. the SHUTTLE-DEGENERACY regression: on a realistic corridor field with
//      a hot pinch point, the result must be a simple path that actually
//      spans ~the target length — the old layered walk-DP collapsed onto a
//      4 km stretch traversed 5× here (why the walk formulation was dropped);
//   4. a blocked wall is never crossed;
//   5. the ANTI-ROUND-TRIP knobs (elongExp + elongLookbackM): a hot dead-end
//      spur is traversed ONCE instead of out-and-back (the halo +
//      trailing-anchor terms), and on a U-shaped corridor the straightness
//      ρ = chord/length (1 − circular variance of the headings) rises
//      monotonically with the knob;
//   6. the app-side block-mean coarsening (coarsenFieldForMaxseg, imported
//      from lib/maxseg-coarsen.js — the module app.js uses) handles
//      masked/NaN cells and partial edge blocks;
//   7. the too_short guard errors instead of returning garbage;
//   8. the CERTIFIED CEILING (`bound`, v91): never below the exact raw
//      optimum (enumeration), equal to an independent sort-based
//      recomputation on the field each segment's search read — through the
//      peel and the diversity re-weighting, i.e. the per-tile cache is never
//      stale — and `floor` = the line's integral ÷ bound;
//   9. SEARCH EFFORT (v91): absent / 1 / garbage are the same run to the
//      bit, more effort is never worse in the search's own order (reached
//      the target, then score), and on a decoy field — more isolated hot
//      spots than base seeds, plus a long corridor — it strictly wins and
//      the floor says so;
//  10. the factor picker (lib/maxseg-coarsen.js pickMaxsegFactor): automatic
//      vs. requested search cell; and (10b) nearestAllowedCell — where a
//      fixed point on water / a barrier / nodata is moved to — against a
//      full scan, in metres on an anisotropic grid;
//  11. the FIXED POINT (msg.anchor, v93): every segment is a valid simple
//      path that STARTS at the anchor; quality against exact enumeration
//      from that cell; a corridor far beyond the rollout is reached; the
//      anchored ceiling is never below the exact optimum from the anchor,
//      equals an independent recomputation (whose greedy is itself checked
//      against brute force) through the peel and the diversity weight; more
//      effort is never worse; a bad anchor is an error, never a silent free
//      search; and no anchor / null is the free search to the bit.
//  12. the FIXED END (msg.anchorEnd, v97) and CIRCUITS (end == start): every
//      segment is a valid simple line from S to E within Lcap (a circuit
//      closes on S through ≥ 2 other cells); quality against exact
//      enumeration of those lines; whenever a line reaching 95 % of the
//      target exists the result reaches it; the ceiling is never below the
//      exact optimum and equals an independent recomputation through the
//      peel and the diversity weight; more effort is never worse; a line
//      between two points goes up to a far corridor and back; bad ends are
//      errors; and no end / null is the start-only search to the bit.
// Run: node test-maxseg.mjs
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { coarsenFieldForMaxseg, pickMaxsegFactor, nearestAllowedCell, MAXSEG_CELL_BUDGET } from "./lib/maxseg-coarsen.js";

const here = dirname(fileURLToPath(import.meta.url));

function loadWorker() {
  const src = readFileSync(join(here, "energy-worker.js"), "utf8");
  const messages = [];
  const sandbox = { postMessage: (m) => messages.push(m), self: {}, performance, console };
  new Function(...Object.keys(sandbox), src)(...Object.values(sandbox));
  return (msg) => {
    messages.length = 0;
    sandbox.self.onmessage({ data: msg });
    return {
      done: messages.find((m) => m.kind === "maxseg-done") || null,
      error: messages.find((m) => m.kind === "error") || null,
    };
  };
}

const run = loadWorker();

let failures = 0;
function assert(cond, label) {
  console.log(`  ${cond ? "✓" : "✗ FAIL:"} ${label}`);
  if (!cond) failures++;
}

// Shared move tables — must match the worker's (classic 8, classic order).
const DRS = [-1, -1, -1, 0, 0, 1, 1, 1];
const DCS = [-1, 0, 1, -1, 1, -1, 0, 1];
function moveLens(dx, dy) {
  const diag = Math.hypot(dx, dy);
  return [diag, dy, diag, dx, dx, diag, dy, diag];
}
// MIRROR of the worker's turn-factor table (MAXSEG_TURN_EXP — hand-kept-in-
// sync): candidate steps are scored as reward × ((1 + cos Δθ)/2)^exp against
// the previous move; the first move of a path is free. The worker's kink
// coupling makes its accumulated penalized score equal this traversal-order
// objective exactly, so the exact reference below enumerates the SAME thing.
const TURN_EXP = 0.5;
function turnTable(dx, dy) {
  const ux = [], uy = [];
  for (let k = 0; k < 8; k++) {
    const vx = DCS[k] * dx, vy = DRS[k] * dy;
    const n = Math.hypot(vx, vy);
    ux.push(vx / n); uy.push(vy / n);
  }
  const tf = [];
  for (let a = 0; a < 8; a++) {
    tf.push([]);
    for (let k = 0; k < 8; k++)
      tf[a].push(Math.pow(Math.max(0, (1 + ux[a] * ux[k] + uy[a] * uy[k]) / 2), TURN_EXP));
  }
  return tf;
}

// Deterministic pseudo-random field (mulberry32).
function prng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Exact reference: enumerate every SIMPLE path (self-avoiding, any start)
// whose length lands in [target, target + maxEdge] — the same stopping band
// the search uses (it halts at the first step crossing the target) — plus
// under-length dead ends, and return the max TURN-PENALIZED score (the
// search's own objective; turn factors are direction-symmetric, so directed
// enumeration covers every traversal). Exponential; small grids only.
// `from` ≥ 0 restricts the enumeration to paths that START at that cell (the
// fixed-point search's reference).
function exactBest(density, allowed, H, W, dx, dy, targetLenM, raw = false, from = -1) {
  const lens = moveLens(dx, dy);
  // raw: no turn penalty → the max plain line integral (densities are ≥ 0, so
  // the maximum over ALL simple paths up to the stopping band is reached by
  // one that stops in the band or at a dead end — what is enumerated here).
  const tf = raw ? Array.from({ length: 8 }, () => new Array(8).fill(1)) : turnTable(dx, dy);
  const maxEdge = Math.max(...lens);
  let best = -Infinity;
  const visited = new Uint8Array(H * W);
  const step = (r, c, prevK, len, val) => {
    if (len >= targetLenM) { if (val > best) best = val; return; }
    let extended = false;
    for (let k = 0; k < 8; k++) {
      const nr = r + DRS[k], nc = c + DCS[k];
      if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
      const n = nr * W + nc;
      if (!allowed[n] || visited[n]) continue;
      const nl = len + lens[k];
      if (nl > targetLenM + maxEdge) continue;
      extended = true;
      const base = 0.5 * (density[r * W + c] + density[n]) * lens[k];
      visited[n] = 1;
      step(nr, nc, k, nl, val + base * (prevK < 0 ? 1 : tf[prevK][k]));
      visited[n] = 0;
    }
    if (!extended && val > best) best = val; // dead end below target still counts
  };
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      const i = r * W + c;
      if (!allowed[i] || (from >= 0 && i !== from)) continue;
      visited[i] = 1;
      step(r, c, -1, 0, 0);
      visited[i] = 0;
    }
  return best;
}

// Validity checks on a returned path + recomputed raw sum, penalized score
// (the search objective, for the exact-reference ratio) and length. A
// max-density segment must be a SIMPLE path — no revisits at all.
function auditPath(m, density, allowed, H, W, dx, dy) {
  const lens = moveLens(dx, dy);
  const tf = turnTable(dx, dy);
  const p = m.path;
  let ok = p.length >= 2;
  const seen = new Set();
  let sum = 0, pen = 0, len = 0, prevK = -1;
  for (let i = 0; i < p.length; i++) {
    if (!allowed[p[i]]) ok = false;
    if (seen.has(p[i])) ok = false; // revisit → not a simple path
    seen.add(p[i]);
    if (i === 0) continue;
    const ar = (p[i - 1] / W) | 0, ac = p[i - 1] - ar * W;
    const br = (p[i] / W) | 0, bc = p[i] - br * W;
    let k = -1;
    for (let j = 0; j < 8; j++) if (DRS[j] === br - ar && DCS[j] === bc - ac) k = j;
    if (k === -1) { ok = false; continue; } // not an 8-neighbour step
    const base = 0.5 * (density[p[i - 1]] + density[p[i]]) * lens[k];
    sum += base;
    pen += base * (prevK < 0 ? 1 : tf[prevK][k]);
    len += lens[k];
    prevK = k;
  }
  return { ok, sum, pen, len };
}

// ---- 1. exact-enumeration quality + path validity (square & anisotropic) ----
for (const { name, dx, dy } of [
  { name: "square cells (dx=dy=100)", dx: 100, dy: 100 },
  { name: "anisotropic cells (dx=60, dy=100)", dx: 60, dy: 100 },
]) {
  console.log(`exact-enumeration quality — ${name}`);
  const H = 6, W = 6, N = H * W;
  const rnd = prng(1234);
  const density = new Float32Array(N);
  for (let i = 0; i < N; i++) density[i] = rnd() * 10;
  const allowed = new Uint8Array(N).fill(1);
  allowed[8] = 0; allowed[27] = 0; // two holes
  const targetLenM = 500;

  const ref = exactBest(density, allowed, H, W, dx, dy, targetLenM);
  const { done, error } = run({
    kind: "maxseg", turnExp: 0.5, elongExp: 0,
    density: new Float32Array(density), allowed: new Uint8Array(allowed),
    H, W, dx, dy, targetLenM,
  });
  assert(!error && done, `worker returned a result${error ? ` (error: ${error.message})` : ""}`);
  if (done) {
    const audit = auditPath(done, density, allowed, H, W, dx, dy);
    // Heuristic, not exact — but it must land close to the exact optimum of
    // ITS OWN (turn-penalized) objective. Deterministic (fixed seed), so a
    // pinned floor is safe; report the actual ratio for the log. The 0.95
    // floor locks in the budget-capped rollout (uncapped lookahead scored
    // candidates by reward beyond the remaining length and these fields
    // measured 0.86–0.91).
    const ratio = audit.pen / ref;
    assert(ratio >= 0.95 && ratio <= 1.0 + 1e-9,
      `within 5% of the exact penalized optimum (ratio ${ratio.toFixed(3)}: ${audit.pen.toFixed(1)} vs ${ref.toFixed(1)})`);
    assert(audit.ok, "path is a valid SIMPLE path (8-neighbour, allowed, no revisits)");
    assert(Math.abs(audit.sum - done.sum) <= 1e-9 * Math.max(1, Math.abs(done.sum)),
      "reported sum == the path's own recomputed line integral");
    assert(Math.abs(audit.len - done.lengthM) <= 1e-9 * Math.max(1, done.lengthM),
      "reported length == the path's own recomputed length");
    assert(done.revisitFrac === 0, "revisitFrac is 0 (simple path by construction)");
  }
}

// ---- 2. ridge following ----
{
  console.log("ridge field is followed");
  const H = 40, W = 60, N = H * W, dx = 100, dy = 100;
  const rnd = prng(99);
  const density = new Float32Array(N);
  for (let i = 0; i < N; i++) density[i] = 0.01 * rnd();
  for (let c = 0; c < W; c++) density[20 * W + c] = 10 + 0.01 * rnd();
  const allowed = new Uint8Array(N).fill(1);
  const targetLenM = 3000;
  const { done, error } = run({ kind: "maxseg", turnExp: 0.5, elongExp: 0, density, allowed, H, W, dx, dy, targetLenM });
  assert(!error && done, `worker returned a result${error ? ` (error: ${error.message})` : ""}`);
  if (done) {
    let onRidge = 0;
    for (const idx of done.path) if (((idx / W) | 0) === 20) onRidge++;
    assert(onRidge / done.path.length >= 0.9, `path stays on the ridge (${onRidge}/${done.path.length} cells)`);
    assert(done.lengthM >= 0.95 * targetLenM && done.lengthM <= targetLenM + 150,
      `length ≈ target (${done.lengthM.toFixed(0)} m vs ${targetLenM} m)`);
    const audit = auditPath(done, density, allowed, H, W, dx, dy);
    assert(audit.ok, "simple path");
  }
}

// ---- 3. ZIGZAG regression: wide corridor must be followed along its spine ----
// A corridor 3 cells wide: without the turn penalty the raw objective rewards
// SNAKING across the corridor's width (measured pre-fix: sinuosity 1.41,
// 100% ≥90° turns — the "too ziggy-zaggy" report); and without the seed-kink
// coupling a strong penalty folded the path into a hairpin V (sinuosity 2.19).
{
  console.log("zigzag regression (3-cell-wide corridor)");
  const H = 40, W = 60, N = H * W, dx = 100, dy = 100;
  // Tiny deterministic noise keeps the field non-degenerate: an EXACTLY
  // uniform corridor ties straight vs folded runs to within the turn
  // penalty, and the winner becomes a tie-breaking artefact (real density
  // fields never have exact ties).
  const rnd = prng(7);
  const density = new Float32Array(N);
  for (let i = 0; i < N; i++) density[i] = 0.01 * rnd();
  for (let r = 19; r <= 21; r++) for (let c = 0; c < W; c++) density[r * W + c] = 10 + 0.01 * rnd();
  const allowed = new Uint8Array(N).fill(1);
  const { done, error } = run({ kind: "maxseg", turnExp: 0.5, elongExp: 0, density, allowed, H, W, dx, dy, targetLenM: 3000 });
  assert(!error && done, "worker returned a result");
  if (done) {
    const p = done.path;
    const a = p[0], b = p[p.length - 1];
    const straight = Math.hypot((((a / W) | 0) - ((b / W) | 0)) * dy, ((a % W) - (b % W)) * dx);
    const sinuosity = done.lengthM / straight;
    assert(sinuosity <= 1.15, `sinuosity ${sinuosity.toFixed(2)} ≤ 1.15 (pre-fix: 1.41 snake / 2.19 hairpin)`);
    let sharp = 0;
    for (let i = 2; i < p.length; i++) {
      const d1r = ((p[i - 1] / W) | 0) - ((p[i - 2] / W) | 0), d1c = (p[i - 1] % W) - (p[i - 2] % W);
      const d2r = ((p[i] / W) | 0) - ((p[i - 1] / W) | 0), d2c = (p[i] % W) - (p[i - 1] % W);
      if (d1r * d2r + d1c * d2c <= 0) sharp++; // ≥ 90° turn
    }
    assert(sharp / (p.length - 2) <= 0.05,
      `≥90° turns ≤ 5% of steps (${sharp}/${p.length - 2}; pre-fix: 100%)`);
    let cMin = 1e9, cMax = -1e9;
    for (const idx of p) { const c = idx % W; if (c < cMin) cMin = c; if (c > cMax) cMax = c; }
    assert(cMax - cMin >= 27, `spans the corridor lengthwise (${cMax - cMin} cols; straight 3 km = 30)`);
  }
}

// ---- 4. SHUTTLE-DEGENERACY regression (why the walk-DP was replaced) ----
// Realistic corridor field: a main corridor with a hot pinch point + two
// weaker branches. The old layered walk-DP returned a 20 km walk collapsed
// onto rows 100–101 × 4 km, revisitFrac 0.78 — invisible on the map. The
// simple-path search must actually span the target length.
{
  console.log("shuttle-degeneracy regression (corridor field, 20 km)");
  const H = 200, W = 300, N = H * W, dx = 100, dy = 100;
  const density = new Float32Array(N);
  for (let c = 0; c < W; c++) {
    const peak = Math.exp(-((c - 150) ** 2) / (2 * 60 ** 2));
    density[100 * W + c] += 10 * (0.3 + 0.7 * peak);
  }
  for (let r = 0; r < 100; r++) density[r * W + 150] += 3;
  for (let r = 100; r < H; r++) density[r * W + (r - 100 + 60)] += 2;
  const rnd = prng(42);
  for (let i = 0; i < N; i++) density[i] += 0.05 * rnd();
  const allowed = new Uint8Array(N).fill(1);
  const targetLenM = 20000;
  const { done, error } = run({ kind: "maxseg", turnExp: 0.5, elongExp: 0, density, allowed, H, W, dx, dy, targetLenM });
  assert(!error && done, `worker returned a result${error ? ` (error: ${error.message})` : ""}`);
  if (done) {
    const audit = auditPath(done, density, allowed, H, W, dx, dy);
    assert(audit.ok, "simple path (zero revisits — the old DP had 78%)");
    assert(done.lengthM >= 0.95 * targetLenM,
      `full target length reached (${(done.lengthM / 1000).toFixed(1)} km)`);
    let rMin = 1e9, rMax = -1e9, cMin = 1e9, cMax = -1e9;
    for (const idx of done.path) {
      const r = (idx / W) | 0, c = idx - r * W;
      if (r < rMin) rMin = r; if (r > rMax) rMax = r;
      if (c < cMin) cMin = c; if (c > cMax) cMax = c;
    }
    const bboxKm = Math.hypot((rMax - rMin) * dy, (cMax - cMin) * dx) / 1000;
    assert(bboxKm >= 10, `path actually spreads (bbox diagonal ${bboxKm.toFixed(1)} km ≥ 10 km; the old DP gave 4 km)`);
    let onCorridor = 0;
    for (const idx of done.path) if (density[idx] > 1) onCorridor++;
    assert(onCorridor / done.path.length >= 0.8,
      `path follows the corridors (${(100 * onCorridor / done.path.length).toFixed(0)}% of cells on corridor)`);
  }
}

// ---- 4. blocked wall is never crossed ----
{
  console.log("mask wall respected");
  const H = 20, W = 21, N = H * W, dx = 100, dy = 100;
  const density = new Float32Array(N).fill(1);
  const allowed = new Uint8Array(N).fill(1);
  for (let r = 0; r < H; r++) allowed[r * W + 10] = 0; // vertical wall
  const { done, error } = run({ kind: "maxseg", turnExp: 0.5, elongExp: 0, density, allowed, H, W, dx, dy, targetLenM: 1500 });
  assert(!error && done, "worker returned a result");
  if (done) {
    let crossed = false;
    const side = (idx) => (idx - ((idx / W) | 0) * W) < 10 ? 0 : 1;
    for (const idx of done.path) if (!allowed[idx]) crossed = true;
    const s0 = side(done.path[0]);
    for (const idx of done.path) if (side(idx) !== s0) crossed = true;
    assert(!crossed, "path stays on one side of the wall");
  }
}

// ---- 5. anti-round-trip knobs (elongExp / elongLookbackM) ----
// 5a. A hot 2-wide dead-end spur off a mild corridor: with the knobs off, the
// search harvests the spur out-and-back (a local round-trip lobe — the
// user-reported shape). With the local terms on, the spur is traversed ONCE
// (12 cells = one lane) and the path exits through the background instead of
// doubling back down the adjacent lane.
{
  console.log("anti-round-trip: hot dead-end spur");
  const H = 40, W = 60, N = H * W, dx = 100, dy = 100;
  const density = new Float32Array(N).fill(0.01);
  for (let c = 0; c < W; c++) density[20 * W + c] = 5;
  for (let r = 8; r < 20; r++) { density[r * W + 30] = 30; density[r * W + 31] = 30; }
  const allowed = new Uint8Array(N).fill(1);
  const spurCells = (done) => {
    let n = 0;
    for (const idx of done.path) {
      const r = (idx / W) | 0, c = idx % W;
      if (r < 20 && (c === 30 || c === 31)) n++;
    }
    return n;
  };
  const base = { kind: "maxseg", H, W, dx, dy, targetLenM: 5000, turnExp: 0.5 };
  const mk = () => ({ density: new Float32Array(density), allowed: new Uint8Array(allowed) });
  const off = run({ ...base, ...mk(), elongExp: 0, elongLookbackM: 0 }).done;
  const on = run({ ...base, ...mk(), elongExp: 0.5, elongLookbackM: 625 }).done;
  assert(off && spurCells(off) >= 20, `knobs OFF: out-and-back lobe present (${off && spurCells(off)} spur cells — documents the failure shape)`);
  assert(on && spurCells(on) <= 13, `knobs ON: spur traversed once (${on && spurCells(on)} spur cells ≤ 13)`);
  assert(on && on.straightness >= 0.65, `knobs ON: straightness ${on && on.straightness.toFixed(2)} ≥ 0.65 (off: ${off && off.straightness.toFixed(2)})`);
  if (on) {
    const audit = auditPath(on, density, allowed, H, W, dx, dy);
    assert(audit.ok, "knobs ON: still a valid simple path");
    assert(on.lengthM >= 0.95 * 5000, `knobs ON: full target length (${(on.lengthM / 1000).toFixed(1)} km)`);
  }
}
// 5b. U-shaped corridor: straightness ρ rises monotonically with the knob —
// the circular spread of the step headings shrinks as requested.
{
  console.log("anti-round-trip: U-shaped corridor, ρ vs knob");
  const H = 45, W = 60, N = H * W, dx = 100, dy = 100;
  const density = new Float32Array(N).fill(0.01);
  for (let r = 5; r <= 35; r++) density[r * W + 10] = 10;
  for (let c = 10; c <= 50; c++) density[35 * W + c] = 10;
  for (let r = 35; r >= 5; r--) density[r * W + 50] = 10;
  const allowed = new Uint8Array(N).fill(1);
  const base = { kind: "maxseg", H, W, dx, dy, targetLenM: 9000, turnExp: 0.5 };
  const mk = () => ({ density: new Float32Array(density), allowed: new Uint8Array(allowed) });
  const r0 = run({ ...base, ...mk(), elongExp: 0, elongLookbackM: 0 }).done;
  const r1 = run({ ...base, ...mk(), elongExp: 0.5, elongLookbackM: 1125 }).done;
  const r2 = run({ ...base, ...mk(), elongExp: 2.0, elongLookbackM: 1125 }).done;
  assert(r0 && r1 && r2, "all three knob settings returned results");
  if (r0 && r1 && r2) {
    assert(r0.straightness <= 0.5, `knob 0: follows the U (ρ ${r0.straightness.toFixed(2)} ≤ 0.5)`);
    assert(r1.straightness >= r0.straightness + 0.1,
      `knob 0.5: straighter (ρ ${r1.straightness.toFixed(2)} ≥ ${r0.straightness.toFixed(2)} + 0.1)`);
    assert(r2.straightness >= r1.straightness,
      `knob 2.0: straighter still (ρ ${r2.straightness.toFixed(2)} ≥ ${r1.straightness.toFixed(2)})`);
    for (const [tag, d] of [["0", r0], ["0.5", r1], ["2.0", r2]]) {
      const audit = auditPath(d, density, allowed, H, W, dx, dy);
      assert(audit.ok && d.lengthM >= 0.95 * 9000, `knob ${tag}: valid simple path at full length`);
    }
  }
}

// ---- 5c. consecutive non-overlapping segments (nSegments peeling) ----
// Two parallel corridors of different quality: top-1 lands on the better one;
// with nSegments=2 the second segment must take the OTHER corridor — not the
// adjacent lane of the first (the peeled tube covers ±2 cells) — and share no
// cells with it. Legacy top-level fields must mirror segments[0].
{
  console.log("consecutive segments (peeling)");
  const H = 40, W = 60, N = H * W, dx = 100, dy = 100;
  const rnd = prng(31);
  const density = new Float32Array(N);
  for (let i = 0; i < N; i++) density[i] = 0.01 * rnd();
  for (let c = 0; c < W; c++) density[15 * W + c] = 10 + 0.01 * rnd(); // corridor A
  for (let c = 0; c < W; c++) density[30 * W + c] = 8 + 0.01 * rnd();  // corridor B
  const allowed = new Uint8Array(N).fill(1);
  const { done, error } = run({
    kind: "maxseg", turnExp: 0.5, elongExp: 0, nSegments: 2,
    density, allowed, H, W, dx, dy, targetLenM: 3000,
  });
  assert(!error && done, `worker returned a result${error ? ` (error: ${error.message})` : ""}`);
  if (done) {
    assert(done.segments && done.segments.length === 2, `two segments returned (${done.segments?.length})`);
    if (done.segments?.length === 2) {
      const [s1, s2] = done.segments;
      assert(done.sum === s1.sum && done.path.length === s1.path.length,
        "legacy top-level fields mirror segments[0]");
      const rowOf = (p) => {
        const counts = new Map();
        for (const idx of p) { const r = (idx / W) | 0; counts.set(r, (counts.get(r) || 0) + 1); }
        return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
      };
      assert(rowOf(s1.path) === 15, `segment 1 on the better corridor (row ${rowOf(s1.path)})`);
      assert(rowOf(s2.path) === 30, `segment 2 on the other corridor (row ${rowOf(s2.path)})`);
      const cells1 = new Set(s1.path);
      let shared = 0, nearTube = 0;
      for (const idx of s2.path) {
        if (cells1.has(idx)) shared++;
        const r = (idx / W) | 0, c = idx % W;
        for (const j of s1.path) {
          const jr = (j / W) | 0, jc = j % W;
          if (Math.max(Math.abs(jr - r), Math.abs(jc - c)) <= 2) { nearTube++; break; }
        }
      }
      assert(shared === 0, "no shared cells between segments");
      assert(nearTube === 0, "segment 2 stays out of segment 1's peeled tube (±2 cells)");
      assert(s2.sum > 0 && s2.lengthM >= 0.95 * 3000, "segment 2 is a full-length positive-sum path");
    }
  }
}

// ---- 5d. many segments + exhaustion ----
// The cap is 100; on a ZERO-background field with two corridors EXACTLY one
// target long, requesting 100 must return exactly 2 positive-sum segments
// and stop early — never pad with arbitrary zero-sum lines. (Corridors
// longer than the target legitimately yield multiple segments each — the
// peel only removes the found stretch's tube, not the whole corridor.)
{
  console.log("many segments: early stop on an exhausted field");
  const H = 40, W = 60, N = H * W, dx = 100, dy = 100;
  const rnd = prng(5);
  const density = new Float32Array(N); // background EXACTLY zero
  for (let c = 10; c <= 40; c++) density[15 * W + c] = 10 + 0.01 * rnd(); // 31 cells = one target
  for (let c = 10; c <= 40; c++) density[30 * W + c] = 8 + 0.01 * rnd();
  const allowed = new Uint8Array(N).fill(1);
  const { done, error } = run({
    kind: "maxseg", turnExp: 0.5, elongExp: 0, nSegments: 100,
    density, allowed, H, W, dx, dy, targetLenM: 3000,
  });
  assert(!error && done, "worker returned a result");
  if (done) {
    assert(done.segments.length === 2,
      `exactly the 2 positive-sum segments returned (${done.segments.length})`);
    assert(done.segments.every((s) => s.sum > 0), "every returned segment has positive sum");
  }
}

// ---- 5e. geographic diversity between segments (diversityM) ----
// A hot DISTRICT (four parallel corridors, densities 10 … 8.5) and one lone
// corridor far away (7.5). Plain peeling ranks every short segment inside the
// district; with the diversity weight the second one must go to the far
// corridor. The knob steers the SEARCH only: segment 1 is the same, and every
// reported sum is the drawn line's integral of the peeled RAW density.
{
  console.log("geographic diversity (diversityM)");
  const H = 80, W = 120, N = H * W, dx = 100, dy = 100;
  const field = () => {
    const rnd = prng(77);
    const d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = 0.01 * rnd();
    [[10, 10], [16, 9.5], [22, 9], [28, 8.5]].forEach(([row, v]) => {
      for (let c = 5; c <= 30; c++) d[row * W + c] = v + 0.01 * rnd();
    });
    for (let c = 80; c <= 110; c++) d[65 * W + c] = 7.5 + 0.01 * rnd();
    return d;
  };
  const allowed = new Uint8Array(N).fill(1);
  const go = (extra) => run({
    kind: "maxseg", turnExp: 0.5, elongExp: 0, nSegments: 4,
    density: field(), allowed, H, W, dx, dy, targetLenM: 1500, ...extra,
  }).done;
  const centroidRow = (p) => { let r = 0; for (const i of p) r += (i / W) | 0; return r / p.length; };
  const gap = (a, b) => { // closest approach of two paths, metres
    let best = Infinity;
    for (const i of a) for (const j of b) {
      const d = Math.hypot((((i / W) | 0) - ((j / W) | 0)) * dy, ((i % W) - (j % W)) * dx);
      if (d < best) best = d;
    }
    return best;
  };
  const same = (a, b) => a.length === b.length && a.every((s, k) =>
    s.sum === b[k].sum && s.path.length === b[k].path.length && s.path.every((v, i) => v === b[k].path[i]));

  const off = go({});
  const zero = go({ diversityM: 0 });
  const on = go({ diversityM: 6000 });
  assert(off && zero && on && off.segments.length === 4 && on.segments.length === 4, "four segments with and without the knob");
  if (off && zero && on) {
    assert(same(off.segments, zero.segments), "diversityM 0 ≡ absent (same paths, same sums)");
    assert(off.segments.every((sg) => centroidRow(sg.path) < 40),
      "without it every segment sits in the hot district");
    assert(same([off.segments[0]], [on.segments[0]]), "segment 1 is unaffected by the knob");
    assert(Math.round(centroidRow(on.segments[1].path)) === 65,
      `with it segment 2 goes to the far corridor (row ${centroidRow(on.segments[1].path).toFixed(1)})`);
    // Back in the district, segment 3 takes the corridor FARTHEST from
    // segment 1 (row 28), where plain peeling's next pick is the adjacent one
    // (row 16). (With two places and four segments the fourth has to land
    // next to something — the knob changes the ORDER, so the top of the
    // ranking is spread out.)
    assert(Math.round(centroidRow(off.segments[1].path)) === 16 && Math.round(centroidRow(on.segments[2].path)) === 28,
      `segment 3 takes the district corridor farthest from segment 1 (row ${centroidRow(on.segments[2].path).toFixed(1)})`);
    const minGap = (segs) => {
      let m = Infinity;
      for (let a = 0; a < segs.length; a++) for (let b = a + 1; b < segs.length; b++) m = Math.min(m, gap(segs[a].path, segs[b].path));
      return m;
    };
    const top3off = minGap(off.segments.slice(0, 3)), top3on = minGap(on.segments.slice(0, 3));
    assert(top3off === 600 && top3on >= 1800,
      `closest pair among the top 3: ${top3off.toFixed(0)} m without, ${top3on.toFixed(0)} m with`);
    // Reported sums = line integrals of the peeled raw density, in order.
    const peeled = field();
    let sumsOk = true, simple = true;
    for (const sg of on.segments) {
      const a = auditPath(sg, peeled, allowed, H, W, dx, dy);
      if (!a.ok) simple = false;
      if (!(Math.abs(a.sum - sg.sum) <= 1e-9 * a.sum)) sumsOk = false;
      for (const idx of sg.path) {
        const r = (idx / W) | 0, c = idx % W;
        for (let rr = Math.max(0, r - 2); rr <= Math.min(H - 1, r + 2); rr++)
          for (let cc = Math.max(0, c - 2); cc <= Math.min(W - 1, c + 2); cc++) peeled[rr * W + cc] = 0;
      }
    }
    assert(simple, "every segment is a valid simple path");
    assert(sumsOk, "each reported sum is the line integral of the peeled RAW density (not the weighted one)");
    assert(same(run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0, nSegments: 1,
      density: field(), allowed, H, W, dx, dy, targetLenM: 1500, diversityM: 6000,
    }).done.segments, [off.segments[0]]), "a single-segment search ignores the knob");
  }
}

// A soft weight, not an exclusion zone: a corridor 1 km from segment 1 (half
// the spacing → weight 0.5) still wins when it is more than twice as dense as
// the far alternative, and loses when it is not.
{
  console.log("geographic diversity is soft");
  const H = 90, W = 60, N = H * W, dx = 100, dy = 100;
  const allowed = new Uint8Array(N).fill(1);
  const s2row = (farDensity) => {
    const rnd = prng(9);
    const d = new Float32Array(N);
    for (let i = 0; i < N; i++) d[i] = 0.001 * rnd();
    for (let c = 10; c <= 40; c++) d[15 * W + c] = 10 + 0.01 * rnd();          // segment 1
    for (let c = 10; c <= 40; c++) d[25 * W + c] = 9 + 0.01 * rnd();           // 1 km away
    for (let c = 10; c <= 40; c++) d[75 * W + c] = farDensity + 0.01 * rnd();  // 6 km away
    const { done } = run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0, nSegments: 2, diversityM: 2000,
      density: d, allowed, H, W, dx, dy, targetLenM: 3000,
    });
    let r = 0; for (const i of done.segments[1].path) r += (i / W) | 0;
    return Math.round(r / done.segments[1].path.length);
  };
  assert(s2row(1) === 25, `a much denser corridor nearby still wins (segment 2 on row ${s2row(1)})`);
  assert(s2row(6) === 75, `a comparable one far away wins instead (segment 2 on row ${s2row(6)})`);
}

// ---- 6. app-side coarsening (lib/maxseg-coarsen.js coarsenFieldForMaxseg) ----
{
  console.log("block-mean coarsening (lib/maxseg-coarsen.js)");
  const H = 5, W = 7, f = 3; // partial blocks on both edges
  const field = new Float64Array(H * W);
  const mask = new Uint8Array(H * W).fill(1);
  for (let i = 0; i < H * W; i++) field[i] = i;
  field[8] = NaN;   // (1,1): skipped as non-finite
  mask[0] = 0;      // (0,0): masked out
  const { density, allowed, Hc, Wc } = coarsenFieldForMaxseg(field, mask, H, W, f);
  assert(Hc === 2 && Wc === 3, `coarse dims ${Hc}×${Wc} == 2×3`);
  // Block (0,0) covers rows 0–2 × cols 0–2 minus cell 0 (masked) and cell 8 (NaN):
  // cells {1,2,7,9,14,15,16} → mean = 64/7.
  assert(Math.abs(density[0] - 64 / 7) < 1e-6, "block mean skips masked + NaN cells");
  // Block (1,2) covers rows 3–4 × col 6 only: cells {27, 34} → mean 30.5.
  assert(Math.abs(density[1 * Wc + 2] - 30.5) < 1e-6, "partial edge block mean");
  assert(allowed.every((v) => v === 1), "all blocks have ≥1 valid cell → allowed");
  // Fully masked block → not allowed.
  const m2 = new Uint8Array(H * W).fill(1);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) m2[r * W + c] = 0;
  const r2 = coarsenFieldForMaxseg(field, m2, H, W, f);
  assert(r2.allowed[0] === 0 && r2.density[0] === 0, "fully-masked block is disallowed");
}

// ---- 8. certified ceiling (bound / floor) ----
// INDEPENDENT reference for the worker's tile knapsack, written from the
// definition with a full sort per tile (the worker keeps a bounded heap and
// caches tiles): a run is at most Lcap = target + diag long, so it spans at
// most ⌊Lcap/dy⌋+1 rows and ⌊Lcap/dx⌋+1 columns and fits one tile of twice
// that size at that stride; inside a tile no line beats weight `diag` on the
// hottest cells until Lcap is used up.
function refBound(F, allowed, H, W, dx, dy, targetLenM) {
  const diag = Math.hypot(dx, dy);
  const Lcap = targetLenM + diag;
  const M = Math.floor(Lcap / diag), rem = Lcap - M * diag;
  const tR = Math.floor(Lcap / dy) + 1, tC = Math.floor(Lcap / dx) + 1;
  let best = 0;
  for (let r0 = 0; r0 < H; r0 += tR)
    for (let c0 = 0; c0 < W; c0 += tC) {
      const vals = [];
      for (let r = r0; r < Math.min(H, r0 + 2 * tR); r++)
        for (let c = c0; c < Math.min(W, c0 + 2 * tC); c++) {
          const i = r * W + c;
          if (allowed[i] && F[i] > 0) vals.push(F[i]);
        }
      vals.sort((a, b) => b - a);
      let ub = 0;
      for (let k = 0; k < Math.min(M, vals.length); k++) ub += diag * vals[k];
      if (vals.length > M) ub += rem * vals[M];
      if (ub > best) best = ub;
    }
  return best;
}
// The worker's peel, replayed: density zeroed in the ±2-cell tube of a path.
function peelTube(density, path, H, W) {
  for (const cell of path) {
    const r = (cell / W) | 0, c = cell - r * W;
    for (let rr = Math.max(0, r - 2); rr <= Math.min(H - 1, r + 2); rr++)
      for (let cc = Math.max(0, c - 2); cc <= Math.min(W - 1, c + 2); cc++)
        density[rr * W + cc] = 0;
  }
}
// The diversity weight, from its definition: octile distance (the 8-move
// metric's closed form) to the nearest cell of any segment found so far.
function diversityField(density, found, H, W, dx, dy, divM) {
  const diag = Math.hypot(dx, dy);
  const F = new Float32Array(density);
  if (!found.length) return F;
  for (let r = 0; r < H; r++)
    for (let c = 0; c < W; c++) {
      let d = Infinity;
      for (const path of found)
        for (const cell of path) {
          const ar = Math.abs(((cell / W) | 0) - r), ac = Math.abs((cell % W) - c);
          const m = Math.min(ar, ac);
          const o = m * diag + (ar - m) * dy + (ac - m) * dx;
          if (o < d) d = o;
        }
      if (d < divM) F[r * W + c] = density[r * W + c] * (d / divM);
    }
  return F;
}
{
  console.log("certified ceiling vs exact enumeration");
  for (const { name, dx, dy } of [
    { name: "square cells", dx: 100, dy: 100 },
    { name: "anisotropic cells", dx: 60, dy: 100 },
  ]) {
    const H = 6, W = 6, N = H * W, targetLenM = 500;
    const rnd = prng(1234);
    const density = new Float32Array(N);
    for (let i = 0; i < N; i++) density[i] = rnd() * 10;
    const allowed = new Uint8Array(N).fill(1);
    allowed[8] = 0; allowed[27] = 0;
    const exactRaw = exactBest(density, allowed, H, W, dx, dy, targetLenM, true);
    const want = refBound(density, allowed, H, W, dx, dy, targetLenM);
    // Shape knobs OFF: the search then maximises the raw integral itself.
    const { done } = run({
      kind: "maxseg", turnExp: 0, elongExp: 0,
      density: new Float32Array(density), allowed: new Uint8Array(allowed),
      H, W, dx, dy, targetLenM,
    });
    const seg = done.segments[0];
    assert(Math.abs(seg.bound - want) <= 1e-9 * want, `${name}: bound == the independent recomputation`);
    assert(seg.bound >= exactRaw, `${name}: bound ≥ the exact raw optimum (${seg.bound.toFixed(0)} ≥ ${exactRaw.toFixed(0)}; ceiling is ${(100 * exactRaw / seg.bound).toFixed(0)}% tight)`);
    assert(seg.sum <= exactRaw * (1 + 1e-12), `${name}: found sum ≤ the exact optimum`);
    assert(Math.abs(seg.floor - seg.sum / seg.bound) <= 1e-12 && seg.floor <= 1,
      `${name}: floor = sum ÷ bound (${(100 * seg.floor).toFixed(1)}%), ≤ the true ratio ${(100 * seg.sum / exactRaw).toFixed(1)}%`);
  }
  // A uniform straight corridor: the ceiling is tight (floor = L/(L+diag)·…).
  {
    const H = 30, W = 80, N = H * W, dx = 100, dy = 100, targetLenM = 4000;
    const density = new Float32Array(N);
    for (let c = 0; c < W; c++) density[15 * W + c] = 5;
    const { done } = run({
      kind: "maxseg", turnExp: 0, elongExp: 0,
      density, allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM,
    });
    const seg = done.segments[0];
    assert(seg.floor > 0.95 && seg.floor <= 1, `uniform corridor: the floor is tight (${(100 * seg.floor).toFixed(1)}%)`);
  }
}
{
  console.log("certified ceiling through the peel and the diversity weight (tile cache)");
  for (const { name, H, W, dx, dy, targetLenM, seed, divM } of [
    { name: "square, peel only", H: 48, W: 70, dx: 100, dy: 100, targetLenM: 800, seed: 7, divM: 0 },
    { name: "anisotropic, peel only", H: 60, W: 45, dx: 60, dy: 100, targetLenM: 700, seed: 21, divM: 0 },
    { name: "square, diversity 1.2 km", H: 48, W: 70, dx: 100, dy: 100, targetLenM: 800, seed: 7, divM: 1200 },
    { name: "anisotropic, diversity 0.9 km", H: 60, W: 45, dx: 60, dy: 100, targetLenM: 700, seed: 21, divM: 900 },
  ]) {
    const N = H * W, nSegments = 6;
    const rnd = prng(seed);
    const density = new Float32Array(N);
    // A hot district on a noisy background: every segment lands in the tile
    // that then holds the maximum, so a stale tile would show.
    for (let i = 0; i < N; i++) density[i] = rnd();
    for (let r = 10; r < 26; r++) for (let c = 8; c < 30; c++) density[r * W + c] += 3 * rnd();
    const allowed = new Uint8Array(N).fill(1);
    for (let r = 0; r < H; r++) allowed[r * W + 37] = r % 9 === 0 ? 1 : 0; // a wall with gaps
    const { done, error } = run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0.5, nSegments, diversityM: divM,
      density: new Float32Array(density), allowed: new Uint8Array(allowed),
      H, W, dx, dy, targetLenM,
    });
    assert(!error && done && done.segments.length === nSegments, `${name}: ${nSegments} segments`);
    if (!done) continue;
    const peeled = new Float32Array(density);
    const found = [];
    let worst = 0, floorsOk = true, mono = true, sumsOk = true, prev = Infinity;
    for (const seg of done.segments) {
      const F = divM > 0 ? diversityField(peeled, found, H, W, dx, dy, divM) : peeled;
      const want = refBound(F, allowed, H, W, dx, dy, targetLenM);
      // f32 chamfer distances in the worker vs. the closed form here.
      worst = Math.max(worst, Math.abs(seg.bound - want) / want);
      const audit = auditPath(seg, F, allowed, H, W, dx, dy);
      if (Math.abs(audit.sum - seg.searchSum) > 1e-5 * Math.max(1, audit.sum)) sumsOk = false;
      if (!(seg.floor <= 1 && Math.abs(seg.floor - seg.searchSum / seg.bound) <= 1e-12)) floorsOk = false;
      if (seg.bound > prev * (1 + 1e-12)) mono = false;
      prev = seg.bound;
      peelTube(peeled, seg.path, H, W);
      found.push(seg.path);
    }
    assert(worst <= (divM > 0 ? 1e-5 : 1e-9), `${name}: every segment's bound == recomputed from scratch on the field it searched (max rel Δ ${worst.toExponential(1)})`);
    assert(sumsOk, `${name}: searchSum == the line's integral of the search field`);
    assert(floorsOk, `${name}: floor = searchSum ÷ bound, never above 1`);
    assert(mono, `${name}: the ceiling never rises as the field is peeled`);
  }
}

// ---- 9. search effort ----
{
  console.log("search effort");
  const mk = (seed, H, W) => {
    const rnd = prng(seed);
    const density = new Float32Array(H * W);
    for (let i = 0; i < H * W; i++) density[i] = rnd() < 0.08 ? 5 + 5 * rnd() : rnd();
    return density;
  };
  // (a) absent ≡ 1 ≡ garbage, to the bit.
  {
    const H = 50, W = 64, dx = 100, dy = 100, targetLenM = 1500;
    const base = { kind: "maxseg", turnExp: 0.5, elongExp: 0.5, nSegments: 3, H, W, dx, dy, targetLenM };
    const go = (extra) => run({ ...base, ...extra, density: mk(3, H, W), allowed: new Uint8Array(H * W).fill(1) }).done;
    const ref = go({});
    const same = (m) => m.segments.length === ref.segments.length && m.segments.every((sg, i) =>
      sg.sum === ref.segments[i].sum && sg.score === ref.segments[i].score && sg.bound === ref.segments[i].bound &&
      sg.path.length === ref.segments[i].path.length && sg.path.every((v, j) => v === ref.segments[i].path[j]));
    assert(same(go({ effort: 1 })), "effort 1 == no effort field (same paths, sums, scores, bounds)");
    assert(same(go({ effort: 0 })) && same(go({ effort: NaN })) && same(go({ effort: "x" })) && same(go({ effort: -3 })),
      "effort 0 / NaN / garbage / negative == the default");
    const big = go({ effort: 64 }), eight = go({ effort: 8 });
    assert(big.segments[0].score === eight.segments[0].score && big.segments[0].path.length === eight.segments[0].path.length,
      "effort is clamped at 8");
  }
  // (b) never worse in the search's own order: reached the target first, then score.
  {
    let ok = true, improved = 0, runs = 0;
    for (const { dx, dy } of [{ dx: 100, dy: 100 }, { dx: 60, dy: 100 }])
      for (let seed = 1; seed <= 6; seed++) {
        const H = 44, W = 56, targetLenM = 1200;
        let prev = null;
        for (const effort of [1, 2, 4, 8]) {
          const { done } = run({
            kind: "maxseg", turnExp: 0.5, elongExp: 0.5, effort,
            density: mk(100 + seed, H, W), allowed: new Uint8Array(H * W).fill(1), H, W, dx, dy, targetLenM,
          });
          const sg = done.segments[0];
          const key = [sg.lengthM >= 0.95 * targetLenM ? 1 : 0, sg.score];
          if (prev && (key[0] < prev[0] || (key[0] === prev[0] && key[1] < prev[1]))) ok = false;
          if (prev && key[1] > prev[1]) improved++;
          prev = key; runs++;
        }
      }
    assert(ok, `more effort is never worse (${runs} runs; it strictly improved ${improved} times)`);
  }
  // (c) decoy: 30 isolated hot spots outrank a long corridor, so the 24 base
  // seeds all start on spots, out of reach of the corridor; the extra seeds
  // reach it. The floor is what tells the two results apart.
  {
    const H = 80, W = 60, N = H * W, dx = 100, dy = 100, targetLenM = 2000;
    const mkDecoy = () => {
      const rnd = prng(77);
      const density = new Float32Array(N);
      let spots = 0;
      for (let r = 4; r <= 36; r += 8) for (let c = 4; c <= 44; c += 8) { density[r * W + c] = 11 + 0.01 * rnd(); spots++; }
      for (let c = 5; c < 55; c++) density[70 * W + c] = 10 + 0.01 * rnd();
      return { density, spots };
    };
    const go = (effort) => run({
      kind: "maxseg", turnExp: 0, elongExp: 0, effort,
      density: mkDecoy().density, allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM,
    }).done.segments[0];
    const s1 = go(1), s2 = go(2);
    const onCorridor = (sg) => sg.path.filter((i) => ((i / W) | 0) === 70).length / sg.path.length;
    assert(mkDecoy().spots === 30, "decoy field has more hot spots (30) than base seeds (24)");
    assert(onCorridor(s1) === 0, `effort 1 never reaches the corridor (floor ${(100 * s1.floor).toFixed(0)}%)`);
    assert(onCorridor(s2) > 0.9, `effort 2 lays the line on the corridor (floor ${(100 * s2.floor).toFixed(0)}%)`);
    assert(s2.score > s1.score && s2.sum > 2 * s1.sum, "…and collects more than twice as much");
    assert(s1.floor < 0.3 && s2.floor > 0.8, "the floor tells the two apart (low → high)");
    assert(s1.bound === s2.bound, "the ceiling does not depend on the effort");
  }
}
// A target far longer than the grid can hold: the search still answers, and
// the ceiling degrades to "every cell at full weight" instead of failing.
{
  console.log("certified ceiling with an over-long target");
  const H = 12, W = 14, N = H * W, dx = 100, dy = 100;
  const rnd = prng(4);
  const density = new Float32Array(N);
  let total = 0;
  for (let i = 0; i < N; i++) { density[i] = rnd(); total += density[i]; }
  for (const targetLenM of [1e7, Infinity]) {
    const { done, error } = run({
      kind: "maxseg", turnExp: 0, elongExp: 0,
      density: new Float32Array(density), allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM,
    });
    const seg = done && done.segments[0];
    assert(!error && seg && Math.abs(seg.bound - Math.hypot(dx, dy) * total) <= 1e-9 * seg.bound && seg.floor > 0 && seg.floor <= 1,
      `target ${targetLenM} m: bound = diag × Σ density, floor ${seg ? (100 * seg.floor).toFixed(0) : "?"}%`);
  }
}

// ---- 10. factor picker (lib/maxseg-coarsen.js pickMaxsegFactor) ----
{
  console.log("search-cell factor (lib/maxseg-coarsen.js)");
  // Small DEM: automatic = full resolution.
  let p = pickMaxsegFactor(800, 900, 30, 20000);
  assert(p.f === 1 && p.fAuto === 1 && Math.abs(p.steps - 20000 / 30) < 1e-9, "small DEM, no request → f = 1");
  assert(pickMaxsegFactor(800, 900, 30, 20000, 0).f === 1 && pickMaxsegFactor(800, 900, 30, 20000, NaN).f === 1
    && pickMaxsegFactor(800, 900, 30, 20000, -50).f === 1, "0 / NaN / negative request → automatic");
  // A request coarsens: round(cell / minCell).
  p = pickMaxsegFactor(800, 900, 30, 20000, 120);
  assert(p.f === 4 && p.fAuto === 1 && Math.abs(p.steps - 20000 / 120) < 1e-9, "120 m on a 30 m DEM → f = 4");
  assert(pickMaxsegFactor(800, 900, 30, 20000, 100).f === 3 && pickMaxsegFactor(800, 900, 30, 20000, 20).f === 1,
    "requests round to the nearest whole factor, never below 1");
  // Big DEM: the budget wins over a finer request, a coarser request wins over the budget.
  const Hb = 9000, Wb = 15000; // 135 M cells
  p = pickMaxsegFactor(Hb, Wb, 5, 20000);
  assert(Math.ceil(Hb / p.f) * Math.ceil(Wb / p.f) <= MAXSEG_CELL_BUDGET
    && Math.ceil(Hb / (p.f - 1)) * Math.ceil(Wb / (p.f - 1)) > MAXSEG_CELL_BUDGET,
    `big DEM: the smallest factor under the budget (f = ${p.f})`);
  assert(pickMaxsegFactor(Hb, Wb, 5, 20000, 10).f === p.f, "a request finer than automatic cannot be met");
  assert(pickMaxsegFactor(Hb, Wb, 5, 20000, 100).f === 20, "a coarser request is honoured");
  // The caller's resolution check: steps < 4 cannot be searched.
  assert(pickMaxsegFactor(800, 900, 30, 1000, 500).steps < 4, "a cell too coarse for the target shows in `steps`");
  assert(pickMaxsegFactor(100, 100, 30, 1000, 0, 0) === null, "no factor fits a zero budget → null");
}

// ---- 10b. where a fixed point on blocked ground goes (nearestAllowedCell) ----
{
  console.log("fixed point on blocked ground (lib/maxseg-coarsen.js)");
  const H = 9, W = 11, dx = 30, dy = 10; // anisotropic on purpose: metres decide, not cells
  const al = new Uint8Array(H * W);
  const open = (r, c) => { al[r * W + c] = 1; };
  open(4, 5);
  let n = nearestAllowedCell(al, H, W, 4, 5, dx, dy, 1000);
  assert(n && n.idx === 4 * W + 5 && n.distM === 0, "an open cell is its own answer, 0 m away");
  // Blocked cell with open ground 1 column away (30 m) and 2 rows away (20 m): the 20 m one wins.
  al.fill(0); open(4, 6); open(6, 5);
  n = nearestAllowedCell(al, H, W, 4, 5, dx, dy, 1000);
  assert(n && n.idx === 6 * W + 5 && Math.abs(n.distM - 20) < 1e-9, "the nearest in METRES wins (20 m down beats 30 m across)");
  // Agrees with a brute-force scan on random masks; never beyond the limit.
  const rng = prng(77); let bad = 0, beyond = 0, cases = 0;
  for (let k = 0; k < 400; k++) {
    for (let i = 0; i < H * W; i++) al[i] = rng() < 0.15 ? 1 : 0;
    const r = (rng() * H) | 0, c = (rng() * W) | 0, maxM = 20 + rng() * 120;
    let bd = Infinity;
    for (let rr = 0; rr < H; rr++) for (let cc = 0; cc < W; cc++) {
      if (!al[rr * W + cc]) continue;
      const d = Math.hypot((rr - r) * dy, (cc - c) * dx);
      if (d < bd) bd = d;
    }
    const got = nearestAllowedCell(al, H, W, r, c, dx, dy, maxM);
    cases++;
    if (bd <= maxM) { if (!got || Math.abs(got.distM - bd) > 1e-9 || !al[got.idx]) bad++; }
    else if (got) beyond++;
  }
  assert(bad === 0 && beyond === 0, `matches a full scan on ${cases} random masks; nothing beyond the limit`);
  al.fill(0);
  assert(nearestAllowedCell(al, H, W, 4, 5, dx, dy, 1000) === null, "no open ground in reach → null");
  open(0, 0);
  assert(nearestAllowedCell(al, H, W, 8, 10, dx, dy, 100) === null, "open ground beyond the limit → null");
  assert(nearestAllowedCell(al, H, W, -1, 5, dx, dy, 1000) === null && nearestAllowedCell(al, H, W, 4, W, dx, dy, 1000) === null
    && nearestAllowedCell(al, H, W, NaN, 5, dx, dy, 1000) === null, "a cell outside the grid → null");
}

// ---- 11. fixed point (msg.anchor) ----
// INDEPENDENT reference for the worker's anchored ceiling, from its statement:
// weights w_i ≥ 0 on the cells within Lcap of the anchor (geodesic, 8 moves
// over allowed cells), w_i ≤ diag (diag/2 at the anchor), and for every bin
// b: Σ_{bin_i ≥ b} w_i ≤ min(Lcap, Lcap − b·δ + diag/2), δ = min(dx, dy),
// bin_i = ⌊D_i·(1 − 1e-6)/δ⌋. Maximised by the greedy "hottest first, as
// much as every set still allows" (laminarGreedy — itself checked against
// brute force below). Distances by plain relaxation to a fixed point (the
// worker runs Dijkstra on a heap); a full sort (the worker pops a heap and
// skips exhausted bins).
function laminarGreedy(values, bins, caps, slack0) {
  const slack = slack0.slice();
  const order = values.map((_, i) => i).sort((a, b) => values[b] - values[a] || a - b);
  let total = 0;
  for (const i of order) {
    let a = caps[i];
    for (let b = 0; b <= bins[i]; b++) a = Math.min(a, slack[b]);
    if (!(a > 0)) continue;
    total += values[i] * a;
    for (let b = 0; b <= bins[i]; b++) slack[b] -= a;
  }
  return total;
}
// Exact maximum of the same program for INTEGER caps/slacks by enumeration
// (a laminar system is totally unimodular: an integer optimum exists).
function laminarBrute(values, bins, caps, slack0) {
  let best = 0;
  const n = values.length, w = new Array(n).fill(0);
  const feasible = () => {
    for (let b = 0; b < slack0.length; b++) {
      let s = 0;
      for (let i = 0; i < n; i++) if (bins[i] >= b) s += w[i];
      if (s > slack0[b]) return false;
    }
    return true;
  };
  const rec = (i, val) => {
    if (i === n) { if (val > best && feasible()) best = val; return; }
    for (let a = 0; a <= caps[i]; a++) { w[i] = a; rec(i + 1, val + a * values[i]); }
    w[i] = 0;
  };
  rec(0, 0);
  return best;
}
function geodesicFrom(anchor, allowed, H, W, dx, dy, cap) {
  const lens = moveLens(dx, dy);
  const D = new Float64Array(H * W).fill(Infinity);
  D[anchor] = 0;
  for (let changed = true; changed;) {
    changed = false;
    for (let i = 0; i < H * W; i++) {
      if (D[i] === Infinity) continue;
      const r = (i / W) | 0, c = i - r * W;
      for (let k = 0; k < 8; k++) {
        const nr = r + DRS[k], nc = c + DCS[k];
        if (nr < 0 || nr >= H || nc < 0 || nc >= W || !allowed[nr * W + nc]) continue;
        const nd = D[i] + lens[k];
        if (nd <= cap && nd < D[nr * W + nc]) { D[nr * W + nc] = nd; changed = true; }
      }
    }
  }
  return D;
}
function refAnchoredBound(F, allowed, H, W, dx, dy, targetLenM, anchor) {
  const diag = Math.hypot(dx, dy), Lcap = targetLenM + diag, delta = Math.min(dx, dy);
  const D = geodesicFrom(anchor, allowed, H, W, dx, dy, Lcap);
  const values = [], bins = [], caps = [];
  let maxBin = 0;
  for (let i = 0; i < H * W; i++) {
    if (D[i] === Infinity || !(F[i] > 0)) continue;
    const bin = Math.floor(D[i] * (1 - 1e-6) / delta);
    values.push(F[i]); bins.push(bin); caps.push(i === anchor ? diag / 2 : diag);
    if (bin > maxBin) maxBin = bin;
  }
  const slack = [];
  for (let b = 0; b <= maxBin; b++) slack.push(Math.min(Lcap, Lcap - b * delta + diag / 2));
  return laminarGreedy(values, bins, caps, slack);
}
{
  console.log("fixed point: the greedy of the ceiling is the exact maximum (brute force)");
  const rnd = prng(2024);
  let ok = true, n = 0;
  for (let t = 0; t < 400; t++) {
    const cells = 2 + ((rnd() * 5) | 0), nb = 1 + ((rnd() * 4) | 0);
    const values = [], bins = [], caps = [];
    for (let i = 0; i < cells; i++) { values.push(1 + ((rnd() * 9) | 0)); bins.push((rnd() * nb) | 0); caps.push(1 + ((rnd() * 3) | 0)); }
    // nested sets: the capacity falls with the bin, as in the ceiling
    const slack = []; let cap = 2 + ((rnd() * 8) | 0);
    for (let b = 0; b < nb; b++) { slack.push(cap); cap = Math.max(0, cap - ((rnd() * 3) | 0)); }
    if (laminarGreedy(values, bins, caps, slack) !== laminarBrute(values, bins, caps, slack)) ok = false;
    n++;
  }
  assert(ok, `greedy == brute-force maximum on ${n} random small programs`);
}
{
  console.log("fixed point: quality and ceiling vs exact enumeration from the anchor");
  for (const { name, dx, dy } of [
    { name: "square cells", dx: 100, dy: 100 },
    { name: "anisotropic cells", dx: 60, dy: 100 },
  ]) {
    let worst = 1, mean = 0, n = 0, valid = true, sums = true, bounds = true, refs = true, floors = true, tight = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const H = 6, W = 6, N = H * W;
      const rnd = prng(seed * 7919);
      const density = new Float32Array(N);
      for (let i = 0; i < N; i++) density[i] = rnd() < 0.25 ? 0 : rnd() * 10;
      const allowed = new Uint8Array(N).fill(1);
      for (let k = 0; k < 3; k++) allowed[(rnd() * N) | 0] = 0;
      let anchor; do { anchor = (rnd() * N) | 0; } while (!allowed[anchor]);
      const targetLenM = 400 + ((rnd() * 3) | 0) * 100;
      const go = (turnExp) => run({
        kind: "maxseg", turnExp, elongExp: 0, anchor,
        density: new Float32Array(density), allowed: new Uint8Array(allowed), H, W, dx, dy, targetLenM,
      }).done;
      // Penalized objective (the search's own): how close to the exact optimum.
      const refPen = exactBest(density, allowed, H, W, dx, dy, targetLenM, false, anchor);
      const pen = go(0.5);
      if (!pen) { valid = false; continue; }
      const aPen = auditPath(pen, density, allowed, H, W, dx, dy);
      if (!aPen.ok || pen.path[0] !== anchor) valid = false;
      if (Math.abs(aPen.sum - pen.sum) > 1e-9 * Math.max(1, pen.sum) || Math.abs(aPen.len - pen.lengthM) > 1e-9 * aPen.len) sums = false;
      const ratio = refPen > 0 ? aPen.pen / refPen : 1;
      if (ratio > 1 + 1e-9) valid = false;
      worst = Math.min(worst, ratio); mean += ratio; n++;
      // Raw objective (shape knobs off): the ceiling against the exact optimum.
      const refRaw = exactBest(density, allowed, H, W, dx, dy, targetLenM, true, anchor);
      const raw = go(0);
      const seg = raw.segments[0];
      const want = refAnchoredBound(density, allowed, H, W, dx, dy, targetLenM, anchor);
      if (!(seg.bound >= refRaw * (1 - 1e-12))) bounds = false;
      if (Math.abs(seg.bound - want) > 1e-9 * Math.max(1, want)) refs = false;
      if (!(seg.sum <= refRaw * (1 + 1e-12))) valid = false;
      if (seg.bound > 0 && !(seg.floor <= 1 && Math.abs(seg.floor - seg.searchSum / seg.bound) <= 1e-12)) floors = false;
      if (refRaw > 0) tight += refRaw / seg.bound;
    }
    assert(valid, `${name}: every result is a valid simple path that starts at the anchor, never above the exact optimum`);
    assert(sums, `${name}: reported sum and length == the path's own recomputed values`);
    // Deterministic (fixed seeds): measured worst 0.84 / mean 0.95 — the free
    // search measures 0.82 / 0.93 against ITS exact optimum on these fields.
    assert(worst >= 0.80 && mean / n >= 0.93,
      `${name}: close to the exact penalized optimum from the anchor (worst ${worst.toFixed(3)}, mean ${(mean / n).toFixed(3)} over ${n} fields)`);
    assert(bounds, `${name}: the ceiling is never below the exact raw optimum from the anchor (on average the optimum is ${(100 * tight / n).toFixed(0)}% of it)`);
    assert(refs, `${name}: the ceiling == the independent recomputation`);
    assert(floors, `${name}: floor = searchSum ÷ bound, never above 1`);
  }
}
{
  console.log("fixed point: a corridor far beyond the rollout is reached and ridden");
  // Anchor in a zero field, 40 cells (2 km) south of the only corridor — more
  // than three rollouts away. The best line goes straight to it and rides it:
  // 2 km of nothing, then 4 km at 5.
  const H = 120, W = 200, N = H * W, dx = 50, dy = 50, targetLenM = 6000;
  const density = new Float32Array(N);
  for (let c = 10; c < 190; c++) density[20 * W + c] = 5;
  const anchor = 60 * W + 100;
  for (const [turnExp, elongExp] of [[0.5, 0.5], [0, 0]]) {
    const { done, error } = run({
      kind: "maxseg", turnExp, elongExp, elongLookbackM: targetLenM / 8, anchor,
      density: new Float32Array(density), allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM,
    });
    assert(!error && done && done.path[0] === anchor, `knobs ${turnExp}/${elongExp}: a line from the anchor`);
    if (!done) continue;
    const seg = done.segments[0];
    const audit = auditPath(done, density, new Uint8Array(N).fill(1), H, W, dx, dy);
    const onRow = Array.from(done.path).filter((i) => ((i / W) | 0) === 20).length;
    assert(audit.ok && onRow * dx >= 0.9 * (targetLenM - 2000),
      `knobs ${turnExp}/${elongExp}: rides the corridor for ${(onRow * dx / 1000).toFixed(1)} km of the 4 km left after the approach`);
    assert(seg.sum >= 0.97 * 5 * (targetLenM - 2000), `knobs ${turnExp}/${elongExp}: collects ${seg.sum.toFixed(0)} of the ≈ ${5 * (targetLenM - 2000)} possible`);
    assert(seg.floor > 0.93 && seg.floor <= 1, `knobs ${turnExp}/${elongExp}: and the ceiling says so (floor ${(100 * seg.floor).toFixed(0)}%)`);
  }
  // On the corridor itself the ceiling is tight.
  const { done } = run({
    kind: "maxseg", turnExp: 0, elongExp: 0, anchor: 20 * W + 100,
    density: new Float32Array(density), allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM: 3000,
  });
  assert(done.segments[0].floor > 0.97, `an anchor on the corridor: floor ${(100 * done.segments[0].floor).toFixed(1)}%`);
}
{
  console.log("fixed point: several segments, the peel and the diversity weight");
  for (const { name, H, W, dx, dy, targetLenM, seed, divM } of [
    { name: "square, peel only", H: 48, W: 70, dx: 100, dy: 100, targetLenM: 800, seed: 7, divM: 0 },
    { name: "anisotropic, peel only", H: 60, W: 45, dx: 60, dy: 100, targetLenM: 700, seed: 21, divM: 0 },
    { name: "square, diversity 1.2 km", H: 48, W: 70, dx: 100, dy: 100, targetLenM: 800, seed: 7, divM: 1200 },
    { name: "anisotropic, diversity 0.9 km", H: 60, W: 45, dx: 60, dy: 100, targetLenM: 700, seed: 21, divM: 900 },
  ]) {
    const N = H * W, nSegments = 5;
    const rnd = prng(seed);
    const density = new Float32Array(N);
    for (let i = 0; i < N; i++) density[i] = rnd();
    for (let r = 10; r < 26; r++) for (let c = 8; c < 30; c++) density[r * W + c] += 3 * rnd();
    const allowed = new Uint8Array(N).fill(1);
    for (let r = 0; r < H; r++) allowed[r * W + 37] = r % 9 === 0 ? 1 : 0; // a wall with gaps
    const anchor = 18 * W + 20;
    const { done, error } = run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0.5, elongLookbackM: targetLenM / 8, nSegments, diversityM: divM, anchor,
      density: new Float32Array(density), allowed: new Uint8Array(allowed), H, W, dx, dy, targetLenM,
    });
    assert(!error && done && done.segments.length === nSegments, `${name}: ${nSegments} segments`);
    if (!done) continue;
    const peeled = new Float32Array(density);
    const found = [];
    let worst = 0, starts = true, valid = true, floorsOk = true, sumsOk = true, apart = true;
    for (const seg of done.segments) {
      const F = divM > 0 ? diversityField(peeled, found, H, W, dx, dy, divM) : peeled;
      const want = refAnchoredBound(F, allowed, H, W, dx, dy, targetLenM, anchor);
      worst = Math.max(worst, Math.abs(seg.bound - want) / want);
      if (seg.path[0] !== anchor) starts = false;
      const onF = auditPath(seg, F, allowed, H, W, dx, dy), onRaw = auditPath(seg, peeled, allowed, H, W, dx, dy);
      if (!onF.ok) valid = false;
      if (Math.abs(onF.sum - seg.searchSum) > 1e-5 * Math.max(1, onF.sum) || Math.abs(onRaw.sum - seg.sum) > 1e-5 * Math.max(1, onRaw.sum)) sumsOk = false;
      if (!(seg.floor <= 1 && Math.abs(seg.floor - seg.searchSum / seg.bound) <= 1e-12)) floorsOk = false;
      // Beyond the tube around the anchor, a later segment shares no cell with an earlier one's tube.
      for (const prevPath of found) {
        const tube = new Set();
        for (const cell of prevPath) {
          const r = (cell / W) | 0, c = cell - r * W;
          for (let rr = r - 1; rr <= r + 1; rr++) for (let cc = c - 1; cc <= c + 1; cc++) tube.add(rr * W + cc);
        }
        let shared = 0;
        for (const cell of seg.path) if (tube.has(cell)) shared++;
        if (shared > 0.5 * seg.path.length) apart = false;
      }
      peelTube(peeled, seg.path, H, W);
      found.push(seg.path);
    }
    assert(starts && valid, `${name}: every segment is a valid simple path that starts at the anchor`);
    assert(apart, `${name}: each one leaves by another way (no segment rides an earlier one)`);
    assert(worst <= (divM > 0 ? 1e-5 : 1e-9), `${name}: every segment's ceiling == recomputed from scratch on the field it searched (max rel Δ ${worst.toExponential(1)})`);
    assert(sumsOk, `${name}: sum == the line's integral of the peeled density, searchSum == of the search field`);
    assert(floorsOk, `${name}: floor = searchSum ÷ bound, never above 1`);
  }
}
{
  console.log("fixed point: effort, walls, bad anchors");
  const mk = (seed, H, W) => {
    const rnd = prng(seed);
    const density = new Float32Array(H * W);
    for (let i = 0; i < H * W; i++) density[i] = rnd() < 0.08 ? 5 + 5 * rnd() : rnd();
    return density;
  };
  // More effort is never worse in the search's own order.
  {
    let ok = true, improved = 0, runs = 0, sameBound = true;
    for (const { dx, dy } of [{ dx: 100, dy: 100 }, { dx: 60, dy: 100 }])
      for (let seed = 1; seed <= 6; seed++) {
        const H = 44, W = 56, targetLenM = 1200, anchor = (7 + seed * 5) * W + 9 + seed * 6;
        let prev = null, bound = null;
        for (const effort of [1, 2, 4, 8]) {
          const { done } = run({
            kind: "maxseg", turnExp: 0.5, elongExp: 0.5, effort, anchor,
            density: mk(100 + seed, H, W), allowed: new Uint8Array(H * W).fill(1), H, W, dx, dy, targetLenM,
          });
          const sg = done.segments[0];
          const key = [sg.lengthM >= 0.95 * targetLenM ? 1 : 0, sg.score];
          if (prev && (key[0] < prev[0] || (key[0] === prev[0] && key[1] < prev[1]))) ok = false;
          if (prev && key[1] > prev[1]) improved++;
          if (bound !== null && sg.bound !== bound) sameBound = false;
          prev = key; bound = sg.bound; runs++;
        }
      }
    assert(ok, `more effort is never worse (${runs} runs; it strictly improved ${improved} times)`);
    assert(sameBound, "the ceiling does not depend on the effort");
  }
  // No anchor / null = the free search, to the bit.
  {
    const H = 50, W = 64, dx = 100, dy = 100, targetLenM = 1500;
    const base = { kind: "maxseg", turnExp: 0.5, elongExp: 0.5, nSegments: 3, H, W, dx, dy, targetLenM };
    const go = (extra) => run({ ...base, ...extra, density: mk(3, H, W), allowed: new Uint8Array(H * W).fill(1) }).done;
    const ref = go({});
    const same = (m) => m && m.segments.length === ref.segments.length && m.segments.every((sg, i) =>
      sg.sum === ref.segments[i].sum && sg.score === ref.segments[i].score && sg.bound === ref.segments[i].bound &&
      sg.path.length === ref.segments[i].path.length && sg.path.every((v, j) => v === ref.segments[i].path[j]));
    assert(same(go({ anchor: null })) && same(go({ anchor: undefined })), "anchor null / undefined == the free search (same paths, sums, scores, bounds)");
    const anch = go({ anchor: 25 * W + 30 });
    assert(anch && anch.segments.every((sg) => sg.path[0] === 25 * W + 30) && !same(anch), "with an anchor every segment starts there");
  }
  // A wall: the line never crosses it, and neither does the ceiling.
  {
    const H = 30, W = 40, N = H * W, dx = 100, dy = 100, targetLenM = 1500;
    const density = new Float32Array(N);
    const rnd = prng(5);
    for (let i = 0; i < N; i++) density[i] = rnd();
    for (let r = 0; r < H; r++) for (let c = 22; c < W; c++) density[r * W + c] = 50; // the hot side
    const allowed = new Uint8Array(N).fill(1);
    for (let r = 0; r < H; r++) allowed[r * W + 20] = 0;                                // full wall
    const anchor = 15 * W + 8;
    const { done } = run({ kind: "maxseg", turnExp: 0.5, elongExp: 0, anchor, density: new Float32Array(density), allowed, H, W, dx, dy, targetLenM });
    const seg = done.segments[0];
    assert(Array.from(seg.path).every((i) => i % W < 20), "the line stays on the anchor's side of a wall");
    let side = 0;
    for (let i = 0; i < N; i++) if (i % W < 20) side += density[i];
    assert(seg.bound <= Math.hypot(dx, dy) * side, "the ceiling counts only what the anchor can reach");
    assert(Math.abs(seg.bound - refAnchoredBound(density, allowed, H, W, dx, dy, targetLenM, anchor)) <= 1e-9 * seg.bound, "…and == the independent recomputation");
  }
  // Bad anchors are errors — never a silent free search.
  {
    const H = 12, W = 12, N = H * W;
    const allowed = new Uint8Array(N).fill(1);
    allowed[40] = 0;
    for (const k of [0, 1, 2, 12, 14, 24, 25, 26]) allowed[60 + k] = 0;  // ring around cell 73 (row 6, col 1)
    const go = (anchor) => run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0, anchor,
      density: new Float32Array(N).fill(1), allowed: new Uint8Array(allowed), H, W, dx: 100, dy: 100, targetLenM: 500,
    });
    const bad = (a) => { const { done, error } = go(a); return !done && !!error && /anchor_blocked/.test(error.message); };
    assert(bad(40), "an anchor on a blocked cell errors as anchor_blocked");
    assert(bad(N) && bad(-1) && bad(-5) && bad(2.5) && bad(NaN) && bad("7") && bad({}), "out of range / fractional / NaN / not a number → anchor_blocked");
    const { done, error } = go(73);
    assert(!done && error && /unreachable/.test(error.message), "an anchor walled in on every side errors as unreachable");
    assert(go(0).done && go(0).done.path[0] === 0, "cell 0 is a valid anchor");
  }
  // An over-long target: answers, and the ceiling is every reachable cell at full weight.
  {
    const H = 12, W = 14, N = H * W, dx = 100, dy = 100, anchor = 5 * W + 6;
    const rnd = prng(4);
    const density = new Float32Array(N);
    let total = 0;
    for (let i = 0; i < N; i++) { density[i] = rnd(); total += density[i]; }
    const diag = Math.hypot(dx, dy);
    for (const targetLenM of [1e7, Infinity]) {
      const { done, error } = run({
        kind: "maxseg", turnExp: 0, elongExp: 0, anchor,
        density: new Float32Array(density), allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM,
      });
      const seg = done && done.segments[0];
      const want = diag * total - (diag / 2) * density[anchor];
      assert(!error && seg && seg.path[0] === anchor && Math.abs(seg.bound - want) <= 1e-9 * want && seg.floor > 0 && seg.floor <= 1,
        `target ${targetLenM} m: bound = diag × Σ density − half a step at the anchor, floor ${seg ? (100 * seg.floor).toFixed(0) : "?"}%`);
    }
  }
}

// ---- 12. fixed end (msg.anchorEnd) and circuits (anchorEnd == anchor) ----
// Exact reference: every simple path from S to E (a circuit: S → ≥ 2 other
// cells → S) no longer than Lcap = target + diag — the worker's hard cap.
// Returns the best penalized (or raw) score among the lines that reach 95 %
// of the target (the search takes those first), the best among all, and
// the longest length. Exponential; small grids only.
function exactClosed(density, allowed, H, W, dx, dy, targetLenM, S, E, raw = false) {
  const lens = moveLens(dx, dy), diag = Math.hypot(dx, dy), Lcap = targetLenM + diag;
  const tf = raw ? Array.from({ length: 8 }, () => new Array(8).fill(1)) : turnTable(dx, dy);
  const er = (E / W) | 0, ec = E % W;
  const oct = (r, c) => {
    const ar = Math.abs(r - er), ac = Math.abs(c - ec), m = Math.min(ar, ac);
    return m * diag + (ar - m) * dy + (ac - m) * dx;
  };
  const loop = S === E, visited = new Uint8Array(H * W);
  let full = -Infinity, any = -Infinity, longest = 0;
  const step = (r, c, prevK, len, val, cells) => {
    for (let k = 0; k < 8; k++) {
      const nr = r + DRS[k], nc = c + DCS[k];
      if (nr < 0 || nr >= H || nc < 0 || nc >= W) continue;
      const n = nr * W + nc;
      if (!allowed[n]) continue;
      const nl = len + lens[k];
      if (nl + oct(nr, nc) > Lcap + 1e-9) continue;     // cannot reach E in time (walls only add)
      const nv = val + 0.5 * (density[r * W + c] + density[n]) * lens[k] * (prevK < 0 ? 1 : tf[prevK][k]);
      if (n === E) {
        if (loop && cells < 2) continue;
        if (nl >= 0.95 * targetLenM && nv > full) full = nv;
        if (nv > any) any = nv;
        if (nl > longest) longest = nl;
        continue;
      }
      if (visited[n]) continue;
      visited[n] = 1;
      step(nr, nc, k, nl, nv, cells + 1);
      visited[n] = 0;
    }
  };
  visited[S] = 1;
  step((S / W) | 0, S % W, -1, 0, 0, 0);
  return { full, any, longest };
}
// A closed line's own audit: 8-neighbour steps over allowed cells, from S to
// E, no cell twice (a circuit: only S, at both ends, and ≥ 3 cells), no
// longer than Lcap; recomputed raw sum, penalized score and length.
function auditClosed(m, density, allowed, H, W, dx, dy, targetLenM, S, E) {
  const lens = moveLens(dx, dy), tf = turnTable(dx, dy), p = m.path, loop = S === E;
  let ok = p.length >= 2 && p[0] === S && p[p.length - 1] === E;
  const seen = new Set();
  let sum = 0, pen = 0, len = 0, prevK = -1;
  for (let i = 0; i < p.length; i++) {
    if (!allowed[p[i]]) ok = false;
    if (seen.has(p[i]) && !(loop && i === p.length - 1)) ok = false;
    seen.add(p[i]);
    if (i === 0) continue;
    const ar = (p[i - 1] / W) | 0, ac = p[i - 1] - ar * W, br = (p[i] / W) | 0, bc = p[i] - br * W;
    let k = -1;
    for (let j = 0; j < 8; j++) if (DRS[j] === br - ar && DCS[j] === bc - ac) k = j;
    if (k === -1) { ok = false; continue; }
    const base = 0.5 * (density[p[i - 1]] + density[p[i]]) * lens[k];
    sum += base; pen += base * (prevK < 0 ? 1 : tf[prevK][k]); len += lens[k]; prevK = k;
  }
  if (loop && seen.size < 3) ok = false;
  if (len > targetLenM + Math.hypot(dx, dy) + 1e-9) ok = false;
  return { ok, sum, pen, len };
}
// INDEPENDENT reference for the worker's closed ceiling, from its statement:
// on a line S → E no longer than Lcap, a cell at geodesic distance D_S from
// S and D_E from E sits at along-line position p with D_S ≤ p ≤ len − D_E.
// So (cell weights w as in the anchored ceiling; diag/2 at S and at E, diag
// at S on a circuit, where it is both ends):
//   Σ_{min(D_S,D_E) ≥ d} w ≤ min(Lcap, Lcap − 2d + diag)
//   Σ_{D_S ≥ d} w ≤ min(Lcap, Lcap − d + diag/2), and the same with D_E,
// each family nested (a chain) plus the per-cell caps — laminar, so each
// greedy is that relaxation's exact maximum; the ceiling is the smallest of
// the three (a circuit: only the first, D_E = D_S). Only cells with
// D_S + D_E ≤ Lcap can be on such a line.
function refClosedBound(F, allowed, H, W, dx, dy, targetLenM, S, E) {
  const diag = Math.hypot(dx, dy), Lcap = targetLenM + diag, delta = Math.min(dx, dy);
  const DS = geodesicFrom(S, allowed, H, W, dx, dy, Lcap), DE = geodesicFrom(E, allowed, H, W, dx, dy, Lcap);
  const loop = S === E;
  const chain = (keyOf, slackAt) => {
    const values = [], bins = [], caps = [];
    let maxBin = 0;
    for (let i = 0; i < H * W; i++) {
      if (!(DS[i] + DE[i] <= Lcap) || !(F[i] > 0)) continue;
      const bin = Math.floor(keyOf(i) * (1 - 1e-6) / delta);
      values.push(F[i]); bins.push(bin);
      caps.push(i === S ? (loop ? diag : diag / 2) : i === E ? diag / 2 : diag);
      if (bin > maxBin) maxBin = bin;
    }
    const slack = [];
    for (let b = 0; b <= maxBin; b++) slack.push(Math.max(0, slackAt(b * delta)));
    return laminarGreedy(values, bins, caps, slack);
  };
  let ub = chain((i) => Math.min(DS[i], DE[i]), (d) => Math.min(Lcap, Lcap - 2 * d + diag));
  if (!loop) {
    ub = Math.min(ub,
      chain((i) => DS[i], (d) => Math.min(Lcap, Lcap - d + diag / 2)),
      chain((i) => DE[i], (d) => Math.min(Lcap, Lcap - d + diag / 2)));
  }
  return ub;
}
{
  console.log("fixed end and circuits: quality and ceiling vs exact enumeration");
  for (const loopMode of [false, true])
    for (const { name, dx, dy } of [
      { name: "square cells", dx: 100, dy: 100 },
      { name: "anisotropic cells", dx: 60, dy: 100 },
    ]) {
      const label = `${loopMode ? "circuit" : "start → end"}, ${name}`;
      let worst = 1, mean = 0, n = 0, valid = true, sums = true, bounds = true, refs = true, floors = true, fulls = true, tight = 0;
      for (let seed = 1; seed <= 24; seed++) {
        const H = 6, W = 6, N = H * W;
        const rnd = prng(seed * 7919 + (loopMode ? 5 : 0));
        const density = new Float32Array(N);
        for (let i = 0; i < N; i++) density[i] = rnd() < 0.25 ? 0 : rnd() * 10;
        const allowed = new Uint8Array(N).fill(1);
        for (let k = 0; k < 3; k++) allowed[(rnd() * N) | 0] = 0;
        let S; do { S = (rnd() * N) | 0; } while (!allowed[S]);
        let E = S;
        if (!loopMode) do { E = (rnd() * N) | 0; } while (!allowed[E] || E === S);
        const targetLenM = 500 + ((rnd() * 3) | 0) * 100;
        const go = (turnExp) => run({
          kind: "maxseg", turnExp, elongExp: 0, anchor: S, anchorEnd: E,
          density: new Float32Array(density), allowed: new Uint8Array(allowed), H, W, dx, dy, targetLenM,
        }).done;
        const ex = exactClosed(density, allowed, H, W, dx, dy, targetLenM, S, E);
        const pen = go(0.5);
        if (!pen) { valid = false; continue; }
        const a = auditClosed(pen, density, allowed, H, W, dx, dy, targetLenM, S, E);
        if (!a.ok) valid = false;
        if (Math.abs(a.sum - pen.sum) > 1e-9 * Math.max(1, pen.sum) || Math.abs(a.len - pen.lengthM) > 1e-9 * a.len) sums = false;
        // A line reaching 95 % of the target exists → the search found one.
        if (ex.full > -Infinity && a.len < 0.95 * targetLenM) fulls = false;
        const ref = ex.full > -Infinity ? ex.full : ex.any;
        const ratio = ref > 0 ? a.pen / ref : 1;
        if (ratio > 1 + 1e-9) valid = false;
        worst = Math.min(worst, ratio); mean += ratio; n++;
        const exRaw = exactClosed(density, allowed, H, W, dx, dy, targetLenM, S, E, true);
        const seg = go(0).segments[0];
        const want = refClosedBound(density, allowed, H, W, dx, dy, targetLenM, S, E);
        if (!(seg.bound >= exRaw.any * (1 - 1e-12))) bounds = false;
        if (Math.abs(seg.bound - want) > 1e-9 * Math.max(1, want)) refs = false;
        if (seg.bound > 0 && !(seg.floor <= 1 && Math.abs(seg.floor - seg.searchSum / seg.bound) <= 1e-12)) floors = false;
        if (exRaw.any > 0) tight += exRaw.any / seg.bound;
      }
      assert(valid, `${label}: every result is a valid simple line from S to E within Lcap, never above the exact optimum`);
      assert(sums, `${label}: reported sum and length == the line's own recomputed values`);
      assert(fulls, `${label}: whenever a line reaching 95 % of the target exists, the result reaches it`);
      // Deterministic (fixed seeds). Measured: start → end worst 0.89 / 0.84,
      // circuits 0.91 / 0.89; means 0.975–0.981.
      assert(worst >= 0.80 && mean / n >= 0.95,
        `${label}: close to the exact penalized optimum (worst ${worst.toFixed(3)}, mean ${(mean / n).toFixed(3)} over ${n} fields)`);
      assert(bounds, `${label}: the ceiling is never below the exact raw optimum (on average the optimum is ${(100 * tight / n).toFixed(0)}% of it)`);
      assert(refs, `${label}: the ceiling == the independent recomputation`);
      assert(floors, `${label}: floor = searchSum ÷ bound, never above 1`);
    }
}
{
  console.log("fixed end and circuits: shape knobs on, still valid lines");
  let valid = true, n = 0;
  for (const loopMode of [false, true])
    for (const { dx, dy } of [{ dx: 100, dy: 100 }, { dx: 60, dy: 100 }])
      for (let seed = 1; seed <= 12; seed++) {
        const H = 9, W = 9, N = H * W;
        const rnd = prng(seed * 131 + (loopMode ? 7 : 0));
        const density = new Float32Array(N);
        for (let i = 0; i < N; i++) density[i] = rnd() < 0.3 ? 0 : rnd() * 10;
        const allowed = new Uint8Array(N).fill(1);
        for (let k = 0; k < 6; k++) allowed[(rnd() * N) | 0] = 0;
        let S; do { S = (rnd() * N) | 0; } while (!allowed[S]);
        const targetLenM = 700 + ((rnd() * 4) | 0) * 100;
        // An end within reach (a farther one is the ends_too_far error, tested below).
        const D = geodesicFrom(S, allowed, H, W, dx, dy, Infinity);
        let E = S;
        if (!loopMode) do { E = (rnd() * N) | 0; } while (!allowed[E] || E === S || !(D[E] <= 0.8 * targetLenM));
        const { done } = run({
          kind: "maxseg", turnExp: 0.5, elongExp: 0.5, elongLookbackM: targetLenM / 6, anchor: S, anchorEnd: E,
          density: new Float32Array(density), allowed: new Uint8Array(allowed), H, W, dx, dy, targetLenM,
        });
        n++;
        if (!done) { valid = false; continue; }
        const a = auditClosed(done, density, allowed, H, W, dx, dy, targetLenM, S, E);
        if (!a.ok || Math.abs(a.sum - done.sum) > 1e-9 * Math.max(1, a.sum)) valid = false;
      }
  assert(valid, `turn + elongation + halo on: ${n} lines, all valid from S to E (circuits close on S)`);
}
{
  console.log("fixed end and circuits: two corridors, joined");
  // Start and end 2 km apart in a zero field, a hot corridor 1.5 km north of
  // both: the best 6 km line goes up, rides it and comes back down.
  const H = 100, W = 160, N = H * W, dx = 50, dy = 50, targetLenM = 6000;
  const density = new Float32Array(N);
  for (let c = 20; c < 140; c++) density[30 * W + c] = 5;
  const allowed = new Uint8Array(N).fill(1);
  for (const [S, E, what] of [[60 * W + 60, 60 * W + 100, "start → end"], [60 * W + 80, 60 * W + 80, "circuit"]]) {
    for (const [turnExp, elongExp] of [[0.5, 0.5], [0, 0]]) {
      const { done, error } = run({
        kind: "maxseg", turnExp, elongExp, elongLookbackM: targetLenM / 8, anchor: S, anchorEnd: E,
        density: new Float32Array(density), allowed, H, W, dx, dy, targetLenM,
      });
      assert(!error && done, `${what}, knobs ${turnExp}/${elongExp}: a line`);
      if (!done) continue;
      const a = auditClosed(done, density, allowed, H, W, dx, dy, targetLenM, S, E);
      const onRow = Array.from(done.path).filter((i) => ((i / W) | 0) === 30).length;
      // Start → end: up 1.5 km and down 1.5 km leave ≈ 3 km for the
      // corridor. A circuit must come back another way: the best is a V —
      // up and down on diagonals, ≈ 2.1 km along the corridor.
      const room = S === E ? 2100 : 3000;
      assert(a.ok && onRow * dx >= 0.85 * room, `${what}, knobs ${turnExp}/${elongExp}: rides the corridor for ${(onRow * dx / 1000).toFixed(1)} km of the ≈ ${room / 1000} km the way there and back leaves`);
      // The ceiling does not know the way back must be another way, so it is
      // looser on a circuit: it lets the corridor take everything the climb
      // leaves (≈ 3 km).
      const seg = done.segments[0];
      assert(seg.floor > (S === E ? 0.55 : 0.8) && seg.floor <= 1, `${what}, knobs ${turnExp}/${elongExp}: floor ${(100 * seg.floor).toFixed(0)}%`);
    }
  }
}
{
  console.log("fixed end and circuits: several segments, the peel and the diversity weight");
  for (const { name, dx, dy, divM, loopMode } of [
    { name: "start → end, peel only", dx: 100, dy: 100, divM: 0, loopMode: false },
    { name: "circuit, peel only", dx: 60, dy: 100, divM: 0, loopMode: true },
    { name: "start → end, diversity 1.2 km", dx: 100, dy: 100, divM: 1200, loopMode: false },
    { name: "circuit, diversity 0.9 km", dx: 60, dy: 100, divM: 900, loopMode: true },
  ]) {
    const H = 40, W = 50, N = H * W, targetLenM = 2000, nSegments = 4;
    const rnd = prng(17);
    const density = new Float32Array(N);
    for (let i = 0; i < N; i++) density[i] = rnd();
    for (let r = 8; r < 22; r++) for (let c = 8; c < 30; c++) density[r * W + c] += 3 * rnd();
    const allowed = new Uint8Array(N).fill(1);
    for (let r = 0; r < H; r++) allowed[r * W + 36] = r % 9 === 0 ? 1 : 0;
    const S = 20 * W + 15, E = loopMode ? S : 14 * W + 24;
    const { done, error } = run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0.5, elongLookbackM: targetLenM / 8, nSegments, diversityM: divM, anchor: S, anchorEnd: E,
      density: new Float32Array(density), allowed: new Uint8Array(allowed), H, W, dx, dy, targetLenM,
    });
    assert(!error && done && done.segments.length === nSegments, `${name}: ${nSegments} segments`);
    if (!done) continue;
    const peeled = new Float32Array(density), found = [];
    let worst = 0, valid = true, sumsOk = true, floorsOk = true;
    for (const seg of done.segments) {
      const F = divM > 0 ? diversityField(peeled, found, H, W, dx, dy, divM) : peeled;
      const want = refClosedBound(F, allowed, H, W, dx, dy, targetLenM, S, E);
      worst = Math.max(worst, Math.abs(seg.bound - want) / want);
      const onF = auditClosed(seg, F, allowed, H, W, dx, dy, targetLenM, S, E), onRaw = auditClosed(seg, peeled, allowed, H, W, dx, dy, targetLenM, S, E);
      if (!onF.ok) valid = false;
      if (Math.abs(onF.sum - seg.searchSum) > 1e-5 * Math.max(1, onF.sum) || Math.abs(onRaw.sum - seg.sum) > 1e-5 * Math.max(1, onRaw.sum)) sumsOk = false;
      if (!(seg.floor <= 1 && Math.abs(seg.floor - seg.searchSum / seg.bound) <= 1e-12)) floorsOk = false;
      peelTube(peeled, seg.path, H, W);
      found.push(seg.path);
    }
    assert(valid, `${name}: every segment is a valid line from S to E`);
    assert(worst <= (divM > 0 ? 1e-5 : 1e-9), `${name}: every segment's ceiling == recomputed on the field it searched (max rel Δ ${worst.toExponential(1)})`);
    assert(sumsOk, `${name}: sum == the line's integral of the peeled density, searchSum == of the search field`);
    assert(floorsOk, `${name}: floor = searchSum ÷ bound, never above 1`);
  }
}
{
  console.log("fixed end and circuits: effort, the start-only search untouched, errors");
  const mk = (seed, H, W) => {
    const rnd = prng(seed);
    const density = new Float32Array(H * W);
    for (let i = 0; i < H * W; i++) density[i] = rnd() < 0.08 ? 5 + 5 * rnd() : rnd();
    return density;
  };
  {
    let ok = true, improved = 0, runs = 0, sameBound = true;
    for (const loopMode of [false, true])
      for (const { dx, dy } of [{ dx: 100, dy: 100 }, { dx: 60, dy: 100 }])
        for (let seed = 1; seed <= 4; seed++) {
          const H = 40, W = 50, targetLenM = 1600, S = (8 + seed * 5) * W + 9 + seed * 6;
          const E = loopMode ? S : S + 6 * W + 5;
          let prev = null, bound = null;
          for (const effort of [1, 2, 4, 8]) {
            const { done } = run({
              kind: "maxseg", turnExp: 0.5, elongExp: 0.5, effort, anchor: S, anchorEnd: E,
              density: mk(200 + seed, H, W), allowed: new Uint8Array(H * W).fill(1), H, W, dx, dy, targetLenM,
            });
            const sg = done.segments[0];
            const key = [sg.lengthM >= 0.95 * targetLenM ? 1 : 0, sg.score];
            if (prev && (key[0] < prev[0] || (key[0] === prev[0] && key[1] < prev[1]))) ok = false;
            if (prev && key[1] > prev[1]) improved++;
            if (bound !== null && sg.bound !== bound) sameBound = false;
            prev = key; bound = sg.bound; runs++;
          }
        }
    assert(ok, `more effort is never worse (${runs} runs; it strictly improved ${improved} times)`);
    assert(sameBound, "the ceiling does not depend on the effort");
  }
  {
    const H = 50, W = 64, dx = 100, dy = 100, targetLenM = 1500, S = 25 * W + 30;
    const base = { kind: "maxseg", turnExp: 0.5, elongExp: 0.5, nSegments: 3, H, W, dx, dy, targetLenM, anchor: S };
    const go = (extra) => run({ ...base, ...extra, density: mk(3, H, W), allowed: new Uint8Array(H * W).fill(1) }).done;
    const ref = go({});
    const same = (m) => m && m.segments.length === ref.segments.length && m.segments.every((sg, i) =>
      sg.sum === ref.segments[i].sum && sg.score === ref.segments[i].score && sg.bound === ref.segments[i].bound &&
      sg.path.length === ref.segments[i].path.length && sg.path.every((v, j) => v === ref.segments[i].path[j]));
    assert(same(go({ anchorEnd: null })) && same(go({ anchorEnd: undefined })), "anchorEnd null / undefined == the start-only search (same paths, sums, scores, bounds)");
    const E = 30 * W + 40;
    const closedRun = go({ anchorEnd: E });
    assert(closedRun && closedRun.segments.every((sg) => sg.path[0] === S && sg.path[sg.path.length - 1] === E), "with an end every segment starts at S and ends at E");
    const circ = go({ anchorEnd: S });
    assert(circ && circ.segments.every((sg) => sg.path[0] === S && sg.path[sg.path.length - 1] === S), "end == start: every segment is a circuit through S");
  }
  {
    const H = 12, W = 14, N = H * W, dx = 100, dy = 100;
    const allowed = new Uint8Array(N).fill(1);
    allowed[150] = 0;
    for (const k of [0, 1, 2, 14, 16, 28, 29, 30]) allowed[70 + k] = 0;   // ring around cell 85 (row 6, col 1)
    // A one-cell corridor, walled on both long sides, open only at its east end.
    for (let c = 6; c <= 12; c++) { allowed[1 * W + c] = 0; allowed[3 * W + c] = 0; }
    allowed[2 * W + 5] = 0;
    const go = (anchor, anchorEnd, targetLenM = 800) => run({
      kind: "maxseg", turnExp: 0.5, elongExp: 0, anchor, anchorEnd,
      density: new Float32Array(N).fill(1), allowed: new Uint8Array(allowed), H, W, dx, dy, targetLenM,
    });
    const errs = (res, re) => !res.done && !!res.error && re.test(res.error.message);
    const S = 8 * W + 8;
    assert(errs(go(S, 150), /anchor_end_blocked/), "an end on a blocked cell errors as anchor_end_blocked");
    assert([N, -1, 2.5, NaN, "7", {}].every((e) => errs(go(S, e), /anchor_end_blocked/)), "out of range / fractional / NaN / not a number → anchor_end_blocked");
    assert(errs(go(null, S), /anchor_end_alone/) && errs(go(undefined, S), /anchor_end_alone/), "an end without a start errors as anchor_end_alone");
    assert(errs(go(S, 85), /end_unreachable/), "an end walled in on every side errors as end_unreachable");
    const far = go(11 * W + 13, 0, 500);
    const m = far.error && /ends_too_far \((\d+) m\)/.exec(far.error.message);
    const geo = geodesicFrom(11 * W + 13, allowed, H, W, dx, dy, Infinity)[0];
    assert(!far.done && m && Math.abs(+m[1] - geo) <= 0.5, `ends further apart than the target errors as ends_too_far with the distance (${m ? m[1] : "?"} m; geodesic ${geo.toFixed(0)} m)`);
    assert(errs(go(2 * W + 8, 2 * W + 8, 500), /no_circuit/), "a circuit from inside a one-cell corridor errors as no_circuit");
    const ok = go(2 * W + 8, 2 * W + 13, 500);
    assert(ok.done && ok.done.path[0] === 2 * W + 8 && ok.done.path[ok.done.path.length - 1] === 2 * W + 13, "…while a line between two cells of the corridor is found");
    assert(go(0, 0, 500).done && go(0, 1, 500).done, "cell 0 is a valid start and end");
  }
  {
    // An over-long target: answers, every cell a line can use at most once.
    const H = 12, W = 14, N = H * W, dx = 100, dy = 100, S = 5 * W + 6;
    const rnd = prng(4);
    const density = new Float32Array(N);
    for (let i = 0; i < N; i++) density[i] = rnd();
    for (const [E, what] of [[S, "circuit"], [9 * W + 2, "start → end"]])
      for (const targetLenM of [1e7, Infinity]) {
        const { done, error } = run({
          kind: "maxseg", turnExp: 0, elongExp: 0, anchor: S, anchorEnd: E,
          density: new Float32Array(density), allowed: new Uint8Array(N).fill(1), H, W, dx, dy, targetLenM,
        });
        const seg = done && done.segments[0];
        const a = seg && auditClosed(seg, density, new Uint8Array(N).fill(1), H, W, dx, dy, Number.isFinite(targetLenM) ? targetLenM : 1e300, S, E);
        assert(!error && seg && a.ok && seg.floor > 0 && seg.floor <= 1 && seg.lengthM > 0.5 * N * dx,
          `${what}, target ${targetLenM} m: a valid line through ${seg ? seg.path.length : "?"} of ${N} cells, floor ${seg ? (100 * seg.floor).toFixed(0) : "?"}%`);
      }
  }
}

// ---- 6. too_short guard ----
{
  console.log("too_short guard");
  const H = 4, W = 4;
  const { done, error } = run({
    kind: "maxseg",
    density: new Float32Array(H * W).fill(1), allowed: new Uint8Array(H * W).fill(1),
    H, W, dx: 100, dy: 100, targetLenM: 300, // < 4 cells
  });
  assert(!done && error && /too_short/.test(error.message), "target < 4 cells errors as too_short");
}

console.log(failures ? `\n${failures} FAILURE(S)` : "\nall ok");
process.exit(failures ? 1 : 0);
