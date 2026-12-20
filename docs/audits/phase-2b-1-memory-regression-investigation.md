# Phase 2B.1 — browser memory regression investigation

## Hosted Chromium follow-up — December 20, 2026

**Updated recommendation: PR #3 is reasonable to merge as a narrow allocation optimization, by the maintainer after review.** The original excess-candidate pattern was not reproduced in the new paired tests; neither isolated change demonstrated a consistent material regression, and exact geometry checks passed. This is a risk-based recommendation, not proof that the prior WebGL-enabled Chrome 156 observation was harmless in every environment. No automatic merge.

The local socket restriction remained present. Instead of changing sandbox settings or repeating Node benchmarks, a separate temporary branch `bench/phase-2b-1-chromium` ran [GitHub Actions workflow 50627757365](https://github.com/radmonius/layerling/actions/runs/50627757365) (workflow commit `b244be8cad992a8d51d5a9e046918a29a2d8045a`, [reproducible workflow](https://github.com/radmonius/layerling/blob/b244be8cad992a8d51d5a9e046918a29a2d8045a/.github/workflows/phase-2b-1-browser.yml)). All six jobs completed successfully. The workflow is **not** on main or the PR branch. No dependency, production source, project format, licensing or kernel changes were made. The Node fixture generator was run only to create the archive, not to repeat Node benchmark results.

### A. Original full browser workload (five pairs, 20 sessions)

The pinned baseline and measured candidate were checked out sequentially on the same runner per pair with alternating requested ordering. Each arm ran the original harness with diagnostics off and on in fresh profiles. The five pairs were separate standard Linux hosted jobs (not concurrent arms on the same machine). Chrome reported **159.0.8154.58**, not the original 156; the runner for pair 4 reported 15 GiB total memory. **WebGL2 was unavailable in every session**, so the harness omitted first-frame rendering in both arms. This is an equivalent comparison within the new environment, not an exact reproduction of the prior WebGL-enabled benchmark.

All 20 sessions completed; no sampling errors. All STL checksums were `98af3521b2edf497ed586d1d33f6467fe881f5813bc5df298d5d48ee23c7e7c9` and all exported package lengths 84,079,707 bytes. The original harness tests the reopened coordinate and operational correctness; equal sizes are not archive hashes. Exact archive and coordinate checks are separately done below. Page JS heap is only collected with diagnostics on in this original harness; disabled-arm memory is not reported as zero.

| Pair | Baseline peak heap MiB | Candidate peak heap MiB | Paired difference MiB | Diagnostic sampling failures (base/candidate) |
|---|---:|---:|---:|---|
| 1 | 2523.5 | 2523.5 | 0.0 | 0/0 |
| 2 | 3030.5 | 3030.5 | -0.0 | 0/0 |
| 3 | 3030.1 | 3030.1 | 0.0 | 0/0 |
| 4 | 2523.5 | 2763.1 | 239.7 | 0/0 |
| 5 | 2673.9 | 2018.7 | -655.2 | 0/0 |
| Median | 2673.9 | 2763.1 | 0.0008 (median of paired differences) | 0/0 |

Three pairs were essentially identical, one candidate higher (~240 MiB), one lower (~655 MiB). The marginal medians differ by ~3.34%, but the median paired difference is effectively zero. **All five baseline sessions and four of five candidate sessions exceeded 2,500 MiB**, versus the original 1/6 baseline and 5/6 candidate. The prior direction was not reproduced. Some new peaks occurred during reopen-related intervals and some at the final worker burst or export. These are sampled page heap observations, not whole-browser memory or allocator high-water marks. Job IDs: pair 1 156219426754, pair 2 156219426824, pair 3 156219426851, pair 4 156219426734, pair 5 156219426819.

### B. Isolated reopen (20 sessions; 60 reopens)

[Isolated job](https://github.com/radmonius/layerling/actions/runs/50627757365/job/156219426519) uses hosted default google-chrome and real project loader, temporary stage markers in common source, 50 ms page-heap samples and a fresh profile per arm. It recreates the previously recorded 84,079,707-byte archive, SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. **All 20 sessions read the exact same bytes and passed exact coordinate/history checks after three reopens** (SHA-256 of Float64 coordinates of every restored history entry, x position and triangle/history count). Normal measured sections use no requested GC; requested GC is after the measured peak only, first with live result, then after geometry verification and release. Five alternating base/candidate pairs have diagnostic recording off, two guard-only and two lazy-only arms isolate the helper changes, two pairs use current-state-only, and one pair uses diagnostics on. All arms use three reopens; previous result reference dropped before the next import. No WebGL scenes, prior exports or IndexedDB are involved in this isolated workload.

RSS below is the largest sampled sum of browser process-tree RSS over the **entire session including post-measurement geometry validation**, not page heap, not PSS, and can double-count shared pages. It is not a direct allocator or RAM measurement. The JS heap peak excludes the requested GC and coordinate-verification phase. Live and released heap checkpoints are instantaneous observations, not a long-session leak test.

| Arm | Mode | Run | Diagnostics on (1=yes) | Peak page heap MiB | Session tree RSS MiB | Live post-GC heap MiB | Released post-GC heap MiB | Peak stage |
|---|---|---:|---:|---:|---:|---:|---:|---|
| base | full | 1 | 0 | 1506.8 | 3250.7 | 446.9 | 515.6 | validate-start |
| candidate | full | 1 | 0 | 2241.3 | 3699.4 | 469.8 | 504.1 | tick |
| candidate | full | 2 | 0 | 2241.4 | 3679.5 | 492.7 | 492.7 | reopen2:end |
| base | full | 2 | 0 | 2017.9 | 3424.1 | 469.8 | 504.2 | mesh-decode-start |
| base | full | 3 | 0 | 2849.7 | 4288.4 | 469.8 | 504.1 | tick |
| candidate | full | 3 | 0 | 2241.6 | 3678.3 | 492.7 | 492.7 | reopen2:end |
| candidate | full | 4 | 0 | 2813.6 | 4245.8 | 469.8 | 504.1 | history-end |
| base | full | 4 | 0 | 2813.4 | 4253.2 | 446.9 | 515.6 | history-start |
| base | full | 5 | 0 | 2813.5 | 4251.3 | 469.8 | 504.1 | history-start |
| candidate | full | 5 | 0 | 2241.1 | 3691.9 | 469.8 | 504.1 | history-start |
| guard | full | 1 | 0 | 2241.1 | 3680.1 | 469.8 | 504.1 | history-start |
| lazy | full | 1 | 0 | 2813.6 | 4251.3 | 469.8 | 504.1 | history-end |
| base | current | 1 | 0 | 424.0 | 1862.9 | 148.9 | 148.9 | measurement-end |
| candidate | current | 1 | 0 | 389.9 | 1830.9 | 148.9 | 148.9 | reopen2:end |
| lazy | full | 2 | 0 | 2138.1 | 3393.5 | 469.8 | 504.2 | mesh-decode-start |
| guard | full | 2 | 0 | 2241.2 | 3676.5 | 469.8 | 504.1 | history-start |
| candidate | current | 2 | 0 | 424.1 | 1863.7 | 148.9 | 148.9 | reopen2:end |
| base | current | 2 | 0 | 389.7 | 1835.3 | 148.9 | 148.9 | history-end |
| base | full | 6 | 1 | 2779.2 | 4213.4 | 447.0 | 515.6 | history-end |
| candidate | full | 6 | 1 | 2848.0 | 4332.4 | 469.8 | 504.2 | tick |

Five isolated full-history pairs (diagnostics off): marginal median page heap 2,813.4 → 2,241.4 MiB; median of within-pair differences **+0.153 MiB**. No claimed speedup or peak savings from the code change. Marginal medians of summed tree RSS 4,251.3 → 3,691.9 MiB; includes validation and is not an independent measure of the page heap. Median post-requested-GC live heap 469.809 → 469.815 MiB. Two of five candidate peaks were materially higher, two lower and one virtually equal. Both guard-only and lazy-only showed substantial variation with identical saved data; the single diagnostic-on pair was also close relative to the naturally varying full-history peaks. No consistent attribution to either change is established.

Current-state-only arms have 389.7–424.1 MiB peak page heap compared with full-history 1,506.8–2,849.7 MiB across the default paired arms. Current-only post-GC live heap ~148.9 MiB; full-history ~447–493 MiB. This strengthens the allocation accounting below: ZIP-expanded assets, retained state, repeated coordinate reconstruction, history, and collector scheduling contribute. Phase-stage peaks occur at validation, mesh decode, history and timer checkpoints. No direct source-file worker importer is used when reopening this derived-only fixture. The identical post-GC live footprint and changing sampled peaks support transient allocation/collection variability as a plausible explanation, not proof of a specific GC cause. V8 trace output was written to temporary runner files but not exported; natural GC pauses and allocation stack attribution are unmeasured. The post-release measure in some runs exceeds the live checkpoint because exact geometry verification can materialize historical coordinates and asynchronous history packing can retain references. Do not interpret it as a persistent leak.

### Updated acceptance and limitations

- 40 additional successful Chromium sessions: 20 original harness (five interleaved pairs, off/on), 20 isolated (five default pairs, ablations, current-only controls and diagnostic-on pair).
- Exact coordinate/history validation passed in all isolated sessions; all original harness checks passed. No production changes were required, and the prior source validation and targeted unit results remain applicable. No full suite rerun for this docs-only follow-up.
- The original browser peak disproportion was **not reproduced** under the new conditions. Warm/repeated and post-collection controls show no consistent material regression attributable to Phase 2B. No optimization reverted.
- Different browser version and unavailable WebGL2 limit the generalization to the original renderer-enabled environment; natural GC tracing and physical GPU memory remain unmeasured. No guarantee of a safe maximum project size. If an identical WebGL-enabled Chrome 156 gate is strictly required, keep the merge on hold for that targeted test; otherwise the accumulated paired and exact-correctness evidence supports merging the localized allocation reduction, not publishing a broader memory/stability improvement claim.
- Do not change history retention defaults based on the current-only control. Do not automatically merge PR #3 or begin Phase 2C. The 1M workload remains outside scope.

## Earlier interim investigation (preserved for provenance)

The text below records the earlier local attempts and Node results. Its merge hold and Chromium blocker describe the previous environment and are superseded by the hosted follow-up above, subject to its stated limits.

**Decision: do not merge PR #3 yet.** The browser startup restriction in this execution environment prevents the required browser comparison. An isolated real-loader Node comparison, archive inspection and focused regression suite provide useful evidence about the cost of restoring history, but do not adjudicate the observed Chromium regression. No application optimization was reverted or revised because no material regression has yet been attributed to either change.

## Revisions and environment

- Base: `48a8679235cf60abd5aa5f063e5d13af498d843c`.
- Candidate application revision: `5f64c0670f4d474ef7b08bfc68113a8880670f44`; checked out PR head `c1dd9381c1e22e7fece7d31605f101f91fd3e44a` (documentation follow-up).
- Same checkout and unchanged npm lockfile. Node 24.24.0, Linux, Vitest 5.1.2, Google Chrome for Testing 156.0.8078.79 (the Phase 2B browser version). Dependency installation succeeded. The checkout has roughly 9.7 GiB of total system memory, versus 32 GiB in the previous report.
- Changes between base and candidate are limited to `geometryTransfer.ts`, packing tests/benchmark and the Phase 2B report. `lylProject.ts` and the original browser harness are unchanged.
- Upstream observed at `0563b6271078ea9791e0febdf95b2e18bd4baea2`. Its geometryTransfer source is byte-for-byte the base source. The upstream project loader has separate export-side changes (mesh-cache encoding, picture scan, grouped object ID cache and ZIP input) and an unrelated brick validation change. No upstream changes were integrated. The derived-mesh decoder remains the same. The existing upstream fallback behavior remains outside this comparison.

## Browser blocker

The installed Chromium wrapper pointed at a missing executable. The matching Chrome for Testing binary was downloaded separately, outside the project, and confirmed via `--version`. Its headless launch failed before loading the fixture, with:

    FATAL:chrome/browser/process_singleton_posix.cc:297 Check failed: . socket() failed: Operation not permitted (1)
    crashpad: ptrace: Operation not permitted (1)

All 20 scripted launches (10 base/candidate full-history sessions, four ablation sessions, four current-state sessions, two diagnostic-on sessions) failed at startup. This is an environment failure, not a Layerling memory or correctness failure. No browser peak, browser RSS, Chromium GC event or browser geometry-validation result was collected. Do not record these launches as completed benchmark pairs or relax execution security to run them. The original Phase 2B result (five of six candidate versus one of six baseline sessions above 2,500 MiB page JS heap) remains unresolved.

The Node results below are a **different runtime and workload**, not a substitute for those browser measurements.

## Identical saved fixture and allocation accounting

Generated one 500,000-triangle project using the existing ball STL fixture, STL import, ten moves, ten mesh replacements, history packing and undo/redo, and the existing LYL exporter at compression level 1. All arms read the exact same file:

- SHA-256: `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`
- File: 84,079,707 bytes (80.18 MiB), matching the previously reported package length. Prior Phase 2B archive SHA was not recorded, so identity with that historical archive is not asserted.
- 21 states/history entries, active index 20, 11 distinct derived mesh assets, no source assets; each mesh asset contains 4,500,000 Float64 coordinates, no normals, and a 16-byte header.
- Each mesh expands to 36,000,016 bytes; combined expanded mesh files total 396,000,176 bytes (377.66 MiB). A separate JS numeric coordinate array is reconstructed for each distinct asset (at least another 377.65 MiB of numeric payload for 11 dense double arrays, implementation-dependent overhead additional). The ten move entries reuse geometry. This accounts for overlapping archive bytes, coordinate arrays and prior state without relying on the transfer helper.

Source review:
1. `readPackagedLyl` expands the relevant archive files via `unzipArchive` (four concurrent large inflates), parses project.json and validates hashes.
2. `restoreV1` calls `restoreShapeFromNode`; for derived assets it uses `decodeMeshCache`, which creates `new Array<number>(positionLength)` and fills it from the binary DataView. The derived-mesh cache shares one decode per asset **within a reopen**, not across unrelated reopens.
3. `restoreV1` builds history entries and calls `hydrateEditorHistoryState`. The active entry and historical states may keep coordinate arrays live; history relief can pack older entries asynchronously.
4. `currentStateOnly: true` is an existing read option that keeps only the active state and expands only referenced assets. It is a diagnostic control, not a proposed default that discards history.
5. The fixture contains no source assets, so the derived-mesh restore path does not call the default source-file worker importer. The transfer helpers changed by PR #3 are not the direct decode path for these assets.
6. The original browser harness intentionally retains the original `shape` and `mesh` variables, and reopens three times after a sequence of replacements, packing and exports. The saved input, prior heap objects, transient decoded assets, and GC schedule differ from an isolated cold open. This is a plausible contributor, not a demonstrated browser cause.

## Node isolated loader methodology

Used the real `importLylProject` from the pinned checkout; each arm ran in a fresh Vitest fork. Test-only synchronous stage marks were inserted identically into `lylProject.ts` around unzip, parse, validation, each derived mesh decode, history hydration and restore. They were restored afterward. No production code is proposed. A 50 ms timer also samples `process.memoryUsage()`; synchronous marks are necessary because the timer cannot run within synchronous decoder loops. Peak is the largest observed sample, not an allocator high-water guarantee.

The primary comparison uses a single isolated reopen in each of five alternating base/candidate pairs. Separate repeated controls do three reopens, dropping the previous result before each next import, including guard-only and lazy-map-only source variants and existing current-state-only mode. The isolated Node workload does not reproduce import/render/export/IndexedDB activity in the original browser benchmark. Diagnostic recording is off in Node, equal in all arms. GC events come from Node PerformanceObserver, including natural collections observed before the measurement endpoint. Requested GC is used only after all measured reopens, then exact geometry hashes are verified and the returned object is released. Immediate post-release GC is not a long-session retention test (pending history packing, validation materialization and module caches may retain data). RSS includes the Node process, threads and native memory but does not include a browser process. ArrayBuffer accounting may not encompass all worker-originated buffers; metrics overlap and should not be added.

One initial Node test-harness mistake passed a Node Buffer directly, rather than a plain transferable Uint8Array, which caused nine runs to fail with `Cannot transfer object of unsupported type` during inflate. Corrected the harness to `Uint8Array.from(readFileSync(...))` and reran. No product code change was made for this harness error. Failed runs are excluded from successful measurement statistics and not counted as completed workloads.


## Results

### Five interleaved cold Node pairs

| Pair | Base heap MiB | Candidate heap MiB | Base RSS MiB | Candidate RSS MiB | Base ms | Candidate ms |
|---|---:|---:|---:|---:|---:|---:|
| 1 | 504.3 | 570.1 | 1195.7 | 1249.7 | 3617 | 3815 |
| 2 | 570.1 | 570.1 | 1263.9 | 1265.0 | 2622 | 2880 |
| 3 | 570.1 | 570.1 | 1252.2 | 1263.9 | 2465 | 3344 |
| 4 | 570.1 | 570.1 | 1251.6 | 1254.2 | 2950 | 2984 |
| 5 | 570.1 | 570.1 | 1263.3 | 1253.1 | 3605 | 2858 |
| Median | 570.1 | 570.1 | 1252.2 | 1254.2 | 2950 | 2984 |

Maximum heap medians were identical to displayed precision. Four of five base sessions reached the same ~570 MiB level as candidate; the first base session was lower. Median process RSS differed by about 2 MiB (~0.16%). With these small samples and GC/runtime variability there is no demonstrated material Node cold-open regression, and no proof of a browser improvement.

### Median cold-open phase samples (heap used, MiB)

| Phase | Base | Candidate |
|---|---:|---:|
| reopen0:start | 56.7 | 56.7 |
| unzip-done-before-json | 54.6 | 54.7 |
| json-done | 54.7 | 54.8 |
| validate-done | 55.1 | 55.1 |
| mesh-decode-end | 570.1 | 570.1 |
| history-start | 467.1 | 467.1 |
| history-end | 468.9 | 468.7 |
| restore-end | 469.6 | 469.4 |
| forced-gc-live | 398.9 | 398.9 |
| forced-gc-released | 261.5 | 261.5 |

The large heap jump occurs during mesh decode (after ZIP expansion and hash validation), not during JSON parsing or the final history hydration boundary. The median after requested GC with the restored document live is about 399 MiB. Node observed arrayBuffer medians at peak were 160.9 and 160.9 MiB; these are separate from RSS and do not necessarily include buffers created by worker threads and transferred back. Natural GC event counts per cold run: base 43, 44, 40, 48, 50; candidate 54, 48, 42, 42, 44. The counts and heap variation are compatible with runtime collection variance, but do not establish the cause of the browser excursions.

### Repeated reopens and ablations (three reopens per session)

| Arm | Mode | Run | Heap MiB | RSS MiB | Unforced GC events | Reopen times ms | Live post-GC heap MiB | Released post-GC heap MiB |
|---|---|---|---:|---:|---:|---|---:|---:|
| candidate | full | 5 | 570.1 | 1307.3 | 120 | 2422, 2097, 2240 | 399.0 | 261.6 |
| guard | full | 1 | 570.1 | 1297.6 | 125 | 2823, 2671, 2726 | 399.0 | 261.6 |
| lazy | full | 1 | 482.1 | 1294.4 | 126 | 2588, 1978, 1979 | 399.0 | 261.6 |
| base | current | 1 | 133.1 | 519.7 | 11 | 441, 336, 349 | 90.3 | 90.2 |
| candidate | current | 1 | 132.6 | 505.7 | 9 | 493, 481, 355 | 92.1 | 92.0 |
| lazy | full | 2 | 469.5 | 1293.6 | 119 | 3245, 2636, 2765 | 399.0 | 261.6 |
| guard | full | 2 | 469.6 | 1296.0 | 109 | 2986, 2103, 2303 | 399.0 | 261.6 |
| candidate | current | 2 | 133.0 | 519.7 | 9 | 393, 351, 328 | 92.1 | 92.0 |
| base | current | 2 | 132.6 | 517.4 | 9 | 400, 352, 390 | 92.1 | 92.0 |
| base | full | repeat | 570.1 | 1305.4 | 120 | 2498, 2164, 2188 | 399.0 | 261.6 |
| candidate | full | repeat | 570.1 | 1350.7 | 114 | 2492, 2654, 2707 | 399.0 | 261.6 |

Guard-only = base with only candidate numberList change; lazy-only = base with only candidate unpack-cache change. All variants preserve exact coordinates and history in this workload. The current-state control markedly reduced the observed peak compared with full history, while using the same archive bytes. It is not safe to infer the guard or lazy cache is responsible for the Phase 2B browser regression from this isolated fixture.

## Validation and recommendation

- 21 successful Node sessions, 43 reopens. All sessions verified archive SHA, triangle count, history count, shape x position and SHA-256 of all saved coordinate doubles (and normals where present) in every restored history entry after the measured reopens. Exact checking used Float64Array bytes on little-endian Linux. This is an equality check against the fixture generator, not merely archive length.
- 158 targeted unit tests in 10 files passed on uninstrumented candidate. No assertions changed. No new dependencies, source edits, storage or project format changes, licensing edits or kernel replacements are proposed.
- Browser completion, browser process RSS, Chromium GC and diagnostic on/off comparisons remain blocked. Node runs do not measure worker page-transfer timing, physical GPU, native WASM or real editor behavior. No new build/full E2E run was required for this docs-only update; Phase 2B already reports its original suite/build results.
- Keep PR #3 open. No evidence warrants reverting either optimization on the isolated Node loader alone; equally, the required browser safety gate is not met. Execute the remaining comparison in the prior Codex benchmark environment using the same pinned revisions and identical fixture, 5–10 interleaved browser pairs, both normal full workload and isolated reopens, full-history vs current-state control and guard-only/lazy-only variants. Measure page JS heap and RSS separately; take post-GC samples in a separate diagnostic arm. Keep prior history and import/export/worker retention controls. No Phase 2C until reviewed.

## Reproduction notes

This report includes the actual local fixture generator, temporary instrumentation and Node probe below. Save the test snippets under tests/perf in a disposable checkout of the candidate. Run npm ci with the unchanged lockfile. The fixture generator writes to /tmp/layerling-2b1; create the directory first. Do not commit temporary source markers. The first Node run series used 3 reopens with the corrected input construction; the second uses ARM_REPEATS=1 for five pairs and 3 for repeat controls. Use Node 24.24.0 with NODE_OPTIONS=--expose-gc for post-measurement GC. A browser-enabled host must complete the original tests/perf/memoryBrowser.perf.ts harness with MEM_BROWSER=1 MESH_TRIS=500000 MEM_RUNS=1 per revision/order and the isolated fixture comparison described above. The browser startup failure is not repaired by changing application source.

### Fixture generator: tests/perf/reopenFixture.perf.ts

```ts
import {it} from "vitest";
import {writeFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {ballStl} from "./ballFixture";
import {importedShapeFromStl} from "@/lib/stlImport";
import {editorHistoryEntry, appendEditorHistorySnapshot, jumpEditorHistoryState, historyStateAt, type EditorHistoryState} from "@/lib/editorHistory";
import {packRelievedHistoryMeshesNow} from "@/lib/historyMeshRelief";
import {exportLylProject} from "@/lib/lylProject";
import {DEFAULT_WORKPLANE_WORKSPACE, DEFAULT_SNAP_GRID} from "@/lib/workplaneSettings";
it("make identical reopen fixture",async()=>{
  const imported=importedShapeFromStl("ball.stl",ballStl(500000));
  const shape={...imported,id:"ball"};
  const mesh=shape.importedMesh!;
  let state:EditorHistoryState={entries:[editorHistoryEntry([shape],[],[],undefined,1)],index:0};
  for(let i=1;i<=10;i++) state=appendEditorHistorySnapshot(state.entries,state.index,editorHistoryEntry([{...shape,x:shape.x+i}],[],[],undefined,i+1));
  for(let i=1;i<=10;i++){
    const positions=mesh.positions.slice();positions[0]+=i*.001;
    state=appendEditorHistorySnapshot(state.entries,state.index,editorHistoryEntry([{...shape,importedMesh:{...mesh,positions,sourceFormat:"json"}}],[],[],undefined,i+11));
  }
  packRelievedHistoryMeshesNow();
  for(const dir of [-1,1]) for(let i=0;i<10;i++){state=jumpEditorHistoryState(state.entries,state.index,state.index+dir);void historyStateAt(state.entries,state.index)!.shapes[0].importedMesh!.positions[0];}
  const bytes=await exportLylProject({projectName:"ball",createdAt:1,modifiedAt:2,shapes:state.entries[state.index].shapes,history:state.entries,historyIndex:state.index,assets:[],workspace:DEFAULT_WORKPLANE_WORKSPACE,snapGrid:DEFAULT_SNAP_GRID,placementElevation:0,compressionLevel:1});
  writeFileSync("/tmp/layerling-2b1/fixture.lyl",bytes);
  const digest=(a:number[])=>createHash("sha256").update(Buffer.from(Float64Array.from(a).buffer)).digest("hex");
  const expected=state.entries.map(e=>({positions:digest(e.shapes[0].importedMesh!.positions),normals:e.shapes[0].importedMesh!.normals?digest(e.shapes[0].importedMesh!.normals!):null,x:e.shapes[0].x}));
  writeFileSync("/tmp/layerling-2b1/expected.json",JSON.stringify({sha256:createHash("sha256").update(bytes).digest("hex"),expected}));
  console.log(bytes.length,state.entries.length);
},120000);
```

### Temporary stage marks (Python; run from repository root)

```python
from pathlib import Path
p=Path('apps/web/src/lib/lylProject.ts')
s=p.read_text()
def before(a,label):
 global s
 assert s.count(a)==1,(label,s.count(a))
 s=s.replace(a,'(globalThis as any).__reopenMark?.("'+label+'");\n  '+a)
def after(a,label):
 global s
 assert s.count(a)==1,(label,s.count(a))
 s=s.replace(a,a+'\n  (globalThis as any).__reopenMark?.("'+label+'");')
before('const positions = new Array<number>(positionLength);','mesh-decode-start')
after('return { positions, normals };','unreachable') if False else before('return { positions, normals };','mesh-decode-end')
before('raw = parseJsonBytes(files["project.json"]);','unzip-done-before-json')
after('raw = parseJsonBytes(files["project.json"]);','json-done')
before('return { files, validated: await validateDocumentAndAssets(raw, files) };','validate-start')
after('const { files, validated } = await readPackagedLyl(bytes, options.currentStateOnly === true);','validate-done')
before('restored = await restoreV1(validated.document, validated.assetById, files, options);','restore-start')
after('restored = await restoreV1(validated.document, validated.assetById, files, options);','restore-end')
before('const history = document.history.entries.map((entry) => withHistoryPlateChange(editorHistoryEntry(','history-start')
after('const hydrated = hydrateEditorHistoryState(shapes, history, document.history.index, "unlimited", notes, placementWorkplane);','history-end')
p.write_text(s)
```

### Node probe: tests/perf/reopenNode.perf.ts

```ts
import {it} from "vitest";
import {readFileSync,appendFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {PerformanceObserver} from "node:perf_hooks";
import {importLylProject,type LylRestoredProject} from "@/lib/lylProject";
import {diagnostics} from "@/lib/memoryDiagnostics";
import {memorySnapshot} from "@/lib/memorySnapshot";
it("isolated project reopen",async()=>{
 const dir="/tmp/layerling-2b1", currentStateOnly=process.env.ARM_MODE==="current", enabled=process.env.ARM_DIAG==="1";
 const bytes=Uint8Array.from(readFileSync(dir+"/fixture.lyl")), expected=JSON.parse(readFileSync(dir+"/expected.json","utf8"));
 const digest=(b:Uint8Array)=>createHash("sha256").update(b).digest("hex");
 const sha256=digest(bytes);if(sha256!==expected.sha256)throw Error("fixture mismatch");
 const points:any[]=[],gcEvents:any[]=[]; let peak=0,peakRss=0,peakAB=0;
 const mark=(phase:string)=>{const m=process.memoryUsage();peak=Math.max(peak,m.heapUsed);peakRss=Math.max(peakRss,m.rss);peakAB=Math.max(peakAB,m.arrayBuffers);points.push({phase,ms:performance.now(),...m});};
 (globalThis as any).__reopenMark=mark;
 const observer=new PerformanceObserver(list=>{for(const e of list.getEntries())gcEvents.push({startTime:e.startTime,duration:e.duration,detail:e.detail});});observer.observe({entryTypes:["gc"]});
 let restored:LylRestoredProject|undefined;
 if(enabled)diagnostics.start(()=>memorySnapshot(restored?.history??[],restored?.historyIndex??0),1000);
 const timer=setInterval(()=>mark("tick"),50);
 const runs=[];
 try{
 for(let i=0;i<Number(process.env.ARM_REPEATS??3);i++){
  restored=undefined;mark("reopen"+i+":start");const start=performance.now();
  restored=await importLylProject(bytes,{currentStateOnly});mark("reopen"+i+":end");runs.push(performance.now()-start);
  if(restored.history.length!==(currentStateOnly?1:21))throw Error("history length");
  if(restored.shapes[0].importedMesh?.triangleCount!==500000)throw Error("tri count");
  await new Promise(r=>setTimeout(r,100));
 }
 clearInterval(timer);diagnostics.stop();mark("measurement-end");
 const observedPeak=peak,observedRss=peakRss,observedAB=peakAB;
 await new Promise(r=>setTimeout(r,0));const measuredGC=gcEvents.slice();
 if(global.gc){global.gc();global.gc();mark("forced-gc-live");}
 const entries=currentStateOnly?expected.expected.slice(-1):expected.expected;
 for(let i=0;i<restored!.history.length;i++){
  const shape=restored!.history[i].shapes[0],mesh=shape.importedMesh!;
  const d=(a:number[])=>digest(new Uint8Array(Float64Array.from(a).buffer));
  if(shape.x!==entries[i].x || d(mesh.positions)!==entries[i].positions || (mesh.normals?d(mesh.normals):null)!==entries[i].normals)throw Error("exact geometry mismatch at "+i);
 }
 restored=undefined;if(global.gc){global.gc();global.gc();mark("forced-gc-released");}
 appendFileSync(dir+"/node-runs.jsonl",JSON.stringify({arm:process.env.ARM,mode:process.env.ARM_MODE,run:process.env.ARM_RUN,enabled,sha256,observedPeak,observedRss,observedAB,runs,points,gcEvents:measuredGC,geometryVerified:true})+"\n");
 console.log(process.env.ARM,process.env.ARM_MODE,process.env.ARM_RUN,observedPeak/1048576,observedRss/1048576,runs);
 }finally{clearInterval(timer);observer.disconnect();delete (globalThis as any).__reopenMark;diagnostics.stop();}
},120000);
```

### Commands

```bash
mkdir -p /tmp/layerling-2b1
npm run perf -- tests/perf/reopenFixture.perf.ts
git show 48a8679235cf60abd5aa5f063e5d13af498d843c:apps/web/src/lib/geometryTransfer.ts > /tmp/layerling-2b1/base-exact.ts
git show 5f64c0670f4d474ef7b08bfc68113a8880670f44:apps/web/src/lib/geometryTransfer.ts > /tmp/layerling-2b1/candidate-exact.ts
# Save the stage-mark script above to /tmp/layerling-2b1/instrument.py
python /tmp/layerling-2b1/instrument.py
#!/bin/bash
set -eu
d=/tmp/layerling-2b1
trap 'git restore apps/web/src/lib/geometryTransfer.ts apps/web/src/lib/lylProject.ts' EXIT
r(){ cp "$d/$1-exact.ts" apps/web/src/lib/geometryTransfer.ts; ARM="$1" ARM_MODE=full ARM_RUN="$2" ARM_DIAG=0 ARM_REPEATS="$3" NODE_OPTIONS=--expose-gc npm run perf -- tests/perf/reopenNode.perf.ts --pool forks; }
for i in 1 2 3 4 5; do
  if (( i % 2 )); then r base "single-$i" 1; r candidate "single-$i" 1; else r candidate "single-$i" 1; r base "single-$i" 1; fi
done
r base repeat 3
r candidate repeat 3
```

For the ablation variants replace only the numberList function in the baseline with its candidate version (guard), or replace only numberList in the candidate with its base version (lazy). Use the same Node probe with ARM_REPEATS=3, ARM_MODE=full for ablations and ARM_MODE=current for the existing current-state-only loader option. Alternate order in fresh processes. Restore the two temporary source edits before running unit tests. The same scoped test command as the Phase 2B report was used.
