// Parity check for the in-browser WebAssembly engine: drives wasm-worker.js
// (with the compiled engine32.wasm / engine64.wasm attached, exactly as app.js
// attaches them) and the plain energy-worker.js through their real onmessage
// handlers, and compares the replies message-for-message. Same synthetic DEM,
// cost bundle, portals and network masks as backend/test-backend.mjs — the
// wasm module IS backend/src/main.rs, so this is the backend parity suite
// replayed through the worker protocol (density POOL partials + single-source),
// plus the fallback paths (jobs the wasm engine must hand to the JS engine).
// Usage (after ./build.sh): node wasm/test-wasm.mjs
import { readFileSync } from "fs";
import { createHash } from "crypto";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");

// ---- staleness guard: the committed .wasm must come from the current sources ----
// wasm/build.sh records the SHA-256 of its inputs; a mismatch means main.rs (or
// another input) changed without a rebuild, so the modules would silently serve
// the old engine.
{
  let recorded;
  try { recorded = readFileSync(join(here, "engine-sources.sha256"), "utf8"); }
  catch { recorded = null; }
  if (recorded === null) {
    console.error("FAIL: wasm/engine-sources.sha256 is missing. Run wasm/build.sh and commit engine32.wasm, engine64.wasm and wasm/engine-sources.sha256.");
    process.exit(1);
  }
  const expected = new Map();
  for (const line of recorded.split("\n")) {
    const m = /^([0-9a-f]{64}) [ *](.+)$/.exec(line.trim());
    if (m) expected.set(m[2], m[1]);
  }
  const inputs = ["backend/src/main.rs", "wasm/src/lib.rs", "wasm/Cargo.toml", "wasm/Cargo.lock"];
  const changed = inputs.filter((f) => {
    let h = null;
    try { h = createHash("sha256").update(readFileSync(join(root, f))).digest("hex"); } catch {}
    return h !== expected.get(f);
  });
  if (changed.length) {
    console.error(`FAIL: stale WebAssembly engines — changed since the last build: ${changed.join(", ")}.\n` +
      "Run wasm/build.sh and commit engine32.wasm, engine64.wasm and wasm/engine-sources.sha256.");
    process.exit(1);
  }
}

// ---- workers, driven through their real onmessage handlers ----
// wasm-worker.js importScripts energy-worker.js into ONE shared global scope;
// here that is modelled by splicing the JS engine's source in place of the
// importScripts call and evaluating the result as a single script.
function loadWorker(withWasm) {
  const js = readFileSync(join(root, "energy-worker.js"), "utf8");
  let src = js;
  if (withWasm) {
    const ww = readFileSync(join(root, "wasm-worker.js"), "utf8");
    src = ww.replace('importScripts("energy-worker.js");', () => js + "\n;");
    if (src === ww) throw new Error("wasm-worker.js no longer importScripts(\"energy-worker.js\")");
  }
  const messages = [];
  let settle = null;
  const sandbox = {
    postMessage: (m) => {
      messages.push(m);
      if (settle && (m.kind === "done" || m.kind === "error")) settle();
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
    if (err) throw new Error(err.message);
    return { done: messages.find((m) => m.kind === "done"), fallback: messages.find((m) => m.kind === "engine-fallback") };
  };
}

// ---- engines ----
const MEMORY64_PROBE = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 5, 3, 1, 4, 1]);
const engines = [{ name: "wasm32", is64: false, file: "engine32.wasm" }];
if (WebAssembly.validate(MEMORY64_PROBE)) engines.push({ name: "wasm64", is64: true, file: "engine64.wasm" });
else console.log("(this runtime has no Memory64 — skipping engine64.wasm)");
for (const e of [...engines]) {
  try { e.module = new WebAssembly.Module(readFileSync(join(root, e.file))); }
  catch (err) {
    if (!e.is64) throw err; // engine32 is what every browser uses: never skip it
    console.log(`(Node ${process.version} / V8 ${process.versions.v8} cannot compile engine64.wasm: ${err.message} — skipping it)`);
    engines.splice(engines.indexOf(e), 1);
  }
}

// ---- fixtures: identical to backend/test-backend.mjs ----
const H = 256, W = 256, N = H * W;
const height = new Float32Array(N);
for (let r = 0; r < H; r++)
  for (let c = 0; c < W; c++)
    height[r * W + c] =
      50 * Math.sin(r * 0.013) * Math.cos(c * 0.017) +
      20 * Math.sin(r * 0.05 + c * 0.031) + 800;
const mask = new Uint8Array(N).fill(1);
for (let i = 0; i < N; i += 997) mask[i] = 0;
const refs = [[40, 60], [100, 200], [180, 30], [220, 230], [128, 128]];
const cost = { aRoll: 1, aAero: 0.5, beta: 30, climbThr: 0.05, abRatio: 0.05, epsOffset: 0.13 };
const portalU    = new Int32Array([ 10 * W + 10,  50 * W + 200, 200 * W + 20 ]);
const portalV    = new Int32Array([ 240 * W + 240, 60 * W + 60,  30 * W + 220 ]);
const portalLenM = new Float64Array([ 1500, 800, 2000 ]);
const portalHU   = new Float64Array([ NaN, 730, 712 ]);
const portalHV   = new Float64Array([ NaN, 705, 718 ]);
const netMask = new Uint8Array(N);
for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) netMask[r * W + c] = Math.abs(r - c) < 90 ? 1 : 0;
let rawMinH = Infinity, rawMaxH = -Infinity;
for (let i = 0; i < N; i++) if (mask[i]) { rawMinH = Math.min(rawMinH, height[i]); rawMaxH = Math.max(rawMaxH, height[i]); }
const netMaskInner = new Uint8Array(N);
for (let i = 0; i < N; i++) {
  const f = (height[i] - rawMinH) / (rawMaxH - rawMinH);
  netMaskInner[i] = f > 0.15 && f < 0.85 ? 1 : 0;
}
for (const [r, c] of refs) netMaskInner[r * W + c] = 1;

// A fresh message per run (the workers keep the arrays they are handed).
function msgFor(c, wasm) {
  return {
    kind: "run", H, W, dx: 30, dy: 30, cost, eMax: c.eMax ?? 0, eMaxMode: c.eMaxMode ?? "leg",
    seedR: c.src ? c.src[0] : -1, seedC: c.src ? c.src[1] : -1,
    goalR: c.goal ? c.goal[0] : -1, goalC: c.goal ? c.goal[1] : -1,
    mode: c.mode ?? "from", densityMode: c.mode ?? "from",
    wantPasses: !!c.wantPasses, wantDensity: !!c.refs, densityPartial: c.partial ?? !!c.refs,
    refPoints: c.refs ?? null, maximize: !!c.maximize, nDirs: c.nDirs ?? 8,
    wantMatrix: !!c.matrixCells && !c.noMatrix, matrixCells: c.matrixCells ? Int32Array.from(c.matrixCells) : null,
    pairBudget: c.pairBudget ?? 0, pairExclude: c.pairExclude ? Uint8Array.from(c.pairExclude) : null,
    pairBudget2: c.pairBudget2 ?? 0,
    wantNetworkInterp: !!c.interp, interpMaxDistance: 50, interpSmoothing: c.interp ? 2 : 0,
    height: new Float32Array(height), mask: new Uint8Array(mask),
    networkMask: c.network ? new Uint8Array(c.network) : null,
    portalU: c.portals ? portalU : null, portalV: c.portals ? portalV : null,
    portalLenM: c.portals ? portalLenM : null, portalHU: c.portals ? portalHU : null, portalHV: c.portals ? portalHV : null,
    ...(wasm ? { wasm } : {}),
  };
}

// |a − b| over two arrays (Infinity patterns must agree); null-safe.
function diff(a, b) {
  if (!a && !b) return { max: 0, bad: 0 };
  if (!a || !b || a.length !== b.length) return { max: Infinity, bad: -1 };
  let max = 0, bad = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (Number.isFinite(x) !== Number.isFinite(y)) bad++;
    else if (Number.isFinite(x)) max = Math.max(max, Math.abs(x - y));
  }
  return { max, bad };
}

const cellOf = ([r, c]) => r * W + c;
const allCells = refs.map(cellOf);
const densityCases = [];
for (const portals of [false, true]) {
  for (const mode of ["from", "to", "round"]) {
    for (const eMax of [0, 20000]) densityCases.push({ mode, eMax, portals });
  }
  densityCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", portals });
}
densityCases.push({ mode: "from", maximize: true });
for (const mode of ["from", "to", "round"]) densityCases.push({ mode, eMax: 20000, network: netMask });
densityCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", network: netMask });
densityCases.push({ mode: "from", eMax: 20000, portals: true, network: netMask });
densityCases.push({ mode: "from", maximize: true, network: netMaskInner });
for (const mode of ["from", "to", "round"]) densityCases.push({ mode, eMax: 20000, droppedRef: true });
for (const nDirs of [16, 32]) {
  densityCases.push({ mode: "from", nDirs });
  densityCases.push({ mode: "from", eMax: 20000, nDirs });
  densityCases.push({ mode: "to", eMax: 20000, nDirs, portals: true });
  densityCases.push({ mode: "round", eMax: 20000, nDirs });
  densityCases.push({ mode: "from", eMax: 20000, nDirs, network: netMask });
}
densityCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", nDirs: 16, portals: true, network: netMask });
densityCases.push({ mode: "from", eMax: 20000, nDirs: 4 });
densityCases.push({ mode: "from", maximize: true, nDirs: 16 });
// Pool slices: a SUBSET of the refs per worker, every slice sampling the
// matrix at ALL K ref cells (matrixCells ≠ the slice's own refs).
densityCases.push({ mode: "from", eMax: 20000, slice: [0, 2] });
densityCases.push({ mode: "round", eMax: 20000, slice: [2, 5], nDirs: 16, portals: true });
// < 3 refs with long moves: both engines skip the long-edge tables and
// integrate on demand (JS useTables / main.rs use_tables) — a 2-ref slice.
densityCases.push({ mode: "from", eMax: 20000, slice: [0, 2], nDirs: 16, network: netMask });
densityCases.push({ mode: "round", slice: [3, 5], nDirs: 32 });
// PAIR FLOW (v87): the module must count the same trips along the same trees
// as energy-worker.js — exact integers, so the counts are compared for
// equality. `pair` picks the budget from the case's own matrix (the median
// trip, so some count and some do not); `exclude` adds a patterned mask.
for (const mode of ["from", "to", "round"]) {
  densityCases.push({ mode, eMax: 20000, pair: true });
  densityCases.push({ mode, eMax: 20000, pair: true, exclude: true, nDirs: 16 });
}
densityCases.push({ mode: "from", pair: true, portals: true, network: netMask });
densityCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", pair: true, exclude: true, portals: true });
densityCases.push({ mode: "to", eMax: 20000, pair: true, droppedRef: true, exclude: true });
// Pool slices: the mask carries only the slice's rows.
densityCases.push({ mode: "from", eMax: 20000, pair: true, exclude: true, slice: [0, 2] });
densityCases.push({ mode: "round", eMax: 20000, pair: true, exclude: true, slice: [2, 5], nDirs: 16, portals: true });
// Pair flow without the matrix (targets given, matrix not asked for), and
// under maximize, where both engines must omit it.
densityCases.push({ mode: "from", eMax: 20000, pair: true, noMatrix: true });
// An INFINITE trip budget under an energy budget that leaves refs unreached
// (eMax = the median trip; in round it caps the TOTAL, a per-leg cap that
// size would reach every ref): only the reached trips count, on both engines.
densityCases.push({ mode: "from", pair: "inf" });
densityCases.push({ mode: "round", eMaxMode: "total", pair: "inf", nDirs: 16 });
densityCases.push({ mode: "from", maximize: true, pair: true });
// The SECOND count (v90, Params.pairBudget2): a never-masked count at a
// higher budget (the upper-quartile trip) next to the first — the shape a
// compare run's terrain scenario sends. Both counts must match the JS engine.
for (const mode of ["from", "to", "round"]) {
  densityCases.push({ mode, eMax: 20000, pair: true, exclude: true, pair2: true });
}
densityCases.push({ mode: "from", eMax: 20000, pair: true, exclude: true, pair2: true, nDirs: 16, portals: true, network: netMask });
densityCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", pair: true, exclude: true, pair2: true, slice: [2, 5], nDirs: 16 });
densityCases.push({ mode: "to", eMax: 20000, pair: true, pair2: "inf", droppedRef: true });
// … never on its own, and never under maximize.
densityCases.push({ mode: "from", eMax: 20000, pair2: "alone" });
densityCases.push({ mode: "from", maximize: true, pair: true, pair2: true });

const singleCases = [];
for (const portals of [false, true]) {
  for (const network of [null, netMask]) {
    for (const mode of ["from", "to", "round"]) {
      for (const eMax of [0, 20000]) {
        for (const wantPasses of [false, true]) singleCases.push({ mode, eMax, portals, network, wantPasses });
      }
    }
    singleCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", portals, network, wantPasses: true });
  }
}
for (const nDirs of [16, 32]) {
  singleCases.push({ mode: "from", wantPasses: true, nDirs });
  singleCases.push({ mode: "from", eMax: 20000, portals: true, wantPasses: true, nDirs });
  singleCases.push({ mode: "round", eMax: 20000, network: netMask, wantPasses: true, nDirs });
}
singleCases.push({ mode: "round", eMax: 20000, eMaxMode: "total", portals: true, network: netMask, wantPasses: true, nDirs: 16 });
singleCases.push({ mode: "to", eMax: 20000, wantPasses: true, nDirs: 32 });
// The network IDW fill (visualisation) runs on the JS engine's code after the wasm search.
singleCases.push({ mode: "from", eMax: 20000, network: netMask, wantPasses: true, interp: true });
singleCases.push({ mode: "round", network: netMask, wantPasses: true, interp: true, nDirs: 16 });

// Jobs the wasm engine must NOT serve (or rejects) — they must reach the JS
// engine and reproduce its reply exactly. `fallback` = expect an
// engine-fallback notice (wasm tried and handed over) vs a silent routing.
const routedCases = [
  { label: "single maximize → JS", mode: "from", maximize: true, wantPasses: true, fallback: false },
  { label: "single with destination → JS", mode: "from", goal: [200, 200], wantPasses: true, fallback: false },
  { label: "non-partial density → JS", mode: "from", eMax: 20000, refs, partial: false, fallback: false },
  { label: "nDirs=12 (wasm rejects) → JS", mode: "from", eMax: 20000, wantPasses: true, nDirs: 12, fallback: true },
  // A pair-flow exclusion mask of the wrong size: the module rejects the
  // body, and the JS engine then reports its own error for the same message
  // (checked below — there is no reply to compare).
];

const js = loadWorker(false);
const ww = loadWorker(true);
let allOk = true;
const SEED = [128, 128];

for (const e of engines) {
  const wasm = { module: e.module, is64: e.is64 };
  console.log(`\n=== ${e.name} (${e.file}) ===`);

  for (const c of densityCases) {
    const caseRefs = c.slice ? refs.slice(c.slice[0], c.slice[1]) : (c.droppedRef ? [...refs, [0, 0]] : refs);
    const cells = c.slice ? allCells : caseRefs.map(cellOf);
    const tc = { ...c, refs: caseRefs, matrixCells: cells };
    if (c.pair2 === "alone") tc.pairBudget2 = 1e9;
    if (c.pair) {
      // Budget = the median finite trip of this case's own matrix (JS engine).
      const probe = (await js(msgFor({ ...tc, maximize: false, noMatrix: false }))).done.matrix;
      const trips = [];
      for (let i = 0; i < caseRefs.length; i++)
        for (let j = 0; j < cells.length; j++) {
          const v = probe[i * cells.length + j];
          if (cells[j] !== cellOf(caseRefs[i]) && Number.isFinite(v)) trips.push(v);
        }
      trips.sort((x, y) => x - y);
      tc.pairBudget = trips[trips.length >> 1];
      if (c.pair === "inf") { tc.eMax = tc.pairBudget; tc.pairBudget = Infinity; }
      if (c.pair2) tc.pairBudget2 = c.pair2 === "inf" ? Infinity : trips[(trips.length * 3) >> 2];
      if (c.exclude) {
        tc.pairExclude = new Uint8Array(caseRefs.length * cells.length);
        for (let i = 0; i < caseRefs.length; i++)
          for (let j = 0; j < cells.length; j++) tc.pairExclude[i * cells.length + j] = (i * 7 + j * 3) % 4 === 0 ? 1 : 0;
      }
    }
    const a = (await js(msgFor(tc))).done;
    const { done: b, fallback } = await ww(msgFor(tc, wasm));
    const dD = diff(a.density, b.density);
    const dS = diff(a.energySum, b.energySum);
    const dC = diff(a.energyCount, b.energyCount);
    const dM = diff(a.matrix, b.matrix);
    const matrixOk = (c.maximize || c.noMatrix) ? (a.matrix == null && b.matrix == null) : (dM.max === 0 && dM.bad === 0);
    // Pair flow: same counts, same number of trips; a real split (some trips
    // counted, not all) unless the case is the maximize one, where it is off.
    const dF = diff(a.pairFlow, b.pairFlow);
    const pairOn = c.pair && !c.maximize;
    const pairOk = pairOn
      ? a.pairFlow instanceof Uint32Array && b.pairFlow instanceof Uint32Array && dF.max === 0 &&
        a.pairCount > 0 && a.pairCount < caseRefs.length * (cells.length - 1) && b.pairCount === a.pairCount
      : a.pairFlow == null && b.pairFlow == null;
    // The second count: present exactly when asked for alongside the first,
    // the same on both engines, and larger than the first (a higher budget,
    // no mask).
    const dF2 = diff(a.pairFlow2, b.pairFlow2);
    const pair2On = pairOn && !!c.pair2;
    const pair2Ok = pair2On
      ? a.pairFlow2 instanceof Uint32Array && b.pairFlow2 instanceof Uint32Array && dF2.max === 0 &&
        a.pairCount2 > a.pairCount && b.pairCount2 === a.pairCount2
      : a.pairFlow2 == null && b.pairFlow2 == null;
    const ok = !fallback && b.partial === true && b.engine === e.name &&
      dD.max < 1e-15 && dD.bad === 0 && dS.max === 0 && dS.bad === 0 && dC.max === 0 && matrixOk && pairOk && pair2Ok;
    allOk &&= ok;
    console.log(
      `density ${c.mode}${c.eMax ? ` eMax=${c.eMax}` : ""}${c.eMaxMode === "total" ? " (total)" : ""}` +
      `${c.portals ? " +portals" : ""}${c.network ? " +net" : ""}${c.maximize ? " (maximize)" : ""}` +
      `${c.droppedRef ? " +droppedRef" : ""}${c.slice ? ` slice[${c.slice}]` : ""}${c.nDirs ? ` +ndirs=${c.nDirs}` : ""}: ` +
      `max|Δdensity|=${dD.max.toExponential(1)} |ΔenergySum|=${dS.max.toExponential(1)} |Δcount|=${dC.max} ` +
      `matrix=${(c.maximize || c.noMatrix) ? "omitted" : `${dM.max.toExponential(1)}/${dM.bad}`}` +
      `${c.pair ? ` pair${c.pair === "inf" ? "(∞, eMax=median trip)" : ""}${c.exclude ? "+exclude" : ""}=${pairOn ? `${a.pairCount}/${b.pairCount} trips |Δflow|=${dF.max}` : "omitted"}` : ""}` +
      `${c.pair2 ? ` pair2${c.pair2 === "inf" ? "(∞)" : c.pair2 === "alone" ? "(alone)" : ""}=${pair2On ? `${a.pairCount2}/${b.pairCount2} trips |Δflow|=${dF2.max}` : "omitted"}` : ""}` +
      `${fallback ? ` FELL BACK: ${fallback.reason}` : ""} ${ok ? "✓" : "✗"}`,
    );
  }

  for (const c of singleCases) {
    const tc = { ...c, src: SEED };
    const a = (await js(msgFor(tc))).done;
    const { done: b, fallback } = await ww(msgFor(tc, wasm));
    const dE = diff(a.energy, b.energy);
    const dP = diff(a.passes, b.passes);
    const ok = !fallback && b.engine === e.name && b.path === null && b.routes === null &&
      dE.max === 0 && dE.bad === 0 && dP.max === 0 && dP.bad === 0 &&
      (a.passes == null) === (b.passes == null) && b.energy instanceof Float32Array &&
      (b.passes == null || b.passes instanceof Float64Array);
    allOk &&= ok;
    console.log(
      `single ${c.mode}${c.eMax ? ` eMax=${c.eMax}` : ""}${c.eMaxMode === "total" ? " (total)" : ""}` +
      `${c.portals ? " +portals" : ""}${c.network ? " +net" : ""}${c.interp ? " +interp" : ""}` +
      `${c.wantPasses ? " +passes" : ""}${c.nDirs ? ` +ndirs=${c.nDirs}` : ""}: ` +
      `max|Δenergy|=${dE.max.toExponential(1)} finite-mismatch=${dE.bad} max|Δpasses|=${dP.max.toExponential(1)}` +
      `${fallback ? ` FELL BACK: ${fallback.reason}` : ""} ${ok ? "✓" : "✗"}`,
    );
  }

  for (const c of routedCases) {
    const tc = { ...c, src: c.refs ? null : SEED };
    const a = (await js(msgFor(tc))).done;
    const { done: b, fallback } = await ww(msgFor(tc, wasm));
    const dE = diff(a.energy, b.energy);
    const dP = diff(a.passes, b.passes);
    const samePath = JSON.stringify(a.path) === JSON.stringify(b.path);
    const ok = !b.engine && !!fallback === c.fallback && dE.max === 0 && dE.bad === 0 && dP.max === 0 && samePath;
    allOk &&= ok;
    console.log(`${c.label}: identical to JS=${dE.max === 0 && dP.max === 0 && samePath}${fallback ? ` (fallback: ${fallback.reason})` : ""} ${ok ? "✓" : "✗"}`);
  }

  // Wrong-size exclusion mask: the module refuses the body (exact-length
  // check), the worker falls back, and the JS engine names the problem.
  {
    let msgText = null;
    try {
      await ww(msgFor({ mode: "from", eMax: 20000, refs, matrixCells: allCells, pairBudget: 5000, pairExclude: [1, 0, 1] }, wasm));
    } catch (err) { msgText = err.message; }
    const ok = /pair flow: exclude mask has 3 entries/.test(msgText || "");
    allOk &&= ok;
    console.log(`pair flow with a wrong-size exclusion mask → the JS engine's error: ${msgText} ${ok ? "✓" : "✗"}`);
  }
}

console.log(allOk ? "\nWASM WORKER MATCHES JS WORKER" : "\nMISMATCH");
process.exit(allOk ? 0 : 1);
