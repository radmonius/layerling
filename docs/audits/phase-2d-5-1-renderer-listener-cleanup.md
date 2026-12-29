# Phase 2D.5.1 — Renderer listener retention and session stability

 **Recommendation.** Merge after independent review and green final CI for the listener ownership fix. The original 745.39 MiB observation remains unexplained. No sustained session heap or RSS improvement is established.
## Scope and revisions

- Main after PR #13 was `459e6e6e18155b089c5478727650b4aab5e609cb`. The [existing overlap review](phase-2d-4-4-upstream-memory-overlap.md) was published unchanged in `b71f7cd0d6`.
- A was `20031b47b278791381692dc24a761a79cb98fa97`, main with that report and test probes only. Before patching, a local two-cycle pilot left two material callbacks at the first close and three at the next. All three disappeared after test collection. The two-view control with deliberately surviving assets was run separately.
- B was `f9bceb78fb4d74cb4f82b95927253cfb1fcb5ccf`, the selective cherry-pick of [f2e7449dc](https://github.com/henmedia/layerling/commit/f2e7449dc48d8ced1f09034f4d3963fe38cc5768). Follow-up tests cover an interrupted nested draw and correct a TypeScript signature on the probe. Cache eviction, shared ownership, deferred releases and geometry representation are unchanged.

## Ownership

Three.js 0.187.0 registers renderer-specific callbacks while drawing. A surviving material can keep its callback, the enclosing renderer and its state reachable even after context loss. In this version WebGLRenderer.dispose calls WebGLGeometries.dispose and WebGLTextures.dispose, which already detach tracked geometry and texture callbacks. Material callbacks registered by WebGLRenderer.getProgram can remain until material disposal. The existence of a listener immediately after close alone says nothing about whether its target is still rooted.

[rendererListeners.ts](../../apps/web/src/components/workplane/rendererListeners.ts) observes synchronous dispose registrations via one EventDispatcher hook. A weak renderer key selects a map of listener functions with weak target references, deduplicated by target per listener. Large target lists are pruned. A finally block restores the previous draw on nested calls and exceptions. Both the main viewport and second window track before first draw, remove their own recorded callbacks after renderer disposal, then lose the context. Shared assets are never freed by the listener helper. Existing cache release and scene unwatching still run.

The hook assumes synchronous registrations made while drawing belong to that renderer. It cannot identify arbitrary application callbacks by provenance. Keep shared application cleanup registration outside draw callbacks. The current plate and arm draw callbacks do not install shared disposal handlers. The unit tests exercise surviving external listeners, two renderers sharing the same material, texture and geometry, disposal and reuse, pruning, exceptions and both teardown sites.

## Protocol

Five [hosted pairs](https://github.com/radmonius/layerling/actions/runs/52523923297) ran on separate Ubuntu runners with the two arms sequential on the same runner, AB for odd pairs and BA for even pairs. Each arm used a fresh Chrome profile, Vite and software WebGL at 900 × 650. The separate benchmark branch carries the workflow only for this experiment. Each session included the following.

- Eighteen small editor mounts with placement edits, paint and ruler resources. Four added a simultaneous second editor, closed it and redrew the survivor. Four switched projects in place. These exercise real viewports in one page. Popup window management is outside this timing probe.
- Cycles 10 and 20 reopened the same 500,000-triangle archive with 21 history states and 11 mesh assets. The first moved back and forward one step. The last traversed all 20 undo and 20 redo transitions. Check indices, x placement, triangle count and SHA-256 of Float64 positions and normals at each undo state and the restored endpoint. Check GL errors and nonblank captures. Time synchronous edit through frame scheduling, render and pixel readback, excluding coordinate hashing.
- Record usedJSHeapSize, summed Chrome process-tree RSS sampled every 50 ms, renderer.info counts, context losses, buffer create/delete totals, weak renderer liveness and still-attached event registrations. RSS double counts shared pages and includes child processes. Neither measure reports physical GPU memory. Weak probes retain only bookkeeping and can keep dereferenced objects alive through the current job.
- Sample immediately and at 1.8 s after unmount. Large closes also sample at 10 and 60 s. The test harness alone requests two collections 80 ms apart every fifth cycle after idle. Cycle 10 additionally starts a short collection sequence after 200 ms, approximating the [old A5 window](phase-2d-4-rendering-memory-optimization.md). Cycle 20 idles naturally for the entire minute before collection. The two large cycles differ in history work and collection schedule.
- After the session, draw one intentionally long-lived textured box through two renderers. Close both, collect with the resources still owned by the test, then dispose the resources and collect again. This positive control isolates a long-lived target from ordinary cache turnover. It is excluded from session close counts.

## Hosted results

Chrome 159. Each row is one session. Memory in MiB. C10 is the short collected heap. C20 shows immediate, 60 s and post-collection heap. RSS peak includes the final control. Timings are per-session medians in ms.

| Pair | C10 | C20 now | 60 s | GC | Peak RSS | Move | Undo | Redo |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1A | 101.2 | 1029.6 | 101.7 | 101.6 | 3082.2 | 75.7 | 1270.6 | 1245.4 |
| 1B | 101.2 | 986.8 | 101.7 | 101.6 | 3312.5 | 90.4 | 1244.0 | 1184.8 |
| 2A | 451.9 | 1033.2 | 101.7 | 101.6 | 3267.9 | 80.9 | 1441.9 | 1262.6 |
| 2B | 101.2 | 1034.2 | 101.7 | 101.6 | 3002.4 | 87.4 | 1466.0 | 1402.4 |
| 3A | 101.2 | 1075.5 | 101.7 | 101.6 | 3047.4 | 128.7 | 2036.6 | 1812.5 |
| 3B | 101.2 | 867.5 | 866.3 | 101.8 | 3086.2 | 123.5 | 2028.8 | 1803.1 |
| 4A | 101.2 | 867.4 | 866.3 | 101.8 | 3033.1 | 128.0 | 2085.6 | 1872.9 |
| 4B | 101.2 | 866.3 | 866.5 | 101.8 | 2948.5 | 122.9 | 2048.5 | 1978.9 |
| 5A | 101.2 | 1034.3 | 101.7 | 101.6 | 2973.9 | 84.4 | 1500.8 | 1380.4 |
| 5B | 101.2 | 1034.1 | 101.7 | 101.6 | 3056.4 | 88.1 | 1490.0 | 1301.5 |
| Median A | 101.2 | 1033.2 | 101.7 | 101.6 | 3047.4 | 84.4 | 1500.8 | 1380.4 |
| Median B | 101.2 | 986.8 | 101.7 | 101.6 | 3056.4 | 90.4 | 1490.0 | 1402.4 |

Median page heap / process RSS (MiB). Rows describe different collection schedules.

| Cycle | Arm | Now | 1.8 s | 10 s | 60 s | After collection at 60 s |
|---|---|---:|---:|---:|---:|---:|
| 10 | A | 724.8 / 2166 | 101.2 / 1463 | 101.0 / 1375 | 101.1 / 1392 | 101.0 / 1390 |
| 10 | B | 691.1 / 2273 | 101.2 / 1497 | 101.1 / 1428 | 101.1 / 1425 | 101.1 / 1425 |
| 20 | A | 1033.2 / 2646 | 1029.7 / 2453 | 101.6 / 1439 | 101.7 / 1437 | 101.6 / 1433 |
| 20 | B | 986.8 / 2468 | 986.9 / 2463 | 101.6 / 1491 | 101.7 / 1489 | 101.6 / 1474 |

### What changed

- **Ordinary closes.** Across 100 closes per arm, A had 1–6 material registrations still attached at every immediate sample (251 summed observations, including callbacks counted on successive closes). B had zero. Neither arm had remaining observed geometry or texture callbacks. After all 20 scheduled end-of-idle collections per arm, both had zero observed renderers and callbacks, empty shared maps, no watched scenes or pending releases and balanced GL buffer creates/deletes. Context losses reached 24 per session before the control. The sampled live large scene had 14 geometries and five textures. Equal final collected heap and overlapping peak RSS ranges give no evidence of a broad memory saving.
- **Shared ownership.** Across 20 paired second-view closes, the survivor kept 44 callbacks in each arm. The closed view retained three in A and zero in B. With the control box deliberately alive, all five A sessions retained four material callbacks and two renderers after collection. B retained zero callbacks and one renderer. Releasing the box left one callback in A, zero in B and one observable renderer in both. The control runs inside a still-active test function. Its residual renderer has no established root and cannot be attributed to the tracked callbacks. The additional A renderer disappearing on resource disposal is evidence of conditional retention while a target remains alive.
- **Correctness.** All ten sessions passed archive, history, geometry and GL checks. All 13 full-frame SHA-256 hashes per session matched the corresponding arm within each pair. Both large restored frames matched their opened frames. Initial and survivor images differ within both arms, so only like-for-like states are compared. The control and tests cover concurrent renderers. Hardware GPU performance and manual visual inspection are outside this test.
- **Responsiveness.** Median within-pair changes were +4.4% for moves (−4.1% to +19.4%), −0.7% undo, −0.5% redo and −5.2% survivor redraw. Moves were slower in three of five pairs. The first large draw after mount had session medians of 570 vs 819 ms across hosts, but the median paired change was +0.14%. Pair 1 B took 1117 then 523 ms versus 530 then 596 ms on A. The other four pairs changed by −0.5% to +1.5%. This includes readback and excludes import. A single slow capture and different host speeds affect the unpaired summary. No consistent large-draw regression was isolated. Small-edit variability merits attention on hardware.
- **Idle variability.** Three final closes (4A, 3B and 4B) still showed about 866 MiB at 60 seconds and fell to about 102 MiB on collection. In 2A the cycle 10 short sample was 451.9 MiB, still 451.7 after the minute and collection, then near 101 by cycle 15. This also happened without live observed renderers. The elevated sample alone does not establish a persistent leak.

## Local follow-up on the 745.39 MiB observation

A separate Chromium 156 candidate session on the development host gave two different outcomes. These are diagnostics under variable local CPU load, excluded from paired timings.

| Close | Immediate | Short GC | 1.8 s | 10 s | 60 s | GC after 60 s | RSS immediate → collected |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 633.09 | 503.30 | 503.33 | 503.06 | 503.08 | 503.06 | 1568 → 1199 |
| 20 | 874.59 | — | 873.12 | 873.18 | 873.24 | 153.06 | 1652 → 905 |

Values in MiB. Cycle 10 had **zero** weakly observed live renderers at 609 ms, no attached draw listeners, no watched scenes or pending geometry releases, empty shared maps and balanced buffer creation/deletion. The elevated heap survived a second collection after a minute but fell to 152.75 MiB by cycle 15. Cycle 20 still had one reachable-by-probe renderer at 60 s and zero after collection. All 24 contexts had reported loss. Idle time alone is a poor proxy for reachability.

In two separate diagnostic replays I attached Chromium's private debugging pipe after the short collection at cycle 10. One ran just that large cycle, the other included the nine preceding small cycles. The page reported 149.66 and 153.03 MiB respectively. Runtime.getHeapUsage showed about 74 and 78 MiB used plus about 75 MiB of backing storage each. HeapProfiler.takeHeapSnapshot showed the WebGLRenderer constructor but no instance named WebGLRenderer in either snapshot. These were normal closes. Snapshot collection can itself affect lifetime. Neither snapshot captures the 503 MiB state or the historical A5, so neither identifies its retaining path. No snapshots or project data are published.

## Validation and decision

Application TypeScript passed. A separate probe typecheck initially flagged the generic dispatcher signature. Explicitly typing the test hook fixed it and the check passed. All 50 focused tests in 11 files passed. The [benchmarked revision's CI](https://github.com/radmonius/layerling/actions/runs/52523884478) passed all 17 jobs including six unit shards, nine E2E shards, build and static export. The [raw artifacts](https://github.com/radmonius/layerling/actions/runs/52523923297) were read via a [read-only follow-up job](https://github.com/radmonius/layerling/actions/runs/52525994904) because direct downloads returned HTTP 403 and annotations were truncated. This did not rerun or substitute measurements.

Review this narrowly as a fix for listeners on surviving assets. No application GC, new dependencies or cache policy changes. A future reproduction of elevated **collected** heap needs a snapshot of that same elevated state before the next project replaces it, alongside a matched normal close. Neither the different Chrome versions nor the altered session sequence replicate historical A5 exactly.

## Reproduction

Use Node 24 and Linux Chrome or Chromium with SwiftShader. The [pair workflow](https://github.com/radmonius/layerling/blob/71aa87ccb0b39b510855bc3832271d939dbb4e11/.github/workflows/session.yml) pins both revisions and the original generator. Run from a disposable checkout with full history. Use a sandboxed browser where available. The controlled CI runners used MEM_CONTAINER=1 for container compatibility.

```bash
git switch --detach 6e00b8d3f1a06e31e4de8a9fc85fe1ddfe91e92d
npm ci --no-audit --no-fund
mkdir -p /tmp/layerling-2b1
sed -n '182,209p' docs/audits/phase-2b-1-memory-regression-investigation.md > tests/perf/reopenFixture.perf.ts
npm run perf -- tests/perf/reopenFixture.perf.ts
mv tests/perf/reopenFixture.perf.ts /tmp/
echo 'a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f  /tmp/layerling-2b1/fixture.lyl' | sha256sum -c -
A=20031b47b278791381692dc24a761a79cb98fa97
B=f9bceb78fb4d74cb4f82b95927253cfb1fcb5ccf
git switch --detach "$B"
npm ci --no-audit --no-fund
npm run copy:manifold && npm run copy:occt
for pair in 1 2 3 4 5; do
  order="A B"
  if (( pair % 2 == 0 )); then order="B A"; fi
  for arm in $order; do
    git switch --detach "${!arm}"
    CHROME_BIN=google-chrome node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 --sessions > "/tmp/session-$pair-$arm.json"
  done
done
git switch feature/renderer-listener-cleanup
npm run typecheck
npm test -- tests/unit/{gp37-b-renderer-listeners,meshForShapeCache,audit-gp31-04-unplaced-mesh-cache,cachedGeometryRelease,ag-r20-viewportLeaks,ag37-viewportOverlays,audit-gp20-09-viewport-large-scene,audit-gp23-09-viewport-edge-budget,audit-gp26-02-viewport-preview,audit-gp14-08-transform-and-viewport-cancel,audit-gp19-28-finish-mesh-cache}.test.ts --maxWorkers=2
```
