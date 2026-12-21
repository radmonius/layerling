# Phase 2C upstream synchronization

## Scope and revisions

The synchronization branch targets `feature/project-reopening-optimization` for separate review. It does not advance the fork's main branch. The local checkout had the Phase 2C tip but no previous synchronization branch, so the merge was recreated from the verified remote revisions.

| Role | Commit |
|---|---|
| Fork main at synchronization | `d8eef70101fdf44aea6f84de5734edf7081eaf3a` |
| [PR #4](https://github.com/radmonius/layerling/pull/4) head and first parent | `5a35f3dd3f777dc75bacd185b474a758efee0085` |
| Common ancestor | `bb42e7f316fa4f321e16f5078b33df072ead078c` |
| henmedia/layerling main fetched for the merge and second parent | `be4ba75a0870b98fcb73450b4c897c5d3564dc07` |
| Merge | `84ef8fd4d789108eeae06f2d32d8569863ae1776` |
| Test harness adjustment and first comparison | `82cafa534fecfeebf45f2c1e7f60fbb1027f1695` |
| Updated henmedia/layerling main at the second fetch | `d09b90bbce0710e204ea6fc20ecc964f753d125f` |
| Final measured merge | `b51efc8199a5140d9efc48058e1408be5020116c` |

The initial merge included 535 upstream-only commits alongside six fork-only commits. A further five commits landed during validation. The second merge applied cleanly and added upstream flush hatch indexing, transform reuse, scene caching, material reuse and regression tests. The final comparison covers 1,148 upstream files. Package and lockfile changes bump the Layerling version from 1.208.0 to 1.209.0 without changing dependencies. The upstream CI matrix now schedules all nine E2E shards.

## Conflict resolutions

| File | Resolution |
|---|---|
| [LayerlingEditor.tsx](../../apps/web/src/components/LayerlingEditor.tsx) | Combined the imports for upstream shaft-bore rotation normalization and the optional memory panel and viewport type. Confirmed the bore edit path calls the normalizer and the editor still gates diagnostics on the query flag. |
| [geometryWorker.ts](../../apps/web/src/lib/geometryWorker.ts) | Kept one pending entry with both the abort signal and listener cleanup, plus the optional recording trace. Upstream fallback checks cancellation before and after page work, including post failures and crashes. Settlement finishes the trace and cancellation counts only the matching session. |
| [historyMeshRelief.ts](../../apps/web/src/lib/historyMeshRelief.ts) | Kept both exports. Closing the editor clears the idle queue. Archived meshes still use validated Float64 views, cached signatures, lossless idle packing and plain arrays on demand. Clearing the queue leaves a retained stand-in readable. |
| [page.tsx](../../apps/web/src/app/page.tsx) | A fourth conflict concerned superseded autosaves. Kept the upstream async save and passed the supersession check to quota retry and history trimming. The diagnostic timer ends on fulfillment or rejection. When recording is off, no extra finally callback is attached. |

The automatic merges were compared against both parents. The viewport keeps its weak reference and clears it on teardown. The worker still sends metrics only for traced requests. The package loader now includes upstream batched integrity checks, SVG reconstruction fallbacks, graph expansion limits and canonical restored states alongside deferred historical coordinates. The encoder and decoder share the upstream endianness check. Project assets retain full-buffer hashing and upstream autosave byte reuse. No new format or runtime dependency was introduced.

## Chromium comparison

This repeats the [Phase 2C opening experiment](phase-2c-project-reopening-optimization.md) against the PR #4 tip, with fresh observations on both revisions. Five interleaved pairs used one checkout path, one dependency tree, Node 24.22.3, Chromium 156.0.8078.79, four CPU cores by quota and 32 GiB. Each pair alternated the first revision. Each session started a fresh browser and profile and opened the same archive three times, with no forced GC between opens.

The original SHA-256 was `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. The fixture has 500,000 triangles, 21 history entries, active index 20 and 11 derived mesh assets. Each open checks the count, index, triangle count and display vertices. After two full undo/redo cycles, every session checks the x position and SHA-256 of the Float64 coordinates and any normals for all 21 states.

The old test hook targeted a sequential hash assignment removed upstream. Both arms use the same [test-only Vite transform](../../tests/perf/reopenBrowser.mjs) at the asset type check after digest verification. A setup attempt stopped before measurement because Vite had rewritten the source expression. The final hook runs before transpilation. With batched hashing, that point may miss transient allocations inside the batch. The timer and browser RSS sampler complement the explicit checkpoints.

JS heap is sampled at loader checkpoints and every 25 ms. RSS sums the headless Chromium process tree every 50 ms and can double-count shared pages. Post-GC heap keeps the final design and input alive after draining idle packing and requesting collection twice. Geometry-ready time includes the import and construction of the active Three.js geometry. It excludes GPU upload, React paint and manual interaction. Repeated navigation can reuse weakly held objects and sub-millisecond values are close to clock resolution. Results cover this fixture and host only.

### Final comparison

All 30 opens and all ten full-history checks passed. Median cold peak and post-GC heap changed by less than 1 MiB. The median session peak rose 3.4% and browser RSS rose 5.4%. The base peak varied by 582 MiB, and three of five pairs actually had lower JS peaks after merging. The direction of the peak heap change is uncertain.

Repeat import and geometry readiness took 12.6% and 11.1% longer by group median. Cold geometry readiness was 6.5% faster, with one unusually slow base open. First undo took 28.1% longer by median over 20 steps. Four of five first sweeps slowed and one synchronized step took 164.1 ms. Review repeated opening and first undo before integration. These data cannot isolate the effect of a particular upstream change.

Cells show median (minimum–maximum) across five sessions per revision. The last column is the median of the five within-pair differences (sync minus base) in the same units. Repeat times average two opens per session. Base denotes PR #4 and candidate denotes the synchronization.

| Metric | Phase 2C | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 1430.1 (1214.1–1796.2) | 1478.8 (1423.0–1482.1) | -7.1 |
| Cold peak MiB | 771.2 (745.2–771.2) | 771.8 (746.1–851.1) | +0.6 |
| Higher of two repeat peaks MiB | 1430.1 (1214.1–1796.2) | 1478.8 (1423.0–1482.1) | -7.1 |
| Browser tree RSS peak MiB | 2028.2 (1863.0–2454.5) | 2138.1 (2055.0–2197.0) | +168.8 |
| Live heap after requested GC MiB | 434.0 (434.0–434.0) | 434.7 (434.7–434.7) | +0.7 |
| Import cold ms | 2806.0 (2567.5–5423.5) | 2630.8 (2506.1–2770.1) | -257.2 |
| Import repeat mean ms | 2651.6 (2533.9–3270.7) | 2986.6 (2745.0–3193.7) | +335.0 |
| Display geometry ready cold ms | 2898.4 (2876.7–5794.8) | 2708.6 (2608.7–2867.6) | -260.1 |
| Display geometry ready repeat mean ms | 2769.2 (2614.9–3344.1) | 3077.7 (2820.1–3308.9) | +308.4 |
| First undo sweep ms | 89.7 (86.4–119.0) | 114.9 (97.6–265.1) | +28.5 |
| First redo sweep ms | 0.1 (0.1–0.2) | 0.1 (0.0–0.6) | +0.0 |
| Second undo sweep ms | 0.1 (0.1–0.1) | 0.1 (0.0–0.1) | +0.0 |
| Second redo sweep ms | 0.1 (0.1–0.2) | 0.1 (0.0–0.2) | +0.0 |
| Slowest navigation step ms | 23.4 (21.6–28.1) | 30.7 (25.7–164.1) | +7.3 |
| Cold expanded checkpoint MiB | 513.1 (513.0–513.1) | 513.7 (513.7–513.8) | +0.7 |
| Cold hash checkpoint MiB | 513.2 (513.2–513.2) | 513.8 (513.8–513.9) | +0.7 |
| Cold decode checkpoint MiB | 771.2 (702.4–771.2) | 771.8 (703.2–806.2) | +0.6 |
| Cold history checkpoint MiB | 771.1 (702.4–771.1) | 771.8 (703.2–806.2) | +0.7 |
| Cold display checkpoint MiB | 745.2 (741.6–746.4) | 761.8 (746.1–851.1) | +19.1 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 745.8 / 1208.4 / 1214.1 | 1868.7 | 434.0 | 2801.3 / 2895.9 / 2171.9 | 2876.7 / 2969.4 / 2260.3 | 119.0 / 0.2 / 0.1 / 0.2 | 24.9 |
| 1 / candidate | 771.8 / 1430.8 / 1478.8 | 2055.0 | 434.7 | 2544.1 / 3695.9 / 2691.5 | 2616.6 / 3846.3 / 2771.5 | 265.1 / 0.1 / 0.1 / 0.0 | 164.1 |
| 2 / base | 771.2 / 1206.7 / 1242.7 | 1863.0 | 434.0 | 5423.5 / 3030.5 / 2140.6 | 5794.8 / 3101.7 / 2352.9 | 86.4 / 0.1 / 0.1 / 0.1 | 22.4 |
| 2 / candidate | 771.8 / 1448.0 / 1478.9 | 2138.1 | 434.7 | 2506.1 / 3084.2 / 2938.8 | 2608.7 / 3154.7 / 3012.4 | 97.6 / 0.3 / 0.0 / 0.1 | 25.7 |
| 3 / base | 745.2 / 1481.3 / 1796.2 | 2454.5 | 434.0 | 2806.0 / 3198.9 / 3342.6 | 2878.4 / 3266.9 / 3421.4 | 89.7 / 0.2 / 0.1 / 0.2 | 23.4 |
| 3 / candidate | 851.1 / 1379.1 / 1482.1 | 2144.0 | 434.7 | 2640.1 / 3088.6 / 2401.4 | 2731.1 / 3157.7 / 2482.4 | 119.8 / 0.6 / 0.1 / 0.2 | 30.7 |
| 4 / base | 771.2 / 1430.1 / 1054.0 | 2028.2 | 434.0 | 2567.5 / 2649.1 / 2654.0 | 2898.4 / 2809.2 / 2729.3 | 106.9 / 0.1 / 0.1 / 0.1 | 28.1 |
| 4 / candidate | 746.1 / 1379.1 / 1423.0 | 2197.0 | 434.7 | 2770.1 / 2999.3 / 2973.8 | 2867.6 / 3102.9 / 3052.5 | 98.4 / 0.1 / 0.1 / 0.1 | 27.3 |
| 5 / base | 771.2 / 1395.6 / 1761.9 | 2414.5 | 434.0 | 2918.8 / 2738.4 / 2995.9 | 2987.5 / 2806.6 / 3076.6 | 86.4 / 0.1 / 0.1 / 0.1 | 21.6 |
| 5 / candidate | 765.6 / 1465.1 / 1396.5 | 2096.6 | 434.7 | 2630.8 / 3030.8 / 2615.5 | 2708.6 / 3161.6 / 2678.6 | 114.9 / 0.0 / 0.1 / 0.1 | 36.3 |

### Earlier comparison before the five additional commits

The same protocol on 82cafa534 also verified all states. Repeat imports were 9.3% slower by group median. The first undo median was similar to the base in that run. These are separate samples with fresh baseline runs. The benchmark skips the viewport flush hatch renderer, so changes between experiments cannot be attributed to that renderer.

<details>
<summary>Initial five pairs and summary statistics</summary>

| Metric | Phase 2C | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 1395.7 (1275.1–1430.1) | 1430.9 (1430.8–1506.3) | +83.1 |
| Cold peak MiB | 771.2 (771.2–771.2) | 771.8 (771.8–771.8) | +0.6 |
| Higher of two repeat peaks MiB | 1395.7 (1275.1–1430.1) | 1430.9 (1430.8–1506.3) | +83.1 |
| Browser tree RSS peak MiB | 2018.3 (1996.5–2031.8) | 2061.3 (2051.8–2128.5) | +37.5 |
| Live heap after requested GC MiB | 434.0 (433.9–434.0) | 434.7 (434.6–434.7) | +0.7 |
| Import cold ms | 2675.5 (2437.8–3236.8) | 2658.9 (2462.3–2794.0) | -54.9 |
| Import repeat mean ms | 2603.0 (2323.3–2708.5) | 2845.4 (2646.6–2988.1) | +279.6 |
| Display geometry ready cold ms | 2778.9 (2507.9–3396.8) | 2768.9 (2530.0–2868.3) | -30.2 |
| Display geometry ready repeat mean ms | 2670.7 (2405.0–2804.8) | 2910.8 (2746.2–3104.1) | +299.2 |
| First undo sweep ms | 89.0 (86.3–96.3) | 87.8 (84.1–207.5) | -0.8 |
| First redo sweep ms | 0.2 (0.1–0.2) | 0.1 (0.0–0.3) | +0.0 |
| Second undo sweep ms | 0.1 (0.0–0.1) | 0.1 (0.0–0.1) | +0.0 |
| Second redo sweep ms | 0.1 (0.0–0.2) | 0.1 (0.1–0.2) | +0.0 |
| Slowest navigation step ms | 22.3 (21.8–27.3) | 22.6 (21.7–87.8) | +0.7 |
| Cold expanded checkpoint MiB | 513.1 (513.0–513.1) | 513.7 (513.7–513.8) | +0.7 |
| Cold hash checkpoint MiB | 513.2 (513.2–513.2) | 513.9 (513.8–513.9) | +0.7 |
| Cold decode checkpoint MiB | 771.2 (771.2–771.2) | 771.8 (771.8–771.8) | +0.6 |
| Cold history checkpoint MiB | 771.1 (771.1–771.1) | 771.8 (771.8–771.8) | +0.7 |
| Cold display checkpoint MiB | 746.3 (743.6–761.9) | 748.5 (745.4–749.1) | +1.7 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 771.2 / 1275.1 / 1143.3 | 1996.5 | 434.0 | 3236.8 / 2471.3 / 2175.3 | 3396.8 / 2538.7 / 2271.2 | 96.3 / 0.2 / 0.1 / 0.0 | 27.3 |
| 1 / candidate | 771.8 / 1430.8 / 1506.3 | 2128.5 | 434.7 | 2509.3 / 2859.6 / 2433.7 | 2579.0 / 2919.6 / 2572.8 | 207.5 / 0.1 / 0.1 / 0.2 | 87.8 |
| 2 / base | 771.2 / 1430.1 / 1054.0 | 2031.8 | 433.9 | 2675.5 / 2827.7 / 2566.9 | 2778.9 / 2893.2 / 2635.7 | 93.9 / 0.1 / 0.0 / 0.1 | 24.3 |
| 2 / candidate | 771.8 / 1430.9 / 1233.7 | 2061.3 | 434.7 | 2794.0 / 2877.2 / 2557.7 | 2868.3 / 2943.5 / 2650.2 | 91.0 / 0.2 / 0.0 / 0.1 | 26.8 |
| 3 / base | 771.2 / 1430.1 / 1189.6 | 2031.0 | 433.9 | 2437.8 / 2635.1 / 2570.9 | 2507.9 / 2702.5 / 2638.9 | 89.0 / 0.1 / 0.0 / 0.1 | 22.1 |
| 3 / candidate | 771.8 / 1430.8 / 1230.4 | 2057.3 | 434.7 | 2677.5 / 3041.8 / 2649.1 | 2808.1 / 3103.4 / 2718.2 | 84.1 / 0.1 / 0.1 / 0.1 | 21.7 |
| 4 / base | 771.2 / 1344.1 / 1225.7 | 2014.3 | 434.0 | 2713.8 / 2808.0 / 2037.5 | 2799.1 / 2877.6 / 2118.8 | 86.3 / 0.2 / 0.1 / 0.0 | 22.3 |
| 4 / candidate | 771.8 / 1430.8 / 1233.7 | 2051.8 | 434.6 | 2658.9 / 2973.0 / 2803.1 | 2768.9 / 3040.5 / 2884.3 | 87.8 / 0.0 / 0.1 / 0.1 | 22.6 |
| 5 / base | 771.2 / 1395.7 / 1351.7 | 2018.3 | 434.0 | 2621.8 / 2881.0 / 2536.0 | 2694.4 / 2992.7 / 2617.0 | 86.6 / 0.2 / 0.1 / 0.2 | 21.8 |
| 5 / candidate | 771.8 / 1430.8 / 1478.9 | 2112.2 | 434.7 | 2462.3 / 3078.1 / 2898.0 | 2530.0 / 3202.6 / 3005.5 | 85.8 / 0.3 / 0.0 / 0.1 | 22.5 |

</details>

## Reproduction

On Linux with Node 24 and Chromium on PATH, start from this branch with dependencies installed from the lockfile. We reused the original archive and expected hashes. The optional generation block recreates the fixture on the old revision if absent. Use a fresh temporary directory for the generator if there is any existing test data to preserve. Omit `MEM_CONTAINER=1` outside an isolated disposable container because it disables Chromium sandboxing.

```bash
set -eu
out=$(mktemp -d)
echo "$out"
git clone -q --local --no-checkout . "$out/tree"
ln -s "$PWD/node_modules" "$out/tree/node_modules"
base=5a35f3dd3f777dc75bacd185b474a758efee0085
candidate=b51efc8199a5140d9efc48058e1408be5020116c
cd "$out/tree"
git switch --detach "$base"
if [[ ! -e /tmp/layerling-2b1/fixture.lyl ]]; then
  mkdir -p /tmp/layerling-2b1
  sed -n '182,209p' docs/audits/phase-2b-1-memory-regression-investigation.md > tests/perf/reopenFixture.perf.ts
  npm run perf -- tests/perf/reopenFixture.perf.ts
  mv tests/perf/reopenFixture.perf.ts "$out/"
fi
sha256sum /tmp/layerling-2b1/fixture.lyl
for arm in base candidate candidate base base candidate candidate base base candidate; do
  git switch -q --detach "${!arm}"
  if [[ $arm = base ]]; then git show "$candidate":tests/perf/reopenBrowser.mjs > tests/perf/reopenBrowser.mjs; fi
  MEM_CONTAINER=1 node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 >> "$out/$arm.jsonl"
  if [[ $arm = base ]]; then git restore -- tests/perf/reopenBrowser.mjs; fi
done
```

## Regression checks

Local TypeScript validation and 364 focused tests passed on the final merge. The draft PR tracks the full validation results for the published revision. The first production build was superseded by the second upstream fetch. The commands below use Node 22 with the lockfile installed and PHP available. CI splits the unit suite into six shards and runs the nine E2E shards independently.

```bash
export CI=true NEXT_TELEMETRY_DISABLED=1 LAYERLING_BUILD_CPUS=3
npm run typecheck
npm test -- tests/unit/{reopenGeometry,projectAssets,historyMeshRelief,editorHistory,historyRestore,geometryWorker,geometryViewTransfer,geometryPacking,shaftBore,historyTrim,ag35EHistoryReliefSave,memoryPanel,memoryDiagnostics}.test.ts tests/unit/*geometry-worker*.test.ts tests/unit/*lyl*.test.ts tests/unit/*utosave*.test.ts tests/unit/*ecovery*.test.ts --maxWorkers=3
LAYERLING_TYPES_CHECKED=1 npm run build
git diff --exit-code
LAYERLING_TYPES_CHECKED=1 npm run export
npm test -- --maxWorkers=4
for n in {1..9}; do npm run test:e2e -- --shard="$n/9"; done
```

The diff against upstream passed `git diff --check`. The diff against PR #4 includes a pre-existing extra blank line at the end of upstream's `tests/unit/audit-gp19-47-overhang-flat.test.ts`, left intact.
