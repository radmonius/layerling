# Phase 2D.4.1 — Upstream synchronization review

**Go for a controlled integration branch after the PR #11 decision. No-go for a direct update of main.** Difficulty is **high**. Both simulations produce the same four conflicting files. The two highest-impact risks are losing newer saves during cross-tab recovery and mixing two STEP handle owners. Resolve those before measuring speed. No measured fork optimization can be retired wholesale on the evidence here.

This is a documentation-only review. No merge, conflict resolution, package installation, benchmark rerun or Phase 2D.5 work took place. The existing [Phase 2D.4 candidate](https://github.com/radmonius/layerling/pull/11) was open and draft at pin time. Its report and code were read directly at its head. It is excluded from this branch's base.

## Pinned comparison

| Ref | SHA | Unique commits against upstream |
|---|---|---:|
| radmonius/layerling main | `dc99f8230d4499f93dc340e672374d6c9c6a006c` | 25 |
| PR #11 head | `dd0fcd184b3d22e323d03190765757b2c085dfbd` | 28 |
| henmedia/layerling main | `16dcc36ec2206f38b7f6e5696fc21d5e30ec354e` | 864 upstream-only against either tip |
| Common ancestor of each comparison | `f2755c046398d9d5ed1a570a6c4332fd2d24df96` | — |

The previous count of 854 increased by ten. This full-history checkout has a single merge base for each comparison. It is also the second parent of fork merge `89b6aad46` under PR #7. Ancestry is intact. The fork tip is an ancestor of #11. Neither the open PR nor a simulated merge was applied.

[Complete upstream commit inventory](phase-2d-4-1-commits.csv) lists each SHA once, oldest first in reversed Git log order. Merge rows have no path count. For non-merges the count is the number of paths reported by git log --name-only. Merge status, documentation/localization-only paths and tests-only paths take precedence, then first matching subject keywords in the table's remaining order. These are approximate primary themes, not risk scores. For instance, memory-related work also appears under CAD and persistence. Paths and implementation diffs guided deeper inspection. This was not a line-by-line audit of all 99,641 insertions and 11,697 deletions across 1,454 paths (595 docs, 467 tests, 367 apps and 25 others).

| Primary area | Commits |
|---|---:|
| Merge | 53 |
| Documentation and localization | 105 |
| Tests only | 45 |
| Persistence and multi-tab | 81 |
| STEP and CAD kernels | 74 |
| Interchange and validation | 46 |
| Runtime and lifecycle | 6 |
| Rendering and interaction | 93 |
| Modeling and geometry | 236 |
| Build and platform | 6 |
| Other editor and integration | 119 |
| **Total** | **864** |

## Changes worth integrating

Paths below are under `apps/web/src` unless otherwise identified. Short SHAs identify evidence in the two pinned histories. Performance claims in upstream commit messages have not been independently reproduced.

- **Persistence now spans multiple writers.** `serverDesignParts.ts`, `serverDesignMerge.ts` and `serverDesignTabs.ts` in lib reconcile attachments, notes and workplane settings with server revisions (`f0314b731`, `5273f9211`). Page and IndexedDB code protect newer edits under quota pressure (`d5ace3052`). Reopening a server card can wait up to eight seconds for a peer save, with a fallback where BroadcastChannel is unavailable (`ef71d4a19`, `ad1942450`). Separate that wait from local decode time. Inspect listener lifetime and retained snapshots with two tabs. Server-side locking and collision handling affect the Node route and PHP store (`482de5408`, `1180b238f`).
- **Geometry and CAD.** `8d00c3719` adds mesh hollowing when exact shelling is unsuitable. `f387fc7d9` refines dense STEP handling. lib/meshHollow.ts checks wall and triangle inputs, with a 500k triangle ceiling and three-million-point grid budget. This introduces field arrays and output geometry. It is a distinct workload from opening a 500k design. New eggs and cracked shells (`360363cdc`, `c42bae740`), knurled edges (`0dde3fb51`), and tag channels (`b003ebbe9`) expand the geometry corpus.
- **Reconstruction.** workers/cadModifier.worker.ts distinguishes exact and edge cache keys, checks joins and retries missed cuts. Test retries and temporary solids across failed runs, including inverted faces (`ef8479c87`, `9fce7e769`, `6c14b933f`). Sketch extrusion now uses buildExtrudedSketchSolid (`fa059c5ee`). Preserve native failure cleanup for Manifold cross-sections (`44686ce25`), split bodies (`63e46e8c7`), mesh rereads (`0b2b0656a`) and broken WASM wrap fallback (`795b6d576`). No evidence of smaller WASM capacity. Measure live handles separately.
- **Import and export.** STEP assembly consolidation retains joinedFrom and tessellation (`ded606a2e`), legacy names improve (`b27df1036`), and pole-face repair adds bounded BREP round trips (`6a8e329be`, `a1e46c5ce`). 3MF repair and missing-part notices (`424ca2099`, `5e7274bc5`, `bc852a244`) and SVG parsing (`59cc252e8`) need compatibility fixtures. Do not generalize import speed from one format.
- **Session and browser behavior.** Vase previews defer full commits, release fitted meshes and print reports, and clear stale interactions (`22722c614`, `12b2f9652`, `8a755415e`). Check undo coalescing and late callbacks after unmount. Firefox persistence behavior changes (`8b9e2622d`). Generated offline caches skip What's New illustrations (`14e5a3d6f`). This changes offline coverage independently of live Three.js memory.

## Equivalence and disposition

“Unchanged” refers to the common ancestor through the pinned upstream tip. Existing fork measurements remain the reference, not predictions for the combined application.

| Fork feature and evidence | Upstream classification | Integration decision |
|---|---|---|
| 2A opt-in MemoryPanel, memoryDiagnostics, memorySnapshot and disabled fast paths (`48a867923`) | No equivalent implementation | Retain gated counters, bounded samples, weak viewport observations and direct inactive returns. Recheck the page save boundary. |
| 2A worker telemetry and browser harness (`48a867923`, `07cb6edef`) | No equivalent implementation | Keep session checks, opt-in request fields and Vite-only probes. Extend coverage to meshHollow without unconditional payloads. |
| 2B numeric classification, allocation and transfer ownership (`d8eef7010`) | No equivalent implementation for the guard, fully equivalent inherited transfer contract | lib/geometryTransfer.ts unchanged upstream since `85c330ad0`. Upstream numberList allocates before inspecting slot zero. Retain first-value guard, Float64 packing, alias handling and raw input ownership. Late mixed inputs may still allocate. |
| 2C deferred history, shared identity and exact reconstruction (`6e00b8d3f`) | Partially equivalent implementation | Upstream lib/historyMeshRelief.ts retains older Float64 packing. Keep archivedHistoryMesh, derived mesh reuse, near-state policy and restoreV1 adoption. Full history must survive hydration and re-export. |
| 2C pending history cleanup (`2e78f2e91` in shared history) | Fully equivalent implementation | Preserve one clearPendingHistoryMeshRelief call at teardown. Do not add another idle queue. |
| 2C integrity validation and reopening (`f90290e7a`, `6e00b8d3f`) | Potentially superior digest input handling, complementary backup checks | Trial upstream digestSource with the safeguards below. Keep full reads and strict hash comparisons. No performance verdict until profiled. |
| 2C.8 bounded decompression (`1670dc7c8`) | Partially equivalent implementation | Upstream retains bounded synchronous and AsyncInflate paths. Preserve projectInflateWorker reservation, backpressure and single output, feature fallback, termination and limits. Bring in boundedUnzip metadata and name handling (`611fbb00a`). |
| 2D.1 kernel and worker profiling (`07cb6edef`, `630d5a12d`) | No equivalent implementation | Keep tests/perf/kernelProbe.mjs, idle metric reset and capacity/slot/wrapper distinction. Upstream cleanup tests complement lifecycle counters. |
| 2D.2 page STEP export scope (`83b351e84`, `bdc72ade3`) | Conflicting implementation | Same gp33-01 lineage. Consolidate tracking into one owner and retain upstream fault handling. Never nest both proxies. |
| 2D.2 plain import and overlapping reads (`83b351e84`) | No equivalent implementation | Upstream lib/stepImport.ts still uses worker-only checkpoint cleanup. Preserve page wrapper disposal, kernel identity and bystander protection. |
| 2D.3 worker wrapper disposal (`bdc72ade3`) | No equivalent implementation for explicit wrappers, fully equivalent native checkpoints | Retain release before checkpoint restoration. Native slots alone missed 300 wrappers in 100 pairs. |
| 2D.3 cancellation, multi-waiter recovery and idle release (`bdc72ade3`) | Complementary implementation | Existing queue semantics remain. Upstream adds a task (`8d00c3719`). Preserve stale reply, crash recovery and remaining-waiter tests. |
| 2D.4 unplaced sequential face cache, PR #11 only (`d0e5fd531`) | No equivalent implementation | Keep count representation for verified sequential faces, private copies otherwise. Upstream still copies tuples. Validate new group range paths before adoption. |
| 2D.4 cache and rendering lifecycle probes (`d0e5fd531`) | Complementary implementation | Preserve paired hit rates and real editor teardown probes. Keep vase cleanup. No upstream replacement for these measurements. Cause of the 745 MiB observation requires further investigation. |

## Merge rehearsal and resolutions

Git 2.56.1 returned status 1 for each merge-tree invocation. Both produced nine conflict regions across the same four paths. No simulated tree was checked out or committed. The recommendations describe a future branch.

| File and regions | Competing behavior and risk | Resolution and proof required |
|---|---|---|
| app/page.tsx (3) | Upstream imports sliceStartSafe, carries refused writes through saveProjectShapes and changes saveWithLessHistoryIfNeeded to check newerProjectShapesStored. The fork times autosave. Returning the old result can mark a superseded save current or lose newer history. | Keep both imports, upstream quota retry, database close and typed skipped/historyTrimmed/overtaken outcomes. Wrap the complete operation once with gated diagnostics, finishing in finally on every return and rejection. Avoid an extra promise when inactive. Race two writers, simulate quota exhaustion, a refused retry, supersession, absent BroadcastChannel and write errors. Reopen the winning revision and inspect recovery notices. |
| lib/lylProject.ts (3) | Tag normalization, inflation imports and packagedDesignParts overlap deferred history, worker inflation and measured export. Confusing server metadata extraction with full restore can bypass content checks or force all history into memory. | Keep normalizeTagCable, archivedHistoryMesh and relief constants, inflateBounded, MAX_DEFLATE_RATIO and projectInflateWorker. Keep packagedDesignParts separate from one gated exportLylProject calling exportLylProjectImpl directly when disabled. Validate legacy and new tags, attachments, history identity, worker failure and strict full reads. Exercise directory and content failures separately. |
| lib/projectAssets.ts (1) | Upstream digestSource (`7ec83a051`) can pass offset views directly, with a plain copy for nonlocal or shared buffers. Fork exactArrayBuffer reuses whole fixed buffers and copies slices or resizable inputs. A mismatched view hashes adjacent bytes. The automatically combined sha256Hex already calls digestSource. | Consolidate under one helper. Preserve safe fixed snapshots for resizable inputs. Check known digests for whole, offset, empty, shared, cross-realm and resizable views in Web Crypto and fallback. Compare temporary bytes and elapsed time before retiring redundant copies. |
| lib/stepExport.ts (2) | exportShapesToStep initialization and finally overlap. Upstream page-only trackBrepSolids, activeBrep, kernelAtStart and owned cleanup (`eaeb0bfb0`, `3348f0f7d`, `c81fa41a5`) meet fork stepHandleScope on both threads. Clean hunks still reference upstream tracking. Combining both can double-delete or invalidate another export. | Use one scope per operation on both threads. Reconcile every activeBrep and owned reference. Track newly created fromBREP results in withPoleFacesForFile, exclude input aliases, keep cached solids live through last use and account for getShells handles already freed in dropSpecksFromPart. Keep kernel identity checks, dispose once, preserve original exceptions and successful output. Release wrappers before worker checkpoint restoration. Never sweep page state. Test concurrent bystanders, thrown cleanup, failure midway and repeated assembly export. |

### Automatic merges needing independent review

Six more paths changed on both sides of the #11 comparison. A clean textual merge provides no lifetime guarantee.

- **components/LayerlingEditor.tsx and components/WorkplaneViewport.tsx.** Diagnostic refs and pending history and idle worker release hooks survive. Ensure new interaction cancellation refs, listeners and delayed preview callbacks cannot retain a prior project or mutate the next one. Switch projects during history relief and preview. Close one of two editors and draw the survivor. In components/workplane/ViewportOverlays.tsx new layout effects warrant unmount checks. No corresponding overhaul of shared geometry, BVH, edge, material or texture disposal was evident. Verify zero-user eviction and retained texture ownership separately from GL context teardown.
- **lib/geometryWorker.ts, lib/geometryWorkerTypes.ts and workers/geometry.worker.ts.** Carry meshHollow through task dispatch and diagnostics. The new method lacks a signal parameter. Check page fallback, text errors, invalid sizes, cancellation of adjacent requests, two waiters, worker death, stale replies and idle termination. Keep transferred buffers single-owner. Verify an active session survives cancellation of another caller and that last-user shutdown clears telemetry.
- **lib/editorMeshCore.ts (#11 only).** Upstream meshWithPileRanges, placedGroupMesh and groupedContentMesh change group assembly and ranges (`d0d998752`, `79a6e06cd`). Preserve copyCachedFaces. Compare cold and warm nested, twisted, sloped and mirrored groups, including fallback, index ranges, winding and mutation isolation. The prior 18.1 MiB cache saving applies to the #11 fixture alone.
- **Probe validity.** tests/perf/reopenBrowser.mjs, kernelProbe.mjs and renderProbe.mjs depend on source instrumentation. Check injection counts and exercise positive controls for parseJsonBytes, goToHistoryState, kernelMetrics and diagnosticView before interpreting zero samples. Confirm diagnostics-off execution stays direct. Distinguish changed code locations from lost behavior in source-based tests.

Retain both test families. Upstream audit-gp33-01-step-export and step-handles E2E exercise overlapping ownership, while fork tests also need wrapper and bystander assertions. gp33-17-project-assets-sha256, gp33-16-lyl-names, gp33-22-restore-large-shapes, gp33-53-page-and-server-file and gp34-78-zip-names complement full restore and worker tests. gp33-12-vase-cache-release and meshHollowExact cover distinct paths. Adapt obsolete source anchors only with equivalent behavioral assertions. No whole suite is superseded.

## Security and dependency delta

Only the application version changes in package.json and package-lock.json, from 1.211.0 to 1.212.0. #11 matches fork main. No dependency additions, removals or version changes across 16 direct production and eight direct development declarations and the full locked graph (219 distinct package/version pairs including optional entries). Next 15.5.31, brepjs 20.32.2, occt-wasm 5.28.0, manifold-3d 3.5.5, fflate 0.8.4 and three 0.187.0 remain pinned by the lock.

| Lock snapshot | npm production, direct and transitive | npm including development, direct and transitive | Active GitHub npm matches |
|---|---:|---:|---:|
| Fork | 0 | 0 | 0 |
| Upstream | 0 | 0 | 0 |

Both npm modes completed on both isolated locks. Development-inclusive results cover the additional development graph. GitHub's advisory API was queried once for the identical locked set in paginated batches of up to 40 package/version pairs. One historical match for development dependency picomatch 4.0.7, [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) / CVE-2026-112366, formerly high, was withdrawn 2026-11-18T15:38:56Z. No active fix requirement follows from this record.

- **Archive trust boundary.** Preserve backup checks (`60ec5f152`, `d06d216bd`, `46f122f64`) and normalized ZIP names. lylPackageFitsItsDirectory can check listed lengths and hash syntax without all asset bytes. Require actual attachment data where needed and full validateDocumentAndAssets content hashes on open. Test duplicate names, missing assets, digest mismatch, truncation, inflated length mismatch, ratio and cumulative limits with both decoders. Never reserve unchecked declared sizes.
- **Inputs and communications.** Retain 3MF and SVG parser guards, finite wall and grid bounds, cancellation cleanup and MCP message/response validation in scripts/layerling-mcp-server.mjs (`6a45cb8c5`). Treat client messages and remote files as untrusted. Changes include local cross-tab coordination and configured server persistence. No new external telemetry destination was evident in reviewed application and script changes.
- **Supply chain.** No workflow delta. docker.yml retains contents read and packages write, release.yml contents write, and ci.yml inherits defaults. Mutable action tags remain an inherited risk. No changed WASM or Liblouis runtime, new mandatory native install or licensing change identified. AGPL-3.0-only and Node >=22.18 remain. Binary diff entries comprised 179 WebP, seven 3MF and one PNG.
- **Coverage.** No dependency scanner failures. Registry results are snapshots. No CodeQL run, independent native binary audit, dynamic network capture or license certification. Package checks cannot establish absence of application or vendored vulnerabilities.

## Reproduction

Use the full SHAs above as F (fork), C (#11) and U (upstream). Run from a full repository with these objects. The review used isolated manifest copies. Neither merge-tree result belongs on a branch.

```bash
F=dc99f8230d4499f93dc340e672374d6c9c6a006c
C=dd0fcd184b3d22e323d03190765757b2c085dfbd
U=16dcc36ec2206f38b7f6e5696fc21d5e30ec354e
A=$(git merge-base "$F" "$U")
git merge-base --is-ancestor "$F" "$C"
for X in "$F" "$C"; do
  git merge-base --all "$X" "$U"
  git rev-list --left-right --count "$X...$U"
  git merge-tree --write-tree --name-only "$X" "$U" || test "$?" = 1
done
git log --reverse --format='%H|%P|%s' --name-only "$A..$U"
git diff --stat "$A" "$U"
git diff "$F" "$U" -- package.json package-lock.json .github/workflows
for X in "$F" "$U"; do
  D=$(mktemp -d)
  git archive "$X" package.json package-lock.json | tar -x -C "$D"
  (cd "$D" && npm audit --package-lock-only --omit=dev --json)
  (cd "$D" && npm audit --package-lock-only --include=dev --json)
done
# For each URL-encoded comma-separated batch of locked name@version pairs
# gh api --paginate "advisories?ecosystem=npm&affects=$BATCH&per_page=100"
```

## Integration plan and release gates

1. **Prefer a controlled full merge.** Decide #11 independently. Record the resulting baseline and rerun the ancestry and conflict checks if it changes. Pin the assessed U or review any later delta first. Use a new disposable integration branch and a true two-parent merge. Keep ancestry through the final PR. Squashing the integration loses that relationship.
2. **Stage validation by subsystem.** Resolve persistence and archive contracts together, then handle ownership, worker dispatch and rendering. Review each as a separate diff against both parents. Stop on divergent outcomes or invalid instrumentation. Splitting hundreds of interdependent commits across landing branches complicates attribution and can separate fixes from tests.
3. **Selective adoption only for a demonstrated blocker.** If a critical compatibility failure cannot be isolated in the full merge, defer it and document any urgent backport with original SHA, dependencies and regression evidence. No such need is established here.

| Future gate | Evidence needed before approval |
|---|---|
| CI and security | Clean npm ci, npm run typecheck, npm run build and npm run export. Run all six unit and nine E2E shards, archive, worker, SVG, 3MF, MCP, store and recovery security regressions. Repeat dependency checks. Track skipped and failed tests separately. |
| Persistence | Current and legacy projects, local IndexedDB and server mode, two tabs, quota recovery, delayed saves, interrupted reads and offline reopen. Compare metadata, attachments and every history state after resave. Exercise Chrome and Firefox. |
| Memory and geometry | Verify the 500,000-triangle fixture SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`, 11 distinct assets and 21 states. Compare exact Float64 coordinates, topology and sharing through 20 undo and 20 redo transitions. Time cold/repeat open, usable editor, first and repeated navigation, save and close. |
| CAD and workers | 100 consecutive STEP export/plain import pairs separately on page and worker. Require zero unintended remaining slots and wrappers in the isolated workload. Include XCAF assemblies, exact dimensions, malformed input, concurrent operations, exceptions, cancellation, multiple waiters, crash fallback, recovery and idle release. Track WASM capacity separately from live allocations. |
| Rendering and diagnostics | Repeat #11 cache hit/miss, sequential and indexed fallback, eviction and two-editor tests. Record heap after close, active contexts, GL creation/deletion, draw correctness, upload traffic and texture lifetimes. Check disabled paths and positive controls with diagnostics enabled. |

Run at least five interleaved baseline/candidate browser pairs per comparative workload, alternating starting order on the same host, browser, fixtures and build settings. Separate local decoding from peer waits. Record individual runs, medians, ranges, JS peak and retained heap at fixed intervals, browser process-tree RSS, response times and errors. Investigate repeatable regressions and outliers before approval. No full build, test suite or benchmark matrix was run for this documentation review.

## Proposed roadmap after integration

| Phase | Disposition and open question |
|---|---|
| 2D.5 session lifecycle | **Retain first.** The #11 report records 745.39 MiB after short collection on one baseline run versus about 151 MiB on the other nine despite GL teardown. Cause and duration remain unknown. Compare 20 open/edit/close cycles and project switches with timed post-close snapshots. Trace React roots, timers, listeners, pending history jobs, workers, WASM lifetime and cache owners. Reduce vase-specific work to verification of upstream release. |
| 2D.6 extended stress | **Defer one million triangles** until repeated 500k cycles show stable retained memory and sufficient peak headroom. Scale in steps and respect operation-specific limits. Test repeated editing independently of maximum file size. |
| 2E history and autosave | **Retain allocation profiling, reduce coordination work.** Adopt upstream writer ordering and recovery after validation. Measure distinct meshes, history materialization, snapshots in flight, quota retries and cross-tab copies. Preserve all undo entries. |
| 2F serialization and export | **Retain peak-memory work.** zipAsync still materializes files. Separate input, serialized, compressed and download lifetimes. Reduce duplicate digest and listing work only if view safety and measured gains hold. Metadata extraction alone does not solve large exports. |
| 2G reassessment | **Retain.** Rebaseline the integrated editor, compare prior workloads and new formats, and check browser variability, security and correctness before closing any remaining issue. |

**Decision.** Proceed to planning a separate synchronization PR after #11. Block adoption until the combined ownership and persistence contracts and the validation gates above are proven. No evidence yet supports removing an entire optimization phase or treating the post-close sample as a confirmed leak.
