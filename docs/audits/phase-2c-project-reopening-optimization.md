# Phase 2C — project reopening and geometry reconstruction

**In five Chromium pairs, the candidate used 38.4% less peak JS heap and 29.8% less peak browser process-tree RSS by group medians.** All 21 history entries and their exact coordinates survived. Live heap after requested GC was effectively unchanged, and the first full undo sweep cost about 7 ms more.

## Synchronization review before implementation

The fork's main at `d8eef70101fdf44aea6f84de5734edf7081eaf3a` contains merged [PR #3](https://github.com/radmonius/layerling/pull/3). The [Phase 2B.1 investigation](phase-2b-1-memory-regression-investigation.md) identified full-history reconstruction as the relevant workload. The derived-only archive does not use the worker transfer changes in [Phase 2B](phase-2b-allocation-optimization.md). This work retains the [Phase 2A](phase-2a-memory-baseline.md) history workload and [Phase 1](phase-1-memory-audit.md) precision and ownership constraints.

At review henmedia/layerling main was `d0c27446bd0b840ed667dfa21fa08abb7e6e6e83`. The fork had three unique commits and upstream had 348. Upstream added a mesh **encoder** fast path, parallel asset hashing, a current-only empty-path unzip shortcut, SVG regeneration fallbacks, canonical state lists, simpler scene fingerprinting for ordinary shapes, immutable source-byte reuse on save and removal of queued idle packing jobs on editor close. None defers derived mesh decoding. No upstream merge is required for this isolated fork comparison. A future sync should preserve the SVG and history changes and remeasure concurrency because simultaneous large integrity checks can overlap. No upstream feature was backported.

At the final check upstream was `8fb2951ce22251e94f516e1eaa3c406f7f9abe52`. The four additional commits cover duplicate backup names, face color allocations, raycast buffer reuse and release notes. They do not change the restoration path. The fork tip remained the measured base.

## What the loader holds

The workload is the [Phase 2B.1](phase-2b-1-memory-regression-investigation.md) 500,000-triangle STL after ten moves and ten mesh replacements. Its 84,079,707 bytes have SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. It has 21 history entries at index 20, 11 derived assets and no source assets. Each holds 4,500,000 little-endian doubles plus a 16-byte header.

1. **Expansion.** The caller owns the compressed archive. `readPackagedLyl` inspects its directory before `unzipArchive` slices compressed members and transfers them to at most four workers. All 11 expanded assets (377.66 MiB) still coexist for validation. Current-state-only and bounded package inspection keep their existing paths.
2. **Integrity.** The loader checks paths, sizes, types and SHA-256 before restoration. Previously each hash sliced a new buffer even for an exact entry. Web Crypto already snapshots input. [projectAssets.ts](../../apps/web/src/lib/projectAssets.ts) now passes a fixed, full-span ArrayBuffer directly. Partial views still hash just their byte range. The fixture avoids 377.66 MiB of cumulative explicit copies per open. This is a volume of allocations, not a peak estimate.
3. **Reconstruction.** [restoreV1](../../apps/web/src/lib/lylProject.ts) identifies assets needed by the current state and the five neighboring steps on either side, including grouped and edge-history nodes. These keep plain arrays, even when first encountered in a distant state. Multiple metadata variants for one asset also take the eager path. `restoreShapeFromNode` retains one decode per asset and one mesh per matching reference. After caching a decode it drops the expanded file-table reference. An eager entry can then be collected. A deferred entry remains owned through its view. Deleting a reference cannot force collection.
4. **Deferred coordinates.** `decodeMeshCache` preserves header, size, limit and finite-value checks before any step is used. On little-endian hosts an independently backed, normal-free distant entry with at least 900,000 numbers can use a Float64 view starting at byte 16. On this fixture five distinct meshes bypass initial JS lists (171.66 MiB of numeric payload). Six stay eager. Other layouts keep the existing DataView decoder. Reuse stays local to one import.
5. **History.** [resourceSignature.ts](../../apps/web/src/lib/resourceSignature.ts) hashes the validated view in the same order and with the same marker as the eventual list. `hydrateEditorHistoryState` keeps the saved index and all entries. [historyMeshRelief.ts](../../apps/web/src/lib/historyMeshRelief.ts) accepts the view in its existing idle queue and indexes exact doubles when worth doing. An early read converts it once to a plain list. After packing, the existing weak-reference path reconstructs a list on demand. The signature, save behavior and exposed mesh type remain the same. The full array can still be required by export, repair of old mesh dimensions or history inspection. Previously queued jobs can overlap a subsequent open.

## Experiments and measurement method

Single-session pilots, excluded from the comparison, guided the choices. The baseline cold hash checkpoint reached 856 MiB. Removing the explicit full-buffer copy and dropping consumed entries lowered it to 514 MiB, but the cold opening peak moved only from 977 to 971 MiB. Deferring distant arrays reduced that pilot peak to 771 MiB. A two-worker trial also peaked at 771 MiB with a 3,272 ms cold import vs 2,755 ms with four. That provides little evidence for changing the worker limit. Restoring one archive member at a time would require restructuring validation and failure handling. The implementation preserves full validation before exposing any project and does not stream or change the file format.

The measured revisions were main above and `e5c70524c7e7ce2c46838eec5f396bebad8734b6`. Five pairs used the same detached checkout and dependency install, alternating the first revision by pair. Each arm used a fresh headless Chromium 156.0.8078.79 profile on Linux with Node 24.22.3, a four-CPU quota and 32 GiB RAM. The [runner](../../tests/perf/reopenBrowser.mjs) installs measurement checkpoints only in Vite's test transform. No application diagnostics are enabled. The [page](../../tests/perf/reopenPage.ts) verifies the archive hash before importing.

- Each session reads the same in-memory archive once cold and twice more, dropping the previous result with no forced GC between opens. The cold run includes first-use costs after module load. Repeat time is the mean of opens two and three per session.
- Heap is Chromium's `performance.memory.usedJSHeapSize` sampled every 25 ms and at expansion, asset hash, derived decode, history, returned project and display checkpoints. The session peak is the maximum of all three opens. Synchronous work can hide shorter peaks. The browser figure samples summed RSS of the Chromium process tree every 50 ms from fixture delivery through the settling interval after the last display. That includes workers and may count shared pages more than once. It excludes the test server. Heap and RSS are not additive.
- Import ends at resolution of `importLylProject`. Usability is proxied by constructing the active Three.js geometry and checking 1.5 million display vertices. This excludes UI paint, GPU upload, disk access and interactive picking. The display copy does not replace the authoritative doubles.
- After draining idle packing, waiting 100 ms and requesting GC twice, the archive and final project remain live. Then two complete undo/redo cycles resolve shapes via `jumpEditorHistoryState` and `historyStateAt`. These synchronous sweeps exclude rendering. Repeated steps can reuse still-live weak references. Values near zero are subject to clock resolution.
- Every open checks the index, count and active triangle count. After navigation each session checks all 21 states against generator x positions and SHA-256 of exact Float64 positions and any normals. These checks run after peak and navigation measurements.

## Results

**Median sampled peak heap fell 38.4% across three opens, from 2,399.9 to 1,478.2 MiB.** The median of the five paired percentage reductions was 37.6%. Every pair had a lower maximum. Cold peak fell 35.7% and process-tree peak RSS fell 29.8% by group medians. This exceeds the 25% heap target for this fixture. The roughly 434 MiB live heap after requested collection stayed effectively unchanged. The reduction is in temporary overlap.

The active geometry was ready sooner by group medians, 3,337 to 2,760 ms cold and 3,091 to 2,879 ms on repeats. The first 20-step undo sweep took 91.1 ms versus 84.2 ms. The median slowest individual step rose from 21.5 to 24.8 ms, enough to matter for a 60 Hz frame. One baseline step took 205.8 ms. Warm sweeps were close to timer resolution. These local results support a modest first-use tradeoff. They do not establish an interactive frame rate or a universal speedup.

Each cell shows the median and full range across five sessions. The last column is the median of candidate minus base within each pair, computed before rounding. It can differ from subtraction of the group medians.

| Metric | Base | Candidate | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 2399.9 (1919.9–2800.5) | 1478.2 (1378.4–1498.6) | -901.3 |
| Cold peak MiB | 1200.1 (1012.9–1201.9) | 771.2 (771.2–771.3) | -428.8 |
| Higher of two repeat peaks MiB | 2399.9 (1919.9–2800.5) | 1478.2 (1378.4–1498.6) | -901.3 |
| Browser tree RSS peak MiB | 2983.4 (2573.7–3406.6) | 2095.2 (2023.2–2099.7) | -905.0 |
| Live heap after requested GC MiB | 433.9 (433.9–433.9) | 434.0 (434.0–434.0) | +0.0 |
| Import cold ms | 3263.9 (2905.4–4483.7) | 2673.0 (2529.4–3146.2) | -570.2 |
| Import repeat mean ms | 3000.1 (2752.6–3692.4) | 2817.6 (2715.4–3084.9) | -182.5 |
| Display geometry ready cold ms | 3337.2 (2970.8–4547.2) | 2759.7 (2614.7–3224.6) | -566.7 |
| Display geometry ready repeat mean ms | 3091.0 (2814.5–3754.1) | 2879.4 (2815.0–3175.1) | -211.6 |
| First undo sweep ms | 84.2 (76.5–296.0) | 91.1 (83.9–103.7) | +7.9 |
| First redo sweep ms | 0.1 (0.1–0.2) | 0.1 (0.1–0.2) | +0.0 |
| Second undo sweep ms | 0.1 (0.0–0.2) | 0.1 (0.0–0.1) | +0.0 |
| Second redo sweep ms | 0.1 (0.1–0.2) | 0.2 (0.0–0.4) | +0.1 |
| Slowest navigation step ms | 21.5 (20.8–205.8) | 24.8 (21.7–27.6) | +1.8 |
| Cold expanded checkpoint MiB | 513.0 (513.0–513.0) | 513.1 (513.0–513.1) | +0.0 |
| Cold hash checkpoint MiB | 856.4 (856.4–856.4) | 513.6 (513.2–513.6) | -342.8 |
| Cold decode checkpoint MiB | 1200.1 (1012.9–1201.9) | 771.2 (771.2–771.3) | -428.8 |
| Cold history checkpoint MiB | 925.5 (908.3–925.5) | 771.1 (771.1–771.1) | -154.4 |
| Cold display checkpoint MiB | 970.0 (954.3–986.2) | 746.2 (745.8–750.7) | -221.4 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 1012.9 / 1303.7 / 2399.9 | 2983.4 | 433.9 | 4483.7 / 2713.5 / 2791.8 | 4547.2 / 2774.1 / 2855.0 | 83.1 / 0.1 / 0.2 / 0.2 | 21.5 |
| 1 / candidate | 771.2 / 1378.4 / 1260.0 | 2023.2 | 434.0 | 2673.0 / 3381.3 / 2356.5 | 2765.9 / 3459.1 / 2480.1 | 91.1 / 0.2 / 0.0 / 0.4 | 25.4 |
| 2 / base | 1200.1 / 2331.0 / 2800.5 | 3406.6 | 433.9 | 3152.6 / 2781.0 / 2781.4 | 3218.0 / 2843.0 / 2860.5 | 76.5 / 0.1 / 0.0 / 0.1 | 20.8 |
| 2 / candidate | 771.2 / 1430.1 / 1478.2 | 2099.7 | 434.0 | 2582.4 / 2497.0 / 2933.7 | 2651.3 / 2617.8 / 3019.7 | 89.0 / 0.1 / 0.1 / 0.2 | 22.6 |
| 3 / base | 1201.9 / 1919.0 / 2399.9 | 3000.2 | 433.9 | 2905.4 / 3728.3 / 3656.4 | 2970.8 / 3791.0 / 3717.2 | 84.2 / 0.1 / 0.1 / 0.1 | 22.3 |
| 3 / candidate | 771.2 / 1378.5 / 1498.6 | 2095.2 | 434.0 | 2684.9 / 3301.6 / 2163.0 | 2759.7 / 3385.7 / 2244.3 | 92.1 / 0.1 / 0.1 / 0.2 | 24.8 |
| 4 / base | 1201.9 / 1918.9 / 2365.7 | 2950.3 | 433.9 | 3512.4 / 3408.1 / 3430.0 | 3585.3 / 3474.8 / 3517.2 | 87.7 / 0.1 / 0.0 / 0.2 | 21.2 |
| 4 / candidate | 771.2 / 1430.1 / 1478.2 | 2097.1 | 434.0 | 3146.2 / 3013.1 / 3156.7 | 3224.6 / 3111.2 / 3239.0 | 83.9 / 0.1 / 0.1 / 0.0 | 21.7 |
| 5 / base | 1200.1 / 1918.9 / 1919.9 | 2573.7 | 433.9 | 3263.9 / 2890.3 / 3109.9 | 3337.2 / 2972.2 / 3209.7 | 296.0 / 0.2 / 0.1 / 0.1 | 205.8 |
| 5 / candidate | 771.3 / 1430.1 / 1122.7 | 2030.0 | 434.0 | 2529.4 / 2834.5 / 2800.8 | 2614.7 / 2891.7 / 2867.1 | 103.7 / 0.2 / 0.1 / 0.1 | 27.6 |

## Regression checks and limits

| Check | Result |
|---|---|
| Application TypeScript and separate strict check of new test and browser TypeScript | Passed |
| Focused unit suite | 274 passed across 29 files |
| Worker transfer, OCCT and history E2E selection | 22 passed across five files |
| Production build and generated-file check | Passed with no tracked changes |
| Static export | Passed including six worker runtimes |
| Full unit suite | 13,653 passed across 1,831 files, one platform skip |
| Chromium | All 10 comparison sessions passed, 30 opens, 800 navigation steps |

The first prototype typecheck failed to narrow an unknown value in the signature helper. Moving the array check to the caller and typing the numeric reader as ArrayLike fixed it before comparison. All final checks above passed. A verbose rerun confirmed the Linux skip was the Windows-only filename test in `mcpExportFile.test.ts`. The full E2E matrix and manual interactive editor were not run.

[Reopen tests](../../tests/unit/reopenGeometry.test.ts) check shared active identity, cold storage before use, reconstruction both before and after idle packing, signed zero and small and fractional doubles, fingerprint equality, resaving, and rejection of a nonfinite final coordinate with a valid asset digest. [Hash tests](../../tests/unit/projectAssets.test.ts) cover exact buffers and subviews. The focused selection also exercises legacy files, current-only reads, autosave, persisted history and worker failure and cancellation. No save defaults, undo limits, runtime dependencies, storage, worker protocols or project formats changed.

Only one derived-only fixture, browser version and machine were measured. Archive expansion is still eager. Mesh assets with normals, multiple metadata wrappers, unusual byte layouts or late editable states may see smaller gains. The time and memory figures do not predict GPU usage, long-session retention, native allocator peaks, other importers or network costs. The optional 1M workload was left out. Further work should profile projects containing normals and source meshes and test isolated undo steps with real frames and idle intervals before broadening deferral.

## Reproduction

Start at the PR checkout on Linux with Node 24, Chromium on PATH and dependencies installed from the fork lockfile. The public generator is embedded in the Phase 2B.1 report. These Bash commands use a disposable local clone and put only the two benchmark files over the base revision. The main checkout stays untouched. Use `MEM_CONTAINER=1` only inside an isolated disposable container as here, since it passes Chromium's no-sandbox flag. Omit it on a normal host. A local loopback server was available, so no GitHub Actions workflow was needed.

```bash
set -eu
base=d8eef70101fdf44aea6f84de5734edf7081eaf3a
candidate=e5c70524c7e7ce2c46838eec5f396bebad8734b6
out=$(mktemp -d)
echo "$out"
git clone -q --local --no-checkout . "$out/tree"
cd "$out/tree"
git switch --detach "$candidate"
npm ci --no-audit --no-fund
mkdir -p /tmp/layerling-2b1
sed -n '182,209p' docs/audits/phase-2b-1-memory-regression-investigation.md > tests/perf/reopenFixture.perf.ts
npm run perf -- tests/perf/reopenFixture.perf.ts
mv tests/perf/reopenFixture.perf.ts "$out/"
sha256sum /tmp/layerling-2b1/fixture.lyl
cp tests/perf/reopen{Browser.mjs,Page.ts} "$out/"
for arm in base candidate candidate base base candidate candidate base base candidate; do
  git switch -q --detach "${!arm}"
  if [[ $arm = base ]]; then cp "$out"/reopen{Browser.mjs,Page.ts} tests/perf/; fi
  MEM_CONTAINER=1 node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 >> "$out/$arm.jsonl"
  if [[ $arm = base ]]; then mv tests/perf/reopen{Browser.mjs,Page.ts} "$out/"; fi
done
```

Each JSON line gives the revision, fixture hash, browser agent, peak process-tree RSS in bytes, three opens with checkpoint maxima in bytes, live heap in bytes and four arrays of step durations in milliseconds. Divide bytes by 1,048,576 for MiB. The original runs shared a single installed dependency tree between the runner clone and the working copy.

For local regression checks use the candidate checkout with Node 22.24.0 (CI major) and PHP 8.4 on PATH for storage tests. The same lockfile and dependencies were used throughout.

```bash
export CI=true NEXT_TELEMETRY_DISABLED=1
npm run typecheck
npm test -- tests/unit/{reopenGeometry,projectAssets,historyMeshRelief,editorHistory,historyRestore,geometryWorker,audit-gp16-05-geometry-worker-faults,ag35EHistoryReliefSave}.test.ts tests/unit/*lyl*.test.ts tests/unit/*utosave*.test.ts tests/unit/*ecovery*.test.ts --maxWorkers=3
npm run test:e2e -- tests/e2e/{geometryWorkerTransfer,memoryKernel,historyViewGoTo,historyViewObjectSteps,historyViewPickSteps}.e2e.ts --maxWorkers=2
LAYERLING_BUILD_CPUS=3 LAYERLING_TYPES_CHECKED=1 npm run build
git diff --exit-code
LAYERLING_BUILD_CPUS=3 LAYERLING_TYPES_CHECKED=1 npm run export
npm test -- --maxWorkers=4
git diff --check d8eef70101fdf44aea6f84de5734edf7081eaf3a...HEAD
```
