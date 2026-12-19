# Layerling CAD — Phase 1 memory and performance audit

**Decision for engineering review** · Prioritize peak memory during save, geometry transfer and history packing. Instrument native ownership and GPU lifetimes before changing either subsystem. No browser crash or persistent leak was demonstrated.

Audited **radmonius/layerling** at `f9e29033fc7e59c4ef38ef5e656ad89f40885141` (1.203.0, checked out HEAD matched remote HEAD). Paths below start at `apps/web/src/` unless stated otherwise. This is a documentation-only investigation. All changes proposed below are future work.

## Executive summary

A single imported part can coexist as file bytes, JS triangle lists, worker buffers, exact STEP data, kernel bodies, display attributes and saved history. The most compelling measured case was a **32.2 MiB archive** produced by a Node process whose median lifetime peak reached **637.5 MiB**. The same process had already reached **457.1 MiB** building and packing history. Attributing the entire peak to ZIP would misdirect the fix.

Ten moves retained just 0.1 MiB more with shared positions. Ten deliberately distinct position arrays retained 137.2 MiB more. Forced packing reduced that delta to 105.3 MiB while pushing peak RSS higher. Preserve identity sharing and improve the cost of changing geometry. Browser targets need a bound on simultaneous work, including work submitted before a worker is ready to consume it.

## Architecture, ownership and existing safeguards

1. **Document.** `app/page.tsx:622–726,795–832,902–931` opens IndexedDB, restores a package or older resources, packs revisions and guards writes. `components/LayerlingEditor.tsx:4439–4491,4695–4714` manages the CAD modifier worker. The editor passes shape records to geometry and rendering. `lib/editorMeshCore.ts:383–407,1032` converts Three.js geometry to mesh data, disposes temporaries and dispatches `meshForShape`. Manifold loads separately (110–125). `lib/editorBooleans.ts:1092–1102` illustrates finally-based cleanup of intermediate Manifold objects, including deduplication before disposal.
2. **Import and exact operations.** `lib/stepFileImport.ts:17–33` tries XCAF first, then a single-body read, dropping a broken kernel on memory faults. `lib/stepAssemblyImport.ts:100–245` handles assemblies and releases handles. `lib/stepImport.ts:5–83` imports via Blob, rigidly rotates, tessellates, expands indexed triangles, recenters, translates and writes normalized STEP text alongside the mesh when export succeeds. `lib/stepExport.ts:853–932,981–1019` builds scope, cuts/joins and turns solids, writes millimetres and deletes the XCAF document in finally. Preserve exact solids, orientation, colors and units independently of display detail.
3. **Concurrency.** `lib/geometryWorker.ts:42–46,89–170,201–258` tracks pending requests, removes listeners, imposes 15 s startup and 180 s job timeouts, handles failures and supports page fallback. `workers/geometry.worker.ts:37–64` serializes jobs to protect checkpoint ownership. `workers/cadModifier.worker.ts:1513–1580,1842–1856,1912–1937` separately releases sessions and temporary components. Sketch and vase requests use ordinary messages (`lib/editorSketchCad.ts:48–121`, `lib/vaseShape.ts:142–199`). Texture, exact-offer and content workers transfer buffers (`lib/surfaceTextureShape.ts:766–832`, `lib/makeExactOffer.ts:39–67`, `lib/designContentOffThread.ts:22–55`). The last explicitly copies input first to preserve caller ownership.
4. **Mutation and undo.** `lib/editorHistory.ts:258–302,396–428,448–490,520–536,558–608` stores canonical shape lists, selection, notes, workplane and fingerprints, folds unchanged states, branches on edit and caps even unlimited history at 5,000 entries. Weakly keyed signatures remember a shallow list copy. `lib/edgeTreatmentHistory.ts:36–91` removes heavy fields before JSON cloning and restores them. `lib/groupMarks.ts:15–54` deep-clones selected settings. Neither implies a deep copy of every mesh on every edit. `lib/historyMeshRelief.ts:21–25,110–151,185–221,292–330` uses a 900,000-number threshold, five-step protection, lazy stand-ins and weak references. Reading a cold entry can expand it again.
5. **Display and teardown.** `lib/importedMeshDisplay.ts:66–133` makes Float32 display attributes, can transfer prepared data and associates BVHs with geometry. `components/workplane/viewportShapeObjects.ts:2046–2150` filters hidden parts, compares records and updates selection appearance and helpers. Hidden children still contribute to group sizing (2898–2904). `components/workplane/ViewportOverlays.tsx:45–50,2882–2988,3009–3031` limits shared caches (192 geometries, 2.5 million unused vertices, 128 materials), releases references, disposes trees, geometries and materials. `lib/cachedGeometryRelease.ts:25–74` sweeps cached geometry against watched scenes. GPU disposal can precede JS collection. Removing a draw object leaves history resources reachable by design.
6. **Persistence.** `lib/lylProject.ts:57–103,554–568,696–836,1465–1624,3740` supports readers for versions 1–5, binary double mesh payloads, lazy assets and reusable encodings. Limits include 512 MiB archive, 1 GiB expanded, 64 MiB JSON and 256 MiB per asset. These validate files independently of available RAM. `lib/historyTrim.ts:58–110` retries eligible failures with less history. `lib/persistentStorage.ts:26`, `lib/saveFailureDiagnosis.ts:171` and `lib/fileBackups.ts:73–125` cover persistence requests, quota diagnosis and backup reads. A killed tab cannot execute a catch or retry. Recovery depends on the last committed revision or available backup.

### WebAssembly boundary

Decoded section 5 of each staged binary directly (read unsigned LEB128 section lengths, memory count, flags, minimum and maximum pages). Both declare one memory with flags 1. `apps/web/public/occt/5.27.1/occt-wasm.wasm` declares 2,048 to 65,536 pages and `apps/web/public/manifold.wasm` 256 to 65,536. At 64 KiB per page these are **128 MiB** and **16 MiB** initial linear capacities with **4 GiB** declared maxima each. Maxima are neither reserved physical RAM measurements nor attainable browser budgets.

`lib/brepKernel.ts:19–46` shares a lazy kernel within its module realm and disposes a broken instance where possible. Realm-local caches can coexist across workers. STEP import and export checkpoint only outside the window, releasing since the mark in finally if the same instance survives. Concurrent page work makes indiscriminate arena release unsafe. Native frees allow allocator reuse. Linear memory cannot ordinarily shrink in place. Terminating an idle worker can retire its instance once references vanish, at the cost of reloading and rebuilding caches.

## Measurements

Linux cloud instance, Node 24.22.3, npm 11.19.1, Vitest 5.1.0, five available CPUs and 32 GiB cgroup limit. `npm ci` from the lockfile and `npm run typecheck` passed. Next development mode returned the Layerling title and the served OCCT bytes matched the staged file. This verifies serving, not interactive rendering.

**75 tests passed in 9 files** using the following command from repository root. These cover selected history, transfer, disposal, modifier memory, STEP release and runtime asset invariants. Full CI, browser E2E, production build and static export were outside this sample.

```bash
npm test -- --maxWorkers=3 tests/unit/{ag-r20-viewportLeaks,ag24StepImportRelease,cachedGeometryRelease,geometryViewTransfer,editorHistory,historyMeshRelief,historyTrim,edgeModifierMemory,manifoldRuntimeFiles}.test.ts
```

Reproduce the 18 successful scenario runs in Bash with a fresh output directory. `tests/perf/mesh-memory.perf.ts:22–46,159–216,232–245,297–335` builds a bumpy ball (199,712 triangles for the requested 200,000). History changes one coordinate by 0.001 × step in a fresh full list. Save uses 11 mesh versions, compression level 1 and no attachments.

```bash
set -e
out=$(mktemp -d)
for run in 1 2 3
do
  for sc in import transfer history save display export
  do
    MESH_SCN=$sc MESH_TRIS=200000 MESH_OUT="$out/$run.jsonl" NODE_OPTIONS=--expose-gc \
      npm run perf -- tests/perf/mesh-memory.perf.ts --pool forks
  done
done
```

Medians of three fresh processes per scenario. Within history and save, rows are successive steps. Δ is post-GC heapUsed plus arrayBuffers relative to the harness baseline for that step. Peak is Linux process lifetime maxRSS through the step. It includes runtime, modules, allocator overhead and earlier work. Times use the harness boundaries. Zero means rounded to 0.1 MiB.

| Step | ms | Δ MiB | Peak MiB |
|---|---:|---:|---:|
| Binary STL import | 152.4 | 14.1 | 102.5 |
| MessageChannel pack, send, unpack | 42.2 | 27.5 | 123.9 |
| History, ten moves after first entry | 18.2 | 0.1 | 127.4 |
| Ten replacements relative to moved state | 527.8 | 137.2 | 265.5 |
| Force packing, same moved baseline | 500.1 | 105.3 | 423.2 |
| Read one cold mesh, same baseline | 23.9 | 105.3 | 423.2 |
| Save fixture built and packed | — | 178.2 | 457.1 |
| First package export | 4382.3 | 31.5 | 637.5 |
| Second / third unchanged export | 71.8 / 37.5 | 0 / 0 | 637.5 |
| Three.js geometry construction | 113.2 | 16.9 | 126.2 |
| STL export | 133.2 | 9.6 | 245.0 |

First save peaks ranged from 634.7 to 654.5 MiB. Each archive was 32.2 MiB. Transfer uses a Node channel with the received message still accessible. The harness checks length there. It does not prove bit equality. Forced packing drains the entire queue in one task unlike the normal idle schedule. Display constructs CPU geometry without a WebGL context. These measurements cannot establish browser thresholds, per-allocation lifetimes or a leak.

## Confirmed allocation and retention costs

Severity ranks impact on large projects. Confidence concerns the observed mechanism. **High** means potential loss of progress or job failure under pressure, **medium** means significant scaling or latency cost. Complexity S is local, M spans a subsystem, L crosses ownership or persistence boundaries. No item below establishes a permanent leak.

### F1 · Package assembly and recovery reads — high severity, high confidence, L

`lib/lylProject.ts:1548–1549,1610–1624` can parse serialized active state again for indexes, joins state strings into a document and encodes complete JSON. `lib/boundedProjectZip.ts:97–150` collects ZIP chunks then allocates the full result and copies all chunks. At finalization logical chunk payload plus output alone is about 2 × archive size (64.4 MiB in the save fixture, excluding other live data). On read, `lib/lylProject.ts:1334–1410,1442` limits large inflations to four workers but slices packed inputs ahead of dispatch and collects decoded entries. A single archive can overlap packed slices, expanded files, strings and restored shapes.

**Remedy.** Slice only at dispatch, budget by expanded bytes, decode referenced assets in stages and release consumed inputs. Carry active indexes forward where safe. Add a streaming ZIP sink for file-backed destinations and retain a contiguous fallback for existing byte consumers. Validate CRC, ordering, archive limits, legacy readers, cancellation and deterministic restoration. Incremental internal writes must still produce a standalone portable LYL.

### F2 · Autosave reads previous package for its revision — high severity, high confidence in read, M

`app/page.tsx:913–931` calls `store.get(projectId)` and accesses its result for a revision comparison before putting the next package. The record includes the old package. IndexedDB returns a structured clone of the record where only the revision is needed. Browser materialization and peak cost remain unmeasured. The Node save test stops before IndexedDB.

**Remedy.** Keep a revision-only key in a separate store updated in the same transaction, with lazy migration for older records, or use an equivalent indexed key read. Preserve stale-write rejection across tabs, handle downgrade and quota abort, and verify recovery after interruption. Never delete a good revision to make room before a replacement commits.

### F3 · Worker file clones and numeric round trips — high severity, high confidence, M–L

`lib/geometryWorker.ts:215–246,486–499` posts STL and STEP ArrayBuffers inside argument objects. `lib/geometryTransfer.ts:30–80,105–132` packs plain numeric lists of at least 256 entries and transfers the created buffers. A raw file ArrayBuffer passes through unchanged and is absent from `packedTransfer`. Structured cloning therefore duplicates the input while the sender retains fallback access. The separate `viewTransfer` helper (88–102) handles eligible whole views for answers. It skips subviews and array nesting.

Numeric lists are deduplicated within a request and untouched results can reference originals. Still, the receiver allocates a JS list from the received Float64 buffer. The 27.5 MiB channel delta includes roughly 13.7 MiB each of buffers and heap. `numberList` even allocates before rejecting a long list whose first entry is an object.

**Remedy.** Give single-use imports an explicit ownership contract using a re-readable File/Blob or a transferred exclusive buffer with a retry source. Keep borrowed inputs safe. Reject obviously nonnumeric candidates before allocation. Pilot read-only ArrayLike consumers of received Float64 views, with copy-on-write for edits. Test crash fallback, repeated references, sliced views, transferred buffer detachment and exact coordinate round trips.

### F4 · History scales with distinct mesh versions and packing scratch — high severity, high confidence, L

At T triangles, flat XYZ positions require 9T numbers. At eight bytes per number the payload estimate is 72T bytes per unique list, doubled with equally long normals. At one million triangles that is 68.7 MiB for positions or 137.3 MiB with normals per version, before JS overhead. Ten distinct 199,712-triangle positions lists predict 137.1 MiB, close to the measured 137.2. Shared transforms avoid this multiplier. Also budget O(states × shapes) references for distinct full lists and signature copies even when shape objects are shared.

`lib/historyMeshRelief.ts:55–99` builds a power-of-two hash table, corner indices and Float64 vertices, then slices the compact result. For 599,136 corners the hash table alone is 8 MiB. An unprofitable attempt can still incur scratch cost. Lines 158–182 and 185–221 strongly queue states until idle work consumes them. Weak maps cannot release queued payloads early. Five stand-ins were observed in the first history run.

**Remedy.** Count unique backing bytes across undo, redo and pending work. Admit one packing job within a scratch budget, discard obsolete queue entries safely and avoid packing known low-reuse inputs. Preserve immutable shared resources. Prototype chunk-level copy-on-write for sparse edits, with exact reversible deltas plus periodic checkpoints for stable topology. Use full snapshots for remeshing. Avoid floating-point subtraction and re-addition as a lossless codec. Verify branching, plate changes, identity-based caches, selection, notes and cold undo latency.

### F5 · Mesh import and export intermediates — high severity, high confidence, M–L

`lib/stlImport.ts:41–86,199–200,212–260` validates binary counts and directly reads Float32 positions before constructing centered number arrays. Binary input plus raw positions plus final doubles approaches (50 + 36 + 72)T bytes, about 151 MiB per million triangles before display. ASCII normalization can copy input. `lib/meshExportFile.ts:82–129,156–206` has a fast path for eligible soups and a joined path for geometry requiring more work. `lib/stlExport.ts:75–90` allocates a contiguous 84 + 50T byte output. STEP fallback additionally overlaps exact bodies, tessellation, repeated corners and text (lifecycle above). A failed assembly read can precede another full parse.

**Remedy.** Benchmark two-pass bounds and direct centered writes from validated binary data, chunk STL output when supported, and bound STEP conversion phases by part. Retain the existing kernel and rigid transforms. Test malformed inputs, axis conventions, winding, overlaps, holes, color and assembly placement. Do not substitute display meshes for exact export.

### F6 · Display storage and modifier rebuild — medium severity, high confidence, M

Float32 position plus normal attributes consume 72T bytes for unindexed triangles before BVH, colors, edges and GPU resources. The fixture added 13.7 MiB of attribute buffers. A GPU copy of both would cost roughly another 13.7 MiB if uploaded once. Actual driver memory is unknown. `components/workplane/viewportShapeObjects.ts:2060–2077` disposes and recreates every visible shape object in the official modifier branch. Ordinary selection uses record reuse (2087–2150). Object recreation alone does not imply all buffers upload again.

**Remedy.** First measure cache hits and uploads on modifier hover. Reuse unchanged records and highlight materials, then trial instancing only for identical geometry and appearance with per-instance picking. Bound caches by backing bytes as well as counts. Use transient interaction-only detail reduction if needed, restoring full detail at rest and retaining exact picking, measurement and export. Check clipping, transparency, mirrored transforms, face IDs and second-view ownership.

## Suspected problems requiring browser evidence

| ID and rating | Evidence and uncertainty | Verification, remedy and risk |
|---|---|---|
| S1 · High impact, medium confidence, M | `workers/geometry.worker.ts:48–63` chains closures holding events. The sender packs before enqueue. `lib/geometryWorker.ts:201–211,225–244` can leave aborted promises unsettled and let work finish if another request waits or cached work must complete. An unreachable pending promise is collectible. | Burst 30 previews behind a slow operation. Track queued bytes, listener roots and stale completions. Coalesce replaceable previews before packing and bound in-flight bytes. Preserve ordering and existing cancellation semantics for callers. |
| S2 · High, medium, M | STEP worker cleanup is explicit. Window fallback skips checkpoints. Session reuse and delayed finalizers could raise native high-water marks. Exceptions during cleanup can be absorbed (`lib/stepImport.ts:11–22`). | Compare worker, fallback and failed imports after warm-up. Track handles and allocator live bytes independently. Scope explicit releases to proven owned handles. Recycle only quiescent workers if capacity remains costly. Premature deletion risks use-after-release. |
| S3 · Medium, medium, M | A backlog of history stand-ins may outlive a closed project until idle callbacks run. Reading lazy properties during save can materialize old lists. | Switch projects with a full queue and sample survivors after drain. Track bytes by project and cancel obsolete work without invalidating reachable undo entries. |
| S4 · Medium, low, M | Shared geometry is swept across watched scenes. A missed unwatch or external scene reference could keep GPU resources or BVHs alive. No missed release was established. | Cycle hide/show, hover, second view and close 50 times. Compare resource IDs and renderer counters after sweep. Fix only reproduced ownership gaps and preserve objects still drawn elsewhere. |
| S5 · High, medium, S–M | `app/page.tsx:4262` uses Promise.all over ZIP file reads. Concurrent full buffers can overlap. Browser scheduling determines the peak. | Compare 1, 4 and 16 equal archives. Limit concurrent inspection by bytes, retaining original result order and error handling. |

## SolidCraft comparison and licensing

Inspected **tangency-labs/solidcraft** at `f2eb44bc8c6d8a12904c0599f5ece4cac6c7ea0a` through read-only Git access. This was a targeted source comparison. No reference code was executed or copied.

| Reference at that revision | Transferable idea and boundary |
|---|---|
| `crates/kernel-solidcore/src/mesh_cache.rs:1–32` | Weak record and split-line identity, tolerance and body size keys, oldest eviction, eight meshes and 96 MiB with oversized exclusions. Use identity plus complete geometry inputs and byte accounting. Tune browser limits independently. |
| `crates/doc/src/config.rs:224,288,341,433` | Arc make_mut demonstrates copy-on-write for configuration. It does not establish universal geometry sharing. Use immutable mesh ownership with explicit writes in JS. |
| `solidcore/crates/solidcore/tests/check_memo_incremental.rs:1–9` | Compare cold, warm and full geometric checks including broken neighborhoods. Apply equivalent differential testing to incremental invalidation and recompute affected dependencies. |
| `crates/kernel-solidcore/src/memory.rs:1–15`, `crates/render/src/job/host_memory.rs:1–14` | Native headroom and shared reservations. The probe returns None on wasm32. Track Layerling-owned bytes and estimates rather than assuming browser access to host RAM. |

No SolidCraft GPU reuse behavior was verified. The proposed Three.js buffer work follows Layerling’s own renderer. Native Rust ownership and kernel APIs are not drop-in replacements.

Layerling root `LICENSE` and `package.json:10` specify AGPL-3.0-only. Preserve notices and licensing, provide corresponding source when conveying covered builds and honor section 13 for modified network deployments. Installed package metadata reports Three 0.184.0 MIT, brepjs 20.32.2 and manifold-3d 3.5.5 Apache-2.0, and occt-wasm 5.27.1 `(MIT OR Apache-2.0) AND LGPL-2.1-only WITH OCCT-exception-1.0`. Preserve applicable notices, license texts and OCCT source and relinking obligations subject to the exception. SolidCraft workspace `Cargo.toml`, doc and kernel manifests, README and license files distinguish MIT OR Apache-2.0 code from separately licensed branding. Check per-file, nested workspace, vendored and asset terms before any reuse. Prefer independent implementation. No licensing changes or new runtime dependencies are required by this plan. This review did not certify distribution compliance for every transitive asset.

## Browser regression and stress plan

The sampled unit tests exercise specific invariants. `tests/perf/mesh-memory.perf.ts` supplies useful process baselines. Also inspect `tests/perf/lyl-autosave-step.perf.ts`, `lyl-autosave.perf.ts`, `large-mesh-reads.perf.ts` and `cad-edge-tool.perf.ts` before adding fixtures. The executed sample does not cover sustained browser memory, device loss, multi-realm concurrency or crash recovery. Add these as repeatable engineering checks.

### Protocol

Use the same production build, clean profile, fixed viewport 1440 × 900 at DPR 1, same machine and graphics backend per comparison. Record commit, browser and OS versions, isolation status, RAM class, acceleration, fixture checksum and counts. Include Chromium, Firefox and WebKit plus a constrained physical device. Run one warm-up and five fresh sessions per case. Measure both cold and warm kernel paths. Use deterministic inputs and operation order. Capture before load, after import, after first rendered frame, during each operation, after commit, after close and after 30 seconds idle. Record failures and the last completed step even when the tab dies. Increase one dimension at a time and stop escalation on failure.

| Scenario | Reproducible sequence and checks |
|---|---|
| Mesh and history | Use the harness ball at 200k, 500k and 1M target triangles, then a low-sharing mesh with unique corners. Run 100 translations, 20 single-coordinate replacements, ten topology changes, undo all, redo half and branch. Compare snapshots, entry counts, packed bytes and read latency. |
| Many parts and GPU | Make 100, 1,000 and 5,000 repeated boxes, then unique dimensions. Hide 90%, orbit for 30 s, select all visible, hover 100 edges, open and close a second view. Compare draw calls, uploads and frame times with modifiers active and inactive. |
| Exact CAD | Serialize a known millimetre box with a through-hole and a 10 × 10 assembly, retaining baseline topology, volume, bounds, units and part colors. Import, fillet, export and reload 20 times. Alternate malformed STEP, cancellation, worker termination and valid retry. Compare to unmodified kernel output under existing test tolerances. |
| Persistence | Save the 11-version fixture, change one part per save 30 times, load full and current-only, then repeat with attachments. Run two tabs against the same revision, exhaust test-origin quota and interrupt before and after commit. Verify the newest committed design, backup restoration and stale-write rejection. Exercise old files with the fork and upstream readers. |
| Combined pressure | Start a large export, queue previews, cancel, autosave, switch projects and close. Repeat 50 cycles, logging unfinished promises, native handles, queued bytes, disposed resources, context loss and recovery. Compare with serial execution. |

### Instrumentation and interpretation

- **JS and external buffers.** Use performance marks, long-task observation where available, allocation sampling and per-realm heap snapshots with retaining paths. Use `measureUserAgentSpecificMemory` only if supported and cross-origin isolated. Treat its result as an aggregate. Count unique backing buffers once, even across views. Record transfer sizes at both boundaries. Use forced GC only in controlled diagnostics alongside natural-GC runs.
- **WASM capacity.** Record each accessible memory buffer byteLength by worker and kernel before and after jobs. Refresh views after growth. Count worker creation and retirement. Do not add these capacities blindly to process RSS or JS external memory.
- **Live native usage.** Count owned handles, releases, documents and checkpoint balances by job. Use allocator live/free byte counters only when exposed by a compatible diagnostic build. Handles are proxies, not byte measurements. A stable live set with a high capacity plateau suggests reuse. A rising live set after equivalent teardown warrants a retaining-path investigation.
- **GPU estimate.** Track renderer.info memory geometries and textures, calls and triangles, unique uploaded attribute/index sizes, texture formats, mipmaps and render targets per context. Separate CPU BVHs. Use frame-time p50/p95, missed frames and context-loss events. Renderer counters are counts, not VRAM bytes.
- **Storage and reliability.** Log package and expanded bytes, changed assets, quota estimate, save latency and revision acknowledged. Persist tiny test progress markers outside the design transaction. No project contents or client telemetry need leave the browser.

## Prioritized roadmap and proposed gates

These are proposed targets for review. Browser baselines remain to be collected.

1. **P0 · Reproducibility and low-risk allocation fixes.** Add the counters and differential fixtures, address F3 candidate allocation and exclusive import ownership where safe, and limit S5. Require exactly one transfer per owned input, intact fallback on failure and no stale results. Obtain five successful baseline runs per supported tier before performance comparisons.
2. **P1 · Peak reduction.** Address F1, F2, F4 and S1 with byte-limited dispatch, staged decoding, revision-only reads and bounded packing. Target at least 20% lower median peak RSS for the identical Node save fixture (about 510 MiB on this baseline) and separately 20% lower median browser peak for the matched workload. Compare same-host controls. Require no more than 10% regression in p95 save, undo and frame times. Never silently drop additional history to meet a target.
3. **P2 · Kernel and display.** Address F5, F6 and verified S2–S4. Require no unowned native handles after cleanup, no orphaned pending entries after drain and no increasing geometry or texture counts across identical post-warm-up cycles. Compare the last ten idle samples with cycles 11–20, investigating growth above 5% in retained heap or tracked live bytes. Do not require WASM capacity to shrink. Require zero unexpected tab failures or context losses on the agreed supported matrix.
4. **P3 · Optional cold history.** Only if earlier measures fall short, prototype browser-local immutable content chunks with periodic checkpoints. IndexedDB offers transactional metadata and broad support. OPFS can stage sequential large data where supported but needs explicit journaling, orphan cleanup and quota handling. Commit chunks before references, keep the last complete checkpoint until commit, recover on startup and fall back to the current path when storage is denied. Measure cold-undo p95 and write amplification before adoption. Disk cannot be the sole copy of uncommitted edits.

**Universal release gate.** Preserve browser-only operation, existing UI and workflows, current CAD kernels, file compatibility and upstream interoperability. No mandatory service, end-user installation or new permission. Require exact position and history round trips for lossless paths, unchanged CAD tolerances and file units, stable STEP topology and no missing attachments, notes, colors or plates. Run existing unit, E2E, production and static-export CI plus legacy-file tests. Prefer small independently reviewable upstream-compatible changes with a fallback for each persistence or worker change.

## Limitations and open questions

This is a targeted source audit and synthetic process study. No real customer project, browser heap trace, measured VRAM, native allocator telemetry or tab crash was available. Which realm peaks first on target devices? How often does page fallback execute? How much does IndexedDB actually materialize on each browser? Can normal idle packing keep up with rapid edits? Which inputs resist compression? Establish these before selecting thresholds or changing representation. Upstream Layerling was not independently benchmarked or tested for cross-version reads. The SolidCraft comparison covers the cited sources only.
