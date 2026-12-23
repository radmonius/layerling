# Phase 2D.1 — CAD kernel and runtime memory profiling

## Decision

Prioritize explicit ownership of page-side STEP temporaries in Phase 2D.2. Twenty round trips through the page exporter and plain importer left **120 live OCCT shape handles** after cleanup, including after two later project closures. The geometry worker reported zero after every round trip. The page's XCAF path also avoided growth for this file. Compare these routes separately. A 128 MiB OCCT memory buffer alone cannot tell them apart.

This phase adds a local opt-in profiling mode and corrects stale idle-worker diagnostics. It makes no kernel, geometry, storage, format or scheduling optimization. No new dependencies.

## Baseline and focused upstream review

[PR #7](https://github.com/radmonius/layerling/pull/7) merged at `f7b47c8dfffe3370c6ed61fcf33d62d7198c4d83`. [Post-merge CI](https://github.com/radmonius/layerling/actions/runs/51213433294) passed all 17 jobs for that exact main revision. Profiling commit `07cb6edef571e30f95967e2acda1bf3820ee4b99` descends from it. This follows the worker and fallback questions S1/S2 from [Phase 1](phase-1-memory-audit.md) and uses the [existing fixture](phase-2c-8-bounded-decompression-optimization.md). No repeat of the ZIP comparison.

Reviewed the relevant paths in the [108-commit upstream range](https://github.com/henmedia/layerling/compare/f2755c046398d9d5ed1a570a6c4332fd2d24df96...8244033e2dfdfd998f875723724e3e67992f495d). The pin incorporated in PR #7 is `f2755c046398d9d5ed1a570a6c4332fd2d24df96`. Latest reviewed upstream was `8244033e2dfdfd998f875723724e3e67992f495d`. No upstream changes integrated.

- [44686ce25](https://github.com/henmedia/layerling/commit/44686ce25) already scopes adapter CrossSections through exceptions during area and offset operations. Reuse that fix and its regression test in a future sync. No duplicate patch or inference that the same problem affects all Manifold operations.
- [ded606a2e](https://github.com/henmedia/layerling/commit/ded606a2e) preserves assembly tessellation and joined counts for collapsed large assemblies. [6746e136c](https://github.com/henmedia/layerling/commit/6746e136c) changes multi-shell handling for colored export. Resized cut groups, name tags and letter edges gained more exact construction and fallback paths. Recheck their transient solids when adopting them. No change to the plain importer, kernel loader or worker transport in this range.
- [8244033e2](https://github.com/henmedia/layerling/commit/8244033e2) adds checked joins and retry logic for missed bodies and holes in the edge tool. Expect different temporary work on retry. Avoid designing a second fallback. These changes do not establish page-side STEP disposal.

## Instrumentation and workload

[Kernel profile](../../tests/perf/kernelPage.ts) uses the existing diagnostics recorder, kernelMetrics, worker replies and history accounting. The [local Vite probe](../../tests/perf/kernelProbe.mjs) reads cache counts without retaining meshes and samples the separate edge worker after synchronous cleanup. The [runner](../../tests/perf/reopenBrowser.mjs) exposes the staged Manifold module's current heap view to the existing capacity reader only in this test mode. The distributed glue keeps that view private, so ordinary diagnostics may show null. No shipped WASM or generated asset was edited.

Idle worker teardown previously left the last capacity and handle counts visible with workerReady zero. The [regression test](../../tests/unit/geometryWorker.test.ts) observed five stale handles and zero terminations using a simulated worker. Idle release now shares the termination accounting used on abort and crash. It still refuses busy workers, clears current readings and keeps session peaks. This corrects measurements only.

Three sequential fresh Chromium 156.0.8078.79 profiles, Linux with four CPU equivalents and 32 GiB limit, Node 24.22.3. Dependencies were occt-wasm 5.28.0, brepjs 20.32.2 and manifold-3d 3.5.5. Each run combined all workloads below in one page. Only numeric samples leave the workload, over loopback. Test-only GC requests are separated by event-loop waits. JS is the page's performance.memory reading at checkpoints, which can include backing stores. RSS is the last 50 ms sample summed across Chromium and descendants, including workers and potentially double-counted shared pages. RSS can lag short stages. Never add these measures or equate either to WASM consumption.

OCCT shapeCount measures arena slots. brepjs disposal stats count wrappers. Neither binding exposed reliable live allocator bytes through its supported API, so nativeLiveBytes remains null. Manifold creation and deletion totals cover explicitly owned solids in the controlled loop only. A capacity value is the current linear memory buffer length, neither an allocation census nor necessarily resident RAM.

## Ownership and measured findings

### STEP and OCCT

[brepKernel.ts](../../apps/web/src/lib/brepKernel.ts) caches initialization and the raw kernel per JS realm. A page, geometry worker and edge worker can each own a separate arena. A rejected loader can retry. A faulted kernel is dropped. Never release an earlier kernel's handles into its replacement. In [cadSolidHandles.ts](../../apps/web/src/lib/cadSolidHandles.ts), synchronous builders deduplicate handles, exclude the returned solid and avoid cleanup calls after a memory trap.

Each session exercised 100 box pairs, each with union, intersection and subtraction and three tessellations. The two inputs plus three results occupied five temporary slots. All 100 checkpoint restores returned to the prior count. The typed mesh output can outlive a shape. This controlled loop measures successful operation scopes, not arbitrary application fault handling.

[STEP export](../../apps/web/src/lib/stepExport.ts) uses per-export solid and energy-chain maps, BREP round trips, local checkpoints and a worker-only outer checkpoint. [Plain import](../../apps/web/src/lib/stepImport.ts) can overlap the read, rotated and normalized bodies, tessellation arrays, expanded triangle lists, normalized STEP text and source bytes. [Assembly import](../../apps/web/src/lib/stepAssemblyImport.ts) explicitly releases face and document handles. A serialized worker can restore its own mark. Page code deliberately avoids a blanket asynchronous restore because another operation may have created handles during an await.

In every profile, page export of one 20-unit box went from 0 to 3 slots and plain import to 6. Each subsequent pair added six, ending at 120. The brepjs live wrapper count also ended at 120 with zero reported GC disposals. The arena stayed at 128 MiB. All 120 remained through intervening work, requested collections, closures and the final idle interval. The plain path was invoked directly to represent fallback. Passing the same type of file ten times through the normal page entry with XCAF available added zero. Do not apply the six-slot figure to every user import.

**Confirmed wrapper retention in the tested build.** At the very end of each profile we constructed twelve additional brepjs boxes with explicit deletion and twelve without. Weak references found zero of twelve explicitly released wrappers alive versus twelve of twelve implicit, with 132 arena slots total. This control is deliberately last. An independent Node 24 control with one of each and five GC requests reproduced 0 versus 1 and one occupied arena slot. The V8 snapshot showed the registry's held cleanup object reaching the implicit target through its delete callback's shared context and the handle binding. The weak target edge was excluded. This is a strong retaining path in the isolated brepjs 20.32.2 control. It supports the observed STEP growth without assigning every STEP object to that root or claiming a measured number of leaked native bytes.

### Worker isolation and errors

The 20 geometry-worker round trips all reported zero OCCT slots after import. A second [worker-only control](../../tests/perf/stepWorkerPage.ts) reads getDisposalStats from the worker alongside the existing slot and capacity readings. It ran 100 successive exports and default imports and a single pair after idle termination and restart, in each of three fresh profiles. All three observed the following sequence.

| After pair | Live wrapper counter | Live OCCT slots | OCCT capacity MiB |
|---|---:|---:|---:|
| 1 | 3 | 0 | 128 |
| 20 | 60 | 0 | 128 |
| 50 | 150 | 0 | 128 |
| 100 | 300 | 0 | 128 |
| New worker, first pair | 3 | 0 | 128 |

Exports added three wrappers each. Default imports did not increase that count. The serialized checkpoint effectively retires native slots even when wrapper disposal accounting grows. The worker counter measures lifecycle events, not a worker heap census. A new realm starts with fresh counters. No claim that the 300 wrappers hold 300 solids or that all old process pages were freed immediately.

In each mixed session five malformed STEP requests rejected. The next export succeeded and reported zero worker slots. Error replies carry no new kernel readings, so the exact count between rejection and recovery is unknown. Forty box cuts using a cylindrical cutter exercised [editorBooleans.ts](../../apps/web/src/lib/editorBooleans.ts), which deduplicates created objects for cleanup in finally. In three cancellation cycles the signal fired with a request pending, the last waiter left and the worker terminated. Each restart completed another cut. Four worker creations balanced four terminations after idle release, with no pending jobs. This probes queue cancellation and restart, not preemption inside a synchronous kernel call. Shared queues, retained-source jobs and forced OOM were not exercised in Chromium.

### Other kernel and cache costs

- **Manifold.** Five sphere pairs at each of 32, 128, 256 and again 32 segments. Union, intersection and difference were materialized with getMesh. All 100 directly owned solids received delete calls per session. At 256 segments the five pairs produced 9,083,160 cumulative vertex property and index bytes. Capacity moved from 16 to 40 MiB and remained 40 on the final small batch. The repeated small batch emitted the same 166,680 bytes as the first. High-water capacity is expected. No allocator leak demonstrated.
- **Fillets and chamfers.** The actual [edge worker](../../apps/web/src/workers/cadModifier.worker.ts) prepared three successive boxes, width 20–22, with 10 fillets and 10 chamfers per box across all selectable edges. The base body and edge set held 13 slots after each preparation and every preview. Outputs ranged from 1,332 to 4,212 triangles for fillets and 44 for chamfers. Preview cleanup restores the mark. Session dispose reported zero slots with capacity still 128 MiB. Termination then removes the realm. The separate mesh-to-BREP cache is capped at four entries and 32 million characters. These primitive cases did not populate it with large sewn bodies.
- **Geometry replacement.** [editorMeshCore.ts](../../apps/web/src/lib/editorMeshCore.ts) caches unplaced meshes and copies face tuples for mutable consumers. Its limits are 24 entries and 1.5 million vertices. Replacing width on 72 spheres at 96 steps reached 13 entries, 1,422,720 vertices and 474,240 faces by replacement 24 and stayed there at each 12-step sample. Clearing the cache and collecting dropped JS by 88.9 MiB in all three profiles. RSS fell much less immediately. This is real bounded retention with a reuse benefit, not evidence of indefinite growth.
- **Project lifetime.** Each session fetched the original 500k-triangle archive twice, validating the archive digest, history length and active index. Each open visited all 21 states with 20 undo and 20 redo steps, checking X placement and triangle count. Rapid navigation overlapped pending packing with expanded geometry. After the second undo the pending estimate was 274.7 MiB, zero after explicit test drain. At the second redo JS reached about 900 MiB, falling to 505.6 MiB after drain and collection. The close simulation drops project references and clears pending relief and the unplaced cache. JS returned to 93.3 MiB while the page kernel retained its slots. This is a data-layer simulation, excluding React unmount, GPU teardown and painted frames. It does not repeat the earlier coordinate digest audit.

## Session measurements

The rows below are successive checkpoints, not isolated process deltas. Each navigation time is the mean of the two 20-step sweeps in that direction per profile. The largest RSS samples occurred during fixture work. The small-repeat row follows the final 32-segment batch.
| Metric (MiB unless stated) | A | B | C | Median |
|---|---:|---:|---:|---:|
| Before kernels JS | 74.1 | 74.1 | 74.1 | 74.1 |
| Before kernels RSS | 660.9 | 664.8 | 662.2 | 662.2 |
| Kernels ready JS | 89.5 | 89.5 | 89.5 | 89.5 |
| Kernels ready RSS | 714.6 | 716.2 | 715.6 | 715.6 |
| After small repeat JS | 90.0 | 90.0 | 90.0 | 90.0 |
| After small repeat RSS | 763.2 | 764.0 | 764.6 | 764.0 |
| Edge dispose JS | 95.7 | 95.8 | 95.8 | 95.8 |
| Edge dispose RSS | 842.6 | 843.9 | 844.5 | 843.9 |
| Edge worker exited JS | 90.0 | 90.0 | 90.0 | 90.0 |
| Edge worker exited RSS | 790.9 | 791.9 | 792.5 | 791.9 |
| After worker STEP JS | 91.5 | 91.5 | 91.5 | 91.5 |
| After worker STEP RSS | 921.3 | 923.4 | 921.9 | 921.9 |
| After 40 groups JS | 95.6 | 94.8 | 94.8 | 94.8 |
| After 40 groups RSS | 931.6 | 934.2 | 933.6 | 933.6 |
| Third cancellation JS | 92.0 | 92.0 | 92.0 | 92.0 |
| Third cancellation RSS | 822.9 | 824.5 | 824.9 | 824.5 |
| Idle worker released JS | 92.0 | 92.0 | 92.0 | 92.0 |
| Idle worker released RSS | 812.4 | 825.0 | 825.1 | 825.0 |
| Replacement 72 JS | 181.1 | 181.1 | 181.1 | 181.1 |
| Replacement 72 RSS | 1177.3 | 1169.3 | 1175.5 | 1175.5 |
| Cache cleared JS | 92.2 | 92.2 | 92.2 | 92.2 |
| Cache cleared RSS | 1169.7 | 1161.6 | 1167.9 | 1167.9 |
| Second open JS | 598.4 | 598.4 | 598.4 | 598.4 |
| Second open RSS | 1367.6 | 1323.8 | 1366.4 | 1366.4 |
| Second history packed JS | 505.6 | 505.6 | 505.6 | 505.6 |
| Second history packed RSS | 1291.1 | 1290.6 | 1291.2 | 1291.1 |
| Second close JS | 93.3 | 93.3 | 93.3 | 93.3 |
| Second close RSS | 878.5 | 878.0 | 878.7 | 878.5 |
| Settled JS | 93.3 | 93.3 | 93.3 | 93.3 |
| Settled RSS | 878.5 | 878.0 | 878.6 | 878.5 |
| Max browser tree RSS | 1926.7 | 1926.2 | 1954.2 | 1926.7 |
| Cache clear JS drop | 88.9 | 88.9 | 88.9 | 88.9 |
| Mean undo sweep (ms) | 111.5 | 110.1 | 127.3 | 111.5 |
| Mean redo sweep (ms) | 66.6 | 97.2 | 44.1 | 66.6 |

## Recommended Phase 2D.2 scope

1. **Page STEP ownership first.** Reproduce the weak-reference control in a production bundle and with representative assemblies. Scope explicit disposal to individually owned brepjs results and derived shapes, including failure paths. Keep borrowed shapes and cached solids valid through serialization. Test concurrent page operations, exceptions and worker fallback. Do not apply worker-wide checkpoint restoration to overlapping page operations. Track both wrappers and slots through 100 exports and plain imports and compare exact payloads and tessellation.
2. **Worker wrappers second.** Check the upstream brepjs finalizer retention path and test its behavior with explicit disposal. Preserve bulk release for native intermediates. Establish whether the residual JS cost matters on larger assemblies before considering worker lifetime changes. Do not recycle an active worker or infer savings from capacity alone.
3. **Separate backlog.** Measure cache hit rates against the 88.9 MiB reclaimable example before changing limits. Profile real painted sessions, concurrent workers, mixed mesh/STEP designs, cancellation with multiple waiters and other engines. The optional million-triangle stress run was deferred to keep this investigation focused on kernel ownership. No Phase 2D.2 fixes are included.

## Validation and reproduction

TypeScript passed for the web app and separately for the profiling entry points. The focused Node 22.24.0 runs passed 158 unit tests across 16 files and 23 E2E tests across nine files. The unchanged default reopening workload also completed after adding the optional kernel mode. Local validation was targeted. Early harness trials needed staged OCCT assets, Vite handling of the runtime URL, named Vec3 components and Node types for the separate compiler check. Those trials and the initial red idle-worker test are excluded from measurements. No production GC, external telemetry, new package or native build is required.

Use Bash from the repository root. Follow the [original generator](phase-2c-project-reopening-optimization.md#reproduction) for fixture.lyl and expected.json. SHA-256 is `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. Mixed sessions used `07cb6edef571e30f95967e2acda1bf3820ee4b99`. The separate worker control was added at `630d5a12df2f4be6ba3b7d4da2e1c62541712a41`, leaving the mixed workload unchanged. Use the latter or the report commit to run both. The harness requires local Linux Chromium and ps. Set MEM_CONTAINER=1 only in an isolated disposable container like this one, because that flag disables browser sandboxing.

```bash
set -e
npm ci
npm run copy:occt
npm run copy:manifold
fixture=/tmp/layerling-2b1
sha256sum "$fixture/fixture.lyl"
out=$(mktemp -d)
# Node 24, separate browser launches
for mode in kernels step-worker; do
  for n in 1 2 3; do
    node tests/perf/reopenBrowser.mjs "$fixture" --"$mode" >"$out/$mode-$n.json"
  done
done
# Node 22
export CI=true NEXT_TELEMETRY_DISABLED=1
npm run typecheck
cat >"$out/profile.json" <<JSON
{"extends":"$PWD/apps/web/tsconfig.json","compilerOptions":{"typeRoots":["$PWD/node_modules/@types"],"types":["node"],"incremental":false,"noEmit":true},"include":["$PWD/tests/perf/stepWorkerPage.ts","$PWD/tests/perf/kernelPage.ts","$PWD/apps/web/src/**/*.d.ts"]}
JSON
node_modules/.bin/tsc -p "$out/profile.json"
npm test -- tests/unit/{geometryWorker,memoryDiagnostics,memoryPanel,geometryPacking,geometryViewTransfer,historyMeshRelief,historyRestore,cadKernelGate,cadSolidHandles,cadModifierRuntime,manifoldRuntimeFiles,shapeToManifoldSolid,ag24StepImportRelease,ag-r20-kernelFaults,audit-gp-16-manifoldCaches,audit-gp-22-kernelFault}.test.ts --maxWorkers=3
npm run test:e2e -- tests/e2e/{ag-r20-stepExportRelease,audit-gp15-07-step-roundtrip,audit-gp19-57-step-cache,audit-gp29-09-energy-chain-step-cache,audit-gp29-09-step-hole-spare-lifecycle,cadOutwardEdgeWorker,cadChamferNearFillet,cadFilletSolid,stepAssemblyImport}.e2e.ts --maxWorkers=2
```

For the independent retaining path, use Node 24. Keep the snapshot local and inspect the object with property d1marker in DevTools Memory. Follow strong retainers through the handle context and cleanup closure, excluding weak edges. The snapshot contains process memory and is excluded from Git.

```bash
node --expose-gc --input-type=module <<'JS'
import * as brep from "brepjs";
import { OcctKernel } from "occt-wasm";
import { writeHeapSnapshot } from "node:v8";
const cad = await OcctKernel.init({wasm:process.cwd()+"/node_modules/occt-wasm/dist/occt-wasm.wasm"});
brep.registerKernel("occt-wasm",brep.OcctWasmAdapter.fromKernel(cad));
function batch(dispose) {
  const solid=brep.box(10,10,10);
  Object.defineProperty(solid,"d1marker",{value:"D1TestShape"});
  if(dispose) solid.delete();
  return new WeakRef(solid);
}
const released=batch(true), implicit=batch(false);
for(let i=0;i<5;i++){await new Promise(done=>setTimeout(done,100));global.gc()}
writeHeapSnapshot('./control.heapsnapshot');
console.log(cad.shapeCount,brep.getDisposalStats(),!!released.deref(),!!implicit.deref());
JS
```
