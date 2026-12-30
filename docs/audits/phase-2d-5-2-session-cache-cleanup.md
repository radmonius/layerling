# Phase 2D.5.2 — Session and measurement cache cleanup

## Scope and decision

PR #14 merged as `65f5bf4ac26e68df9d9b7815da682e1cfc5134ce`. Its [post-merge CI](https://github.com/radmonius/layerling/actions/runs/52623230947) passed before this branch was created. This investigation builds on the [overlap review](phase-2d-4-4-upstream-memory-overlap.md) and [renderer investigation](phase-2d-5-1-renderer-listener-cleanup.md).

**Baseline before application edits.** On the unmodified application, a local two-cycle Chromium pilot retained 64 measurement keys and 512 strokes after the first close. After another 64 measurements, project switch, close and test collection, 128 keys still referenced 1,024 strokes including 18.75 MiB of brush path and normal coordinates. Three adapted upstream weak-reference tests failed on main with stale paint in imported projection bounds, measured reaches and unplaced mesh keys. Repeating the pilot after the change left zero strokes in those sampled strong stores and zero cross-shape entries after switch and close. Collected page heap went from 191.2 to 150.3 MiB in this pilot. The paired results below are the primary comparison.

### Why these three caches

- `ViewportOverlays.tsx` keeps a strong 256-entry cross-shape list for moved bodies, a WeakMap for live shapes and another weakly keyed projection cache for imported meshes. Both comparison paths already ignore paint. A live imported mesh can keep a previous painted shape reachable via its projection key. A single brush stroke can contain 400 points and 400 normals.
- Adapted [3fbca5e57](https://github.com/henmedia/layerling/commit/3fbca5e5754e71fa49fd6d6a04b0093645a4cfe1). A painted projection or reach key is shallow-copied without paint. Unpainted shapes keep the fast path. `editorMeshCore.ts` drops paint from the existing unplaced key copy. The Phase 2D.4 compact sequential faces, vertex limit and independently mutable output tuples are unchanged.
- `LayerlingEditor.tsx` releases only the strong list in effect cleanup on project ID change and unmount. This uses the already imported module directly. The list is shared, so another open editor may miss on a newly translated copy. Its live-object lookup, previously returned vectors, geometry and source paint stay valid. Clearing references is synchronous and idempotent. No shared buffer, native handle or renderer is disposed. The Phase 2D.5.1 listener cleanup and existing paint, worker and history release paths remain intact.

### Alternatives reviewed

Targeted source review through upstream `a3d991935e05840c44a200a04752fe7838870cf3`, without merging upstream.

| Option | Evaluation |
|---|---|
| [d8ee84b7f](https://github.com/henmedia/layerling/commit/d8ee84b7ff17dabc84d54d10f6c3042628919917) session registry | Suitable for multiple lazy owners. It holds module callbacks strongly and operates within its own JS realm. A page call cannot clear a worker's maps. One already imported owner needs no registry or delayed sweep. |
| Geometry and BREP budgets | The later `3d433d0954` raises several budgets to 96 MiB. Chain mesh views use byteLength and BREP strings use twice their length, an estimate. The fork currently keeps up to six chain geometry entries and thirteen BREP strings. The upstream helper retains even an oversized newest entry. The combined maps have no aggregate bound. `0b751a3816` handles Float64 vase views. This workload did not exercise energy chains or vases, so no rebuild or memory evidence justifies adopting those limits. |
| Image budgets | The upstream own-image limit is 16 MiB. At the fork's 512-square standard image size five 8-bit grey images total 1.25 MiB before metadata. Larger decoded inputs can behave differently. No evidence here supports more frequent image eviction. |
| Other follow-ups | `525f7e568a` replaces the reach list with buckets and a 1,024-entry LRU. Maintaining more strong entries is unnecessary for this test. `bd326b8ab` concerns painted meshes and `40bc2ef09f` concerns serialized CAD signatures. Neither is needed to release stale measurement keys. |

## Experiment

[Five hosted pairs](https://github.com/radmonius/layerling/actions/runs/52624711671) used one Ubuntu runner per pair, two sequential fresh Chrome profiles with software WebGL, AB for odd pairs and BA for even pairs. A is `e56039ed19fb2c9b3629031a59fdb64d1a248305` (main plus probes), B is `9f71766c57526f93eb52ca9521852da677076ec7`. No workflow changes ship on the PR branch.

- The existing session driver runs 20 open/edit/close cycles per profile with four simultaneous second-view tests and four in-place switches. Cycles 10 and 20 open the same 500,000-triangle, 11-asset archive. These imported meshes bypass the ordinary measured-reach list, so the archive alone cannot demonstrate the fix.
- In cycles 1 and 2 a test-only workload calls the actual measurement function for 64 distinct tilted cylinders per cycle with eight normalized 400-point brush strokes each. Each first lookup is followed by five moved and unpainted copies with checked bounds. Cycle 6 repeats cycle 1 dimensions after closure. These synthetic paint-heavy objects are passed directly to measurement and allowed to die. They are not saved as document history or drawn. Active history can legitimately own paint for longer.
- The probe counts each unique stroke once across the strong measurement and unplaced mesh lists. Path and normal payload uses three eight-byte numbers per vector. This logical size excludes object overhead, other geometry, shared caches and weak maps. Weak-reference tests separately cover the imported path. Retention tests use GC only in test processes.
- Heap is sampled page usedJSHeapSize, including batch endpoints, so short peaks can be missed. RSS sums Chrome and children about every 50 ms and may double-count shared pages. The RSS peak includes the final shared-resource control. Rendering times include React, frame scheduling and synchronized pixel readback. Neither RSS nor heap measures physical GPU memory. Collection follows idle at cycles 5, 10, 15 and 20. Cycle 10 also collects shortly after close. Cycle 20 idles naturally for a minute first.

## Results and recommendation

**Recommend merging after independent review and green CI.** On this paint-heavy workload, final collected heap fell from 143.0 to 101.9 MiB (41.1 MiB, 28.7%). All five pairs showed the reduction. The cost was about 19 ms more to remeasure 64 shapes together after reopening. No sustained peak RSS benefit was demonstrated. This is a targeted improvement for stale shape data, with no estimate for ordinary unpainted designs.

### Retention and reconstruction

The following outcomes were identical across all five Chrome 159 pairs.

| Measure per session | A | B |
|---|---:|---:|
| Reach entries after first close | 64 | 0 |
| Stored brush vectors after first close | 9.375 MiB | 0 |
| Reach entries after in-place switch and at final close | 128 | 0 |
| Stored brush vectors after switch and at final close | 18.75 MiB | 0 |
| Initial two batches, measurement hits / requests | 640 / 768 | 640 / 768 |
| Cycle 6 revisit, measurement hits / requests | 384 / 384 | 320 / 384 |
| Overall measurement hit rate | 88.9% | 83.3% |
| Moved-copy hits | 960 / 960 | 960 / 960 |
| Reach capacity evictions | 0 | 0 |
| Unplaced mesh hits / lookups during batches | 0 / 128 | 0 / 192 |
| Unplaced mesh capacity evictions through cycle 20 | 81 | 121 |

The two 64-body batches stayed under the 256-key limit even together. The baseline kept the old paint across unrelated projects. Releasing the lookup on the candidate meant 64 cold measurements on revisit, all involving fresh mesh builds and 40 extra displacements from the unchanged 24-entry mesh cache. Median time for the first query on each of the 64 revisited bodies rose from 2.2 to 21.2 ms total (about 0.30 ms additional per body). The 960 moved-copy calls took 19.6 vs 18.1 ms total at the median. That trade-off seems reasonable at project boundaries. A synchronous bulk measurement may still exceed a 16.7 ms frame and expensive shapes could cost more. This evidence argues against lowering active-session limits.

### Individual observations

Memory in MiB. H5 and R5 are collected heap and browser RSS after cycle 5. Short is cycle 10 heap after the early collection. Idle is cycle 20 heap before test collection at 60 seconds, H20 and R20 are after collection. Peaks cover the profile. Move, undo and redo are per-profile medians in ms. Revisit and warm are summed measurement times in ms as defined above.

| Arm | H5 | R5 | Short | Idle | H20 | R20 | Peak heap | Peak RSS | Move | Undo | Redo | Revisit | Warm |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1A | 140.2 | 1821.0 | 142.4 | 907.2 | 143.0 | 1479.1 | 966.0 | 3074.4 | 88.1 | 1504.5 | 1361.6 | 1.2 | 11.3 |
| 1B | 99.5 | 1847.8 | 452.2 | 102.0 | 101.9 | 1485.5 | 1106.2 | 3245.3 | 86.8 | 1448.5 | 1306.6 | 15.2 | 12.8 |
| 2A | 140.3 | 1881.7 | 142.4 | 908.2 | 143.0 | 1522.6 | 965.1 | 3157.4 | 138.8 | 2169.6 | 1959.3 | 2.8 | 22.9 |
| 2B | 99.7 | 1787.5 | 101.5 | 102.0 | 101.9 | 1440.3 | 892.3 | 2986.8 | 141.2 | 2165.6 | 1968.9 | 21.9 | 20.2 |
| 3A | 140.2 | 1834.5 | 142.4 | 908.0 | 143.0 | 1483.3 | 965.1 | 3051.1 | 140.9 | 2237.6 | 2041.4 | 2.2 | 25.9 |
| 3B | 99.5 | 1839.1 | 101.5 | 102.0 | 101.9 | 1480.3 | 892.3 | 3073.6 | 143.1 | 2241.1 | 2189.9 | 21.8 | 22.4 |
| 4A | 140.2 | 1890.8 | 142.4 | 907.8 | 143.0 | 1529.3 | 964.8 | 3123.2 | 121.5 | 1984.4 | 1782.2 | 1.7 | 19.6 |
| 4B | 99.5 | 1801.2 | 101.5 | 866.4 | 102.1 | 1452.8 | 907.9 | 2970.7 | 124.2 | 1974.2 | 1900.0 | 21.2 | 18.1 |
| 5A | 140.2 | 1844.8 | 142.4 | 908.0 | 143.0 | 1496.1 | 908.3 | 3062.6 | 109.2 | 1623.3 | 1477.0 | 2.3 | 17.8 |
| 5B | 99.5 | 1845.6 | 101.5 | 102.4 | 101.9 | 1483.1 | 907.6 | 3152.4 | 99.5 | 1633.5 | 1508.7 | 15.9 | 15.4 |
| Median A | 140.2 | 1844.8 | 142.4 | 908.0 | 143.0 | 1496.1 | 965.1 | 3074.4 | 121.5 | 1984.4 | 1782.2 | 2.2 | 19.6 |
| Median B | 99.5 | 1839.1 | 101.5 | 102.0 | 101.9 | 1480.3 | 907.6 | 3073.6 | 124.2 | 1974.2 | 1900.0 | 21.2 | 18.1 |

Across pairs, median relative changes were +1.6% for moves (−8.8 to +2.2%), −0.2% for undo (−3.7 to +0.6%) and +2.1% for redo (−4.0 to +7.3%). Medians of paired ratios differ from ratios of column medians. Peak heap changed by −5.9% at the paired median but ranged from −7.5 to +14.5%. Peak RSS changed by +0.7% (−5.4 to +5.6%). Neither peak result is consistent. The logical vector count excludes JS containers and is not additive to the heap delta.

All ten sessions checked the archive checksum, all 21 historical placements and Float64 position/normal hashes on the reverse traversal, redo indices and exact restored endpoint. The 13 corresponding framebuffer hashes matched across arms in each pair. Large restored frames matched their opening captures. All 200 immediate closes had zero observed renderer disposal callbacks. Collected checkpoints had balanced GL buffers and zero observed live renderers, with 24 context losses per session before the control.

### Remaining anomaly

The historical 745.39 MiB post-collection event remains **unexplained**. In 1B, cycle 10 reached 452.2 MiB after short collection and 452.0 MiB after 60 seconds and collection with zero strong reach entries and zero observed live renderers. It returned to 101.7 MiB at cycle 15. The final 60-second idle samples were around 908 MiB in all A sessions and 866 MiB in 4B. All fell after collection. The much larger idle difference cannot be assigned to this cache. A future elevated-state snapshot before the next open would be necessary to identify the actual retaining path. No additional cache policy changes are supported by these readings.

## Validation and reproduction

105 focused tests passed in nine files. Application TypeScript and a separate no-emit check including the session probe passed after specifying its result array type. The three expected pre-fix failures passed on the candidate. Both npm audit runs reported zero known advisories, including no reported CVEs. These are registry results for the unchanged lockfile, with no independent binary scan.

The [isolated workflow](https://github.com/radmonius/layerling/blob/4d59f15d28805e901f7bba6cc356d1648a21e743/.github/workflows/session.yml) includes exact fixture generation, dependency setup and revision selection. Use a disposable full checkout with Node 24 and Chrome on Linux. Reuse the directory from the [fixture instructions](phase-2d-5-1-renderer-listener-cleanup.md#reproduction), including expected.json.

```bash
set -e
echo 'a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f  /tmp/layerling-2b1/fixture.lyl' | sha256sum -c -
A=e56039ed19fb2c9b3629031a59fdb64d1a248305
B=9f71766c57526f93eb52ca9521852da677076ec7
git switch --detach "$B"
npm ci --no-audit --no-fund
npm run copy:manifold
npm run copy:occt
npm run typecheck
npm test -- tests/unit/{audit-gp38-08-cache-retention,gp37-b-renderer-listeners,audit-gp34-79-reach-without-jumps,audit-gp34-79-turned-body-distances,audit-o2gp-94-scale-and-egg-sizes,meshForShapeCache,audit-gp31-04-unplaced-mesh-cache,cachedGeometryRelease,audit-gp19-28-finish-mesh-cache}.test.ts --maxWorkers=2
npm audit --json
npm audit --omit=dev --json
for pair in 1 2 3 4 5; do
  order="A B"
  if (( pair % 2 == 0 )); then order="B A"; fi
  for arm in $order; do
    git switch --detach "${!arm}"
    CHROME_BIN=google-chrome node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 --caches > "/tmp/cache-$pair-$arm.json"
  done
done
```

Use the measurements array for before/after counter deltas, rows for lifecycle checkpoints and frames for per-action times. Each hosted pair has a JSON artifact. The hosted jobs set MEM_CONTAINER=1 in isolated CI runners. Leave this unset on a normal desktop.
