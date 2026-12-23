# Phase 2D.4 — Rendering memory optimization

## Decision and scope

**Retain the localized CPU cache change.** Five paired runs reduced the median heap attributable to the full sphere cache from 88.89 to 70.79 MiB (18.10 MiB, 20.4%). The effect is confined to cached sequential faces. No reduction in peak browser RSS or physical GPU memory is demonstrated. The original draft's checkout problem is resolved. [PR #10 post-merge CI](https://github.com/radmonius/layerling/actions/runs/51393646072) succeeded on the pinned base.

The [Phase 2D.1 observation](phase-2d-1-kernel-memory-profiling.md) was bounded retention. The original cache copied every face tuple on insert and copied it again on each hit. Non-indexed surfaces produced by bufferGeometryToMeshData and the vase builder use sequential triples. At steady state 13 sphere entries held 1,422,720 vertices and 474,240 predictable triples. The candidate checks all triples on insertion, stores just the count if they exactly follow the sequence and otherwise preserves a private tuple copy. Every hit creates fresh mutable tuples before placement, deformation or winding reversal. The public mesh, vertex precision, imported mesh path, keys, LRU order and both limits stay unchanged.

No changes to rendering quality, shared resource eviction, deferred sweep timing, application dependencies, telemetry, storage or history. The Phase 2D.1 probe counts logical faces in either representation. The new rendering probe separately counts retained tuples.

## Source-level ownership review

| Owner / baseline source | Lifecycle and existing protections | Measurement focus |
|---|---|---|
| [editorMeshCore.ts](../../apps/web/src/lib/editorMeshCore.ts), unplaced mesh cache around lines 1270–1358 | Bounded to 24 entries and 1.5 million vertices, hit moves entry to end, snapshots shape, shares vertices and copies face tuples, explicit clear | Hit rate, bytes and rebuild cost during representative edits/undo |
| [ViewportOverlays.tsx](../../apps/web/src/components/workplane/ViewportOverlays.tsx), around lines 3150–3310 | Shared geometry reference counts protect live users, eviction targets zero-user entries, limits 192 entries and 2.5 million unused vertices, including deduplicated edge geometries, eviction disposes edges, BVH and geometry, material cache limit 128, zero-user eviction, cached textures retained intentionally | Real upload churn, GPU buffer lifetime and draw reuse, vertex count does not equal byte budget |
| [viewportShapeObjects.ts](../../apps/web/src/components/workplane/viewportShapeObjects.ts), around lines 3303–3326, 3513–3608 | Shared resource lookup/reordering, acquisition and release, weak-key imported, preserved and part-colored geometry caches, separate FlushHatch overlay cache | Measure hit/miss and geometry rebuild frequency during selection, drag, history navigation and official modifiers |
| [cachedGeometryRelease.ts](../../apps/web/src/lib/cachedGeometryRelease.ts) | Cache-retained geometry noted on removal, 1.5 s deferred sweep checks watched scenes, drawn geometry and shared attributes, release calls dispose rather than discarding the reusable CPU resource, still-shared objects retry later, unwatch sweeps | Count pending entries, duration and upload behavior when shared attributes remain drawn, avoid disposing a buffer still in use |
| [WorkplaneViewport.tsx](../../apps/web/src/components/WorkplaneViewport.tsx), around lines 5575–5628 | Cancels animation and event listeners, disposes shape and helper layers, clears shape records, cleans preview overlays and viewport scene/renderer | Verify end-to-end unmount, project switching, multi-view ownership and WebGL context behavior |
| [LayerlingEditor.tsx](../../apps/web/src/components/LayerlingEditor.tsx), around lines 5197–5208 | Clears unplaced cache, schedules pruning of unused shared viewport resources after view teardown | Confirm cleanup ordering and observed retained resources after repeated actual editor closes |
| [memorySnapshot.ts](../../apps/web/src/lib/memorySnapshot.ts) | Deduplicated scene geometry/attributes, estimated bytes and renderer geometry/texture counts, geometryAttributeBytesEstimate and gpuBufferBytesEstimate use the same CPU array lengths | These estimates exclude unused caches, driver allocations, render targets and physical residency, do not treat them as actual VRAM |

The pinned fork includes upstream split-half cleanup (empty geometry/material replaces removed half references in renderFrame.ts) and the existing cached-geometry delayed release mechanism. A targeted check of upstream revision `0a0d9b44c154b1a15cd66c24285b81ce4e66151b` found identical cachedGeometryRelease.ts blob `1f3ece4e5d3317c64551d0cc96a128fe74f02857` and the same unplaced/shared cache limits. Other upstream files differ, this is not an exhaustive upstream diff. No upstream changes were merged. Existing safeguards should not be duplicated.

## Experiment

The two test entry points are [the Vite driver](../../tests/perf/reopenBrowser.mjs) with
`--rendering` and [the browser workload](../../tests/perf/renderPage.ts). The driver injects
[lookup counters and editor hooks](../../tests/perf/renderProbe.mjs) only for this mode.
No application counters, debug ports or production GC calls were added.

- Linux, Node 24.22.3, Chromium 156.0.8078.79, ANGLE Vulkan SwiftShader, four CPU quota cores and a 32 GiB cgroup limit. The primary WebGL drawing buffer was 900 × 356 in a 900 × 650 headless window. This is a software-rendered development session. Driver VRAM, hardware frame rate and input-to-display latency are unavailable.
- Five pairs with fresh profiles, same installed packages, staged assets and harness, in order AB, BA, AB, BA, AB. A is fork main `dc99f8230d4499f93dc340e672374d6c9c6a006c`. B is `d0e5fd531d1b68a75e7166da318b995af02fb45a`. A separate baseline pilot, source review and smoke tests are excluded.
- Mount LayerlingEditor in React with a box, a face-painted box and a textured ruler. Mount a second live editor on the same inputs, close it and draw the surviving view. Exercise selection, split preview and cancellation, eight placement updates, eight camera position/zoom updates and eight resizes. These use the editor callbacks and state setters, without replaying OS pointer input.
- With the editor still mounted, clear the unplaced cache, then generate 72 distinct widths of a 96-step sphere. Immediately request each again translated. This deliberately includes 72 cold builds and 72 reuse opportunities. The mesh loop isolates CPU cost. The spheres are not uploaded to the viewport. Capture snapshots after 24, 48 and 72 replacements. Compare post-collection used heap before and after explicitly clearing **only** this cache. Two test collections separated by pauses reduce noise. This delta estimates reclaimable CPU heap, not total process savings.
- Unmount and mount another project from the Phase 2C archive (SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`, 500,000 triangles, 21 states, 11 mesh assets). Use real undo/redo callbacks and paint 20 transitions each way. Snapshot pending releases after two undos and 1.8 s later, past the normal 1.5 s sweep. Repeat after idle, unmount and test collection. This covers project replacement via remount and excludes dashboard persistence.
- For each timed update, start before the synchronous React action, wait for animation frame, invoke the production renderFrame and read one pixel to synchronize WebGL. The time includes React, scheduling and any intervening work. Full-frame captures and fixture hash checks are outside timed updates. The p95s use nearest rank over 32 small-scene updates and 40 history transitions per profile. Timings are milliseconds. Table medians are per column.
- JS is Chromium's usedJSHeapSize at stage boundaries, so sampled maxima miss transient spikes. RSS sums the Chromium process tree every 50 ms and may count shared pages multiple times. End values follow the last close and collection. Renderer counts come from memorySnapshot. Attribute bytes count unique scene attribute arrays as an upload estimate. WebGL bufferData calls and buffer/texture create/delete calls are counted independently. Their cumulative traffic excludes sub-updates and is not a live memory counter.

## Five interleaved comparisons

Memory values in MiB. Cold and warm are per-run median meshForShape times. Small p95 includes the split preview and cancellation. History p95 includes undo and redo.

| Run | Cache | Cold | Warm | Small p95 | History p95 | JS max | RSS peak | JS end | RSS end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| base 1 | 88.89 | 40.40 | 15.75 | 229.90 | 2984.80 | 1153.86 | 2546.36 | 151.47 | 959.68 |
| base 2 | 88.89 | 40.65 | 14.50 | 192.90 | 2303.10 | 1050.96 | 2449.34 | 151.48 | 964.70 |
| base 3 | 88.91 | 40.05 | 15.55 | 228 | 2847.50 | 1153.76 | 2452.98 | 151.47 | 963.16 |
| base 4 | 88.89 | 41.75 | 15.30 | 327.20 | 3033.50 | 1111.99 | 2451.95 | 151.48 | 964.18 |
| base 5 | 88.89 | 38.25 | 15.20 | 291.90 | 2961.80 | 1153.81 | 2457.66 | 745.39 | 1565.68 |
| base median | 88.89 | 40.40 | 15.30 | 229.90 | 2961.80 | 1153.76 | 2452.98 | 151.48 | 964.18 |
| opt 1 | 70.79 | 56.95 | 18.95 | 278 | 2912 | 1111.71 | 2413.30 | 151.25 | 957.91 |
| opt 2 | 70.80 | 39.95 | 15.05 | 332 | 2325.80 | 1065.12 | 2476.68 | 151.26 | 966.83 |
| opt 3 | 70.79 | 46.60 | 17.35 | 268.10 | 2477 | 1153.59 | 2483.91 | 151.25 | 968.07 |
| opt 4 | 70.79 | 50.95 | 16.10 | 294 | 2578.80 | 1153.54 | 2768.97 | 151.25 | 966.51 |
| opt 5 | 70.80 | 39.25 | 12.40 | 219 | 2450.50 | 1151.82 | 2509.58 | 151.26 | 959.62 |
| opt median | 70.79 | 46.60 | 16.10 | 278 | 2477 | 1151.82 | 2483.91 | 151.25 | 966.51 |

The 18.1 MiB reduction is stable. Sampled heap and peak RSS include much larger unrelated allocations. Median RSS peak rose 1.3%, within the run ranges. A5 still had 745.39 MiB of JS heap after the short collection window despite complete GL teardown. The other nine ended near 151 MiB. We did not establish the cause or eventual lifetime of that outlier. The candidate's advantage is localized to the populated cache.

### Timing investigation

In the primary runs, cold build and warm lookup medians were 15.3% and 5.2% higher respectively. Small-scene p95 rose 20.9%, while history p95 fell 16.4%. The upper tail of the small workload often involved the first selection or split, with a single preview per profile. History uses the imported path that bypasses this cache. These timings alone cannot isolate an implementation effect.

A separate Chromium control imported the two editorMeshCore revisions side by side in one Vite page. With editor rendering and probe transforms omitted, alternate the order over six blocks after one warm-up block. Clear both caches, request test GC and wait 150 ms before each arm. Build widths 20–35 at 96 steps, immediately repeating each at x=4. Pooled medians over 96 calls per condition were 41.65 → 30.10 ms cold and 19.05 → 10.15 ms warm. The candidate was faster in each isolated block. This control changes compilation and GC conditions and cannot predict interactive latency.

Two same-directory controls checked the apparent small-scene slowdown. These diagnostics are separate from the five primary pairs.

1. Use the same driver, ending after the first editor close. Replace only editorMeshCore.ts between runs in order BA, AB, BA. Small-scene p95s were 181, 220 and 169 ms on A versus 196, 324 and 453 ms on B. Slowest events were largely selection and preview. Cold mesh medians were 37.4/44.4/38.5 ms versus 39.2/46.1/46.7 ms and warm medians 14.8/15.7/13.7 versus 13.5/17.7/14.8 ms. One initial dynamic import failed while changing the Vite workload and was retried before collecting the six completed runs.
2. Repeat the selection-through-resize section five times per mount (160 updates per profile) in ABBA order, timing the entire meshForShape call in a try/finally within each update. Only 10 of 160 updates per profile called it. Across the 120 selection frames only four called it and each spent at most 0.5 ms there. The highest total in any candidate update was 5.9 ms during split preview. The longer-run p95s were 195.9 and 198.0 ms on A versus 178.9 and 181.4 ms on B. These results do not support attributing the short-run tail to direct cache work. Scheduling and indirect GC effects remain possible. No general responsiveness gain is claimed.
## Lookup counts and resource lifetime

Aggregate hits and misses are summed from the final cumulative counters in each arm. A lookup that does not reach a factory does not increment its counter. These are workload-specific rates.

| Cache | A hits / misses | B hits / misses | A → B hit rate |
|---|---:|---:|---:|
| Unplaced CPU mesh, entire session | 370 / 395 | 370 / 395 | 48.4% → 48.4% |
| Sphere subset | 360 / 360 | 360 / 360 | 50% → 50% |
| Shared viewport geometry | 15 / 20 | 16 / 20 | 42.9% → 44.4% |
| Shared shape material | 165 / 25 | 167 / 25 | 86.8% → 87.0% |
| Painted body | 0 / 10 | 0 / 10 | 0% → 0% |
| Weak-key imported geometry | 0 / 105 | 0 / 105 | 0% → 0% |

Each sphere pass reached the same 13-entry plateau by replacement 24, with 59 LRU evictions after 72 builds. All 72 immediate translated requests hit. The two painted lookups per run and the 21 imported lookups are a small sample. The latter count only calls to getImportedMeshCache, not draws reusing an existing object. No justification here for reducing budgets or retaining more historical geometry. There were four shared geometry removals per profile, including pruning.

- In the two live editors the shared geometry cache held four keys with six users, and the material cache three keys with eight users. After closing the second editor the surviving view had three geometry and four material users. Its textured scene still rendered and matched its reference frame. Editor teardown cleared the painted and CPU caches. Both shared maps reached zero after closing the last view.
- With the large design open the main renderer counted 14 geometries and five textures. Scene traversal counted 500,808 triangles including helpers and 42,035,572 bytes of attributes (40.09 MiB). At the first sweep checkpoint, zero to two releases were pending as timer scheduling varied. After waiting, none remained, with 14 geometries and 23 outstanding buffers. After redo one or two releases were pending. Idle restored the same counts without an explicit sweep.
- Across all mounts each run issued 1,131–1,135 bufferData calls, about 841.53 MiB cumulatively. Every created buffer had a delete call by final teardown. There were 115 texture creations and 103 explicit deletes. All three contexts reported loss on teardown. The 12-call difference is not proof of a leak, and the counters cannot establish per-texture driver reclamation. No watched scenes, active views, editor hooks, pending releases or shared cache entries survived. The tests exercise one close sequence per fresh profile, not prolonged hardware-driver pressure.
- Five full RGBA captures per profile (initial, surviving view, split preview, fixture opened and restored) matched their respective SHA-256 digests across all ten runs. Open and restored matched within each run. The final cold and translated sphere outputs each matched across runs, including Float64 vertices and all face indices. All 21 fixture states matched expected X coordinates, exact position digests and normal presence/digests on the backward sweep including the starting state. All redo indices and the final restored geometry were checked. No blank capture or WebGL error occurred.
## Reproduction and validation

Use the [Phase 2C fixture generator](phase-2c-project-reopening-optimization.md#reproduction) for fixture.lyl and expected.json. From this branch with Bash, Linux Chromium, ps and Node 24, run the following. In an isolated disposable container only, set MEM_CONTAINER=1 as in this run to disable Chromium sandboxing.

```bash
set -e
out=$(mktemp -d)
git clone --local . "$out/base"
git -C "$out/base" switch --detach dc99f8230d4499f93dc340e672374d6c9c6a006c
cp tests/perf/{renderPage.ts,renderProbe.mjs,reopenBrowser.mjs,kernelProbe.mjs} "$out/base/tests/perf/"
npm ci
ln -s "$PWD/node_modules" "$out/base/node_modules"
for dir in "$PWD" "$out/base"; do
  (cd "$dir" && npm run copy:occt && npm run copy:manifold)
done
sha256sum /tmp/layerling-2b1/fixture.lyl
for arm in base opt opt base base opt opt base base opt; do
  dir=$PWD
  if [ "$arm" = base ]; then dir=$out/base; fi
  (cd "$dir" && node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 --rendering >> "$out/$arm.jsonl")
done
# Node 22
npm run typecheck
npm test -- tests/unit/{meshForShapeCache,audit-gp31-04-unplaced-mesh-cache,cachedGeometryRelease,ag-r20-viewportLeaks,ag37-viewportOverlays,audit-gp20-09-viewport-large-scene,audit-gp23-09-viewport-edge-budget,audit-gp26-02-viewport-preview,audit-gp14-08-transform-and-viewport-cancel,audit-gp19-28-finish-mesh-cache}.test.ts --maxWorkers=2
```

Compute cache MiB from rows named retained and cleared, subtracting the latter heap from the former and dividing by 1,048,576. The maximum over rows is sampled JS. Use rss for peak process-tree memory and collected.lastRss for end RSS. The cold and warm arrays contain 72 durations each. Compare meshChecks and pixels across runs.

Web TypeScript, a separate no-emit check of renderPage.ts and 45 tests across 10 focused files passed. The added regression mutates results from both miss and hit, checks independence and compares translated, rotated and mirrored results against fresh builds. Existing shared-attribute, delayed release, preview, cancellation and teardown tests remain in place. See PR #11 for hosted validation on the final commit.
