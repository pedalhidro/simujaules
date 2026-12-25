// Tests for lib/pool-merge.js — the density pool's arrival-order-independent
// merge (app/run.js computeDensityField). Drives the real engines through
// their onmessage handlers — energy-worker.js densityField (like
// test-worker-pool.mjs) and wasm-worker.js with engine32.wasm attached (like
// wasm/test-wasm.mjs) — splits the refs into 3 and 4 densityPartial slices,
// and feeds them to the merger in EVERY arrival permutation. Asserts:
//   (a) slot-order merge → bit-identical totals for every permutation;
//   (b) the old arrival-order summation gives different bits for at least one
//       permutation on the same data (the test is sensitive). This bites on
//       the WASM engine's slices: its density accumulator is f64 (passes/N at
//       full precision), so adding 3+ of them is order-sensitive. The JS
//       engine's slices are f32 density and f64 sums of f32 energies, and a
//       handful of such values adds EXACTLY in f64 — the old order is
//       reported for it, not asserted;
//   (c) held slices are released as they merge, none survive the last merge,
//       and drop() (cancel / error) releases whatever is still held;
//   (d) the reach layer (v94, lib/reach.js) — the merged `energyCount` as a
//       share of the reference points: under an energy limit the count is
//       the same however the points are split into slices and on both
//       engines, no energy is summed where the count is zero, and the
//       percent raster of the bundle gives the count back exactly;
//   (e) the same count interpolated off the streets (v106) by the worker's
//       own "interp" job: street cells keep the whole count, a street no
//       point reaches counts as 0, blocked cells and cells with no street
//       near stay empty, and the packed fill survives the bundle's raster.
// Run: node test-pool-merge.mjs
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import { addDensityPartial, createSlotMerger } from "./lib/pool-merge.js";
import {
  packReachCount, packReachFill, reachBounds, reachCountFromPercent, reachDiffCount,
  reachFillFromPercent, reachFillSeeds, reachFillUnit, reachPercent, reachPercentRaster,
} from "./lib/reach.js";

const here = dirname(fileURLToPath(import.meta.url));

// wasm-worker.js importScripts energy-worker.js into one global scope; model
// that by splicing the JS engine in place of the call (as wasm/test-wasm.mjs).
function loadWorker(withWasm) {
  const js = readFileSync(join(here, "energy-worker.js"), "utf8");
  let src = js;
  if (withWasm) {
    const ww = readFileSync(join(here, "wasm-worker.js"), "utf8");
    src = ww.replace('importScripts("energy-worker.js");', () => js + "\n;");
    if (src === ww) throw new Error("wasm-worker.js no longer importScripts(\"energy-worker.js\")");
  }
  const messages = [];
  let settle = null;
  const sandbox = {
    postMessage: (m) => {
      messages.push(m);
      if (settle && (m.kind === "done" || m.kind === "interp-done" || m.kind === "error")) settle();
    },
    self: {}, performance, console, WebAssembly, TextEncoder, TextDecoder,
  };
  new Function(...Object.keys(sandbox), src)(...Object.values(sandbox));
  return async (msg) => {
    messages.length = 0;
    const finished = new Promise((r) => (settle = r));
    sandbox.self.onmessage({ data: msg });
    await finished;
    const err = messages.find((m) => m.kind === "error");
    if (err) throw new Error("worker error: " + err.message);
    if (messages.some((m) => m.kind === "engine-fallback")) throw new Error("wasm engine fell back to JS");
    return messages.find((m) => m.kind === "done" || m.kind === "interp-done");
  };
}
const engines = [
  { name: "js", run: loadWorker(false), extra: {} },
  {
    name: "wasm32", run: loadWorker(true),
    extra: { wasm: { module: new WebAssembly.Module(readFileSync(join(here, "engine32.wasm"))), is64: false } },
  },
];

let failures = 0;
function assert(cond, label) {
  console.log(`  ${cond ? "✓" : "✗ FAIL:"} ${label}`);
  if (!cond) failures++;
}

// Non-power-of-two grid so the per-ref density (count / N) is not exact in
// binary and density sums are order-sensitive too, not only energySum.
const H = 181, W = 203, N = H * W;
const height = new Float32Array(N);
for (let r = 0; r < H; r++)
  for (let c = 0; c < W; c++)
    height[r * W + c] =
      50 * Math.sin(r * 0.013) * Math.cos(c * 0.017) +
      20 * Math.sin(r * 0.05 + c * 0.031) + 800;
const mask = new Uint8Array(N).fill(1);
for (let i = 0; i < N; i += 997) mask[i] = 0;
const cost = { aRoll: 1, aAero: 0.5, beta: 30, climbThr: 0.05, abRatio: 0.05, epsOffset: 0.13 };
const refs = [[20, 30], [90, 180], [150, 25], [170, 190], [95, 100], [15, 195], [60, 60], [130, 140]];

async function slices(engine, P, dmode, limit = {}) {
  const K = refs.length;
  const out = [];
  for (let p = 0; p < P; p++) {
    const lo = Math.floor(p * K / P), hi = Math.floor((p + 1) * K / P);
    const m = await engine.run({
      kind: "run", H, W, dx: 30, dy: 30, cost,
      height: new Float32Array(height), mask: new Uint8Array(mask),
      wantDensity: true, refPoints: refs.slice(lo, hi),
      densityMode: dmode, mode: dmode, densityPartial: true, goalR: -1, goalC: -1,
      ...limit, ...engine.extra,
    });
    out.push({ density: m.density, energySum: m.energySum, energyCount: m.energyCount });
  }
  return out;
}

function perms(n) {
  if (n === 1) return [[0]];
  const res = [];
  for (const p of perms(n - 1))
    for (let i = 0; i <= p.length; i++) res.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return res;
}

const freshAcc = () => ({
  density: new Float64Array(N), energySum: new Float64Array(N), energyCount: new Int32Array(N),
});
const sameBits = (a, b) => {
  for (const k of ["density", "energySum", "energyCount"]) {
    const x = a[k], y = b[k];
    for (let i = 0; i < N; i++) if (!Object.is(x[i], y[i])) return false;
  }
  return true;
};

for (const engine of engines) for (const dmode of ["from", "round"]) {
  for (const P of [3, 4]) {
    console.log(`${engine.name} mode=${dmode}, ${P} slices: every arrival permutation`);
    const parts = await slices(engine, P, dmode);

    // Reference: plain slot order 0..P−1 (what any in-order arrival gives).
    const ref = freshAcc();
    for (const s of parts) addDensityPartial(ref, s);

    let allSame = true, oldDiffers = 0, mergeOrderOk = true, releasedOk = true, doneOk = true;
    const ps = perms(P);
    for (const order of ps) {
      // New: slot merger.
      const acc = freshAcc();
      const seen = [];
      const mg = createSlotMerger({ slots: P, onMerge: (slot, part) => { seen.push(slot); addDensityPartial(acc, part); } });
      let doneAt = -1;
      order.forEach((slot, j) => { if (mg.add(slot, parts[slot]) && doneAt < 0) doneAt = j; });
      if (!sameBits(acc, ref)) allSame = false;
      if (seen.join() !== [...Array(P).keys()].join()) mergeOrderOk = false;
      if (doneAt !== P - 1 || !mg.done) doneOk = false;
      if (mg.heldCount !== 0 || mg._held().some((x) => x !== null)) releasedOk = false;

      // Old: arrival-order summation (the pre-fix app/run.js handler).
      const old = freshAcc();
      for (const slot of order) addDensityPartial(old, parts[slot]);
      if (!sameBits(old, ref)) oldDiffers++;
    }
    assert(allSame, `slot merger: all ${ps.length} permutations bit-identical`);
    assert(mergeOrderOk, "onMerge called once per slot, in slot order");
    assert(doneOk, "add() reports done exactly on the last arrival");
    assert(releasedOk, "no slice held after the last merge");
    const oldMsg = `old arrival-order sum differs in ${oldDiffers}/${ps.length} permutations`;
    if (engine.name === "js") console.log(`  · ${oldMsg} (JS slices add exactly — informational)`);
    else assert(oldDiffers > 0, `${oldMsg} (test is sensitive)`);
  }
}

// ---- held-buffer release + cancel ----
{
  console.log("held buffers: released on merge, dropped on cancel");
  const merged = [];
  const mg = createSlotMerger({ slots: 4, onMerge: (s) => merged.push(s) });
  const a = { id: 1 }, b = { id: 2 }, c = { id: 3 };
  mg.add(3, c); mg.add(1, a);
  assert(mg.heldCount === 2 && mg._held()[3] === c && mg._held()[1] === a, "early slots 1 and 3 are held");
  mg.add(0, {});
  assert(merged.join() === "0,1" && mg._held()[1] === null && mg.heldCount === 1,
    "slot 0 drains slot 1 and releases it; slot 3 still waits for 2");
  mg.drop();
  assert(mg.heldCount === 0 && mg._held().every((x) => x === null), "drop() releases every held slice");
  const r = mg.add(2, b);
  assert(r === false && merged.join() === "0,1" && mg.heldCount === 0, "after drop(), add() merges and holds nothing");

  const mg2 = createSlotMerger({ slots: 2, onMerge: (s) => merged.push(10 + s) });
  mg2.add(0, {}); mg2.add(0, {});
  assert(merged.filter((x) => x === 10).length === 1, "a duplicate slot is ignored");
}

// ---- reach layer: the merged count as a share of the reference points ----
{
  const K = refs.length;
  const merge = (parts) => { const acc = freshAcc(); for (const s of parts) addDensityPartial(acc, s); return acc; };
  // An energy limit that bites: the median mean energy of an unlimited run.
  const open = merge(await slices(engines[0], 1, "from"));
  const means = [];
  for (let i = 0; i < N; i++) if (open.energyCount[i] > 0) means.push(open.energySum[i] / open.energyCount[i]);
  means.sort((a, b) => a - b);
  const eMax = means[means.length >> 1];
  let everywhere = true;
  for (let i = 0; i < N; i++) if (mask[i] && open.energyCount[i] !== K) { everywhere = false; break; }
  console.log(`reach: ${K} points, limit ${eMax.toFixed(1)} (the median mean energy of the unlimited run)`);
  assert(everywhere, "without a limit every open cell is reached by every point (the layer reads 100 %)");

  for (const dmode of ["from", "round"]) {
    const counts = {};
    for (const engine of engines) {
      const limit = { eMax, eMaxTotalCap: 0 };
      const one = merge(await slices(engine, 1, dmode, limit));
      const three = merge(await slices(engine, 3, dmode, limit));
      const reach = packReachCount(three.energyCount, K);
      let same = true, range = true, noStray = true, partial = 0, none = 0, all = 0;
      for (let i = 0; i < N; i++) {
        if (one.energyCount[i] !== three.energyCount[i]) same = false;
        const c = reach[i];
        if (c !== three.energyCount[i] || c > K) range = false;
        if (c === 0 && three.energySum[i] !== 0) noStray = false;
        if (c === 0) none++; else if (c === K) all++; else partial++;
      }
      console.log(`  ${engine.name} mode=${dmode}: ${none} cells no point, ${partial} some, ${all} all`);
      assert(same, `${engine.name} ${dmode}: the count is the same in 1 slice and in 3`);
      assert(range && reach instanceof Uint8Array, `${engine.name} ${dmode}: packed count is the engine's, within 0…${K}, one byte per cell`);
      assert(noStray, `${engine.name} ${dmode}: no energy is summed into a cell that no point reaches`);
      assert(refs.every(([r, c]) => reach[r * W + c] >= 1), `${engine.name} ${dmode}: every reference point reaches at least its own cell`);
      assert(partial > 0 && none > 0, `${engine.name} ${dmode}: the limit leaves cells out of reach of some points and of all`);
      counts[engine.name] = reach;
    }
    let differ = 0;
    for (let i = 0; i < N; i++) if (counts.js[i] !== counts.wasm32[i]) differ++;
    assert(differ === 0, `${dmode}: the JS and WebAssembly engines count the same reach (${differ} cells differ)`);
  }

  console.log("reach: packing, difference, percent raster round trip");
  const raw = Int32Array.from([0, 1, 254, 255, 256, 70000, -3]);
  const p8 = packReachCount(raw, 255), p16 = packReachCount(raw, 65535), p32 = packReachCount(raw, 65536);
  assert(p8 instanceof Uint8Array && [...p8].join() === "0,1,254,255,255,255,0", "≤ 255 points: one byte, clamped to 0…refs (never wrapped)");
  assert(p16 instanceof Uint16Array && [...p16].join() === "0,1,254,255,256,65535,0", "≤ 65 535 points: two bytes");
  assert(p32 instanceof Uint32Array && [...p32].join() === "0,1,254,255,256,65536,0", "more points: four bytes");
  const diff = reachDiffCount(Uint8Array.from([0, 2, 5, 3]), Uint8Array.from([4, 2, 3, 6]));
  assert(diff instanceof Uint8Array && [...diff].join() === "4,0,0,3", "difference = points that arrive only over the free terrain, never negative");
  assert(reachPercent(3, 6) === 50 && reachPercent(0, 6) === 0 && reachPercent(5, 0) === 0, "one cell's share; no points → 0 %");

  let exact = true, typed = true;
  for (const k of [1, 2, 3, 6, 7, 30, 99, 255, 256, 1000, 4097, 65535]) {
    const count = packReachCount(Int32Array.from({ length: k + 1 }, (_, c) => c), k); // every count 0…k
    const pct = reachPercentRaster(count, k);
    const back = reachCountFromPercent(pct, k);
    if (!back || back.length !== count.length || back.constructor !== count.constructor) { typed = false; exact = false; continue; }
    for (let i = 0; i <= k; i++) if (back[i] !== count[i]) { exact = false; break; }
    if (!(pct instanceof Float32Array) || pct[0] !== 0 || pct[k] !== 100) typed = false;
  }
  assert(exact, "percent raster → count is exact for every count, up to 65 535 points");
  assert(typed, "the raster is Float32, 0 … 100, and the count comes back in its own type");
  const bad = (pct, k) => reachCountFromPercent(Float32Array.from(pct), k) === null;
  assert(bad([0, 50, 100], 3), "a share that is not a whole number of points is refused");
  assert(bad([0, NaN], 6) && bad([0, -1], 6) && bad([0, 100.5], 6) && bad([Infinity], 6), "non-finite or out-of-range values are refused");
  assert(bad([0, 100], 0) && bad([0, 100], 65536) && bad([0, 100], -2), "no points, or more than 65 535, is refused");
  assert(reachPercentRaster(Uint8Array.from([1, 2]), 0).every((v) => v === 0), "no points → an all-zero raster");
}

// ---- reach off the streets: the worker's interpolation over the count ----
{
  console.log("reach: interpolated off the streets");
  const H = 9, W = 30, N = H * W, K = 10, at = (r, c) => r * W + c;
  const streets = new Uint8Array(N), open = new Uint8Array(N).fill(1), count = new Uint8Array(N);
  // Three streets from top to bottom: every point, no point, and a blocked one.
  for (let r = 0; r < H; r++) {
    streets[at(r, 2)] = 1; count[at(r, 2)] = K;
    streets[at(r, 8)] = 1;
    streets[at(r, 14)] = 1; open[at(r, 14)] = 0;
  }
  open[at(4, 5)] = 0; // a blocked cell between the two streets
  count[at(4, 6)] = 7; // off the streets: must not be read
  const seeds = reachFillSeeds(count, streets, open);
  assert(seeds[at(0, 2)] === K && seeds[at(0, 8)] === 0 && seeds[at(0, 14)] === Infinity && seeds[at(4, 6)] === Infinity,
    "starts from open street cells only, a street no point reaches included as 0");
  const run = loadWorker(false);
  const job = (energy) => run({
    kind: "interp", energy, networkMask: streets.slice(), mask: open.slice(), H, W, dx: 30, dy: 30, interpMaxDistance: 8, interpSmoothing: 0,
  });
  const points = (await job(seeds)).energy;
  const fill = packReachFill(points, K), unit = reachFillUnit(K);
  let onStreet = true, inside = true;
  for (let i = 0; i < N; i++) {
    if (streets[i] && open[i] && fill[i] !== count[i] * unit) onStreet = false;
    if (fill[i] > K * unit) inside = false;
  }
  assert(fill instanceof Uint16Array && onStreet && inside, "street cells keep the whole count; nothing exceeds every point");
  const row = [3, 4, 5, 6, 7].map((c) => fill[at(0, c)] / unit);
  assert(row.every((v, i) => v > 0 && v < K && (i === 0 || v < row[i - 1])), "between the two streets the share falls from one to the other: " + row.map((v) => v.toFixed(2)).join(" "));
  assert(fill[at(4, 5)] === 0 && fill[at(4, 14)] === 0, "blocked cells stay empty");
  assert(fill[at(4, 25)] === 0, "no street within the distance → empty");

  let exact = true;
  for (const k of [1, 3, 7, 100, 255, 1000, 65535]) {
    const u = reachFillUnit(k);
    const f = Uint16Array.from({ length: 65536 }, (_, i) => Math.min(i, k * u));
    const back = reachFillFromPercent(reachPercentRaster(f, k * u), k);
    if (!back || back.some((v, i) => v !== f[i])) exact = false;
  }
  assert(exact, "packed fill → percent raster → packed fill is exact, for every value");
  assert(reachFillFromPercent(Float32Array.from([0, NaN]), 5) === null && reachFillFromPercent(Float32Array.from([101]), 5) === null
    && packReachFill(new Float32Array(1), 65536) === null, "not a share, or more points than 16 bits hold: refused");
  const b = reachBounds(Uint8Array.from([0, 3, 0, 9, 5]));
  assert(b.lo === 3 && b.hi === 9 && reachBounds(new Uint8Array(4)) === null, "smallest and largest share above 0; none → null");
}

if (failures) { console.error(`\n${failures} assertion(s) FAILED`); process.exit(1); }
console.log("\nall pool-merge tests passed");
