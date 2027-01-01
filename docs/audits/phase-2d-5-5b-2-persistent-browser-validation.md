# Phase 2D.5.5B.2 — Persistent browser storage verification

**Proceed to scalability testing using disk-backed profiles.** The ~91 MiB per saved large project from the [previous investigation](phase-2d-5-5b-1-project-retention-investigation.md) reproduced only in temporary contexts. There is no evidence here for changing application storage, ownership, history or eviction to address that slope. Continue tracking renderer memory separately. No application changes or scalability runs in this review.

PR #20 merged at `ce39421c3cf67b219b08c4c77a409e774c761e3c`. [Main CI](https://github.com/radmonius/layerling/actions/runs/53168523899) passed 17/17. Reused the matching packaged production build `vXlDvdABt08udU5txonA4` with the same application source and dependencies. Verified build ID and production React bundle type 0.

## What changed with storage

Nine independent 40-cycle sessions ran sequentially. Values in MiB. The three differences per arm are paired within each session from setup to the last measured checkpoint before restart.

| Scenario | Saved projects | IndexedDB median start → end | Browser-private increases in run order | Median increase per new large project |
|---|---|---|---|---|
| Temporary, add four | 2 → 6 | 0.4 → 321.5 | 366.23, 365.11, 365.84 | 91.46 |
| Persistent, add four | 2 → 6 | <0.1 → 321.2 | 2.34, 6.20, 1.24 | 0.59 |
| Persistent, reopen one four times | 3 → 3 | 80.2 → 80.7 | 1.84, 4.03, 1.86 | No additions |

Both growing arms stored ~80 MiB per new project. Switching to disk-backed storage removed over 98% of the median browser-private increase. The temporary arm stepped up at imports and held steady between them. With persistent storage the same data survived a fresh process with low browser-private memory. The private profiles' IndexedDB directories occupied about 322 MiB for the growing arm and 81 MiB for the fixed arm on disk.

This strongly implicates Chromium's nonpersistent storage path. The quota estimate and process memory are different measurements. The difference between 80 and 91 MiB cannot be assigned exactly to storage overhead, allocator behavior or other browser services here. No allocator traces or Chromium internal allocation tags were collected.

## Process separation and restart

Independent medians of three sessions. Browser, renderer and GPU columns are process-private memory. RSS and PSS cover the whole Chromium tree. JS and backing storage describe the page and overlap process measurements.

| Scenario | Checkpoint | Browser | Renderer | GPU | RSS | PSS | JS | Backing |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| Temporary | End | 447.9 | 461.0 | 194.2 | 1539.0 | 1253.8 | 35.2 | 91.6 |
| Temporary | Restart | 80.3 | 240.8 | 124.4 | 874.0 | 592.2 | 24.4 | 12.1 |
| Persistent | End | 87.4 | 464.0 | 194.2 | 1186.5 | 900.7 | 35.3 | 91.6 |
| Persistent | Restart | 82.5 | 239.2 | 121.0 | 871.7 | 588.2 | 28.0 | 11.3 |
| Fixed | End | 87.6 | 454.6 | 202.0 | 1164.4 | 879.7 | 34.7 | 91.6 |
| Fixed | Restart | 82.3 | 239.3 | 121.1 | 868.8 | 585.5 | 27.8 | 11.3 |

[Individual checkpoints](phase-2d-5-5b-2-persistent-browser-validation.csv) include GPU RSS and weak history/mesh marker counts. The current and alternate columns indicate whether the last large design was found in the corresponding React state map. Storage estimates come from navigator.storage.estimate and project counts from IndexedDB getAllKeys on the projectShapes store, avoiding value reads. Process roles use the existing Linux ps and smaps_rollup sampler with the browser PID obtained from CDP. RSS double counts shared pages. PSS apportions them.

### Stability with three saved projects

All sampled fixed-count checkpoints had three projects. Compare like-for-like large switches after diagnostic collection. Setup includes a freshly imported seed with temporary buffers still live.

| Cycle | Browser private | Renderer private | Tree RSS | JS | Backing |
|---|---:|---:|---:|---:|---:|
| 10 | 86.0 | 359.8 | 1044.1 | 38.0 | 91.6 |
| 20 | 86.7 | 417.1 | 1133.2 | 33.8 | 91.6 |
| 30 | 87.0 | 442.9 | 1152.0 | 34.4 | 91.6 |
| 40 | 87.6 | 454.5 | 1164.3 | 34.6 | 91.6 |

Browser-private memory was broadly stable. Renderer-private growth slowed from +57 to +26 to +12 MiB per interval. Small-project checkpoint RSS at cycles 25 and 35 was 1089.7 and 1089.6 MiB. This suggests reuse between imports. Four large opens do not prove a long-term plateau. Keep renderer-private, GPU and live history measurements in future comparisons.

At 60 seconds before diagnostic collection a history marker survived 10/12 temporary, 8/12 persistent and 8/12 fixed switches. After collection the counts were 3/12, 1/12 and 1/12. All five surviving histories coincided with a React alternate holding the entry after the current map released it. The three temporary cases cleared by the next five-cycle checkpoint. The two others were at cycle 40, so their lifetime without restarting remains unknown. No sample held more than one marked history. This bounded observation can materially affect renderer and RSS readings but does not track the browser-private staircase.

## Correctness and controls

- All 360 cycles completed. Each session exported and reimported a painted project backup, checking both shapes, paint and four history entries. Every small edit exercised undo and redo. The two small designs retained their final edits and paint across all six persistent browser restarts.
- Each large operation tested 20 → 19 → 20 with the normal editor callbacks. For full-content verification the driver separately read all 21 entries per saved large design, checking translation, triangle count and SHA-256 of Float64 positions and available normals. All 15 persistent large projects passed after restart, with exact saved key sets preserved. All 12 temporary large projects passed before shutdown. The new temporary contexts had one fresh blank design and no prior keys, as expected. Reading every entry outside the measurement window avoids hydrating deferred meshes during sampling. This complements the previous full bidirectional navigation test.
- The standalone controls run also passed autosave reload, two-page paint preservation, STEP download, worker fault recovery and late-reply cancellation. Both driver files passed node --check.
- Two pilot restart failures were excluded. A bare editor URL created a seventh design. A subsequent direct restart restored another tab and the editor readiness check timed out. The final driver navigates to a blank page on shutdown, closes the context, verifies the PID changed, checks for unexpected pages and opens the same saved design by ID on disk. It leaves tab protections enabled.

## Reproduction

Linux, four CPU quota, 32 GiB cgroup, Node 24.22.3, Next 15.5.31, host Playwright 1.62.1 and Chromium 156.0.8078.79. Same origin, 1100 × 720, SwiftShader, blocked service workers, fresh profile per session, no concurrent browser runs. Use the [existing generator](phase-2d-5-1-renderer-listener-cleanup.md) to prepare fixture.lyl and expected.json. The driver requires SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`.

```bash
NEXT_TELEMETRY_DISABLED=1 npm run build
npm run start -- -H 127.0.0.1 -p 3190
# Separate bash shell in the checkout
set -e
export SESSION_PORT=3190
export SESSION_PROFILE_PARENT=$(mktemp -d "$PWD/../private-profiles.XXXXXXXX")
for tag in temporary1 persistent1 fixed1 fixed2 temporary2 persistent2 persistent3 fixed3 temporary3; do
  node tests/perf/productionSession.mjs /tmp/layerling-2b1 40 "${tag%?}" > "$SESSION_PROFILE_PARENT/$tag.jsonl"
done
node tests/perf/productionSession.mjs /tmp/layerling-2b1 2 controls
du -sh "$SESSION_PROFILE_PARENT"/layerling-*/Default/IndexedDB
```

Use a disk-backed parent directory and keep profiles and raw logs private. The isolated host used MEM_CONTAINER=1 and SESSION_BUILD_ID_FILE pointing at the matching serving checkout's apps/web/.next/BUILD_ID. Each of the 36 small cycles edits, navigates and switches. Every tenth cycle imports a fresh large design or reopens the fixed seed. Sample after 1.8 seconds, also at 10 and 60 seconds for large switches. Every fifth cycle use test-only CDP collection and sample after 500 ms. Large collection checkpoints wait for the previous entry to leave the current map. End is the cycle-40 post-collection measurement before verification. Restart is five seconds after editor readiness, before checking saved geometry. Natural idle, warmed and cold readings are distinct. No forced collection in the application.
