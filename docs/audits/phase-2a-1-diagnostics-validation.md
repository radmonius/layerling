# Phase 2A.1 — upstream review and diagnostics validation

## Synchronization gate

The fork had already absorbed the upstream changes **before Phase 2A**. Fetching both branches, checking the GitHub PR head and comparing the remote tips showed the following history. The review used these immutable revisions rather than assuming that the original audit still described main.

| Reference | SHA |
|---|---|
| Phase 1 source (1.203.0) | `f9e29033fc7e59c4ef38ef5e656ad89f40885141` |
| henmedia/layerling main at review | `bb42e7f316fa4f321e16f5078b33df072ead078c` |
| radmonius/layerling main and Phase 2A base (1.208.0) | `2bac017a50bcc1c862660416ce3091613ea3b9d8` |
| Phase 2A benchmark implementation | `26c9a6a5cfee8988e22d06a3744d023628155ce1` |
| Incoming PR #2 candidate before refinement | `46b11f6fc1bb83d5ddc46ebea9ce9fca284637fd` |

The upstream tip is the fork base's parent. The only difference between those snapshots is the Phase 1 audit report. There are 1,083 upstream commits after the Phase 1 source, plus that audit commit. The fork delta from Phase 1 includes 1,555 changed files, 534 under tests. There are **zero** new main commits since Phase 2A. The base is the merge base, with three feature-only commits. No synchronization merge, conflict resolution, dependency bump or duplicate upstream fix was needed. PR #2 remains separate from main.

Checks from the fork checkout:

```sh
git fetch origin main feature/memory-diagnostics
git ls-remote origin refs/heads/main refs/heads/feature/memory-diagnostics
git ls-remote https://github.com/henmedia/layerling.git refs/heads/main
git merge-base 2bac017a5 46b11f6fc
git rev-list --left-right --count 2bac017a5...46b11f6fc
git diff --stat bb42e7f31 2bac017a5
git diff f9e29033f 2bac017a5 -- package.json package-lock.json
```

### Changes relevant to memory and correctness

- **Lifetime and geometry.** `037954f9d` breaks the editor's chain of retained render contexts. `6ca74618f` bounds color-split patch sets (64 per set). `9d31d1395` deduplicates text display vertices and caches solidity. These address specific workloads. Preserve those paths and the regression tests for them.
- **WASM and native ownership.** `603828616` releases intermediate modifier preparation handles. `6f44d1d0f`, `c2c9a0899`, `98cf5f809` and `deec4b6e6` improve cleanup for Gridfinity, loft/wire, brick and revolve/sweep builders. `29e4bb76b` releases solids from STEP speck checks and `415428474` propagates cleanup memory faults. Fewer live handles need not reduce linear memory capacity.
- **Workers.** `d9d5c622b` rejects stale geometry replies and avoids double export fallback. `e1f1fb50d`, `f4c32d8ec` and `39e20bbce` cover modifier, sketch, small-worker and vase recovery. Color splitting also has an off-thread path. A request disappearing from the page's pending map still does not prove its worker finished.
- **History and storage.** Plate layout undo/redo evolved (`11694907b`, `e9139d53b`). `c7179bffb` skips duplicate retry windows and can discard the redo tail during save recovery. `6dd2b7487` and `eb2412000` add revision-only reads with a guarded upgrade. Older tabs intentionally delay this change.
- **Serialization and import.** `a9e3d1f55` bounds inflation, `4127a3ea5` checks invalid nodes and mesh caches, and `ae523e5d7` preserves legacy recovery. Fresh ASCII STL validation differs from saved-design recovery. The release corpus in `81e1db797` protects older projects. Preserve exact STEP exports and the current file format.
- **Rendering.** `d1f30f03e` changes the edge lookup to a flat typed table. `00bbf53b8` cleans up detached OrbitControls listeners and `c36e57b33` handles interrupted drags. Neither proves GPU memory is reclaimed in every view.

### Dependency review

Resolved versions from the two lockfiles, Phase 1 to fork base: OCCT WASM 5.27.1 → 5.28.0, Three and its types 0.184.x → 0.187.0, fflate 0.8.3 → 0.8.4, Next 15.5.29 → 15.5.31, React and React DOM 19.2.6 → 19.3.1 with refreshed types, lucide-react 0.511.0 → 1.94.0, react-colorful 5.8.0 → 5.9.0 and opentype.js 1.3.4 → 2.0.2. Vitest moved to 5.1.2 and jsdom to 31.3.0. Default typecheck uses the TypeScript 7.1.2 alias, with 5.9.3 retained. brepjs 20.32.2, manifold-3d 3.5.5, meshoptimizer 1.3.0, three-mesh-bvh 0.10.1 and three-bvh-csg 0.0.19 are unchanged. Base and candidate manifests and lockfiles match. Historical measurements span different toolchains.

## Revalidation of [Phase 1](phase-1-memory-audit.md)

Locations are relative to `apps/web/src` on the fork base. Status addresses the original mechanism. A suspected leak requires lifetime evidence beyond a static reference or a high-water mark.

| Finding | Status | Evidence and boundary |
|---|---|---|
| F1 · Archive peaks | Partially resolved | Bounded inflation limits damage from incorrect sizes. `lib/lylProject.ts:1339–1423,1614` still pre-slices large compressed entries and joins full state JSON. `lib/boundedProjectZip.ts:137–146` copies collected chunks into a complete output. |
| F2 · Prior package read | Resolved upstream | Version 4 checks index keys via `lib/projectShapesDb.ts:173–188` and `app/page.tsx:939`. Version 3 deliberately keeps the full read until the upgrade is safe (line 158). Do not introduce another revision store. |
| F3 · Transfer duplication | Unresolved | `lib/geometryTransfer.ts:32,106,125` still converts lists to doubles and back. `lib/geometryWorker.ts:248` transfers packed lists, excluding raw file buffers. Reply guards solve a different issue. |
| F4 · Version and packing cost | Unresolved | `lib/editorHistory.ts:25,701` still caps by count and schedules relief. `lib/historyMeshRelief.ts:62–94` builds the table and slices vertices. Save retries do not change the cost of live versions. |
| F5 · Import/export temporaries | Partially resolved | STEP cleanup improved. `lib/stepImport.ts:44–75` still expands corners and stores exact text. `lib/stlImport.ts:83–84,224` still builds centered lists from raw floats. Contiguous STL output remains. |
| F6 · Display and rebuild cost | Partially resolved | Edge and text allocations improved. `lib/importedMeshDisplay.ts:68` still builds display attributes. `components/workplane/viewportShapeObjects.ts:2176–2198` rebuilds the official modifier layer. |
| S1 · Worker backlog | Requires further investigation | `workers/geometry.worker.ts:55` chains requests. `lib/geometryWorker.ts:155,238–248` handles stale replies and caller cancellation. Measure worker-side survivors behind slow jobs separately. |
| S2 · Native lifetime | Partially resolved | Targeted builders now release handles. `lib/stepImport.ts:11` and `lib/stepExport.ts:1358–1394` still avoid bulk checkpoint release on the page. Fallback live bytes remain unknown. |
| S3 · Deferred packing retention | Requires further investigation | `lib/historyMeshRelief.ts:159–182,217` holds queued states until drained. Test post-close survivors after idle callbacks. Forced drain timing cannot establish leakage. |
| S4 · GPU retention | Requires further investigation | Listener fixes are real. The watched-scene sweep in `lib/cachedGeometryRelease.ts:25–74` is unchanged. Test multiple contexts and post-disposal resource identities. |
| S5 · Concurrent ZIP inspection | Unresolved | `app/page.tsx:4447–4448` still uses Promise.all over full file reads. Per-entry inflation limits do not bound concurrent inputs. Peak size remains browser-dependent. |

## Fresh controls before Phase 2A.1

Same 200k fixture, 199,712 triangles, Node 24.22.3, Chromium 156.0.8078.79, Linux x64, four CPU quota, 32 GiB ceiling. Follow the [Phase 2A commands](phase-2a-memory-baseline.md) at the SHAs above. Ran three fresh processes per Node scenario on detached fork base, then three on the incoming candidate with collection off. Each of the 36 runs produced the selected measurements. Medians below. Process peak is lifetime maxRSS through the step. Retained values are heap plus ArrayBuffers after explicit GC, relative to the harness baseline.

| Node step | Base ms | Candidate ms | Base / candidate MiB |
|---|---:|---:|---|
| Import STL | 47.6 | 38.9 | 103.0 / 103.5 peak |
| Channel transfer | 37.2 | 30.7 | 27.5 / 27.5 retained |
| Ten moves | 15.7 | 10.1 | 0.1 / 0.1 retained |
| Ten replacements | 341.9 | 251.5 | 137.2 / 137.2 retained |
| Forced packing | 317.8 | 275.6 | 105.3 / 105.3 retained relative to moved state |
| Save preparation | — | — | 430.6 / 430.0 peak |
| First export | 2761.9 | 2365.6 | 659.1 / 653.1 peak |
| Second export | 15.2 | 78.9 | 0 / −32.3 retained |
| Third export | 22.3 | 61.2 | 0 / 0 retained |
| Display geometry | 78.8 | 77.0 | 16.9 / 16.9 retained |
| STL export | 59.9 | 51.5 | 9.6 / 9.6 retained |

The earlier 46.2 MiB increase in first-export median RSS did not recur. Warm saves were slower here. Candidate first-save retained delta was 63.7 MiB versus 31.3 on base, with a negative second-save delta consistent with prior buffers becoming collectible. The samples do not isolate an allocation cause.

### Browser controls

Run the incoming candidate's five pairs first. For the uninstrumented comparison use a temporary archive of fork base with the same three test files from the incoming candidate. Use the off arm only, omit diagnostics imports, calls, final report and feature-only worker counter assertions, and record the base SHA and test overlay. No production file in the archive is patched. The prepared geometry, triangle count, package size, coordinate checks, IndexedDB writes, reads and burst are exercised in each arm. The archive and branch measurements are sequential groups, not randomized pairs across commits.

Five sessions per arm, medians in ms. The total is the median sum of durations per session. Each completed with WebGL2 and the Phase 2A fixture checksum and produced a 34,314,157-byte package. The enabled trace held 68–69 samples.

| Step | Fork main | Incoming off | Incoming on |
|---|---:|---:|---:|
| Import | 858.7 | 887.7 | 681.7 |
| First frame submission | 105.5 | 87.2 | 111.9 |
| Moves | 1.4 | 1.3 | 1.2 |
| Replacements | 333.8 | 332.1 | 356.0 |
| Packing | 236.6 | 242.1 | 209.6 |
| Undo and redo | 1.2 | 1.0 | 1.1 |
| Cold export | 2832.1 | 2838.7 | 2784.6 |
| Warm exports | 17.1 / 19.7 | 17.2 / 17.6 | 15.8 / 16.6 |
| Autosaves | 152.7 / 250.2 | 171.6 / 196.9 | 183.9 / 316.4 |
| Reopens | 1773 / 1456.8 / 1444.3 | 1381.7 / 1583.4 / 1666.7 | 1508.3 / 1538.4 / 1513.2 |
| Burst | 100.6 | 100.2 | 110.8 |
| Total | 9508.4 | 9903.3 | 9342.5 |

Variation across arms exceeds several differences of interest. In particular, a lower enabled median does not prove diagnostics accelerate execution. These are module workloads on headless Chromium, with the isolated container flag documented in Phase 2A. Physical GPU usage and live native bytes remain unknown.

### Regression coverage

Reviewed the v3/v4 storage gate and failure tests, editor context and detached listener checks, legacy project and malformed input fixtures, ZIP bounds, redo-tail recovery, worker faults, color splitting, real OCCT handle assertions, STEP mesh export and released-design corpus. Targeted commands from repository root:

```bash
npm test -- --maxWorkers=3 tests/unit/{memoryDiagnostics,memoryPanel,projectShapesDb,projectShapesRaisePolicy,geometryWorker,lylProject,ag-r20-viewportLeaks,ag24StepImportRelease,cachedGeometryRelease,geometryViewTransfer,editorHistory,historyMeshRelief,historyTrim,edgeModifierMemory,manifoldRuntimeFiles,colorSplitManyPatches,audit-gp5-39-lyl-project,audit-gp5-39-stl-import,audit-gp6-04-zip-bounds,audit-gp6-04-zip64,audit-gp6-05-orbit-controls-dispose,audit-gp10-05-step-release-oom,audit-gp11-02-editor-context-leak,audit-gp16-05-geometry-worker-faults,audit-gp16-05-cad-modifier-worker-faults,audit-gp17-07-history-trim-redo}.test.ts
npm run test:e2e -- --maxWorkers=2 tests/e2e/{releasedDesigns,audit-gp16-04-solidHandles,audit-gp17-06-solidHandles,audit-gp18-01-brickSolidHandles,audit-gp18-07-sketch-handles,stepExportMesh}.e2e.ts
```

Before refinement, 245 unit tests in 26 files and 40 E2E tests in six files passed. This cleared the synchronization prerequisite. No application optimization is part of this review.

## Phase 2A.1 — validation and refinement

**Measured candidate** `7fc916e986e8cad4393dc2c7614c5f869fc26629` on the same fork base above. The synchronization review was committed first as `22e23bc97bdf4810bca78a386bc5aeab9a5ec3e0`. The changes are confined to instrumentation and tests. The application algorithms, kernels, persistence and project encoding are unchanged.

### Why sampling changed

On the incoming branch, each worker request could trigger a full history and scene read on dispatch, queueing and settlement. The panel requested a React update from that same reader. Very short operations could spend more time scanning for measurements than doing work. A worker crash or project change could also invalidate the meaning of a later sample.

The collector now distinguishes two sample kinds:

- **Snapshot** — startup, reset, timer or an explicit benchmark checkpoint. Includes scene and history measurements and exposed page kernel values. The default timer is one second. User-selected intervals are clamped to 250–60,000 ms. The fixed cadence makes traces comparable. No automatic frequency change was justified by this fixture.
- **Event** — operation start/completion or worker dispatch. Includes JS heap where readable, inexpensive counters, last measured package size and applicable worker telemetry. It omits the scene and history estimates. The report's `current` object combines latest observations from different instants. Use sample timestamps for provenance. Maxima of snapshot-only fields can miss peaks between snapshots.

Both kinds share the last 240 records. `costMs` measures the synchronous collector work through record construction, excluding deferred React work, the surrounding application operation and message transport. Browser clock resolution may round it to zero. `durationMs` measures the operation. The two measures have different scopes. The error counter tracks failed captures. A failed read leaves previous samples intact, and subsequent ticks retry. Unavailable heap or kernel fields are null. No memory categories should be added together.

### Path-by-path review

| Path | Validation or decision |
|---|---|
| Disabled editor | One client-side URL check gates the panel. No panel mounts on an ordinary visit and no diagnostic viewport WeakRef is created. No polling, document scan or WASM query is initiated by the collector. The singleton and conditional branches still exist. |
| Local save and LYL | Off branches return the existing implementation's promise directly. The callback, timing and extra await exist only for active recording. No new serialization or revision reads. |
| Geometry worker | Off requests and replies omit diagnostic properties. There is no transfer-size reduction or kernel probe in that path. Active requests count explicit transfer buffers before detachment. The worker reports numeric kernel readings on successful instrumented replies. The page accepts metrics only for matching pending requests in the same session. A cancelled reply can still consume resources, so received bytes exclude ignored late replies. |
| History, scene and buffers | Snapshot scratch sets deduplicate shapes, geometry, attributes and backing objects. They are scoped to a single scan. Each event avoids these sets, temporary attribute lists and packed-history traversal. The reader uses the existing editor refs and a weak viewport link. No persistent geometry cache was added. No allocation profiler was used to infer byte savings. |
| UI | The panel is memoized. Snapshot ticks refresh it only when expanded. A React Profiler regression test checks 100 operations, collapsed timer ticks, an expanded tick and a subsequent event. This tests commits, not physical display latency. |
| Session lifecycle | Stop clears the interval and both readers, preserving bounded numeric output for export. Reset invalidates older completions and clears the trace and counters, immediately sampling if still active. Restart replaces the timer. Leaving the editor or changing project key stops and clears the old session. A test reproduced old metrics on a new project's first render. A layout refresh after cleanup fixes that transition. |

### Collector cost experiment

Run from repository root:

```bash
MEM_SAMPLING=1 npm run perf -- tests/perf/memorySampling.perf.ts
```

The opt-in test uses 1,000 independent one-triangle geometries and 1,000 single-shape history entries, a synthetic renderer count, ten warm-ups and 100 timed calls per probe on Node. For the incoming control the same fixture was run before refinement without the new zero-scan assertion. Each row is a separate measurement. Scene-only includes the backing-store pass, and JIT warm-up and GC differ, so rows are not additive. Values are median / p95 microseconds rounded to whole microseconds.

| Operation | Incoming | Refined |
|---|---:|---:|
| History scan | 444 / 777 | 374 / 476 |
| Scene with empty history | 307 / 1680 | 230 / 463 |
| Backing deduplication | 35 / 49 | 32 / 56 |
| Unloaded kernel lookup | 0 / 0 | 0 / 0 |
| Full sample | 363 / 615 | 341 / 568 |
| Start and completion pair | 719 / 1436 | 3 / 4 |

The strongest result is structural. The 110 start/end pairs triggered **220 full scans before and zero after**. The test asserts this invariant instead of a machine-dependent time limit. An unloaded lookup below measurement resolution cannot predict loaded WASM costs.

### Refined candidate versus synchronized main

Reused the same commands, lockfile and 200k fixture. All ten refined browser sessions used the same checksum and produced the same 34,314,157-byte package as main. Five sessions per arm, medians in milliseconds:

| Step | Main | Refined off | Refined on |
|---|---:|---:|---:|
| Import | 858.7 | 952.5 | 785.1 |
| First frame submission | 105.5 | 85.4 | 107.5 |
| Moves | 1.4 | 1.4 | 1.1 |
| Replacements | 333.8 | 360.3 | 370.6 |
| Packing | 236.6 | 203.5 | 229.9 |
| Undo and redo | 1.2 | 1.0 | 1.1 |
| Cold export | 2832.1 | 2804.6 | 2951.3 |
| Warm exports | 17.1 / 19.7 | 17.2 / 16.7 | 20.2 / 20.5 |
| Autosaves | 152.7 / 250.2 | 148.7 / 199.9 | 154.6 / 277.0 |
| Reopens | 1773 / 1456.8 / 1444.3 | 1504.3 / 1660.1 / 1756.1 | 1546.9 / 1461.1 / 1563.8 |
| Burst | 100.6 | 98.4 | 107.3 |
| Total | 9508.4 | 9706.3 | 9927.5 |

Off was 197.9 ms above main by group medians. Within the refined branch, paired on-minus-off totals were −2037.2, −1170.0, +488.3, +221.2 and +180.1 ms (median +180.1). This spread cannot establish an end-to-end improvement or zero overhead. Recheck import, cold export and autosave during longer production sessions before attributing their variance to instrumentation.

The five enabled sessions had **zero failed captures**. Pooled individual costs in ms (nearest-rank p95):

| Kind | Count | Median | p95 | Maximum |
|---|---:|---:|---:|---:|
| Event | 215 | 0.0 | 0.2 | 2.7 |
| Snapshot | 126 | 0.2 | 0.6 | 8.0 |

The zero median reflects timer resolution. Explicit full samples at benchmark checkpoints remain intentional, including after undo, packing and render. Continuous application sampling has no such harness checkpoints. The 8 ms maximum is a reason to retain configurable intervals and revisit larger projects. No adaptive policy or representation change was introduced.

The refined Node arm completed the same 18 runs with collection disabled. Retained transfer, movement, replacement and forced-packing deltas stayed at 27.5, 0.1, 137.2 and 105.3 MiB respectively. Preparation and first-save median peak RSS were 428.9 and 639.4 MiB versus 430.6 and 659.1 on main. First and warm save times were 2843.0, 17.9 and 19.1 ms versus 2761.9, 15.2 and 22.3 on main. These medians are observations, not limits.

### Reliability checks and remaining limits

Repeat the unit and E2E selections above on the candidate and run `npm run typecheck` and `npm run test:e2e -- tests/e2e/memoryKernel.e2e.ts`. The extra real-kernel check verifies the reported OCCT capacity against the module buffer, the live shape count before and after release, and unchanged box volume. It checks that disabled and event-only paths skip the kernel probe. This does not measure allocator usage. Manifold capacity remains unavailable in the browser fixture.

Tests cover inactive startup, session restart, timer replacement, reset with late completions, the bounded trace, throwing probes, unavailable heap APIs, continued application error propagation, JSON Blob contents and URL revocation, project switching, unmount, worker cancellation, failure and restart. No production build, full-suite run, physical GPU measurement or cross-browser stability study was performed. The measurements validate the probe paths covered here. They do not establish a safe maximum project size.

Final validation passed the application typecheck, **251 unit tests in 26 files** and **41 E2E tests in seven files** including the separate OCCT check. The browser and Node measurements above precede the documentation and standalone OCCT test commit. That commit does not change the measured application or benchmark code.
