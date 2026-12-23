# Phase 2D.4 — Rendering memory optimization: interim source review

## Status and decision

**Investigation incomplete; no production change proposed. Keep the PR in draft.** PR #10 is merged. The reviewed fork baseline is `dc99f8230d4499f93dc340e672374d6c9c6a006c`. Its post-merge CI run [51393646072](https://github.com/radmonius/layerling/actions/runs/51393646072) was in progress when inspected. The local checkout available for execution was an older Phase 2B/2C revision; fetching the current main failed certificate verification. No certificate validation was disabled, and no benchmark was run on that stale checkout. Source review was performed against the exact baseline via GitHub. This report is not a completed performance assessment or proof that no rendering optimization is worthwhile.

## Existing evidence (not a new benchmark)

Phase 2D.1's [report](phase-2d-1-kernel-memory-profiling.md) found 88.9 MiB of reclaimable sampled JS memory after clearing the unplaced mesh cache and requesting collection, on all three profiles. At 24 replacements of 72 spheres, the 96-step workload plateaued at 13 entries, 1,422,720 vertices and 474,240 faces. This is bounded CPU-side retention, not measured GPU allocation or a leak. The earlier close simulation did not exercise React unmount, GPU teardown or painted frames. Do not assume cache clearance produces an equal RSS or VRAM saving. A cache hit/miss and recreation-cost experiment is needed before reducing its budget.

## Source-level ownership review

| Owner / baseline source | Lifecycle and existing protections | Outstanding question |
|---|---|---|
| [editorMeshCore.ts](../../apps/web/src/lib/editorMeshCore.ts), unplaced mesh cache around lines 1270–1358 | Bounded to 24 entries and 1.5 million vertices; hit moves entry to end; snapshots shape, shares vertices and copies face tuples; explicit clear | Hit rate, bytes and rebuild cost during representative edits/undo |
| [ViewportOverlays.tsx](../../apps/web/src/components/workplane/ViewportOverlays.tsx), around lines 3150–3310 | Shared geometry reference counts protect live users; eviction targets zero-user entries; limits 192 entries and 2.5 million unused vertices, including deduplicated edge geometries; eviction disposes edges, BVH and geometry; material cache limit 128, zero-user eviction; cached textures retained intentionally | Real upload churn, GPU buffer lifetime and draw reuse; vertex count does not equal byte budget |
| [viewportShapeObjects.ts](../../apps/web/src/components/workplane/viewportShapeObjects.ts), around lines 3303–3326, 3513–3608 | Shared resource lookup/reordering, acquisition and release; weak-key imported, preserved and part-colored geometry caches; separate FlushHatch overlay cache | Measure hit/miss and geometry rebuild frequency during selection, drag, history navigation and official modifiers |
| [cachedGeometryRelease.ts](../../apps/web/src/lib/cachedGeometryRelease.ts) | Cache-retained geometry noted on removal; 1.5 s deferred sweep checks watched scenes, drawn geometry and shared attributes; release calls dispose rather than discarding the reusable CPU resource; still-shared objects retry later; unwatch sweeps | Count pending entries, duration and upload behavior when shared attributes remain drawn; avoid disposing a buffer still in use |
| [WorkplaneViewport.tsx](../../apps/web/src/components/WorkplaneViewport.tsx), around lines 5575–5628 | Cancels animation and event listeners, disposes shape and helper layers, clears shape records, cleans preview overlays and viewport scene/renderer | Verify end-to-end unmount, project switching, multi-view ownership and WebGL context behavior |
| [LayerlingEditor.tsx](../../apps/web/src/components/LayerlingEditor.tsx), around lines 5197–5208 | Clears unplaced cache; schedules pruning of unused shared viewport resources after view teardown | Confirm cleanup ordering and observed retained resources after repeated actual editor closes |
| [memorySnapshot.ts](../../apps/web/src/lib/memorySnapshot.ts) | Deduplicated scene geometry/attributes, estimated bytes and renderer geometry/texture counts; geometryAttributeBytesEstimate and gpuBufferBytesEstimate use the same CPU array lengths | These estimates exclude unused caches, driver allocations, render targets and physical residency; do not treat them as actual VRAM |

The pinned fork includes upstream split-half cleanup (empty geometry/material replaces removed half references in renderFrame.ts) and the existing cached-geometry delayed release mechanism. A targeted check of upstream revision `0a0d9b44c154b1a15cd66c24285b81ce4e66151b` found identical cachedGeometryRelease.ts blob `1f3ece4e5d3317c64551d0cc96a128fe74f02857` and the same unplaced/shared cache limits. Other upstream files differ; this is not an exhaustive upstream diff. No upstream changes were merged. Existing safeguards should not be duplicated.

## Outstanding benchmark protocol

1. Fetch the validated baseline into a fresh checkout with working authenticated Git access. Reuse the Phase 2C SHA-verified 500k-triangle / 21-state / 11-asset fixture and Phase 2D.1 sphere replacement probe. Reuse the existing diagnostics panel and benchmark tooling; if necessary add only opt-in test instrumentation.
2. Exercise actual rendered frames (not just geometry construction) in a Chromium session with known rendering backend. Record browser/OS, hardware or software renderer, viewport size, memory limits and sampling interval. Capture JS heap, process-tree RSS separately, renderer geometry/texture counts, counted CPU attribute bytes as a GPU-upload estimate, cache hit/miss/eviction/rebuild counts and frame latency. If physical GPU memory cannot be measured, report it as unavailable.
3. Run identical selection, drag/placement changes, repeated mesh edits, 20 undo and 20 redo transitions, orbit/zoom and project switching/closure. Include simultaneous views/shared resource cases, texture-bearing shapes and geometry modifier previews. Sample before and after normal deferred sweeps, idle, project close and optional test-only GC. Track actual upload/dispose events in a probe; do not force GC in production.
4. Compare cache-enabled baseline with controlled candidate changes (e.g. byte-aware budgeting or cleanup only where evidence warrants). Preserve active resources, exact geometry and complete history. Examine cache hit rate, warm/cold rebuild latency, p95 painted frame time, resource counts and retained memory; do not infer improvement from dropping live caches alone.
5. Only after a measured benefit select an implementation and run five interleaved baseline/candidate pairs on the identical archive. Verify visuals, positions/normals, shared-reference integrity, history, project switching, cancellation and viewport teardown. Run targeted tests and hosted CI. If evidence does not justify a code change, publish measured findings without one.

## Validation status

| Requirement | Status |
|---|---|
| PR #10 merged / exact reviewed revision identified | Verified |
| Existing CPU/GPU ownership and relevant upstream safeguards reviewed | Targeted source review completed |
| Cache hit rates, frame latency, actual render teardown, GPU resource counts under workload | Not measured |
| 500k browser workload and five paired comparisons | Not run; blocked by checkout access |
| New implementation and regression tests | None; no measured candidate |
| Hosted validation | Existing PR workflow should validate this documentation branch; not a replacement for the outstanding profiling |

No source, dependencies, licensing, rendering quality, project format or telemetry changes. No Phase 2D.5 work. Keep this investigation open until the runtime measurements are completed; do not merge as a completed Phase 2D.4.
