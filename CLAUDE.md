# Simujaules (sampasimu)

Static, build-step-free PWA that computes asymmetric-cost cycling energy
fields over DEMs (Dijkstra variants on an 8-connected grid), plus an
optional native Rust backend. No root package.json, no bundler —
`index.html` loads `app.js` directly as an ES module (which imports `app/`
and `lib/`, native browser imports) and libraries come from CDNs with SRI
hashes.

> **Name:** the app is **Simujaules** — a deliberate, affective typo of
> *joules* ("simu" + "jaules"), NOT a misspelling of "simujoules". Do not
> "correct" it. The public site lives at `simujaules.pedalhidrografi.co`. Only
> the **branding / hostnames** use this spelling; internal code identifiers and
> the legacy `simujoules.jsonld` vocab filename keep the old spelling so
> exported bundles keep resolving.

## Layout

- `app.js` + `app/` — all UI. Until v82 `app.js` was ONE 13,000-line module;
  it is now only the entry (a module map + imports) and the code lives in
  36 modules under `app/`, one per concern, in the original order: `i18n`
  (PT/EN `STRINGS` table + `t()`), `panel` (parameter persistence,
  `readCost`, config I/O), `boot` (worker URLs + the DOMContentLoaded
  wiring), `map`, `state`, `compute-source`, `dom` (shared DOM handles),
  `dem` (DEM/FABDEM loading), `network` (GeoPackage, Overpass/FGB street
  pulls), `bridges`, `draw`, `water`, `network-view`, `graph-mode`, `points`
  (source/destination/reference points, census sampling), `run` (the Run
  handler: message build, worker/wasm/backend dispatch, pool merge),
  `kpi`, `maxseg`, `render`, `refgeom`, `engines` (`densityPoolSize`, wasm
  engine choice), `cloud`, `estimate`, `colormaps`, `geotiff`, `grid`
  (`buildComputeGrid`, `buildPortals`), `bundle`, and three display-only
  modules added at the END of the chain in v92: `guide` (first-run path:
  the three steps, group summaries, "?" tips, the welcome card and the
  one-tap example, the phone sheet's height), `legend` (the key on the map,
  the value under the pointer, the result's arrival) and `share` (share
  image + share link); then `attention` (usage counting, v98), `touch`
  (phones and tablets, v100) and, last, `credits` (the public credits widget,
  v99). `examples` (group 0, the ready-made flows, v100/v110) sits between
  `bundle` and `guide`. `app.js`'s header lists
  them with one line each. Older comments, the changelog and many rules
  below still say "`app.js`" for code that now sits in one of these files
  — read it as "the app's UI code" and grep `app/` for the function.
  Street-network pulls (group 1B) have two interchangeable cloud sources:
  Overpass (`loadOsmNetwork`) and the South-America road FlatGeobuf
  (`loadFgbNetwork`, v65 — amora's `build-viario.py` product on `gs://telhas`,
  bytes-of-the-bbox via HTTP Range; same deck/layer normalization, same
  `installNetworkFromLines` tail, flatgeobuf 3.36.0 already shipped for the
  census sampler). v66 extended the FGB family to 1C and 1D: `loadFgbWater`
  (water areas + rivers FGBs → the same `osmWaterGeom` cache and
  `rebuildOsmWaterMask` tail; since v85 the sea is a THIRD FlatGeobuf, ocean
  polygons for the whole world — see THE SEA below — and there is no tunnel
  filter on rivers) and `loadFgbBridges` (deck ways from the
  viário FGB → `installBridgesFromWays`; `eleA/eleB` null → DEM fallback,
  highway-only so railway decks are absent). All three share `fgbStream`.
  **Main roads left out** (`#net-skip-main`, v111): one rule,
  `isMainRoadWithoutCycling` in `lib/road-filter.js`, applied while each of the
  three sources is read (Overpass, FlatGeobuf, .gpkg). Its cycling values are
  those of amora's "Cicloinfra OSM" (`CYCLEWAY_LANE_VALUES`): change both or
  neither. A source that cannot tell never passes for filtered: the FlatGeobuf
  pull is refused from the header (`canTellRoads`) when the file has no road-type
  or cycleway column (amora's `build-viario.py` `VIARIO_COLUMNS`, published
  since 12/2026) — and a .gpkg is loaded whole with a note in 1B. Never put
  Overpass behind that refusal.
  **Two kinds of streets** (v114): the three loaders read EVERY way, classify it
  with that rule and rasterise both masks into `state.streetKinds` (`all`,
  `cycling`, `why`, `cells`; null = the source cannot tell); `state.networkMask`
  is the one in use. `#net-skip-main` only chooses it.
  **Streets cover the whole terrain** (v113, asked for by the maintainer):
  `streetsArea()` answers for both searches; never the map's window, except for
  a terrain over `FGB_PULL_MAX_DEG2`, and then 1B says it is a part.
  **The cloud .fgb files are replaced under the same address** (v112), and the
  browser keeps their pieces for a day: `fgbStream` puts the file's ETag in the
  address (`fgbVersionedUrl`), or one read mixes two files. Read them through
  `fgbStream` only.
  **The whole world** (v118): streets, lakes and rivers are one file each for South
  America (amora's `build-viario.py`, weekly) and 13 parts for the rest (amora's
  `build-mundo.py`, monthly, on R2 only). Which files hold an area:
  `lib/cloud-files.js`, whose boxes follow, in steps, `build-mundo.py`'s `PARTES` AND
  the extracts' outlines. Too small leaves a place without streets and without an
  error; too large makes it depend on a file that has nothing for it (Nairobi on
  Asia's). Change a cut in both; `test-cloud-files.mjs` holds the towns by the edges.
  Read an area with `fgbStreamArea(what, rect, …)`, never one file by name: at a
  cut the same street is in two files, and it hands it over once. A file that
  cannot be read fails the pull; half the streets must not pass for all.
  **People** (v118): `peopleOf()` in `app/points.js`. The census (all its sectors,
  the empty ones too) wherever it covers the terrain; Kontur (`world-population.fgb`,
  an estimate, CC BY 4.0 — the credit in the help and on the share image is the
  licence's condition) for what it does not. A hexagon that touches a sector is the
  census's, or people at the border and on the coast count twice.
- `energy-worker.js` — the compute engine (Web Worker): Dijkstra with
  passes count, A* top-N routes, multi-ref density, layered-DP max-cost
  path, IDW network fill. Pure JS on typed arrays.
- `backend/` — optional native compute server (Rust + rayon, see its
  README). OFF by default; the app's compute-source radiogroup (Browser /
  Localhost / Cloud — a top-level compute option, always visible, NOT inside
  the density panel) selects it, and falls back to browser workers on any
  failure. Two endpoints: `POST /density`
  (multi-reference density) and `POST /single` (single-source from/to/round
  energy field + optional passes). Top-N / destination path stay
  browser-only — the backend produces no routes.
- `mcp/` — MCP server (stdio) exposing the engine to agents (Claude Code /
  Desktop): `load_dem`, `energy_field`, `route` (+ top-N, string pull),
  `energy_at`, `density`. Dev tooling like `census/` — its own
  `package.json`, never deployed. It imports existing code instead of
  copying it: `census/census-density.mjs` (`loadDem`, `runDensity`, the
  GeoTIFF/bundle writers, and `deriveCost` re-exported from `lib/cost.js`)
  and `lib/dem-smoothing.js` (`smoothHeightsInPlace`), and hosts `energy-worker.js` in a
  `worker_threads` Worker (`mcp/engine-thread.mjs`, the threaded twin of the
  census `loadWorker()` shim). The engine's run message is NOT mirrored any
  more: the app (`app/run.js`), `mcp/lib.mjs` and
  `census/census-density.mjs` `runDensity` all call `lib/run-message.js`
  (see the RUN MESSAGE invariant below). MCP runs still have no network /
  bridges / impassable layers. See `mcp/README.md`.
- `wasm/` + `wasm-worker.js` + `engine32.wasm` / `engine64.wasm` — the v80
  in-browser WebAssembly engine (2C "Motor WebAssembly", default ON).
  `wasm/src/lib.rs` `include!`s `backend/src/main.rs` VERBATIM and adds a
  tiny C ABI (no wasm-bindgen); `wasm/build.sh` writes the two modules to the
  repo root (committed — deploy stays build-free): `engine32.wasm` (stable,
  every browser, ≤ 4 GiB) and `engine64.wasm` (Memory64, nightly +
  build-std, declared 16 GiB max). `wasm-worker.js` is a SUPERSET of
  `energy-worker.js` (it importScripts it) that serves density-pool slices
  (`densityPartial`) and plain single-source fields on the module when the
  page attaches one (`msg.wasm = {module, is64}`) and hands every other
  message — and any wasm failure — to the JS engine. See `wasm/README.md`.
- `lib/` — small PURE ES modules (no DOM, no `state`, no CDN globals) that
  `app.js` imports and Node can import too, so tests and headless tools use
  the app's own code instead of a hand-kept copy. `lib/package.json` only
  marks them as ESM for Node and does not ship. `cost.js` (`G_SP`,
  `flatEqSpeed`, `deriveCost` — the physics → kJ cost bundle; app.js
  `readCost()` only reads the inputs and calls it), `ref-energy.js`
  (`refEnergyKJ`, `deadband` — the GPX-overlay closed form),
  `dem-smoothing.js` (`smoothHeightsInPlace`), `water-raster.js` (the OSM
  water-mask rasterisers), `census-sampler.js` (Sobol/Halton + polygon
  helpers), `maxseg-coarsen.js`, `pool-merge.js` (the density pool's
  slot-order merge), `scenarios.js` (the scenarios of a comparison, their colours,
  the difference views and the mixing), `dual-scale.js` (the ranges of the passes'
  difference views, two or three colours), `road-filter.js` (which main roads 1B leaves out),
  `cloud-files.js` (which cloud files hold an area),
  `pair-flow.js` (the pair-flow analysis: exclusion mask,
  shares, reach counts, network-vs-terrain gap — see PAIR FLOW below),
  `run-message.js` (the engine's run
  message — one builder for the app, MCP and census), `changelog.js` (the
  `CHANGELOG.md` parser behind the help modal). RULE: a pure helper that a test or headless tool
  needs goes HERE and is imported — never copy a function out of `app/` or
  `app.js` into a test again. What still IS hand-mirrored, because
  `energy-worker.js` is a classic `importScripts` script: `v2Edge` in
  `test-worker-pool.mjs`, `epsEstimate` in `test-energy-v2.mjs`, the
  turn-factor table in `test-maxseg.mjs`; plus the dated `docs/grid-*.mjs` copies of
  `flatEqSpeed`/`deriveCost`/`smoothHeightsInPlace`.
- `e2e/` — the browser smoke harness (`smoke.mjs` + `fixtures.mjs`; dev
  tooling with its own `package.json`, never deployed). It serves a tree,
  drives the REAL page in headless Chromium through ~70 steps (fields,
  routes, top-N, density pools on both engines, GeoPackage network + graph
  mode, the pair-flow compare run with its channel picker and segment
  search, Geoman drawing, config / dataset / bundle round trips, GPX overlay,
  a canned Overpass pull, the OSM and FGB water pulls on a coastal DEM) and
  writes a report of deterministic digests —
  every overlay image, vector layer and exported bundle file hashed. Two
  uses: (1) CI pass/fail (`browser-smoke` job); (2) proving a refactor
  changes nothing — run it on the tree before and after and `diff` the two
  reports (same machine and Chromium only; never commit a report). It is
  the only check that exercises `app/` end to end: USE IT for any change to
  `app/`, the workers' message protocol, `index.html` or `sw.js`. The app's
  code is module-scoped, so the harness hooks the page from outside
  (`L.Map.addInitHook`, a `Worker` wrapper, MutationObservers) — nothing in
  `app/` exists for its sake.
- `sw.js` — service worker (precache + runtime cache). `index.html`,
  `manifest.webmanifest`, `icons/` are the PWA shell.
- `examples/` — the welcome card's São Paulo example (terrain + setup, both
  shipped) and the scripts that build them (not shipped). See its README.
- `deploy.sh` — stages and rsyncs to `gs://simujaules`, served at
  `simujaules.pedalhidrografi.co` behind Cloudflare (cache invalidation is a
  CF purge, not a Cloud CDN invalidation). Only explicitly listed files ship;
  backend/ and tests never deploy. Upload ORDER is load-bearing since `app.js`
  imports `app/` and `lib/`: the directories go up first (add/update only),
  then the top-level entry files, then the directories again with delete —
  so the live entry never references a module that is not in the bucket,
  and an aborted upload leaves the previous version intact.
  `DEPLOY_STAGE_ONLY=<dir> ./deploy.sh`
  stages + version-stamps into `<dir>` and stops before any gcloud call —
  the hook `test-app-shell.mjs` uses to check the real staging.
- `test-worker-pool.mjs` — run with `node`; self-contained worker
  regression test (invariants + pooled-density ≡ single-run equivalence).
- `backend/test-backend.mjs` — starts the release binary and compares its
  output against `energy-worker.js`.

## Compute architecture

- Regular runs (from/to/round, top-N): ONE worker per compute.
- Multi-reference density: a POOL of workers sized by the shared
  `densityPoolSize()` helper — `min(K, cores−1, memCap)`, where memCap
  budgets each worker (~38 B/cell, ~55 round) against `navigator.deviceMemory`
  (the spec caps it at 8 GB). A `#max-workers` input overrides this (clamped
  by K) for users on big-RAM machines deviceMemory can't see. Each worker
  gets `densityPartial: true` and returns raw accumulators (density,
  energySum, energyCount) that the app merges and normalises. The merge is
  in SLOT order, never arrival order (`lib/pool-merge.js`
  `createSlotMerger`, v83): f64 addition is not associative, and summing
  slices as they arrived made a ≥ 3-worker wasm pool's `passes.tif` differ
  in the last digits between identical runs. An early slice is held (its
  three transferred arrays only — its worker is already terminated, so the
  held bytes are part of what `densityPoolSize` budgeted for that worker)
  until every lower slot has merged. Keep any new pool that SUMS worker
  outputs on this helper; positional copies (the matrix rows, the interp
  bands) are order-independent already. On a 135 M-cell
  DEM this is 1 worker (two won't fit 16 GB) — the honest ceiling. The
  optional network IDW fill runs AFTER the merge as a separate
  `kind: "interp"` worker message — never per-slice.
  The merged `energyCount` is also what the reach layer shows (v94,
  `lib/reach.js` — see THE REACH LAYER under Invariants); it is an integer
  sum, so it is identical for every pool size and arrival order.
- `densityPoolSize()` is shared by the runner AND `estimateRunTime()` — they
  must not drift.
- `estimateRunTime()` is calibrated per-DEM: `startCalibrationProbe()` runs a
  `kind: "probe"` worker at DEM load. The probe does PROBE_REFS spread-ref
  searches CAPPED by settled-cell count (`maxSettled`), NOT by energy budget —
  this bounds the probe to ≤~1.5 s on any DEM (responsiveness target) AND
  anchors at an UNSATURATED point (`Estar` cells at budget `bStar`,
  `perRefProbe` ms). Anchoring unsaturated is load-bearing: the old fixed-budget
  probe saturated small DEMs (E0=N) and under-estimated up to 3.8×. The estimate
  scales from the anchor: `explored = min(N, Estar·(eMax·αprobe/(bStar·α))^EXPLORE_EXP)`,
  `perRef = perRefProbe·(explored/Estar)^RATE_EXP`, then ÷ pool size (browser)
  or the backend slice model. `predictComputeMs()` is the single predictor
  shared by the live estimate AND the online correction (must not drift).
  Probe is generation-guarded (`state.calibrationGen`, bumped per DEM load) and
  skipped while a compute runs.
- The backend estimate must replicate the backend's MEMORY-bounded slice cap
  (`min(refs, cores, mem_budget/per_slice)`, per_slice = 37·N or 55·N round),
  NOT `min(refs, cores)` — on a huge DEM only 1-2 slices fit, so assuming
  cores-many parallelism under-estimates ~3-8×. `/health` reports
  `mem_budget_bytes` for this; `BACKEND_BYTES_PER_CELL{,_ROUND}` mirror
  `backend/src/main.rs`'s `per_slice` (keep in sync). `NATIVE_SPEEDUP` is a
  nominal constant (native vs JS converge toward bandwidth-bound on huge
  frontiers); the per-engine online correction (`corrBrowser`/`corrBackend`,
  EMA of actual/predicted from completed computes, snapshotted in
  `state.lastRun` at run start and applied in `computeDone`) absorbs the
  residual scale/server-dependence — that's what guarantees ±20% in steady
  state. `maxSettled` in `densityField` is probe-only (0 = normal path,
  zero-cost) — don't let it leak into a real run's cost.
- Every run captures `state.computeGen`; `cancelActiveCompute()` bumps it
  and terminates `state.workers`. It must be called before anything that
  changes the grid a result renders against (DEM load, network load/clear).
  Worker callbacks drop messages whose generation doesn't match.

## Invariants — easy to break, hard to notice

- THE `app/` EVALUATION-ORDER CHAIN (v82). The split of `app.js` was
  mechanical: each `app/` module is a contiguous slice of the old file,
  verbatim, and their top-level code (the map, its panes, `state`, the DOM
  handles, every `addEventListener`) must still run in the old top-to-bottom
  order. The modules import each other in cycles — fine for functions, which
  are hoisted across module cycles exactly as inside one file — so the order
  is pinned by a chain instead: every module's FIRST import is the bare
  `import "./<predecessor>.js";` and `app.js` imports the LAST module
  (`app/credits.js` since v99) first. Remove or reorder a chain import and top-level
  code runs in a different order (typically a TDZ `ReferenceError` on a
  `const` such as `map` or `state` at page load — or, worse, listeners
  registering in a different order with no error at all). To add a module:
  insert it in `app.js`'s list, make its first import the module before it,
  repoint the next module's first import at it, and add it to
  `PRECACHE_URLS`. Two consequences of ES-module rules: (a) an imported
  binding is READ-ONLY — a `let` shared across modules is assigned only
  through a setter in the module that declares it (`setActiveColormap`,
  `setLayerOrder`, `setRefreshLayerOrderList`, `setRefreshColormapLabels`);
  assigning to an import throws only when that line runs, not at load;
  (b) a top-level `const`/`let` of another module is in its TDZ until that
  module has evaluated, so top-level code may only use bindings from
  modules EARLIER in the chain (functions may reference anything).
  `test-app-shell.mjs` checks the chain, the import/export names, the
  setter rule (heuristically) and the precache list.

- MAXIMIZE IS ENGINE-ONLY (v83). "Maximize mode" (inverted costs, plus the
  layered-DP max-cost path via `maximizeLength`) had no UI control since
  ~v36; v83 removed the app's dormant plumbing for it (the `#maximize` reads,
  its strings, the bundle-import handling). What REMAINS, deliberately:
  `energy-worker.js`, `graph-engine.js`, `backend/src/main.rs` (hence the
  wasm modules) still implement it and their suites still test it — every
  engine rule below that mentions maximize describes that path. No sender
  asks for it: `lib/run-message.js` hard-codes `maximize: false,
  maximizeLength: 0`, the app's backend/graph params carry the same
  constants, and exported bundles still write `maximize: false` (schema
  unchanged; an imported `maximize: true` is ignored). Removing it from the
  ENGINES is a parity change — `energy-worker.js` and `main.rs` in lockstep,
  then `wasm/build.sh` — not a cleanup.

- THE RUN MESSAGE HAS ONE BUILDER (v83). `energy-worker.js` destructures the
  `kind: "run"` message and silently DEFAULTS every missing key, so a sender
  that forgets a field does not fail — it runs a different computation.
  `lib/run-message.js` `buildRunMessage` (the base message) and
  `densitySliceMessage` (one pool slice: raw accumulators, no IDW fill) are
  the only place the literal is written; the app, the MCP server and the
  census harness call them and attach their own `height`/`mask`/
  `networkMask`. The builders are STRICT (every input explicit, `null` for
  "none"; unknown inputs throw), so adding an engine field means: add it to
  the worker's destructuring AND to the builder, then make each sender
  state it — `test-run-message.mjs` fails if the builder's keys and the
  keys the worker reads differ in either direction, or if a sender writes
  the literal by hand. The NATIVE backend's request params (`/density`,
  `/single`) are a separate wire format, still built in `app/run.js` and
  mirrored by hand in `backend/test-backend.mjs`.

- PAIR FLOW RUNS IN THE BROWSER POOL — JS AND WASM, NEVER `/density` (v86;
  wasm since v87). The density run's opt-in
  `#want-pairflow` answers "which stretches carry the trips people can make":
  the engine counts the ordered ref→ref trips whose
  matrix value is ≤ `pairBudget` (and not flagged in `pairExclude`), seeds
  weight 1 at each destination cell and accumulates it up the SAME tree(s)
  the density just used (both legs in round; long moves stamped). A compare
  run adds the LATENT DEMAND: the terrain scenario counts only the trips
  that fit `budget / slack` there and that the network scenario did not
  serve — and, since v90, the TERRAIN'S OWN within-budget trips as a SECOND
  COUNT of that same run (`pairBudget2`: every trip within the full budget,
  never masked, no slack → `pairFlow2` / `pairCount2`; it only rides
  alongside `pairBudget`, each count zeroes the passes scratch before it
  seeds, and the first must come out identical with or without it —
  test-asserted). Identity worth keeping: terrain trips = served by the
  network + latent at slack 1. Rules: (a) TWO ENGINES, ONE DEFINITION — `energy-worker.js`
  `densityField`'s `pair` option and `backend/src/main.rs`
  `Acc::accumulate_pair` / `accumulate_pair_round` (+ `pair_subtree_sum`)
  are a parity surface like the matrix. The counts are exact integers, so
  `wasm/test-wasm.mjs` asserts `|Δflow| === 0` and equal `pairCount`, and
  the e2e step `m.net-density-pairflow` runs the page on both engines and
  asserts the same pictures. Change one side, change the other, then
  `wasm/build.sh`. The Rust side is reached ONLY through
  `compute_density_acc`, i.e. the wasm module: `Params.pair_budget` /
  `has_pair_exclude`, the exclusion mask as the LAST array of the framed
  body (`ref_points × matrix_cells` bytes) and two extra LAST outputs
  (`u32 × N` counts, one f64 trip count) — then two more, in the same
  order, when `Params.pair_budget2` asked for the second count
  (`Acc.pair_flow2` / `pair_count2`; `wasm-worker.js` reads the outputs
  positionally, so the order is part of the format). The HTTP `/density` handler has no
  pair output, so the runner skips the native backend for BOTH scenarios of
  a pair-flow run (`runUseBackend && !pairOn`); they run in the browser
  pool, each on the engine `densityEngine` picks (mixing engines between
  the two scenarios is safe — matrix and counts are bit-equal). Serving it
  from `/density` would be a wire-format change (`main.rs` handler +
  `app/run.js` + `test-backend.mjs`). This repo's Node (22) cannot compile
  `engine64.wasm`, so `test-wasm.mjs` checks engine32 only — after touching
  the Rust side, check engine64 in a browser. (b) `readPairFlowOpts()`
  (`app/engines.js`) is the ONE gate: the runner, `currentRunOpts` (the
  estimate) and the engine choice all read it — must not drift, like
  `densityPoolSize`, which takes `pair` — the NUMBER of counts the slice
  carries (0, 1, or 2 for the compare run's terrain scenario) — for the
  worker's extra 4 B/cell each (the same is in `wasmJobBytes`, mirroring
  `Acc.pair_flow` / `pair_flow2`).
  It is OFF in graph mode (a vector result has no raster field), and the UI
  says so (v88): `syncGraphModeUI` shows `#pair-graph-note` under the
  option, and `runMaxseg` refuses a graph-mode result on screen with
  `maxseg.need_raster` — never let either fail silently again.
  (c) The trip test is the matrix sample itself (`E[cell_j] <= budget` AND
  finite — an infinite budget must not seed an unreached cell, which lies
  outside the per-ref reset; in
  round the density's own within-budget predicate and `Math.fround(fi +
  bi)`, the value the matrix stores), so the
  field counts exactly the trips the matrix says — never test a recomputed
  f64 energy instead; `test-pair-flow.mjs` asserts fields ≡ matrices and
  `test-worker-pool.mjs` section 6 asserts flow ≡ brute-force route tracing.
  (d) The option must leave density / energySum / matrix BIT-IDENTICAL (the
  density is banked first; the walk then reuses the `passes` scratch) —
  test-asserted on both engines. (e) Slices return raw `Uint32` counts (exact integers, on
  the slot merger like every other summed output); the app turns them into
  a share of the counted trip legs (`pairFlowShare`), rendered with
  `densityNormalize: false`. (f) Never on the probe or under maximize — the
  matrix's own rule. (g) The exclusion mask is built from scenario A's
  matrix in the ENGINE's row orientation, not from the outbound-transposed
  copy in `state.kpi`. The terrain matrix lives in `state.kpi.matAlt`, the
  fields in `state.lastResult.pairFlow`; neither is exported in a bundle.
  (h) `#passes-source` (all routes / within-budget trips / the same over
  free terrain / latent demand — the last two only after a compare run)
  and the 3B terrain lines are VIEWS over cached arrays — never a recompute
  — and the 3C.c segment search reads `displayedPassesField()`, the
  renderer's own selection, so it always answers for the channel on screen.
  What it is NOT: a removal test. Use is an upper bound on importance; the
  confirmation (barrier over the stretch, re-run, compare KPIs) is manual.

- THE SEGMENT SEARCH'S CEILING IS A PROOF, NOT A HEURISTIC (3C.c, v91).
  `maxDensitySegment` (`energy-worker.js`, JS only — no backend twin) returns
  per segment a `bound` no simple 8-neighbour path can beat and `floor` =
  the line's integral ÷ bound, shown as "guaranteed ≥ X% of the best
  possible" (rounded DOWN). The bound is a per-tile fractional knapsack and
  holds only while four things stay true: the moves are the classic 8 with
  lengths dx / dy / diag; the reported sum is the trapezoid integral
  Σ ½(F_a+F_b)·len; growth stops at the FIRST step past the target (so no
  run exceeds target + diag); the path is simple. Change any of them and the
  derivation in the comment above `MAXSEG_MAX_EFFORT` must be redone —
  a too-low bound is a false guarantee and nothing errors. The tile bounds
  are CACHED: every write to the search field `F` (the peel, `spreadFrom`)
  must be followed by `refreshTiles` over the window it touched. The floor
  compares against the field THAT search read (peeled; diversity-weighted on
  segments 2+), never the original one. `test-maxseg.mjs` section 8 checks
  the bound against exact enumeration and against an independent sort-based
  recomputation after every peel — keep both. `effort` (1–8) only APPENDS
  seeds to the unchanged base list, from one fixed recipe so the lists are
  nested: effort 1 must stay bit-identical to the pre-v91 search, and "never
  worse" is in the search's own order (reached the target, then `score`) —
  not the raw sum, so the floor may dip with the shape knobs on; never
  promise otherwise in the UI. The coarsening factor has one definition,
  `lib/maxseg-coarsen.js` `pickMaxsegFactor` (the larger of the automatic
  one and the user's `#maxseg-cell`); the trip-channel labels multiply the
  block mean by that factor (a block mean dilutes a one-cell corridor by f).

- THE FIXED POINT OF THE SEGMENT SEARCH (3C.c, v93). `opts.anchor` (worker
  message field `anchor`) is a flat cell index of the SEARCH grid: every
  segment then has `path[0] === anchor` (a line has no direction, so "starts
  at" and "ends at" are one search — one control, "Starting or ending at").
  `undefined`/`null` is the free search and MUST stay bit-identical to it
  (`test-maxseg.mjs` section 11 compares); any other value that is not an
  allowed cell returns `anchor_blocked` — never fall back to the free search
  silently, the answer would be for a question nobody asked. The anchored
  search has its OWN ceiling (`anchoredCeiling`), also a proof: weights
  ≤ diag per cell (diag/2 at the anchor) and, for every distance d, the
  cells at geodesic distance ≥ d (8 moves over allowed cells) weigh at most
  `Lcap − d + diag/2`. It holds on the same four premises as the free bound
  plus one: the path STARTS at the anchor (one-ended growth). Give the line a
  second growing end, or let it pass through the anchor mid-line, and the
  bound is void. Distances are binned at `min(dx, dy)` rounding DOWN (looser,
  never tighter); the constraints are nested, so "hottest first" is the exact
  optimum — section 11 checks that greedy against brute force and the bound
  against exact enumeration; keep both. The tile cache is NOT used when
  anchored (no `refreshTiles` after the peel there). Candidate lists (first
  moves, tree crossings, hot seeds) are prefix-stable in `effort`, which is
  what "more effort is never worse" rests on. Page side (`app/maxseg.js`):
  the point lives in `state.maxsegAnchor` as lat/lng and is turned into a
  search-grid cell on every run (the factor can change between runs); a
  blocked cell snaps to the nearest allowed one via `nearestAllowedCell`
  (`lib/maxseg-coarsen.js`) and the result SAYS so. It survives a new
  compute, is dropped with the terrain (`clearMaxsegAnchor` in `dem.js`), and
  is deliberately NOT in the bundle, the config file or the share link.
  While the pick is armed, `points.js`'s map-tap handler hands the tap over
  before touching A / B / reference points.

- THE FIXED END OF THE SEGMENT SEARCH (3C.c, v97). `opts.anchorEnd` (worker
  message field `anchorEnd`), only together with `anchor`: every segment is a
  simple path with `path[0] === anchor` and `path[path.length − 1] ===
  anchorEnd`; `anchorEnd === anchor` is a CIRCUIT (closed, no other cell
  twice). `undefined`/`null` is the start-only search and MUST stay
  bit-identical to it (`test-maxseg.mjs` section 12). Errors, never a silent
  fallback: `anchor_end_alone` (no start), `anchor_end_blocked`,
  `ends_too_far (X m)` (geodesic between the points > Lcap),
  `end_unreachable`, `no_circuit`. The search grows two legs that always keep
  room to close (len + step + geodesic gap ≤ Lcap), joins them with a
  heat-shaded A*, replays each effort level's best runs with every shading in
  `MAXSEG_JOIN_KAPPAS` and polishes each level's best (`polishClosed`). The
  per-LEVEL structure is what keeps "more effort is never worse": polishing
  only the overall best broke it (with more effort another line could come
  out on top BEFORE the polish and then polish worse) — don't collapse it. Its ceiling
  (`closedCeiling`) is a third proof, the FIXED END note in the worker: drop
  cells with D_S + D_E > Lcap, then the smallest of three laminar greedies
  (min(D_S, D_E) ≥ d → Lcap − 2d + diag; D_S ≥ d and D_E ≥ d → Lcap − d +
  diag/2). It does not know a circuit must come back by another way, so the
  floor is loose for circuits along one corridor — say "guaranteed ≥", never
  "close to". Page side: `state.maxsegEndMode` (`free` | `loop` | `point`)
  and `state.maxsegEnd` (lat/lng, snapped like the start); the end row shows
  only with a start set, an inverted diamond marks the end, and the end goes
  with the start (cleared together, NOT in bundles, config or links).
  Choosing "another point" arms a pick; cancelling it with no end placed puts
  the previous mode back (`cancelPick`).

- THE WASM ENGINE IS THE BACKEND ENGINE (v80). `wasm/src/lib.rs`
  `include!`s `backend/src/main.rs` verbatim, so there is no third engine to
  keep in parity (the pre-v11 Wasm engine was a separate reimplementation —
  that is why it was dropped). Never put engine logic in `wasm/src/lib.rs`.
  Consequences: (a) EVERY change to `main.rs` must be followed by
  `wasm/build.sh`, committing BOTH `.wasm` files plus
  `wasm/engine-sources.sha256` (the build.sh-recorded hashes of its inputs;
  `test-wasm.mjs` fails if they are stale), and `node
  wasm/test-wasm.mjs` — a stale module silently serves the old engine in the
  browser; (b) wasm results equal the native backend's, so vs the JS worker
  they differ exactly like the backend does — passes on exact f64 ties
  (radix vs binary heap, single-source) and density in the ~7th digit on
  non-power-of-two grids (Acc f64 vs `densityField`'s Float32 accumulation);
  `test-wasm.mjs` uses test-backend's 2^16-cell grid, where both are exact;
  (c) `main.rs` pieces exist FOR the wasm build — `parse_grid_body` (shared
  request validation), `compute_density_acc` (raw accumulators = the JS
  `densityPartial` shape, merged by the app's pool exactly like JS slices)
  and `Params.matrix_cells` (a pool slice samples ALL K ref cells), plus the
  pair-flow fields (`Params.pair_budget`, `pair_budget2`, `has_pair_exclude`,
  `Acc.pair_flow`, `pair_flow2` — see PAIR FLOW above) — keep them; the HTTP
  path never sends `matrixCells` or `pairBudget`, so `/density` is unchanged.
  App side: `wasmEngineFor`/`densityEngine`/`singleEngine` pick the engine in
  BOTH the runner and `currentRunOpts` (must not drift, like
  `densityPoolSize`, which now takes the `engine`); `wasmJobBytes` mirrors
  `main.rs`'s Scratch/Acc/`compute_single` buffers (keep in sync, like
  `BACKEND_BYTES_PER_CELL`) — the wasm worker holds MORE per worker than the
  JS one, so a pool only switches engine when workers × `wasmSpeedup` beats
  JS, and jobs over `memBudgetBytes()` stay JS unless `#max-workers` is set.
  The single-source gate mirrors `/single`'s (no destination, top-N;
  graph and the compare pair stay JS). Modules compile ONCE on the
  page (`loadWasmEngine`) and travel to workers as `WebAssembly.Module`s.
  `engine64.wasm` MUST keep `--max-memory`: without a declared maximum
  Firefox copies a Memory64 memory on every grow (measured quadratic —
  256 MiB of 1 MiB grows took 24 s). A wasm job posts no progress (one call
  into the module) — `wasmTicker` animates the bar from the prediction;
  `corrWasm` is its own online correction, and a run that fell back mid-way
  (`engine-fallback`) is excluded from it.

- `backend/src/main.rs` is a PORT of `energy-worker.js` `dijkstra()`
  (cost model, f32 energy storage, settled-flag handling, passes
  accumulation, density normalisation). `compute_density` mirrors the JS
  density path; `compute_single` (the `/single` endpoint) mirrors the JS
  worker's from/to/round single-source branch (raw energy, NOT averaged;
  optional passes; round = fwd+bwd sum with the budget mask + endpoint-filtered
  passes). Any change to one must land in the other; `node backend/test-backend.mjs`
  enforces energy bit-parity (`+single` cases cover the single-source path).
  Backend passes may differ from JS only on EXACT f64 cost ties (radix heap
  vs binary heap tie order) — both trees are valid optima.
- BRIDGE PORTAL EDGES (OSM bridges/tunnels, group 1d) are relaxed ALONGSIDE
  the 8-connected grid edges in `dijkstra`, `densityField` and the Rust
  `dijkstra_tree`: a directed shortcut between a bridge's two abutment cells at
  the flat-deck cost (`alpha*deckLenM + beta*dh`, downhill-clamped; `reverse`
  uses the opposite direction's cost). The cells UNDER a deck are never
  touched, so over- and under-bridge routes coexist on the 2.5-D grid. Portal
  costs are derived from the same shared inputs (deck length, endpoint heights
  widened f32→f64, params) in JS (`buildPortalAdj`) and Rust (`build_portals`),
  so they stay bit-parity — `test-backend.mjs` has `+portals` cases. Per-cell
  portal iteration order (JS Map vs Rust HashMap) must match insertion order so
  exact-tie passes agree. App-side, `buildPortals()` packs `state.bridges` into
  portalU/V/lenM, threaded via `baseMsg` (CLONED, never transferred — shared
  across the density pool) and appended to the backend Blob (`nPortals`). A*
  top-N, the max-cost DP path, AND maximize mode do NOT use portals (admissible
  heuristic; and a long deck cost would invert against the single-grid-edge
  `maxEdgeCost` to a clamped-0 free shortcut). The OSM bridge pull is refused on
  a projected DEM (`isGeographic` guard) — lon/lat would map to garbage cells.
- GRAPH MODE bridges are SEPARATE from the raster portals: graph mode is
  portal-blind. Instead, the OSM streets pull captures per-way `{deck, layer}`
  into `state.networkLinesMeta` (parallel to `networkLines`, null for .gpkg),
  threaded into `graphBuild` as `opts.lineMeta`. `graph-engine.js` then (a)
  suppresses a crossing junction when a deck crosses a way at a different
  `layer` (overpass), and (b) flattens deck edges' profiles to a straight line
  between the line's ground-endpoint elevations (arc-length interpolated). So
  `state.bridges` (the 1d pull) must NOT invalidate the cached graph, and
  `state.bridgesToken` is NOT in `computeNetworkGraphToken`.
- The backend bounds concurrent rayon slices by a memory budget
  (auto-detected, or `SIMU_MAX_MEM_GB` / `--max-mem-gb` / `RAYON_NUM_THREADS`)
  so high ref counts on huge DEMs don't OOM — fewer slices just run more refs
  serially (output identical). Its `Scratch.passes` is f32 for DENSITY only
  (parity-safe: it matches the JS `densityField`'s Float32 passes, and exact
  integers widen to the f64 `Acc`); do NOT make `Acc` f32 (breaks the
  `maxD < 1e-15` parity test). `/single` passes are accumulated in f64
  (`subtree_passes_f64`) and shipped as f64 on the wire — the JS single-source
  branch returns Float64Array (counts exceed 2^24 on big DEMs); `/density`'s
  wire format is unchanged.
- The ACCESSIBILITY MATRIX (pairwise ref↔ref energies powering the "3B.
  Acessibilidade" KPIs) is a `/density`-parity surface: `densityField`'s
  optional `refCells` sampling (JS) and `compute_density`'s `want_matrix`
  (Rust) must stay bit-parity — matrix entries are raw per-ref f32 energy
  samples with no cross-slice accumulation, so `test-backend.mjs`'s `+matrix`
  cases assert `maxΔ === 0`. Rows are keyed by the ORIGINAL ref index on both
  engines (a skipped off-grid/off-mask ref keeps an all-Infinity row; Rust
  carries `orig_k` through its compacted ref filter — the `+droppedRef` cases
  pin this). Round entries reuse the exact `accumulate_round` predicate +
  f32 rounding. NEVER pass `refCells` on the probe path (`maxSettled`
  truncation would record non-optimal finite energies) or under maximize
  (both engines must omit the matrix — test-asserted). App-side, the cached
  matrix lives in `state.kpi` (NOT `state.lastResult` — style re-renders must
  not touch it), is invalidated by `kpiInvalidate()` on any ref/grid/network
  change, and KPI threshold edits re-evaluate the cache only — they must
  never trigger a recompute. KPIs are exact only for thresholds ≤ the run's
  `eMax` (0 = ∞); beyond that the matrix is budget-truncated and the UI
  warns "lower bound". `state.refPopM` (census in-extent population, set ONLY
  by `placeCensusRefPoints` after its placement loop) is the M behind
  "K people" thresholds; every ref-set mutation nulls it.
- MOVE DIRECTIONS (`#n-dirs`, 4–128, default 16 since v64 — the
  bicycling-energy-model Entry 74 recommendation; 8 is the "fast" choice and
  the parity anchor) generalize both engines'
  neighborhoods via the Farey ladder (`buildMoves`). Invariants: (a) the
  first 8 moves of every set ≥ 8 are the CLASSIC 8 in the CLASSIC order —
  nDirs=8 must stay bit-identical to the historical engine (the Rust-parity
  anchor); (b) since backend 0.2.0 the Rust port serves nDirs ≠ 8 too, in
  BIT-PARITY — this required V8-exact `js_hypot`/`js_round` mirrors in
  main.rs (libm's hypot differs by 1 ulp and breaks passes parity; never
  swap them for the std functions). app.js VERSION-GATES nDirs ≠ 8 dispatch
  on /health version ≥ 0.2.0: an older binary silently IGNORES the `nDirs`
  params field (serde skips unknown keys) and would return a mislabeled
  8-direction field. Rust builds the long-edge tables ONCE per request,
  shared read-only across rayon slices (per-worker in JS) — and, since v80,
  only when the request has ≥ 3 refs, the JS `useTables` rule (the wasm
  build's pool slices carry 1–2 refs; values are bit-identical either way,
  and the memory models stay conservative by always counting tables); per_slice grows
  37→38 (55→57 round) via parent_long and the shared tables
  ((nDirs−8)·8 B/cell·revs) come off the budget before the slice division —
  `predictComputeMs`'s backend branch mirrors this math;
  (c) long moves are PROFILE-INTEGRATED (`longEdgeCost`: bilinear heights
  every ~1 cell, v2Edge per sub-step, mask-blocked) — NEVER cost a long
  move from its endpoints' Δh alone, that flattens the relief it crosses
  and flips the error sign (measured, research note §5.3); (d)
  `densityField` precomputes per-direction long-edge TABLES when a slice
  has ≥ 3 refs (amortized win; K=1 loses) — tables must stay bit-identical
  to on-demand integration (same op order; test-asserted), and their memory
  (8 B/cell per long move per direction) is budgeted by `densityPoolSize`'s
  nDirs argument (runner + estimator share it — must not drift, same rule
  as always); (e) passes are STAMPED over the swept cells of used long
  edges (`stampLongPasses`, settled-only, flows read pre-stamp) so
  corridors stay continuous — portals never stamp (a deck deliberately
  skips the cells under it); (f) maximize, the calibration probe, A* top-N
  and the layered DP always run the classic 8 (inversion degeneracy /
  anchor stability / admissible-heuristic scope); the estimator scales by
  `DIRS_COST_SINGLE`/`DIRS_COST_DENSITY`.
- STRING PULLING (`#string-pull`) post-hoc shortens the displayed route(s)
  (single path + top-N; round excluded) by windowed DP over
  the path's own nodes with profile-integrated straight segments. Viewing ≡
  routing holds by construction: the energy shown for a pulled line is that
  polyline's own per-sub-step v2Edge sum, and the drawn line IS the
  polyline (kept nodes joined straight). Mask-blocked segments make it
  self-limiting under a network constraint. It never worsens (only accepted
  when strictly cheaper) and cannot change fields — display layer only.
- The KPI GRID CORRECTION (`#kpi-corr`, default 1.00 = off) inflates the
  two accessibility thresholds by c before counting (≡ deflating the
  8-grid's overestimated energies, research note §10). It lives at the
  KPI/threshold layer ONLY — never add a corrected per-cell energy number
  (viewing ≡ routing forbids it). c > 1 surfaces the "centered estimate —
  floor guarantee lost" warning; the measured c* is ~1.09–1.12 on the SP
  DTM and is DEM/parameter-specific, and the correction is pointless when
  the run used ≥ 16 move directions.
- Multi-reference density does NOT go through `dijkstra()`: it uses the
  dedicated `densityField()` engine (one reused scratch set, targeted
  reset/accumulate over only the explored cells, and an exact monotone
  RADIX heap matching the backend's). It is the perf-critical path on
  huge DEMs — keep its cost model identical to `dijkstra()`. Its radix
  heap shares the backend's exact-except-on-f64-ties behaviour, so density
  passes match the backend (not the binary-heap single-point modes) on
  ties. The from/to single-point modes still use `dijkstra()` (binary
  heap); only density was switched. `densityField`'s `density` and `passes`
  are Float32 (memory), but `energySum` stays Float64 (energy is a large
  summed value — f32 there diverges ~1e-3 between pooled/single and breaks
  the energy tolerance); the `app.js` pool merge accumulators stay Float64.
- In the worker, `E` is Float32Array but heap priorities are f64: the
  `settled` byte array (not `g > E[idx]`) filters stale heap entries, and
  settled neighbours are never relaxed. Both guards exist because of the
  f32/f64 precision mismatch — removing either corrupts passes counts.
- THE SEA (water mask, group 1C; v84). OSM has no sea polygon, only
  `natural=coastline` lines (land on the LEFT of travel, water on the RIGHT),
  and FABDEM stores the sea as VALID terrain at exactly 0 m — a water mask
  without the sea leaves the ocean a passable plain. `lib/water-raster.js`
  `seaSweepSteps` fills it under three rules, each of which fixed a failure
  measured on Fortaleza's real coastline; drop one and the mask is wrong
  without any error: (a) ORIENTATION SWEEPS, never a flood fill — a
  horizontal and a vertical pass, each crossing SETTING sea/land for its span
  (coastline gaps would leak a flood across all land); (b) IN-GRID ONLY —
  crossings outside the grid are ignored: a bbox query returns whole ways, so
  outside the DEM the coastline is loose ends, and trusting them painted
  1-cell "sea" walls across land from top to bottom; (c) FAR FIELD — a cell
  whose row AND column both miss the coastline is seen by neither sweep (on a
  convex coast that is a whole corner of the grid) and takes the state of the
  nearest crossed lines around it, per cell, by majority, a tie going to sea.
  It is ONE generator: `fillSeaFromCoastlines` drains it synchronously, the
  app (`fillSeaFromCoastlinesChunked`) in time slices — never copy the sweep
  back into `app/water.js`. The sweep serves the OSM pull only. The FGB pull
  (`loadFgbWater`, v85) does not sweep and does not use Overpass: its sea is a
  third FlatGeobuf, `WATER_SEA_FGB_URL` (`world-sea.fgb` — the worldwide
  "water polygons" of osmdata.openstreetmap.de, converted by amora's
  `build-viario.py --sea` and published by its weekly job), whose polygons
  are filled like any lake. Rules for it: (d) EACH FEATURE IS ITS OWN BODY —
  the source cuts the ocean into tiles that overlap by 0.001°, and one
  even-odd fill over two overlapping polygons cancels the overlap back to
  land; (e) the GATE (`demMayHoldSea`: no valid cell ≤ 100 m → no shore → the
  sea layer is not asked; São Paulo never pays for it); (f) the SOFT FAIL — a
  sea layer that cannot be read installs the mask WITHOUT the sea and says so
  in the status line and, persistently, in the mask's meta line via
  `impassableMeta.noSea`, and a stream that died mid-way contributes nothing
  (no half ocean). Never let a missing sea pass silently. The two pulls agree
  OFF the coastline's own cells and differ ON them by construction (the sweep
  stamps every cell the coastline touches; the polygon fill goes by cell
  centre) — e2e group t asserts exactly that. v84 had the FGB pull fetch
  `natural=coastline` from Overpass; it failed too often in the field — do
  not bring Overpass back into an FGB pull.
- `sw.js`: bump `VERSION` (with a `CHANGELOG.md` entry) on every deploy that
  changes app behaviour; keep `PRECACHE_URLS` in sync with what
  `index.html`/`deploy.sh` actually reference — `cache.addAll` is atomic,
  one 404 blocks the SW install for every user. `test-app-shell.mjs` enforces
  it: every module `app.js` imports, both workers and what they
  `importScripts` must be precached AND staged by `deploy.sh`, under the same
  `?v=` stamp their importers use (two spellings of one module URL = two
  module instances). A new shipped `.js` file therefore needs three edits —
  the import, `PRECACHE_URLS`, and (if it is in a new directory) `deploy.sh`
  — and that test fails until all three agree. Since v99 the same holds for
  what `index.html` loads by tag from the site itself — one classic script
  and one stylesheet (`lib/creditos.js`, `lib/creditos.css`): unstamped in
  the repo, stamped by `deploy.sh` in the tag and in the precache.
- The changelog lives in ONE place: `CHANGELOG.md` (since v82 — it used to be
  a hand-synced trio with the help modal and a `sw.js` comment). Each entry
  is a `## vNN — date` heading followed by a Markdown BLOCKQUOTE: that
  blockquote is the short user-facing summary the help modal shows (the
  modal fetches `./CHANGELOG.md` when its Changelog section is first opened
  and renders it with `lib/changelog.js` — bold, italic and code only, HTML
  escaped first); the technical detail follows it. Every release needs both.
  `test-changelog.mjs` fails if the newest heading is not `sw.js`'s
  `VERSION` or an entry has no blockquote. Never paste changelog text back
  into `index.html` or `sw.js`.
- Every version bump (a new `VERSION` + its `CHANGELOG.md` entry) ships as its own
  git commit — always commit when pushing a new version. Author the release
  commit as Claude (the assistant) and credit the user as a contributor, e.g.
  `git commit --author="Claude <noreply@anthropic.com>"` with a trailer
  `Co-Authored-By: Danilo Lessa Bernardineli <danilo.lessa@gmail.com>`.
- CDN `<script>` tags in `index.html` carry SRI `integrity` +
  `crossorigin="anonymous"`. The crossorigin attribute is ALSO what makes
  responses non-opaque so `sw.js` can runtime-cache them for offline use —
  pin new lib versions with a fresh sha384 hash, don't drop the attributes.
- User-derived strings (error messages, bundle metadata) must go through
  `escapeHtml()` before any `status.innerHTML` interpolation.
- UI text goes through the `STRINGS` table / `data-i18n`; never hardcode
  display text in JS (it clobbers the PT translation).
- THE INTERFACE SINCE v92 (the UI review of 12/2026; all of it is display —
  no engine, message or exported data file changed). What to keep when
  touching the UI:
  - **Words.** One vocabulary, in both languages: terreno/terrain (never
    DEM/MDT in a label), ruas/streets (never rede/network for the street
    layer), partida/chegada — start/end (shown as **A** and **B** on the
    map), ponto de referência/reference point, limite de energia/energy
    limit (never orçamento/budget), pacote/bundle, servidor de
    cálculo/compute server, trecho/stretch for the 3C.c search. The group
    codes (1A–1D, 2A–2C, 3A–3D, 3C.a/b/c) stay — help and messages refer to
    them — but every group has a plain name. A string with a data acronym
    belongs inside a folded "technical" block (`details.tech`). The HTML
    fallback text of every `data-i18n*` element equals the PT string.
  - **Language and numbers.** The page opens in PT whatever the browser
    locale; the choice is kept in `localStorage["simu-lang"]`. Every number
    shown on screen goes through `fmtNum` / `fmtKJ` / `fmtKJBare` / `fmtKm`
    / `fmtDuration` / `fmtSci` (`app/i18n.js`), which follow the page
    language (pt-BR: decimal comma). Deliberately NOT localized: CSV
    exports, `metadata.jsonld`, coordinates (`fmtLatLng` always writes a
    decimal point — people paste them into map apps) and the `placeholder`
    of number inputs (`formatEnergy`/`formatSci`). No bare
    `toFixed`/`toLocaleString()` in a string that reaches the screen.
  - **A result is a sentence.** The status line and `#result-meta` lead with
    kJ and km ("51,7 kJ · 2,45 km até a chegada"); timings and pass counts
    come after, as technical detail. Still no second energy number: the
    legend, the readout under the pointer and the sentences all read the
    array the engine returned (`displayedEnergyField()` in `render.js`).
  - **Points.** `setEndpoint(which, rc, latlng)` (`app/points.js`) is the one
    way a start/end marker is placed (map tap, drag, bundle restore, share
    link, example). Markers are draggable; with both set, a tap moves the
    nearer one; with streets loaded the marker sits on the street cell the
    computation starts from. `#src-display`/`#dst-display` show lat/lng and
    carry the grid cell in `data-cell` ("row,col") — read that, not the text.
  - **The run button explains itself**: `runBlockReason()` /
    `updateRunButtonState()` write what is missing (or the time estimate)
    under it. On the phone the button lives in the sheet head.
  - **Legend on the map** (`app/legend.js`, `#map-legend`): caption by result
    kind, kJ at both ends of the bar, value of the last tap.
    With the passes alone it has words and no scale (`.no-scale`), and it stays
    while there is a scenario to choose (`canSwitchScenario()`, v113): the
    buttons must not vanish with the layer they switch. Its kind comes
    from `state.lastResultKind`, which `run.js` sets AFTER the field is
    drawn — so `syncMapLegend()` is called again right after setting it
    (raster and graph paths). A new result kind needs a caption there.
  - **Colours over the map** (`app/palette.js`, `#map-colors`, v107): opened
    by the key's "Ajustar cores" and by "cores" on the rows of the layers
    dialog (`[data-colors]`, shown only while that layer is drawn —
    `colourLayersShown()` in `legend.js`). It holds NO setting: each field
    writes to the real control of 3C / 3D (`put()` fires its events, so
    persistence, bundle and config see it) and redraws at once
    (`rerenderCachedResult` + `clearStyleDirty`), where 3C / 3D wait for
    Aplicar. `syncMapColors()` runs in a microtask after every
    `syncMapLegend()`, because the automatic ends are written to the real
    inputs' placeholders at the END of a render. It replaces the key while
    open (`body.colors-open`); keep it short enough on a phone that the
    terrain stays in sight (e2e `v.phone-colours-over-the-map`).
  - **The colours weigh the same** (`lib/dual-scale.js`, v109, asked for by
    the maintainer; three colours since v114). In the difference views of the
    passes each colour has its OWN automatic range: p10 … p90 of its scenario, then
    the maximum of those that would stand out goes up (to their p99 at the most)
    until what is left of each on the map weighs the same to the eye. So equal brightness is
    not equal numbers: the help says so, and typing the same ends in 3C.a and
    3C.b gives one scale. An end typed in 3C.a moves the others' in the same
    proportion. Raster and street-graph painters both go through
    `scenarioPassesFields()`; the balance (`seenPerChannel`) assumes the painter's
    own mixing (`mixInto`: what the strongest has above the next is its colour,
    what two share above the third is the pair's, what all share is white; opacity
    = the sum): change one, change the other.
  - **The passes' ends are TEXT fields** (`input[data-number]`, v110: 3C.a, 3C.b
    and `#mc-min` / `#mc-max`): some browsers rewrite 1e-7 as 0.0000001 in a
    `type="number"` field. One capture-phase `change` listener in `render.js`
    keeps them numbers (decimal comma → point, anything else → empty); do not
    turn them back into number fields, and give a new one the attribute.
  - **One set of fields per colour** (v110; v114 for three). In a difference view the
    colours panel shows `#mc-side` with the scenarios on the map, and its passes
    fields stand for that one's in 3C (`controlOf()`: the view's first scenario has
    the plain id, the terrain `-b`, the cycling streets `-c`; `suffixOf`). The blend is common,
    and "sum of the data" is one field, so the choice goes away there.
  - **The eye** (`app/immersive.js`, `#eye-btn`, v108; as in cameratopo):
    `body.immersive` leaves only the map's panes and the eye in sight. The
    rule hides every child of `body` and `#app` but those, so a new floating
    element needs nothing. Hidden, not closed: all of it comes back as it was.
    The eye must not move when pressed. Taps on the map change nothing while
    it is on — a new map-tap handler that changes anything starts with
    `if (isImmersive()) return;`. The key and the layers dialog must not cover
    the map's four buttons (the dialog may, on an upright phone).
  - **Palette.** Default `DEFAULT_COLORMAP = "CET_L8"` (dark → light; the
    old `cmo_phase` is cyclic, the same hue at both ends). A stored choice
    wins. Tests that need "a non-default palette" must not use `CET_L8`.
  - **3B is two fill-in sentences** (`#kpi-ek`, `#kpi-k`, `#kpi-ej`,
    `#kpi-j`). The first sentence's target defaults to 1,000,000, or to a
    quarter of the area's population rounded to one significant figure when
    the area holds fewer than 4 million (`defaultReachTarget`), and follows
    the population (census or typed) until the person types their own
    (`dataset.auto`). Editing them re-evaluates the cache only, as before.
  - **First visit.** `#welcome-card` shows while `localStorage
    ["simu-welcomed"]` is unset and no terrain is loaded; on a phone the
    sheet peeks so the whole card fits. Its two example buttons, group 0
    (**0. Fluxos prontos**, v110) and the help window's button all call
    `runExample()` (`app/examples.js`), which ends by clicking the ordinary
    run button. Group 0 holds what runs a whole computation; 1A holds terrains
    only — never put one in the other's list.
    - `sampa` reads `examples/sampa-30m.tif` and
      `examples/sampa-30m-setup.zip` from the site itself (committed, staged
      by `deploy.sh`, built by the scripts in `examples/`): streets, water,
      bridges and 100 census points, compared under 150 kJ. NEVER turn it
      into live pulls: the streets alone read 67 MB of paid storage per
      visitor. The setup is an ordinary result-less bundle and is tied to the
      terrain's exact grid: rebuild it with the terrain.
    - `ariquemes` is a live FABDEM read (`loadFabdemForView(area)`): a PAID
      path, so it has the credits gate, its two buttons are in `OFF_IDS`, and
      `#ex-fabdem-view`'s `finally` covers the loader.
    - `standard` (FABDEM of the view, its streets, its water, 200 census points, 200 kJ,
      compared) and `segments` (the same, then 3C.c with 10 × 5 km, by its own
      button) run where the map is. Over `FLOW_ASK_DEG2` they ask first (`ask()`,
      a modal `<dialog>`, before anything moves; v115), with a warning when not
      even one worker fits (`densityWorkerBytes()`); over what the loaders
      take (`FGB_PULL_MAX_DEG2`) they refuse. Both are PAID paths. The streets are asked for the whole terrain
      (`streetsArea()`), not for the view, which may have moved. The water (v119, asked
      for by the maintainer) comes before the points; `loadFgbWater()` answers true only
      when all of it is in place, and the flow stops where it is not, a missing sea
      included: without it the free terrain crosses the sea as flat ground. Every
      step checks that its terrain and its flow (`flowGen`) are still the
      current ones. `placeCensusRefPoints()` answers "no_people" where nobody
      was counted; the flow then spreads the points by Sobol and 2B says so.
    - An example's settings are LENT (`lendControls`/`giveBackControls`,
      `app/panel.js`): never written to `simu-params`, and put back when
      another terrain is loaded, except the ones the person changed. A new
      example lists every control it sets.
    `localStorage["simu-groups"]` remembers which groups are open.
  - **Phones and tablets** (v100; `app/touch.js` + the stylesheet). Safari on
    iOS is the target and only Chromium runs here, so say so when reporting.
    - One layout condition in THREE places: the "Phone rules" media query,
      `phoneMq` in the inline sheet controller, `PHONE_LAYOUT` in
      `app/dom.js`. Phone layout = sheet; ≤ 500 px tall and ≥ 640 px wide (a
      phone on its side) = sidebar. Touch SIZES are a separate block,
      `(max-width: 860px), (pointer: coarse)`, so tablets get them too.
    - Anything pinned to an edge adds that side's `--sat/--sar/--sab/--sal`;
      the sidebar's width is `--sidebar-w`. No field under 16 px on touch
      (Safari zooms the page): e2e group `v` checks every field.
    - `:hover` rules go inside `@media (hover: hover)`.
    - Safari reports no `deviceMemory` and reloads a page that outgrows its
      limit: `memBudgetBytes()` is a fixed 0.9 GB there (`isIOS()`).
    - No `accept` with extensions iOS does not know (`.gpkg`, `.gpx`,
      `.jsonld`): it greys the files out. Revoke a download's blob URL late
      (60 s): Safari reads it after the person confirms.
    - `#map-legend-src` (streets / free / difference on the map's key) only
      sets `#energy-source`; `.refs-compact` (dots without numbers) is a class
      on the map, set by `syncRefDensity()` in `points.js`.
  - **Usage counting** (`app/attention.js`, v98). Only reads
    `state` and the DOM. `lib/atencao.js` is a copy of
    `client/atencao.js` in pedalhidro/atencao plus one `export` line (the one
    file in `lib/` that is not a pure module): change it there and copy. Nothing about the terrain,
    the points or the result may ever be sent.
  - **Public credits** (`app/credits.js`, v99; last in the chain). The pool
    that pays for the cloud behind these sites, read from
    `atencao.pedalhidrografi.co/pool`.
    - `lib/creditos.js` and `lib/creditos.css` are BYTE-IDENTICAL copies of
      `client/creditos.js` / `.css` in pedalhidro/atencao: never edit them
      here — change them there and copy both (`cmp` must say nothing).
      `creditos.js` is a CLASSIC script (it sets `window.Creditos`), loaded
      by its own `<script src>` in `index.html` before `app.js`; the
      stylesheet is linked AFTER the inline `<style>`, so the widget wins
      ties. What the site changes about the widget's look or place is in
      the inline style's "Public credits" block (`body`-prefixed selectors;
      the site's global `button`/`label`/`input` rules reach the widget).
      Its texts are Portuguese only.
    - Both ship like a module: `PRECACHE_URLS`, staged by `deploy.sh` (the
      `.css` by its own `cp` line), `?v=` stamped in the two tags and in
      the precache. `test-app-shell.mjs` checks all of it.
    - `sw.js` does not touch that host (next to the Photon exemption): a
      cached balance would be a wrong balance.
    - At level `"empty"` — and only then; an unknown or unreadable balance
      switches nothing off — what costs money goes off: the four pulls
      from `fabdem.pedalhidrografi.co` (`loadFabdemForView`,
      `loadFgbNetwork`, `loadFgbWater`, `loadFgbBridges`) and a run on the
      collective's cloud. Nothing else: this device, a local server, the
      examples, Overpass, files, the census, sharing all stay. The state is
      `state.creditsEmpty`; the gate is `creditsRefuse()`, the FIRST line
      of each loader and of the cloud branch of the Run handler (the
      example tour and a share link press Calcular without the person),
      which writes the reason as the usual red span. The controls are also
      disabled (`OFF_IDS`), each with a note that shows only while empty
      (reason + a button that opens the recharge dialog), and each
      loader's `finally` restores `disabled` from `state.creditsEmpty`,
      not `false`. A NEW paid path needs all three: gate, `OFF_IDS`,
      `finally`. Everything is back the moment the level changes — no
      reload.
    - The widget starts at DOMContentLoaded, after `boot.js`: the restore
      of "where to compute" skips a disabled radio, so disabling the cloud
      option earlier would turn a remembered "cloud" into "this device".
    - Places. The badge is ONE button moved at 860 px between
      `#credits-badge-run` (under Calcular's estimate) and
      `#credits-badge-sheet` (sheet head; the peek is re-measured with a
      `resize` event). The alert bar: on a wide screen above the status
      pill, centred on the map minus the key's column; on a phone just
      above the sheet (`--sheet-h`), hidden at `body.sheet-full`, with the
      key and the welcome card stacked above it. `--credits-bar-h` and
      `--credits-status-h` (set by `app/credits.js`) feed those rules.
    - The e2e harness aborts the pool host, so there the widget shows
      nothing and nothing is off; a check of the widget itself needs the
      pool stubbed (`context.route`), never the real one.
  - **Share** (`app/share.js`). The image is composed from what is on screen
    (layers in their stacking order and opacity, markers, route, legend,
    figure, data credits). The link exists ONLY for the hosted example
    terrains: `#ex=<example>&a=<lat,lng>&b=<lat,lng>&mode=…` plus the
    rider/cost parameters that differ from the defaults (`LINK_PARAMS`). A
    link is outside input: every value is validated against the control it
    sets and nothing else is ever touched — never a URL, never the compute
    source. Only `ex-aguapreta` opens without asking (`AUTO_OPEN`); a larger
    example asks before downloading. A new shareable parameter goes into
    `LINK_PARAMS` with its validation.
  - **Help window.** Opening = three sentences, an inline SVG and the example
    button; the topics are folded `details.help-topic`. The inline scripts of
    `index.html` are CSP-hashed: avoid editing them; if you must, recompute the
    sha256 in the CSP meta (`test-app-shell.mjs` checks them since v100 and
    prints the right one).
  - **Type and touch.** No text under 13 px (`--fs-s`); on touch every
    control has a 44 px target (small-look buttons get it from an invisible
    `::after`). Red errors stay exactly `<span style="color:#ff6b6b">` — the
    e2e harness and `loadExampleThen` look for that span.
  - **Explainer text stays out of the way (v94).** The panel shows controls
    and results; anything that EXPLAINS goes behind a "?" (`.tip-btn` +
    `.tip-text`; a static one is `<button class="tip-btn" data-tip="<id>">`
    next to a hidden `#<id>`, wired by `wireStaticTips()` in `app/guide.js`)
    or inside a `details.tech` fold — not in a visible paragraph. So do long
    lists of figures (3C.c's stretches: one line, the rest folded; v116). A status
    line that only says "nothing here yet" is listed in `EMPTY_NOTES`
    (`app/guide.js`): a MutationObserver gives it `.empty-note`
    (`display: none`) while its text is empty or equals its empty sentence in
    either language (`tAll(key)` returns every language's version). The text
    itself is never cleared — screen readers, the e2e harness and code that
    reads these elements still see it — so a NEW empty-state line gets an
    entry there, not an `if` around the `textContent`. `#dem-meta` is one
    line (`dem.meta_line`) plus a `details.tech` with the rest; `#kpi-meta`
    lives inside 3B's fold.
- THE COMPARISON OF THREE (v114; `#vec-compare`, "Comparar terreno, todas vias, e
  vias cicláveis"). One run, up to three scenarios: `constrained` (the run itself;
  ALL the streets when there are three), `cycling`, `unconstrained`.
  - `comparePlan()` (`app/network-view.js`) is the ONE answer to whether there are
    two or three, read by the runner, `pointStreets()`, the estimate and the note
    under the option. Where it stays at two it must say why (`why` →
    `net.compare_two_*`), never fall back in silence. Graph mode compares two.
  - Every per-scenario map (`energyAlt`, `passesAlt`, `reach.counts/fills`) uses the
    keys of `lib/scenarios.js`, which are also the values of `#energy-source`; read
    the view through `displayedScenario()`, never the select's raw value: a choice
    kept from a run of three may not exist in the next.
  - Points snap to `pointStreets()` (the cycling streets when there are three), or
    the scenarios would start from different places. Bridges are per scenario
    (`bridgesOver(net)`): a deck of a main road left out is no way across for the
    cycling streets, though both its ends may lie on them.
  - Each scenario equals the run on those streets alone, bit for bit (e2e
    `w.each-scenario-alone`).
  - Differences are "the dearer minus the cheaper", on the dearer's streets only
    (`ENERGY_DIFFERENCE`), and come BEFORE the fill. All three together show the
    widest pair's energy; there is no third energy number.
  - Several fills go through `runInterps` (a whole field per worker); one field is
    split in bands (`runInterp`). `predictInterpMs` mirrors both.
- THE REACH LAYER (v94; "Alcance (% dos pontos)", layer key `reach`, pane
  `reachPane`). In each cell, the share of the run's reference points whose
  search settled it under the energy limit. Rules:
  - **It is the count the engine already produced** — the density pool's
    merged `energyCount` (the divisor of the mean energy), packed by
    `packReachCount` (`lib/reach.js`) and divided by K = the number of
    reference points the run was given (skipped points stay in the
    denominator). Nothing is recomputed to show it and no engine changed:
    the worker, the wasm and the Rust `/density` wire are as in v93. Do not
    derive reach from `energy` finiteness or from `passes` — they are
    different fields.
  - `state.lastResult.reach = { refs, limited, counts, fills } | null`, both maps
    keyed like the scenarios and differences of `lib/scenarios.js`
    (`counts.constrained` = the run's own). It is `null` — and the layer says why on the
    status line (`reachNotice()` in `app/render.js`) instead of drawing —
    for single-source results, street-GRAPH density, compute-server runs and
    bundles without `reach.tif`. Without an energy limit every connected
    cell is 100%; that also gets a notice, not a hidden layer.
  - **Interpolated off the streets exactly when the energy is** (v106, asked
    for by the maintainer; until then never). On a streets run the count
    exists on street cells only. With `#net-interp` on, `finishDensityOutputs`
    (`app/run.js`) runs the energy's own fill (`runInterp`) over it, and over
    the compare run's difference: `reach.fills[key]`,
    `Uint16` in steps of 1/`reachFillUnit(K)` point, so whole counts stay
    exact. The seeds (`reachFillSeeds`) are the OPEN street cells, a count of
    0 included — a street nobody reaches must pull its surroundings down.
    A count is never overwritten: `displayedReach()` returns both (`count` and
    `shown` + `unit`), the painter and the key use `shown`, and the readout
    says "≈ … estimated from the streets around" where the two differ.
    `predictInterpMs` counts the second fill.
  - **Compare runs** keep a count per scenario and per difference
    (`reachDiffCount` = points that arrive only in the cheaper one) and the
    layer follows `#energy-source` like the energy field does.
  - **Colours from the smallest to the largest share shown unless 3D fixes
    them** (v106; 0…100% before. `#reach-min`/`#reach-max`, in percent, in
    `#reach-range-row`, which 3D shows only while the layer
    is on with something to show — `syncReachRangeRow`; empty, their
    placeholders show the automatic ends). `reachRangePct()`
    is the one reader: values clamp to 0…100, a range with max ≤ min is
    ignored as a whole, a field with one single value starts at 0. A share of
    0 stays transparent whatever the range; shares beyond a fixed end take the
    end colour, and the key marks that end "≤"/"≥" only when there are any. The key reads the range the
    image was PAINTED with (`state.reachRange`), not the inputs — like the
    energy range, the inputs wait for Aplicar (`styleSnapshot`) and
    "Voltar ao automático" clears them. Active palette; it is a style
    layer — toggling it, its opacity, palette or range never starts a
    compute, and the overlay is painted only while the layer is on
    (`applyReachOverlay`). The range persists (`PERSIST_IDS`) and travels in
    the bundle as `viz.reach = {min, max}`. The key on the map, the value under the pointer
    and the share image's key describe the colour field drawn ON TOP
    (`mapKey()` in `app/legend.js`); the panel's own legend stays the
    energy one.
  - **Bundle:** `reach.tif` (+ `reach_unconstrained.tif` on compares) is
    Float32 PERCENT of the COUNT, with `outputs.reach` in the metadata; the
    fills go beside it as `reach_interpolated.tif` /
    `reach_difference_interpolated.tif` (older versions ignore them); on reload
    `reachCountFromPercent` recovers the integer count exactly and refuses
    a raster that is not a whole number of points (K ≤ 65 535).
  - A layer added to `DEFAULT_LAYER_ORDER` must survive a saved order from
    an older version: `reconcileLayerOrder()` (`app/map.js`) slots each
    missing key right above its default predecessor and is the only reader
    of `localStorage["simu-layer-order"]` and of an imported config's order.
- **Viewing energy ≡ routing energy, by construction** (product requirement,
  `docs/energy-journal-2026-07-06-workorder.md`): never add a second
  "estimated energy" number for a routed path/cell — whatever is shown IS the
  per-edge sum the search optimized. `v2Edge`'s trailing `max(0, e)` descent
  clamp is provably unreachable (journal Entry 18: 1.78 M-combo sweep, global
  min pre-clamp +4.1e-4 kJ; confirmed on real data, min pre-clamp descent
  edge +4.6 J across 1 402 rides) — there is nothing to reconcile between
  "viewed" and "routed" energy, so don't build a reconciliation mechanism.
- **Edge costs stay O(1)-local** (product requirement): no path-history-
  dependent term may ever enter `dijkstra()`/`densityField()`/`graph-engine.js`
  `stepCost`/`backend/src/main.rs` — this is why the descent clamp above
  can't just be removed via a global reweighting; any such change must
  re-run `verify_v2edge_clamp.mjs`-style proof against the new formula.
- **v2 model is tuned for σ-treated terrain**, not raw. On raw chains
  `v2Edge`'s grade-local ε collapses on steep local grades and reads
  conservatively HIGH vs ∫P·dt (journal Entry 19: measured ~+9% median bias
  on real São Paulo rides at 5 m vs ~+6% at 30 m; bicycling-energy-model
  Entry 74: on raw chains even the flat ε₂ beats the grade-local policy —
  noise manufactures steep micro-descents it refuses to credit). Since v55
  the mitigation SHIPS as app-side preprocessing:
  `smoothHeightsInPlace()` — sequential per-axis mask-normalized Gaussian,
  in place at DEM load — driven by the `#dem-smooth` knob. Since v64 "auto"
  = **σ 30 m on EVERY source, coarse (FABDEM) included** (bicycling-energy-
  model Entry 74's re-validation, which moved the deployed defaults σ10 →
  σ30; was Entry 20's σ 10 m on fine DTMs only), still skipping
  already-smoothed re-imports via the exported dem.tif's `ImageDescription`
  tag. It runs BEFORE heights ship to the engines, so JS/graph/Rust
  bit-parity is untouched — never move smoothing INTO an engine
  (path-history state, forbidden above). The function lives in
  `lib/dem-smoothing.js` — ONE definition, imported by the app, by
  `test-dem-smoothing.mjs` (the reference tests) and by `mcp/lib.mjs`
  (which applies the same auto rule at headless DEM load); the σ
  choices are only valid for THIS transform — don't swap in a plain blur or
  change σ/the auto rule without re-running the journal validation (Entry 74
  is the validation behind the current σ30 rule). Accuracy itself is carried by per-rider
  calibration (CdA/Crr/k_s fitted on the rider's own rides — Entry 20:
  validated med|Δ%| 3.7/2.7/4.9 with bias < ±1% on three independent riders,
  meeting the ±5%/±2% product goal); smoothing alone does NOT rescue
  uncalibrated fine-DEM accuracy.
- **GRAVITY IS LOCAL, and it is defined once.** `G_SP = 9.7864`
  m/s² (São Paulo, IAG-USP absolute gravimetry) — NOT the textbook 9.81, which
  is ≈0.24% high here. Re-baselined in v63 to re-sync with
  `bicycling-energy-model` (its journal Entry 27), which moved first; while the
  two disagreed, the sibling applet's `v2Edge` readout differed from this app's
  by exactly the gravity ratio. The constant lives in `lib/cost.js`
  (with the long note) and everything else IMPORTS it: `app.js` via
  `deriveCost`, `census/census-density.mjs`, `test-energy-v2.mjs` and every
  `docs/grid-*.mjs` harness (it used to be hand-copied into ten files — a
  copy at a different gravity silently computes different physics than the
  app; the sibling repo hit exactly that, running two gravities inside one
  computation). `grep 9.7864` must show exactly one definition; never
  reintroduce a literal. `backend/src/main.rs` needs NO
  copy and never will: it receives the derived `{aRoll, aAero, beta, abRatio,
  …}` bundle over the wire, so **JS↔Rust bit-parity is gravity-blind** — which
  also means `test-backend.mjs` (synthetic bundle, `aRoll: 1, beta: 30`) does
  NOT exercise this constant. What pins it is `test-energy-v2.mjs`'s
  `beta ≈ m·g/keff` assertion, written in terms of `G` so it tracks
  automatically. Dated research notes keep the numbers they were published
  with (see the gravity note in `docs/grid-connectivity-sensitivity-2026-07-11.md`).
- **FABDEM is unsuitable for energy computations on flat/urban terrain**:
  its per-pixel noise inflates h₊ by +57% median (up to +135% on flat
  corpora) vs the validated local IGC survey, and `v2Edge` amplifies it
  (journal Entry 19). Do not substitute FABDEM for energy work without
  accounting for this wherever the app's FABDEM loader is documented/used.
- **CARTO basemaps need `?key=` (v96).** Since 25 Sep 2026 CARTO serves its
  raster basemaps (`carto-dark` / `carto-light` in `app/map.js`) only with a
  key; without one it answers HTTP 200 with a grey "API KEY REQUIRED" tile, so
  nothing errors and only a look at the map shows it. The key is
  `CARTO_KEY` in `app/map.js` — a free-tier key, public by nature (every tile
  request carries it). A new CARTO style or URL keeps the `?key=`.

## Testing & verification

```sh
node test-worker-pool.mjs                  # worker regression suite
node test-energy-v2.mjs                    # v2 closed form + lib/cost.js deriveCost, lib/ref-energy.js
node test-dem-smoothing.mjs                # DEM pre-smoothing transform (lib/dem-smoothing.js)
node test-graph-engine.mjs                 # vector-network graph engine
node test-maxseg.mjs                       # max-density segment search + app-side coarsening
node test-water-raster.mjs                 # OSM water-mask rasterisation (areas/sea/rivers)
node test-app-shell.mjs                    # imports ≡ sw.js precache ≡ deploy.sh staging + stamps (needs bash)
node test-changelog.mjs                    # CHANGELOG.md parser + newest entry ≡ sw.js VERSION
node test-run-message.mjs                  # run-message builder ≡ keys the worker reads; every sender uses it
node test-pool-merge.mjs                   # density-pool merge: every arrival order gives the same bits; reach count (lib/reach.js)
node test-dual-scale.mjs                   # the passes' difference views: ranges, colours and their mixing (lib/scenarios.js)
node test-road-filter.mjs                  # 1B's main-road option: which ways stay out, which sources can tell
node test-cloud-files.mjs                  # lib/cloud-files.js: which cloud files hold an area; census + Kontur over one terrain
node test-pair-flow.mjs                    # pair flow: lib/pair-flow.js + fields ≡ matrices on a compare run
node census/test-census-sampler.mjs        # in-browser census sampler helpers (lib/census-sampler.js)
node census/test-census-density.mjs        # census density harness end-to-end (needs npm install in census/)
node mcp/test-mcp.mjs                      # MCP server over real stdio vs direct engine runs (needs npm install in census/ AND mcp/)
cd backend && cargo build --release && node test-backend.mjs
node wasm/test-wasm.mjs                    # wasm-worker.js + engine32/64.wasm vs energy-worker.js (after wasm/build.sh)
(cd e2e && npm ci) && node e2e/smoke.mjs   # the real page in headless Chromium, ~120 steps, ~3 min (needs Playwright's Chromium)
```

`e2e/smoke.mjs --root <dir> --out <report.json>` on two trees + `diff` is the
before/after proof for refactors (the v82 split of `app.js` and the v83
changes were verified that way). `--only <letters>` runs single groups.
The harness page runs in PORTUGUESE (the app ignores the browser locale), so
numbers it parses arrive as "1.234,5" except in steps that switch to EN; it
is a RETURNING visitor (`simu-welcomed` set in its init script — group `u`
covers the first visit), and it reads a point's grid cell from `data-cell`.
For a UI-only change the before/after diff should show every exported data
file (`energy.tif`, `passes.tif`, routes, masks, CSVs) and every vector
geometry hash unchanged — v92 was verified that way against v91 (only
`metadata.jsonld`, which stores the palette, and the rendered images moved).

`census/test-census-sampler.mjs` tests the app's own census-sampling helpers
(`pointInPolygon`, `ringArea`/`polyArea`, `clipRingToBbox`/`clippedPolyArea`,
`sobolScalar1D`), imported from `lib/census-sampler.js`. It checks population
weighting, in-polygon placement, and the clip-area ratio. The cloud `.fgb`
(`census/build_fgb.py` → GCS) is built/uploaded out-of-band, never shipped.

`test-water-raster.mjs` tests the app's own OSM water-mask helpers
(`fillRingsEvenOdd`, `rasterPolylineSupercover`, `assembleRings`,
`fillSeaFromCoastlines` / `seaSweepSteps`), imported from
`lib/water-raster.js`. The sea sweep has ONE implementation (v84): the app
drains the same generator in time slices. The async `fillRingsEvenOddChunked`
the app calls for big area fills still lives in `app/water.js` and is NOT
under test — keep it line-for-line with the lib's `fillRingsEvenOdd`. The SEA
fill is the load-bearing case — see THE SEA invariant.

`docs/grid-*.mjs` are ANALYSIS harnesses, not tests (they need the
`sampa_centro.tif` download + `census/node_modules`): they reproduce
`docs/grid-connectivity-sensitivity-2026-07-11.md` — the research note
behind the v57 move-directions/string-pulling/grid-correction options —
and each self-validates its 8-move engine bit-identical against
`energy-worker.js` before reporting, so they double as an independent
cross-check when touching the engines.

CI (`.github/workflows/deploy.yml`) runs the node suites, the backend parity
suite and the wasm suite on PRs to `main`/`deploy` and on pushes to `deploy`;
still run them locally before committing engine changes. Style knob
changes (colormap, ranges, gamma, blend) re-render cached arrays and must
never trigger a recompute.
