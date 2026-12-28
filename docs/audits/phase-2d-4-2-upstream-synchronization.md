# Phase 2D.4.2 — Controlled upstream synchronization

## Scope and provenance

[PR #13](https://github.com/radmonius/layerling/pull/13) integrates the [reviewed inventory](phase-2d-4-1-upstream-review.md) on `sync/upstream-phase-2d-4-2`. Use a merge commit for final integration to preserve upstream ancestry.

| Revision | SHA |
|---|---|
| PR #11 merged | `f70d570b962841b67797f116260a6d15a1449ff5` |
| A, fork main after PR #12 | `9f1867b12712eb8394e8f193f552926c5d0c63e3` |
| Pinned upstream | `16dcc36ec2206f38b7f6e5696fc21d5e30ec354e` |
| B, two-parent merge | `9c30ad9f8fd90ae3f4c3f9a9a5984b51b7f70f15` |

Both PRs were merged before branching. Only review documentation changed between their merge commits. [Main CI](https://github.com/radmonius/layerling/actions/runs/52013474054) completed successfully. B has A and the pinned revision as its parents, in that order. There are exactly 864 upstream-only commits and the merge itself. No later upstream revision was fetched into the integration.

## Integration choices

The rehearsal and actual merge agreed on nine regions in four files under apps/web/src.

- **app/page.tsx (3).** Keep sliceStartSafe and diagnostics. Preserve the upstream quota retry, supersession callback, refused-write check, newer IndexedDB revision lookup, database close and skipped/historyTrimmed/overtaken results. The optional autosave timer finishes once in finally, including on refusal or cancellation.
- **lib/lylProject.ts (3).** Retain tag normalization, bounded inflate with ratio checks, the owned-buffer worker path and fallback. Keep packagedDesignParts for server metadata separate from the measured full export. Directory checks do not replace full import validation. Preserve asset hashes, finite-coordinate checks, lazy Float64 meshes, the eager window and shared identity across history.
- **lib/projectAssets.ts (1).** One digestSource passes whole fixed buffers directly and fixed slices as exact views. Resizable, shared and foreign storage is copied to fixed local storage. The fallback hash path remains available. A new test shrinks the backing store immediately after requesting a digest.
- **lib/stepExport.ts (2).** One stepHandleScope per operation replaces overlapping proxies. Include getShells and route final export cleanup through the same weakly tracked deleteSolid used for early disposal. Imported STEP wrappers live through writing. Filter borrowed aliases, check kernel identity, release worker wrappers before checkpoint rollback and release page energy-chain handles individually. Preserve upstream tidyUp for faults. A dropped kernel stops further cleanup against that instance. No global page sweep.

Reviewed automatic merges against both parents. LayerlingEditor and WorkplaneViewport retain gated diagnostics and weak view tracking alongside editor lifecycle changes. The worker request union, dispatcher and geometryWorker retain meshHollow, page fallback, session-aware metrics, cancellation and idle shutdown. editorMeshCore keeps the sequential face count and private tuple fallback alongside upstream group range changes. The numeric packing guard, pending history cleanup and cache limits remain intact.

## Ownership and security checks

The initial upstream group retry test expected the winning solid to survive even after worker export. That conflicts with explicit wrapper release. The revised mock snapshots deletions at write time. It requires the rejected solid to be gone, the winner to be live at write, and the winner to be released afterward, with no duplicate IDs. The fallback path also asserts unique deletions.

- Page STEP probe, 100 consecutive exports and plain imports. Maximum native slots after export and after import were both zero. Maximum live wrappers at pair boundaries was zero. The two-solid XCAF control returned Block and Pin, nine faces and volume 10356.19449019309. Final slots and wrappers were zero.
- Worker STEP probe, 100 consecutive pairs plus one after restart. At all 202 export/import checkpoints both counts were zero. Cancelling one of three queued exports preserved the other two and their 12 and 24 mm widths. Idle release succeeded. OCCT capacity stayed at 128 MiB in both probes. Live native bytes are unavailable. Geometry hashes matched the earlier Phase 2D.2 and 2D.3 controls.
- Only the root application version changed in the manifest and lock, 1.211.0 to 1.212.0. Production and development-inclusive npm lock audits each reported zero vulnerabilities. A paginated GitHub npm advisory query in batches of 40 across 219 locked name/version pairs found one withdrawn high-severity match, GHSA-fc5q-39xc-vjpf / CVE-2026-112366 (withdrawn 2026-11-18). No active match. These checks cover published package advisories, excluding independent assessment of native binaries.

## Paired browser experiment

Linux, four CPU quota cores, 32 GiB cgroup, Node 24.22.3 and Chromium 156.0.8078.79. Identical dependencies and Phase 2C fixture, SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`, 500,000 triangles, 21 states and 11 mesh assets. Five alternating pairs, each run in a fresh profile. A1 overlapped the end of local tests. Report all samples including outliers. Vite development builds and host scheduling limit timing comparisons.

Memory in MiB. Peak JS is the highest heap sample over three opens. RSS sums the browser process tree at 50 ms intervals during opening and may double-count shared pages. Retained is JS heap after the harness packs history and requests collection. All timing columns are milliseconds. Ready includes display geometry construction on the cold open. Repeat average uses opens 2 and 3. Navigation columns sum each 20-step sweep without drawing. Percentages for sub-millisecond navigation totals are omitted because of clock resolution.

| Run | Peak JS | RSS | Retained | Cold | Ready | Open 2 | Open 3 | Repeat avg | Undo | Redo | Undo 2 | Redo 2 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| A1 | 1351.3 | 1959.5 | 437.8 | 5873.8 | 6028.3 | 3477.8 | 3634.9 | 3556.4 | 243.9 | 0.1 | 0.0 | 0.2 |
| B1 | 1465.5 | 2065.5 | 439.5 | 3930.9 | 4320.6 | 3173.4 | 3525.9 | 3349.6 | 103.5 | 0.3 | 0.1 | 0.2 |
| B2 | 1504.3 | 2131.9 | 439.5 | 3402.0 | 3562.3 | 3327.5 | 3139.1 | 3233.3 | 124.5 | 0.3 | 0.0 | 0.1 |
| A2 | 1482.0 | 2110.2 | 437.9 | 3357.7 | 3443.5 | 3483.0 | 2890.7 | 3186.9 | 115.5 | 0.2 | 0.0 | 0.1 |
| A3 | 1433.4 | 2038.6 | 437.9 | 5608.6 | 5726.9 | 3232.3 | 2952.2 | 3092.2 | 457.2 | 0.1 | 0.1 | 0.1 |
| B3 | 1353.1 | 1945.4 | 439.5 | 5446.0 | 5565.4 | 3139.0 | 3551.0 | 3345.0 | 197.4 | 0.1 | 0.1 | 0.2 |
| B4 | 1435.4 | 2066.5 | 439.5 | 2954.9 | 3086.5 | 3299.9 | 2998.2 | 3149.0 | 155.5 | 0.2 | 0.1 | 0.2 |
| A4 | 1697.4 | 2336.2 | 437.9 | 4950.4 | 5047.2 | 3142.6 | 3557.8 | 3350.2 | 224.9 | 0.1 | 0.2 | 0.1 |
| A5 | 1502.7 | 2153.2 | 437.9 | 3846.9 | 4012.3 | 2528.8 | 3073.7 | 2801.2 | 112.8 | 0.3 | 0.1 | 0.2 |
| B5 | 1366.5 | 1933.4 | 439.5 | 3731.3 | 3971.2 | 3518.1 | 8031.6 | 5774.9 | 623.8 | 0.3 | 0.2 | 0.2 |
| A median | 1482.0 | 2110.2 | 437.9 | 4950.4 | 5047.2 | 3232.3 | 3073.7 | 3186.9 | 224.9 | 0.1 | 0.1 | 0.1 |
| B median | 1435.4 | 2065.5 | 439.5 | 3731.3 | 3971.2 | 3299.9 | 3525.9 | 3345.0 | 155.5 | 0.3 | 0.1 | 0.2 |
| Median change (%) | -3.1 | -2.1 | 0.4 | -24.6 | -21.3 | 2.1 | 14.7 | 5.0 | -30.9 | — | — | — |

All ten runs passed the fixture checksum, active triangle and display counts, history length and index, two complete undo/redo cycles and exact Float64 position, normal-presence/normal hash and placement checks across all 21 states. All expected phase probes fired. Median peak JS and browser RSS moved down 3.1% and 2.1% respectively, with overlapping ranges. The consistent retained difference is about 1.6 MiB (+0.4%). The larger baseline cold and first undo timings vary substantially. No general speedup is inferred.

## Repeat-open investigation

The median of per-run repeat averages rose 5.0%, with a 14.7% difference on the third open. B5 took 8032 ms on that open, another 863 ms to construct display geometry and 624 ms on the first undo sweep. One lazy step accounted for 445 ms. Heap fell from 1367 MiB at decode to 1023 MiB by history hydration, consistent with collection during this interval. This does not prove what caused the stall. The diff preserves the bounded inflate and deferred decode algorithms. Full reads still hash the same files and use whole fixed buffers. The new listing shortcut is outside this workload.

Three extra pairs in reverse starting order, kept separate from the five above, still showed a repeat-open penalty. The sign varied between pairs, and stalls occurred in both arms. Labels restart for these controls.

| Run | Peak JS | RSS | Retained | Cold | Ready | Open 2 | Open 3 | Repeat avg | Undo | Redo | Undo 2 | Redo 2 |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| B1 | 1367.1 | 2042.4 | 439.5 | 3362.2 | 3452.8 | 3725.5 | 3541.2 | 3633.3 | 147.4 | 0.3 | 0.0 | 0.3 |
| A1 | 1335.4 | 1960.3 | 437.9 | 5586.4 | 5692.2 | 4092.0 | 3469.5 | 3780.8 | 645.5 | 0.3 | 0.2 | 0.2 |
| A2 | 1352.5 | 1968.6 | 437.8 | 3464.9 | 3639.5 | 3356.4 | 2520.1 | 2938.2 | 215.3 | 0.2 | 0.1 | 0.1 |
| B2 | 1071.4 | 1787.9 | 439.5 | 5116.3 | 5238.7 | 3584.8 | 2990.1 | 3287.4 | 112.2 | 0.3 | 0.1 | 0.2 |
| B3 | 1435.0 | 2034.4 | 439.5 | 7049.3 | 7305.1 | 5717.2 | 3606.9 | 4662.0 | 350.4 | 0.2 | 0.0 | 0.1 |
| A3 | 1349.8 | 1936.3 | 437.8 | 5956.7 | 6209.7 | 3633.6 | 2606.3 | 3119.9 | 174.6 | 0.2 | 0.0 | 0.3 |
| A median | 1349.8 | 1960.3 | 437.8 | 5586.4 | 5692.2 | 3633.6 | 2606.3 | 3119.9 | 215.3 | 0.2 | 0.1 | 0.2 |
| B median | 1367.1 | 2034.4 | 439.5 | 5116.3 | 5238.7 | 3725.5 | 3541.2 | 3633.3 | 147.4 | 0.3 | 0.0 | 0.2 |
| Median change (%) | 1.3 | 3.8 | 0.4 | -8.4 | -8.0 | 2.5 | 35.9 | 16.5 | -31.5 | — | — | — |

### Timing controls

Three additional pairs (AB, BA, AB) timestamped the existing reopenMark checkpoints with performance.now() relative to each open in a disposable copy of tests/perf/reopenPage.ts. Record the most recent timestamp for each named stage, ignoring timer samples. The first pair overlapped a separate upstream frame control. Each row below is a repeat open in ms. Columns span start to expanded, expanded to hash, hash to last decode and last decode to loaded. They include scheduling and any GC in the interval. The decode interval includes restoration up to the last mesh. These probes cannot isolate a single function.

| Run and open | Expand | Parse/validate/hash | Restore through decode | Finish | Total |
|---|---:|---:|---:|---:|---:|
| A1 2 | 2309 | 650 | 784 | 1113 | 4856 |
| A1 3 | 1470 | 988 | 470 | 218 | 3145 |
| A2 2 | 2845 | 654 | 2014 | 180 | 5693 |
| A2 3 | 1457 | 518 | 970 | 166 | 3111 |
| A3 2 | 2058 | 474 | 612 | 212 | 3356 |
| A3 3 | 1575 | 499 | 506 | 157 | 2737 |
| A median | 1816 | 584 | 698 | 196 | 3251 |
| B1 2 | 1725 | 506 | 1501 | 174 | 3905 |
| B1 3 | 1862 | 518 | 1035 | 242 | 3657 |
| B2 2 | 2410 | 752 | 1464 | 183 | 4810 |
| B2 3 | 2834 | 1228 | 2155 | 204 | 6422 |
| B3 2 | 1313 | 452 | 784 | 161 | 2711 |
| B3 3 | 1886 | 515 | 913 | 167 | 3482 |
| B median | 1874 | 517 | 1250 | 178 | 3781 |

Median restore-through-decode time rose from 698 to 1250 ms. Expansion changed by 58 ms, while validation and finishing medians decreased. The mesh decoder, hot-window selection and lazy reconstruction are unchanged from A. The load path still validates actual byte lengths, digests and finite coordinates. Large within-open heap drops occurred in both arms. To check sensitivity to collection timing, a final browser-only control used BA then AB, adding a pause, two test GC calls and a pause after clearing the project before each timed repeat. Every archive and history check remained enabled. No forced collection was added to the application.

| Run and open | Expand | Parse/validate/hash | Restore through decode | Finish | Total |
|---|---:|---:|---:|---:|---:|
| A1 2 | 2048 | 521 | 1193 | 194 | 3955 |
| A1 3 | 2366 | 1172 | 593 | 205 | 4336 |
| A2 2 | 1203 | 490 | 843 | 136 | 2672 |
| A2 3 | 1122 | 444 | 703 | 219 | 2488 |
| A median | 1626 | 506 | 773 | 199 | 3314 |
| B1 2 | 1166 | 577 | 536 | 161 | 2440 |
| B1 3 | 1428 | 468 | 393 | 240 | 2528 |
| B2 2 | 1092 | 468 | 921 | 152 | 2633 |
| B2 3 | 1418 | 495 | 400 | 167 | 2480 |
| B median | 1292 | 482 | 468 | 164 | 2504 |

With that intervention, median repeat time was 3314 vs 2504 ms and the restore interval 773 vs 468 ms. The reversal supports sensitivity to GC or scheduling. Two pairs cannot exclude an upstream contribution under normal memory pressure. No evidence here justifies changing reconstruction, weakening validation or adding production GC. Keep normal repeat-open latency as a review concern.

## Rendering and lifetime

One additional full rendering profile per arm, using ANGLE SwiftShader at 900 × 356. These controls overlapped local tests and are for correctness and resource counts only. The last cold and translated sphere digests match exactly. Reclaimable heap for 13 sphere entries was 70.798 vs 70.801 MiB, with 1,422,720 vertices, zero retained face tuples and 59 evictions on both. CPU hits were 74/153 on each including all 72 immediate translations. Shared geometry was 3/7 on both, shared material 33/38 vs 34/38. Painted and imported factory lookups had zero hits (2 and 21 misses respectively per arm).

After the idle wait no releases were pending. Final buffer creation/deletion counts balanced at 1131/1131 in both. Both recorded 115 texture creations and 103 deletes, consistent with the four Three.js fallback textures per context traced on #11. All three contexts reported loss in each run. No pending releases, watched scenes, live shared cache entries or editor hooks remained. Final sampled JS was 151.3 vs 156.4 MiB. Physical VRAM and long-term retention cannot be inferred.

The large design at open and after 20 undos and 20 redos had identical RGBA hashes across both arms. Initial, surviving-view and split-preview frames in the smaller painted-box and ruler scene differed between A and B. Upstream changes include depth ordering for flush faces and material reuse.

A third control used the pinned upstream tree with only the rendering harness copied in, snapshot collection stubbed out and the workload stopped after split preview. The first dynamic module load failed. Retrying with a separate Vite cache produced byte-identical RGBA digests to B for all three changed frames, confirming they match upstream rendering.

## Regression evidence

- TypeScript passed locally. Of 295 focused tests, 293 passed on the first invocation. The STEP lifetime assertion described above passed after correction. The local gp33-53 storage-refusal test initially opened the server version instead of retaining the expected copy during concurrent browser work. It passed in isolation and then the entire 76-case page/server suite passed unchanged. The test combines simulated timers with real packing and module loads. The first failure remains unexplained. Recheck quota races if it recurs.
- The focused STEP and asset rerun passed 19/19. A further overlapping selection of 33 tests passed, including save retry, reopening, diagnostics panel, geometry packing and wrapper cleanup. Coverage includes malformed and oversized archives, invalid hashes, cancellation, retries, aliases, recovery and concurrent ownership. Counts overlap and should not be summed.
- [Hosted CI on B](https://github.com/radmonius/layerling/actions/runs/52014080729) passed all 17 jobs including TypeScript, six unit shards, nine E2E shards, production build and static export. See the PR checks for the subsequent documentation-only commit.

## Recommendation

**Hold for independent review.** Correctness, cleanup and build checks support the integration. The repeat-open timing signal remains material in some profiles. Confirm acceptable latency with the normal harness on a second host before landing. Review the quota-refusal case and STEP disposal boundaries explicitly. No further performance changes are included.

## Reproduction

Use the [existing fixture generator](phase-2c-project-reopening-optimization.md#reproduction). Use the same Node, Chromium and installed packages in each tree. The isolated container used MEM_CONTAINER=1 for the browser harness. Leave this unset on a normal sandboxed browser host.

```bash
set -e
A=9f1867b12712eb8394e8f193f552926c5d0c63e3
B=9c30ad9f8fd90ae3f4c3f9a9a5984b51b7f70f15
U=16dcc36ec2206f38b7f6e5696fc21d5e30ec354e
git show -s --format='%H %P' "$B"
git rev-list --count "$A..$U"
git merge-base --is-ancestor "$U" "$B"
out=$(mktemp -d)
for arm in A B; do
  git clone --local . "$out/$arm"
  git -C "$out/$arm" switch --detach "${!arm}"
done
cd "$out/B"
npm ci
ln -s "$PWD/node_modules" "$out/A/node_modules"
for arm in A B; do
  (cd "$out/$arm" && npm run copy:occt && npm run copy:manifold)
done
npm audit --package-lock-only --omit=dev --json
npm audit --package-lock-only --include=dev --json
npm run typecheck
npm test -- tests/unit/{stepHandleScope,stepExport,stepImport,projectAssets,projectInflate,lylProject,geometryWorker,geometryTransfer,historyMeshRelief,meshForShapeCache,cachedGeometryRelease,memoryDiagnostics,ag9Autosave,audit-gp33-01-step-export,audit-gp33-17-project-assets-sha256,audit-gp33-16-lyl-names,audit-gp33-22-restore-large-shapes,audit-gp33-53-page-and-server-file,audit-gp34-78-zip-names,audit-gp24-04-autosave-superseded,audit-gp33-22-backups-across-tabs,audit-gp23-08-lyl-graph-limits} --maxWorkers=2
npm test -- tests/unit/{audit-gp25-02-save-retry,reopenGeometry,geometryPacking,memoryPanel,stepHandleScope,projectAssets,audit-gp33-01-step-export}.test.ts --maxWorkers=2
fixture=/tmp/layerling-2b1
sha256sum "$fixture/fixture.lyl"
run_probe() { node tests/perf/reopenBrowser.mjs "$fixture" "$@"; }
(cd "$out/A" && run_probe --rendering >"$out/renderA")
run_probe --step-page >"$out/step-page"
run_probe --step-worker >"$out/step-worker"
for arm in A B B A A B B A A B; do
  (cd "$out/$arm" && run_probe >>"$out/$arm.jsonl")
done
run_probe --rendering >"$out/renderB"
for arm in B A A B B A; do
  (cd "$out/$arm" && run_probe >>"$out/$arm.extra")
done
```
