# Phase 2C.4 — repeat-open memory investigation

## Decision

**Recommend merge after independent review, keeping the existing parallel integrity pass and idle queue lifecycle.** The local repeat-open signal is real enough to track, but neither proposed change reduced both memory metrics across hosts. No production changes are justified by this experiment. The security review's deployment caveats remain applicable. Track first-use undo and repeat opens on constrained devices separately.

| Group median change | Local peak heap | Local RSS | Hosted peak heap | Hosted RSS |
|---|---:|---:|---:|---:|
| Parallel vs main | +14.9% | +3.7% | −2.5% | −0.5% |
| Sequential vs parallel | −2.3% | −0.9% | +2.6% | +0.6% |
| Two vs parallel | <0.1% lower | +0.4% | +2.6% | +0.7% |

On the original host, parallel vs main increased both peaks in four of five blocks. The corresponding paired medians were +12.3% heap and +3.8% RSS. The hosted paired medians were −2.5% and −0.8%. Median retained heap differed by less than 1 MiB on each host. There is no evidence here of a sustained increase of the size of the transient peak. Three opens cannot establish long-term retention.

Local median repeat import rose 14.5% (paired +4.6%), versus 0.1% on the runner. The first undo sweep rose from 101.0 to 114.0 ms locally and 134.7 to 172.3 ms hosted. The hosted median worst individual step moved from 34.5 to 36.1 ms. The two-at-a-time arm had faster median repeat import on both hosts, but no consistent peak reduction and a local first sweep up to 482.1 ms. The fixture provides no frame-rate guarantee. Browser versions and host environments differ, so a host effect cannot be separated from a version effect. No pooling across hosts.

## What was compared

The [earlier investigation](phase-2c-3-synchronization-regression.md) reported +18.1% peak JS heap and +10.5% browser-tree RSS. That comparison includes all upstream changes. To isolate the integrity pass we tested four arms on each host.

| Arm | Code |
|---|---|
| M, main | Merged Phase 2C, `6e00b8d3f1a06e31e4de8a9fc85fe1ddfe91e92d`. Sequential verification interspersed with metadata checks. |
| P, parallel | [PR #5](https://github.com/radmonius/layerling/pull/5) at `3eb05d0679bf6e09485a3c2a88490828dd96972a`. All checked assets submitted to Promise.all. |
| S, sequential | P with one digest at a time, keeping the same preflight and comparison order as P. |
| T, two | P with two digest consumers sharing a cursor and storing hashes by original index. |

[Isolated driver](https://github.com/radmonius/layerling/blob/db195c8dd8681b8c49b9273eb796b4c4068a6cb1/c4.py) and [hosted workflow](https://github.com/radmonius/layerling/blob/db195c8dd8681b8c49b9273eb796b4c4068a6cb1/.github/workflows/phase2c4.yml) are on a separate benchmark branch. Both modified arms change only the digest scheduling in disposable checkouts. All 11 digests still run, all comparisons remain in document order, and validation must succeed before restoration. The current Vite checkpoint harness is identical in all arms. Main versus P estimates total integration effects. Compare S and T with P to assess scheduling.

Each host ran MPTS, PSMT, TMSP, STPM, MSTP in that order with a fresh browser profile per letter. Each block contains one session per arm. Within each host the dependencies, fixture and rendering path were held fixed. The 84,079,707-byte fixture SHA-256 was `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. It has 500,000 triangles, 21 history entries, active index 20 and 11 distinct derived meshes.

The [existing harness](../../tests/perf/reopenPage.ts) opens three times with 100 ms pauses and no forced collection between opens. After measurement it drains queued work and requests collection twice for retained heap, then walks all steps backward and forward twice, checking all states against exact Float64 digests and expected placements. No production GC request was added. Import times exclude display construction. Repeated import is the session mean of the two repeats. Undo is the first 20-step sweep. Worst step is the maximum over 80 steps per session.

Heap uses performance.memory with precise reporting, 25 ms sampling and synchronous checkpoints. RSS sums the Chromium process tree every 50 ms during opening and settling, excluding the test server and navigation. Shared pages may be counted more than once. Neither metric guarantees capture of short native peaks. Tables show medians (minimum–maximum) over five blocks. Relative changes compare medians within one host. A paired change instead takes the median of the five within-block percentages. These small samples measure one design and exclude full editor rendering and GPU upload.

## Local Linux container, Chromium 156, four CPU cores and 32 GiB by quota

| Arm | Peak heap MiB | Cold peak MiB | Browser RSS MiB | Live MiB | Cold import ms | Repeat import ms | Undo ms | Worst step ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Main | 1275.1 (1248.7–1361.5) | 771.2 (745.5–771.2) | 2001.4 (1856.2–2041.6) | 434.0 (433.9–434.0) | 3250.3 (2985.8–3583.5) | 2915.4 (2636.1–3244.8) | 101.0 (82.4–116.1) | 26.7 (20.4–28.5) |
| Parallel | 1465.2 (1103.6–1478.9) | 780.0 (771.8–798.1) | 2075.5 (1840.8–2110.2) | 434.7 (434.6–434.7) | 3190.4 (2903.5–4114.1) | 3337.8 (2542.6–3505.4) | 114.0 (97.1–138.1) | 27.7 (26.7–55.4) |
| Sequential | 1430.8 (1243.5–1568.1) | 771.8 (748.0–817.4) | 2055.9 (1867.2–2172.2) | 434.7 (434.7–434.7) | 3339.1 (2911.0–3508.0) | 3174.8 (2714.3–3265.9) | 109.0 (93.6–514.6) | 26.9 (26.4–249.3) |
| Two | 1465.1 (1293.5–1533.8) | 798.5 (771.8–850.5) | 2083.3 (1928.6–2153.2) | 434.7 (434.7–434.7) | 3073.8 (2809.8–3682.6) | 2913.6 (2734.2–3289.1) | 117.1 (94.1–482.1) | 31.4 (26.1–182.3) |

<details>
<summary>Individual sessions</summary>

| Block | Arm | Heap MiB by open | RSS MiB | Live MiB | Import ms by open | Undo ms | Slowest ms |
|---|---|---|---:|---:|---|---:|---:|
| 1 | Main | 771.2 / 1275.1 / 1069.3 | 2000.2 | 434.0 | 3583.5 / 2882.5 / 2389.6 | 82.4 | 20.4 |
| 1 | Parallel | 798.1 / 1432.1 / 1298.5 | 2075.5 | 434.7 | 2903.5 / 2872.8 / 2212.4 | 138.1 | 55.4 |
| 1 | Two | 771.8 / 1430.8 / 1229.4 | 2058.5 | 434.7 | 2809.8 / 3499.3 / 3078.8 | 94.1 | 26.1 |
| 1 | Sequential | 771.8 / 1430.8 / 1232.3 | 2050.5 | 434.7 | 2911.0 / 3172.6 / 3176.9 | 514.6 | 249.3 |
| 2 | Parallel | 771.8 / 1430.8 / 1478.9 | 2110.2 | 434.7 | 3266.4 / 3499.3 / 3286.4 | 114.0 | 35 |
| 2 | Sequential | 781.5 / 1243.5 / 1213.7 | 1867.2 | 434.7 | 3050.8 / 2994.4 / 2434.2 | 178.7 | 54.3 |
| 2 | Main | 771.2 / 1275.1 / 1131.9 | 2001.4 | 433.9 | 2985.8 / 3402.7 / 3087.0 | 101.0 | 28 |
| 2 | Two | 850.5 / 1209.1 / 1465.1 | 2097.6 | 434.7 | 3073.8 / 3283.2 / 2543.9 | 482.1 | 182.3 |
| 3 | Two | 771.8 / 1448.0 / 1478.9 | 2083.3 | 434.7 | 3050.7 / 3142.7 / 3202.5 | 117.1 | 31.4 |
| 3 | Main | 771.2 / 1275.1 / 1034.8 | 2014.3 | 434.0 | 3181.3 / 3118.6 / 3025.1 | 115.4 | 28.5 |
| 3 | Sequential | 748.0 / 1244.4 / 1396.0 | 2143.5 | 434.7 | 3374.6 / 3216.7 / 2457.2 | 93.6 | 26.4 |
| 3 | Parallel | 782.0 / 1024.9 / 1103.6 | 1840.8 | 434.7 | 4114.1 / 3465.1 / 2403.2 | 102.0 | 26.8 |
| 4 | Sequential | 771.8 / 1430.8 / 1231.1 | 2055.9 | 434.7 | 3508.0 / 3467.1 / 3064.7 | 102.5 | 26.9 |
| 4 | Two | 798.5 / 1177.6 / 1293.5 | 1928.6 | 434.7 | 3682.6 / 2913.8 / 2554.7 | 180.4 | 47.1 |
| 4 | Parallel | 771.8 / 1430.8 / 1478.8 | 2107.8 | 434.6 | 3190.4 / 3363.1 / 3647.8 | 97.1 | 26.7 |
| 4 | Main | 771.2 / 1206.8 / 1248.7 | 1856.2 | 434.0 | 3250.3 / 3214.1 / 2616.8 | 99.2 | 26.5 |
| 5 | Main | 745.5 / 1105.4 / 1361.5 | 2041.6 | 434.0 | 3406.4 / 2933.5 / 2735.1 | 116.1 | 26.7 |
| 5 | Sequential | 817.4 / 1059.3 / 1568.1 | 2172.2 | 434.7 | 3339.1 / 3484.2 / 2918.1 | 109.0 | 26.4 |
| 5 | Two | 847.5 / 1104.7 / 1533.8 | 2153.2 | 434.7 | 3461.1 / 2841.8 / 2928.4 | 100.6 | 26.6 |
| 5 | Parallel | 780.0 / 1024.9 / 1465.2 | 2075.3 | 434.7 | 3074.3 / 3654.4 / 3021.1 | 114.4 | 27.7 |

</details>

## GitHub Actions ubuntu-latest, Google Chrome 159

| Arm | Peak heap MiB | Cold peak MiB | Browser RSS MiB | Live MiB | Cold import ms | Repeat import ms | Undo ms | Worst step ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Main | 1375.6 (1341.3–1547.2) | 777.9 (775.7–828.9) | 2942.2 (2884.7–3054.2) | 413.7 (413.7–413.7) | 3594.9 (3539.6–3902.2) | 3202.2 (3126.9–3264.7) | 134.7 (130.5–171.5) | 34.5 (32.8–39.4) |
| Parallel | 1341.8 (1341.8–1513.3) | 744.7 (743.1–829.2) | 2926.9 (2880.2–3060.0) | 414.2 (414.2–414.2) | 3547.3 (3523.7–3603.8) | 3205.2 (3118.3–3226.0) | 172.3 (138.7–178.3) | 36.1 (34.2–38.0) |
| Sequential | 1376.1 (1376.1–1376.1) | 776.7 (742.6–777.1) | 2945.2 (2924.0–2951.2) | 414.2 (414.2–414.2) | 3575.1 (3533.0–3665.2) | 3173.6 (3145.0–3267.4) | 138.0 (132.7–146.9) | 33.7 (32.8–36.8) |
| Two | 1376.1 (1341.8–1376.1) | 744.3 (742.5–777.8) | 2946.7 (2902.3–2972.2) | 414.2 (414.2–414.2) | 3559.4 (3517.8–3619.1) | 3143.9 (3102.7–3181.8) | 132.9 (130.6–190.0) | 33.3 (32.4–42.5) |

<details>
<summary>Individual sessions</summary>

| Block | Arm | Heap MiB by open | RSS MiB | Live MiB | Import ms by open | Undo ms | Slowest ms |
|---|---|---|---:|---:|---|---:|---:|
| 1 | Main | 828.9 / 1018.6 / 1547.2 | 3054.2 | 413.7 | 3902.2 / 3431.3 / 3098.0 | 130.5 | 32.8 |
| 1 | Parallel | 744.2 / 1041.4 / 1341.8 | 2929.3 | 414.2 | 3531.2 / 3234.3 / 3002.3 | 172.3 | 36 |
| 1 | Two | 744.3 / 1041.4 / 1376.1 | 2955.0 | 414.2 | 3585.0 / 3236.8 / 3051.0 | 132.6 | 33.3 |
| 1 | Sequential | 776.7 / 1048.7 / 1376.1 | 2945.2 | 414.2 | 3533.0 / 3312.7 / 3034.6 | 133.0 | 34 |
| 2 | Parallel | 743.1 / 1041.4 / 1376.1 | 2926.9 | 414.2 | 3603.8 / 3351.1 / 3076.2 | 138.7 | 34.2 |
| 2 | Sequential | 743.1 / 1041.4 / 1376.1 | 2924.9 | 414.2 | 3569.6 / 3372.6 / 3093.2 | 132.7 | 33.4 |
| 2 | Main | 775.8 / 1048.2 / 1375.6 | 2942.2 | 413.7 | 3539.6 / 3239.4 / 3014.5 | 139.9 | 39.4 |
| 2 | Two | 742.5 / 1068.4 / 1341.8 | 2902.3 | 414.2 | 3559.4 / 3316.7 / 3013.8 | 190.0 | 42.5 |
| 3 | Two | 777.6 / 1075.7 / 1376.1 | 2946.7 | 414.2 | 3557.3 / 3275.9 / 3005.7 | 132.9 | 33.3 |
| 3 | Main | 778.1 / 1048.2 / 1341.3 | 2884.7 | 413.7 | 3663.3 / 3298.0 / 3019.2 | 171.5 | 35.5 |
| 3 | Sequential | 777.1 / 1075.7 / 1376.1 | 2951.2 | 414.2 | 3639.8 / 3241.3 / 3048.7 | 146.9 | 36.8 |
| 3 | Parallel | 829.2 / 1073.1 / 1513.3 | 3060.0 | 414.2 | 3567.7 / 3363.3 / 3088.7 | 142.1 | 37.9 |
| 4 | Sequential | 742.6 / 1041.4 / 1376.1 | 2924.0 | 414.2 | 3575.1 / 3372.8 / 3162.1 | 138.0 | 33.7 |
| 4 | Two | 777.8 / 1075.7 / 1376.1 | 2972.2 | 414.2 | 3517.8 / 3164.3 / 3041.1 | 140.9 | 36 |
| 4 | Parallel | 744.7 / 1102.7 / 1341.8 | 2880.2 | 414.2 | 3523.7 / 3327.1 / 3083.4 | 178.3 | 38 |
| 4 | Main | 775.7 / 1075.2 / 1375.6 | 2967.3 | 413.7 | 3554.1 / 3315.3 / 3089.1 | 133.4 | 34.5 |
| 5 | Main | 777.9 / 1048.2 / 1375.7 | 2925.4 | 413.7 | 3594.9 / 3201.3 / 3205.9 | 134.7 | 34 |
| 5 | Sequential | 777.0 / 1075.7 / 1376.1 | 2947.7 | 414.2 | 3665.2 / 3291.1 / 3016.5 | 143.8 | 32.8 |
| 5 | Two | 743.1 / 1041.4 / 1376.1 | 2926.9 | 414.2 | 3619.1 / 3264.1 / 3099.6 | 130.6 | 32.4 |
| 5 | Parallel | 777.0 / 1102.7 / 1341.8 | 2901.4 | 414.2 | 3547.3 / 3288.5 / 3011.0 | 175.0 | 36.1 |

</details>

## Allocation and release

1. **Input and decompression.** The harness keeps one archive ArrayBuffer through the session. [readPackagedLyl and unzipArchive](../../apps/web/src/lib/lylProject.ts) inspect the archive before expansion. Large deflated members are sliced individually and transferred to up to four workers. Small members use the bounded local path. The expanded table holds 396,021,358 bytes including JSON. The 11 mesh payloads alone are 396,000,176 bytes. All must remain available for validation and restoration in every arm.
2. **Integrity.** checkedAssets references existing views. [sha256Hex](../../apps/web/src/lib/projectAssets.ts) reuses a whole fixed ArrayBuffer, copying only for an unsuitable view. Web Crypto can take internal snapshots. The outstanding input size below is a measure of logical concurrency, not an estimate of additional physical memory. Limiting concurrent calls cannot evict the original expanded assets.
3. **Reconstruction.** A decoded asset is cached by ID and its file-table entry removed. This is a release of a reference, not synchronous reclamation. Active and nearby lists become ordinary numbers. Eligible cold positions remain Float64 views into the decompressed allocation. The mesh cache preserves shared identity. The history list, current display geometry, pending jobs and any live old design can overlap. Disposing display geometry does not trigger JS collection.
4. **Idle packing.** [historyMeshRelief.ts](../../apps/web/src/lib/historyMeshRelief.ts) queues states strongly, packs one per callback and releases the original positions on successful indexing. The scheduled callback takes the next state from the queue. It does not close over an individual mesh. [Editor cleanup](../../apps/web/src/components/LayerlingEditor.tsx) already clears pending jobs at unmount. A loader-only repeat does not unmount the editor. Queue removal alone cannot free buffers still reachable from live designs.

## Timeline and pending jobs

We separated tracing from the primary comparison. Five additional local sessions used Chromium DevTools Protocol Tracing.start with blink.user_timing, devtools.timeline and v8. Marks record the archive handoff, inflated table, digest starts and finishes, file reference drops, decoding, history, return and display. A numeric probe reads queue count and position length without retaining mesh objects. The table counts renderer-process MajorGC and MinorGC events from first release to end of settling, before the harness requests collection. It excludes browser and decompression worker processes with different PIDs. Each cell with three observations follows opening order.

| Arm | Max concurrent digests | Outstanding input MiB | Heap at end of expansion MiB | Queue at project release | Major / minor GC |
|---|---:|---:|---|---|---|
| M | 1 | 34.3 | 513.1 / 1,156.9 / 582.7 | 0 / 3 / 4 | 6 / 28 |
| P | 11 | 377.7 | 513.8 / 583.3 / 1,260.6 | 0 / 4 / 3 | 5 / 40 |
| S | 1 | 34.3 | 513.8 / 583.3 / 1,260.7 | 0 / 3 / 3 | 6 / 30 |
| T | 2 | 68.7 | 513.8 / 583.4 / 583.4 | 0 / 4 / 4 | 8 / 27 |
| P with queue cleared at release | 11 | 377.7 | 513.8 / 1,155.9 / 583.4 | 0 / 3 / 3 before clear | 6 / 21 |

**The large difference can already exist before the current digest batch.** In these traces all four repeat expansions above 1,100 MiB had no renderer MajorGC between release and expansion completion. All six repeat expansions below 600 MiB had at least one. The third parallel open reached 1,260.6 MiB before hashing, 1,465.0 MiB at history reconstruction and 1,499.5 MiB at display. Sequential hashing also reached 1,260.7 MiB before its third digest pass. These are observed associations, not a byte attribution to GC. Earlier allocations can influence later collections. Concurrent native snapshots and allocator reuse are not individually measured.

**Pending jobs temporarily retain geometry.** Each open dropped all 11 derived file entries. Five cold jobs were queued at display. At the next release three or four still held 103.0–137.3 MiB of raw coordinate data. The queue was empty by the end of every subsequent expansion, including without intervention. It refilled for the new history. This is transient overlap during decompression, with no observed cumulative queue growth. A busy editor with less idle time could behave differently.

### Clearing the queue before a repeat

Five further local pairs alternated P with an otherwise identical arm that clears waiting jobs immediately after releasing the previous project, before starting the next import. No tracing was enabled for these pairs. This simulates dropping pending work only. It does not simulate the other effects of closing an editor.

| Pair | Existing heap MiB | Cleared heap MiB | Existing RSS MiB | Cleared RSS MiB |
|---|---:|---:|---:|---:|
| 1 | 1362.3 | 1819.9 | 2039.2 | 2446.9 |
| 2 | 1212.4 | 1842.8 | 1848.0 | 2474.0 |
| 3 | 1190.2 | 1306.8 | 1879.6 | 2044.5 |
| 4 | 1465.2 | 1412.9 | 2066.5 | 2062.9 |
| 5 | 1465.2 | 1831.4 | 2111.3 | 2486.6 |
| Median | 1362.3 | 1819.9 | 2039.2 | 2446.9 |

Early clearing increased both peaks in four pairs. Live heap was 434.7 MiB in both groups. The altered work and collection schedule may account for this result. Clearing a global queue at import could also cancel useful packing for another live document, including when a new load fails. Leave unmount cleanup in place. Neither forcing collection nor skipping validation is warranted.

## Separate upstream review

The comparison uses PR #5's existing upstream cutoff `d09b90bbce0710e204ea6fc20ecc964f753d125f`. At review, henmedia main `7fea191d93fcd0216ae61c6741b51c2635f92559` was 245 commits ahead. Its integrity pass still submits all asset digests together. No upstream changes were incorporated.

- Input validation in `fd5cf7347` covers sketch image structure, references, packaged plates and malformed picture data. Keep the related compatibility adjustment in `3665b5fca` for valid zero-sized SVG metadata. Evaluate together in a separate review with current and legacy image fixtures.
- Worker change `754f72f14` extends the established cancellation contract to direct page fallbacks. It checks cancellation before work and suppresses late completion. It cannot interrupt synchronous geometry code already executing. A separate integration should test the fork's trace lifecycle alongside those branches. These workers are distinct from ZIP expansion. This fixture does not exercise the affected editor operations.

## Reproduction

Use a disposable Linux checkout containing both revisions, Node 24.22.3, npm dependencies from the lockfile, Python 3 and Chrome or Chromium. The [hosted run](https://github.com/radmonius/layerling/actions/runs/50868282672) generated the original archive on merged main. Direct artifact download from the local host returned HTTP 403. A [read-only follow-up run](https://github.com/radmonius/layerling/actions/runs/50869719632) loaded the original artifact, verified the archive digest recorded by the harness, revisions, block order and navigation lengths and printed the summaries. All ten primary job annotations available through the API matched those records. No host results were imputed.

The [support scripts](https://github.com/radmonius/layerling/tree/8e2d8ae7bebfba54c6d6b238b44e94abff64a10e) are isolated from the application branch. The following Bash commands switch revisions and restore benchmark edits inside a disposable clone. Use MEM_CONTAINER only in an isolated disposable container, since it disables Chrome sandboxing. Use CHROME_BIN=google-chrome on the hosted image. Set up a fresh temporary fixture directory or reuse the checksum-matched original with expected.json.

```bash
set -eu
out=$(mktemp -d)
echo "$out"
git clone --no-checkout https://github.com/radmonius/layerling.git "$out/run"
cd "$out/run"
tools=8e2d8ae7bebfba54c6d6b238b44e94abff64a10e
for f in c4.py probe.py trace.py analyze.py queue.py; do
  git show "$tools:$f" > "$out/$f"
done
git switch --detach 6e00b8d3f1a06e31e4de8a9fc85fe1ddfe91e92d
npm ci --no-audit --no-fund
mkdir -p /tmp/layerling-2b1
if [[ ! -e /tmp/layerling-2b1/fixture.lyl ]]; then
  sed -n '182,209p' docs/audits/phase-2b-1-memory-regression-investigation.md > tests/perf/reopenFixture.perf.ts
  npm run perf -- tests/perf/reopenFixture.perf.ts
  mv tests/perf/reopenFixture.perf.ts "$out/"
fi
echo 'a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f  /tmp/layerling-2b1/fixture.lyl' | sha256sum -c -
export MEM_CONTAINER=1
OUTPUT="$out/results.jsonl" python3 "$out/c4.py"
OUTPUT="$out/traces" python3 "$out/probe.py" PTSMC
(cd "$out" && python3 analyze.py)
OUTPUT="$out/queue.jsonl" python3 "$out/queue.py" PC CP PC CP PC
```

Each notice gives the arm, three open heap peaks, session RSS and retained heap in MiB, three import times, first undo sweep and slowest step in ms, and browser version. Use the maximum of the three heap peaks per session. Medians use the five observations of a given arm on one host. No timing or memory samples were removed.

## Validation

All 40 main comparison sessions, five traces and ten queue-control sessions passed. Across 165 opens, the loader retained 21 entries, the correct active index, 500,000 triangles and 1,500,000 display vertices. The 55 sessions exercised 4,400 navigation steps with full state digest comparisons after navigation. No alternative scheduler or trace code was added to PR #5. The [prior security assessment](phase-2c-2-security-assessment.md) remains applicable to the unchanged application tree.

Node 22 typecheck and 296 tests in 34 files passed on the PR head. In a separate worktree at the newer upstream revision, eight tests in two files passed. Those eight validate upstream behavior only. They are not evidence of backports to this PR. The upstream lockfile differed only in project version. CI on the documentation commit is recorded in PR #5.

```bash
export CI=true NEXT_TELEMETRY_DISABLED=1
npm run typecheck
npm test -- tests/unit/{projectAssets,reopenGeometry,historyMeshRelief,editorHistory,historyRestore,geometryWorker,geometryPacking}.test.ts tests/unit/*lyl*.test.ts tests/unit/*utosave*.test.ts tests/unit/*ecovery*.test.ts tests/unit/*geometry-worker*.test.ts --maxWorkers=3
# In the separate upstream checkout with dependencies installed
npm test -- tests/unit/audit-gp26-08-{lyl-sketch-images,geometry-worker-abort}.test.ts --maxWorkers=2
```
