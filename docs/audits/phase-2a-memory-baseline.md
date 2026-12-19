# Phase 2A — memory diagnostics and browser baseline

See the [Phase 2A.1 validation and upstream review](phase-2a-1-diagnostics-validation.md) for the refreshed baseline, recording lifecycle, and distinction between lightweight operation events and full snapshots. The measurements below describe the original Phase 2A implementation.

The [Phase 1 audit](phase-1-memory-audit.md) motivates these probes. This change measures existing behavior. It leaves CAD operations, storage schema, history representation, archive format and runtime dependencies unchanged.

**Baseline summary.** In five pairs of fresh Chromium sessions, the median within-pair increase was 78.2 ms across roughly 9.7 seconds of timed work. Autosave and cold import warrant a closer look. Node retained mesh deltas matched Phase 1. First-export peak RSS varied substantially even with diagnostics off. Use the tables below for comparisons on the same machine.

## Collecting a trace

Run `npm run dev` and open `/?editor=1&memoryDiagnostics=1` or append `&memoryDiagnostics=1` to an existing editor URL and reload. The developer panel is collapsed at the lower right. Choose a sampling interval (default 1,000 ms, minimum 250 ms) and press **Start**. Inspect current values, maxima and the last eight completed timings. **Stop** releases the timer and sampler and keeps the numeric results. **Reset** clears maxima, samples and counters, beginning a fresh sample if running. **Export JSON** downloads the latest 240 samples and high-water marks since reset. Export before leaving the editor. Unmounting stops and clears the collector.

Without the URL switch the panel stays hidden. Sampling requires a separate explicit start. No telemetry endpoint, persisted settings or user content is involved. Timings use the page's monotonic clock. The collector also samples at operation boundaries. Expensive synchronous work can block interval sampling. Maxima are observed lower bounds and can outlive evicted samples. Sampling traverses references and scene objects, so use a longer interval on deep histories. No coordinate scans or lazy history unpacking are needed.

| JSON fields | Meaning and limits |
|---|---|
| `jsHeapBytes` | Browser-reported `performance.memory.usedJSHeapSize` where supported. Nonstandard and potentially shared across realms. Neither process RSS nor live native memory. |
| `uniqueBufferBytes` | Measured byteLength of distinct backings for observed display attributes, indices and packed history views. A subview counts its full backing once. Excludes unseen resources and ordinary JS arrays. |
| `historyMeshBytesEstimate`, `pendingPackingBytesEstimate` | History mesh positions and normals by list identity, eight bytes per JS number or actual packed view length. Includes nested grouped shapes. Excludes weakly reachable expansions, strings, metadata and object overhead. Waiting inputs can overlap history and outlive a project until idle work drains. |
| `undoEntries`, `redoEntries` | Steps before and after the cursor. The current entry is excluded. |
| `geometryObjects`, `triangles`, `geometryCacheEntries` | Distinct geometries in the main scene, mesh triangles from complete index or position counts, and shared shape cache size. Includes scene helpers where applicable. Counts shared geometry once regardless of instance count or draw range. |
| `geometryAttributeBytesEstimate`, `gpuBufferBytesEstimate` | One copy of each observed attribute or index, counting a shared interleaved data object once. CPU payload and hypothetical upload describe the same data. Excludes textures, BVHs, driver overhead, multisampling, additional contexts and render targets. |
| `rendererGeometries`, `rendererTextures` | Three.js renderer.info.memory counters, in objects. |
| `workerCreated`, `workerTerminated`, `workerCancelled`, `workerReady`, `workerPending` | Geometry worker events during recording, readiness (0/1) and outstanding page requests, including in-flight work. Cancellation can drop page interest while worker work continues. A pre-existing worker can terminate without a creation event in the trace. |
| `transferredOutBytes`, `transferredInBytes` | Explicit ArrayBuffer transfer lists for geometry requests and successful replies. Ordinary structured clones such as raw file inputs are excluded. Independent CAD modifier, texture and other workers are outside this probe. |
| `occtCapacityBytes`, `manifoldCapacityBytes`, `occtShapeHandles` | Exposed WASM heap buffer capacities and OCCT shapeCount. Page readings are separate from the last successful geometry-worker reply (worker-prefixed fields). Capacity includes free space. Shape counts are ownership indicators only. `nativeLiveBytes` is unavailable. |
| `packageBytes`, `durationMs` | Last completed LYL export size. Operation spans cover LYL import/export, local save including retries, and geometry worker dispatch through settlement. Nested operations overlap. A settled timer can include failure or cancellation and does not establish success. |

**Do not sum these columns.** Null indicates unavailable or not yet observed. Only observed numeric values have high-water marks. Zero is a measured count or estimate within the indicated scope. Use browser allocation profiles and repeated teardown tests to investigate leaks.

## Reproduction

From the repository root in Bash, use Node 24 and the locked dependencies. Chromium is needed only on the benchmark machine. Vite is already included via Vitest. No Playwright install, remote service or browser extension is required.

```bash
set -e
npm ci --cache /workspace/.layerling-npm --no-audit --no-fund
npm run copy:occt
npm run copy:manifold
npm run typecheck
npm test -- --maxWorkers=3 tests/unit/{memoryDiagnostics,memoryPanel,geometryWorker,lylProject,projectShapesDb,ag-r20-viewportLeaks,ag24StepImportRelease,cachedGeometryRelease,geometryViewTransfer,editorHistory,historyMeshRelief,historyTrim,edgeModifierMemory,manifoldRuntimeFiles}.test.ts
out=$(mktemp -d)
echo "$out"
MEM_BROWSER=1 MEM_RUNS=5 MESH_TRIS=200000 CHROME_BIN=chromium \
  MEM_OUT="$out/browser.jsonl" npm run perf -- tests/perf/memoryBrowser.perf.ts
```

The browser runner uses only generated geometry. Its recorded project ID and profile are local to the disposable session. Use a writable npm cache on other machines. In this isolated cloud container the Chromium SUID sandbox helper was misconfigured. We prefixed the browser command with `MEM_CONTAINER=1` to run a disposable browser with `--no-sandbox` against the loopback test only. Keep Chromium sandboxing enabled on ordinary hosts. The runner serves test modules through a temporary Vite server, collects results on loopback and removes its temporary profiles. It appends one JSON line per successful session. Use a new file per experiment. To stress larger meshes change `MESH_TRIS` to `500000` or `1000000`, one size at a time. Start with one pair and check memory headroom. Timeout is 180 seconds per session.

For the six Phase 1 Node scenarios run this block separately at each revision after installing that revision's lockfile. Use distinct output directories.

```bash
set -e
out=$(mktemp -d)
echo "$out"
for run in 1 2 3
do
  for sc in import transfer history save display export
  do
    MESH_SCN=$sc MESH_TRIS=200000 MESH_OUT="$out/$run.jsonl" NODE_OPTIONS=--expose-gc \
      npm run perf -- tests/perf/mesh-memory.perf.ts --pool forks
  done
done
```

## Measurement design

- Before instrumentation: `2bac017a50bcc1c862660416ce3091613ea3b9d8`, Layerling 1.208.0 with Phase 1 merged. Instrumented source: `26c9a6a5cfee8988e22d06a3744d023628155ce1`. Phase 1 ran on 1.203.0. The newer base already contains a revision index for local saves.
- Linux x64, four CPU quota, 32 GiB cgroup ceiling, Node 24.22.3, Vitest 5.1.2 and Chromium 156.0.8078.79 (Debian, headless). Canvas 1440 × 900, reported viewport 1440 × 757, DPR 1. WebGL2, no cross-origin isolation. Chromium precise memory reporting requested. No forced browser GC.
- Shared deterministic bumpy sphere generator, 200,000 requested triangles, 199,712 generated. Browser input binary STL SHA-256 `6d10804b14f0f74e53ea446a82812ac75e5732d6cc399396d70e64e1a2458bb3`. The Node suite retains the original position generator and measurement boundaries.
- Browser measurements use the application's TypeScript modules and a real dedicated worker. A prepared mesh is drawn once in a minimal Three.js scene. First-frame time ends at render submission. Ten translations share the mesh. Ten replacements copy positions and offset one coordinate by 0.001 × step. The test forces queued packing, undoes ten steps and redoes them with coordinate checks. First and two unchanged level-1 LYL exports exercise cold and warm packing caches.
- Autosave timings cover package creation, real IndexedDB open, revision check, write, transaction completion and close. The harness uses the project database helpers and reproduces the record write, without the UI scheduler or retry loop. Three reads each open a fresh connection, verify the revision, restore the package, check a coordinate, close and drop the restored document. The original input and fixture remain in scope. The final burst queues eight small clearance jobs, cancels four, checks outstanding counts and waits for the remaining four. Cancellation measures caller-visible behavior.
- Fresh profiles alternate off/on then on/off within each pair. The enabled arm collects at one second and operation boundaries. Both arms run identical external timers. Per-step durations exclude the explicit trailing harness sample. Internal probes inside the timed functions are included. This measures collector overhead without React panel painting. Cold import includes worker startup. Initial module loading and fixture construction precede timing.

## Chromium results

Five pairs completed on the clean implementation commit. Each pair used the same input checksum. Values in milliseconds. The last column is the median of the five within-pair differences (on minus off). Its sign can differ from the difference between independent medians.

| Timed operation | Off median | On median | Paired delta |
|---|---:|---:|---:|
| import | 672.2 | 761.6 | 94.3 |
| firstFrame | 101 | 99.9 | 0.4 |
| moves | 1.3 | 1 | -0.1 |
| replacements | 362.9 | 333.5 | -36.8 |
| packing | 290.5 | 240.8 | -41.5 |
| undoRedo | 1.1 | 1.3 | 0.4 |
| coldExport | 2765.1 | 2851 | 41.3 |
| warmExport1 | 22.4 | 24.6 | -1.9 |
| warmExport2 | 17 | 17.3 | -0.2 |
| autosave1 | 165.8 | 225.5 | 62.0 |
| autosave2 | 149.4 | 257.5 | 34.3 |
| reopen1 | 1745 | 1611.1 | -118.8 |
| reopen2 | 1577.4 | 1434.8 | -59.8 |
| reopen3 | 1576.7 | 1426.1 | -159.7 |
| burst | 98.5 | 115.9 | 13.7 |
| total | 9702.2 | 9572.7 | 78.2 |

The total is the sum of instrumented workload durations per session. Individual totals in run order (off / on, ms) were 11282.6 / 9137.5, 9685.7 / 9763.9, 9775.7 / 10230.7, 9425.8 / 9572.7 and 9702.2 / 9131.1. The median paired increase was 78.2 ms (about 0.8% of the off median), with a range of −2145.1 to +455.0 ms. In particular, both autosave steps and import were slower by paired median. Profile those steps with more repetitions before drawing conclusions. Negative deltas do not establish a speedup.

Enabled sessions recorded 68–70 samples. Reported JS heap maxima ranged from 669.8 to 1677.9 MiB (median 1021.8 MiB). The off arm did not collect heap samples. There is no browser heap overhead comparison from those data. The variability and limited sample rate preclude a browser memory ceiling or a leak conclusion.

All enabled sessions observed the following maxima or totals:

| Observation | Value |
|---|---:|
| Unique tracked backing bytes | 62,423,400 |
| Distinct history mesh payload estimate, bytes | 158,171,904 |
| Queued packing estimate, bytes | 71,896,320 |
| Geometry attribute payload and corresponding GPU estimate, bytes each | 14,379,264 |
| Renderer geometries / mesh triangles | 1 / 199,712 |
| LYL package, bytes | 34,314,157 |
| Worker bytes sent / received via transfer lists | 225,792 / 32,643,936 |
| Outstanding peak / cancelled / outstanding at end | 8 / 4 / 0 |

The harness has no editor geometry cache. It did not exercise OCCT, and the Manifold runtime did not expose a readable memory capacity in this run. Native live bytes, physical GPU usage, worker heap and full browser process RSS are unknown.

## Node comparison

Each cell reports a median over three runs on this machine except the historical reference. Each run launches six independent Vitest processes. Peak RSS is process lifetime high water through a checkpoint. Retained deltas are post-GC heapUsed plus arrayBuffers relative to the harness's step baseline. These are different quantities. The post-change Node arm runs with collection off.

| MiB | Phase 1 reference | Current base | Instrumented code, off |
|---|---:|---:|---:|
| First package export peak RSS | 637.5 | 646.4 | 692.6 |
| Save fixture preparation peak RSS | 457.1 | 429.8 | 429.8 |
| Ten replacements retained | 137.2 | 137.2 | 137.2 |
| Ten moves retained | 0.1 | 0.1 | 0.1 |
| Channel transfer retained | 27.5 | 27.5 | 27.5 |

First export peak increased by 46.2 MiB (7.1%) between the two local medians. Before values were 646.4, 624.8 and 727.0 MiB. After values were 698.5, 624.6 and 692.6 MiB. Median first export retained delta was 63.7 MiB in both arms. The overlapping ranges and small sequential samples leave the cause unresolved. Recheck with interleaved runs and allocator traces before attributing a regression. The original numbers are reference observations, not thresholds.

| Node operation | Median ms before | Median ms after |
|---|---:|---:|
| STL import | 45.4 | 54.3 |
| Channel transfer | 40.3 | 43.0 |
| Ten moves | 11.3 | 14.5 |
| Ten replacements | 283.7 | 266.7 |
| Forced packing | 424.9 | 512.2 |
| First export | 2474.2 | 2559.5 |
| Second export | 14.2 | 27.6 |
| Third export | 14.4 | 34.4 |
| Display geometry | 86.4 | 91.3 |
| STL export | 78.4 | 56.1 |

## Validation scope

The targeted unit suite covers opt-in and teardown, timer and sample bounds, stale callbacks, absent heap APIs, unique backing and shared geometry accounting, worker cancellation, no diagnostic network requests, exact positions, decompressed archive member equality, IndexedDB and existing CAD regressions. The application typecheck excludes the tests. The browser fixture and unit fixture now explicitly use the typed default grid (1.0 mm) instead of the numeric input that the serializer normalized to the same default in the measured revision.

## Limits and follow-up

This baseline covers a single synthetic input on one machine. It does not establish real-device stability, sustained leak behavior, driver allocations, native allocator usage or production Next.js UI latency. The 500k and 1M stress settings, real STEP projects, Firefox, WebKit, quota failures and physical mobile hardware remain untested. Recheck the slow and variable steps on a production build with browser profiles, end-to-end editor actions, cold and warm kernels and long idle teardown before proposing an optimization.
