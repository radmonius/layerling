# Phase 2C.3 — synchronization regression investigation

## Revisions and merge

[PR #4](https://github.com/radmonius/layerling/pull/4) was squash-merged into fork main as `6e00b8d3f1a06e31e4de8a9fc85fe1ddfe91e92d` (baseline). Its tree, `aefe1ba02df58743ea83fa0c08f9690b1f97c1e4`, equals the tree of the original feature tip `5a35f3dd3`, already an ancestor of the sync branch. [Draft #5](https://github.com/radmonius/layerling/pull/5) now targets main. Merge `8b6f12a72554a0e309be65cd845adb0ad2022d69` (candidate) records the new ancestry without changing the tested tree `5b477014b28237b603003c905a87be27db25505d` of `00009cce88041e04ecd3b4097b232f06f605c8df`.

Three squash conflicts required review. In historyMeshRelief.ts the sync version contains both queue cleanup and archived Float64 reconstruction. In lylProject.ts a single LITTLE_ENDIAN flag serves both encoder and historical decoder. In reopenBrowser.mjs the pre-transform hook works with both sequential and batched digest verification. Keeping these combinations avoided duplicating the squash changes. The earlier four integration conflicts are documented [separately](phase-2c-upstream-synchronization.md).

The Phase 2A diagnostics modules, Phase 2B first-element rejection before allocating Float64 storage, and resource signatures are unchanged from merged main. Full-buffer hashing and safe subview handling remain alongside upstream immutable byte reuse. Archived coordinates are validated before use, recent/shared meshes still follow the eligibility checks, decoded assets are cached and expanded file references are removed. The comparison tests the complete integration, including worker and autosave changes.

Included upstream is `d09b90bbce0710e204ea6fc20ecc964f753d125f`. At review [200 later commits](https://github.com/henmedia/layerling/compare/d09b90bbce0710e204ea6fc20ecc964f753d125f...08b21ee39a956c6e7126e53d451f733e36b251f1) through `08b21ee39a956c6e7126e53d451f733e36b251f1` were excluded. Relevant changes concern image and shape validation, timestamp guards, and worker cancellation during page fallback. The upstream changes leave the deferred decoder unique to the fork. Review these changes separately before another integration. See the [security assessment](phase-2c-2-security-assessment.md).

## Protocol

We reused the [existing benchmark](phase-2c-project-reopening-optimization.md), one 84,079,707-byte 500k-triangle fixture (SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`, 21 states at index 20, 11 derived assets), one checkout path and one dependency tree. Linux, headless Chromium 156, Node 24.22.3, four CPU cores by quota and 32 GiB. Both revisions used the sync harness. Each session used a fresh profile, three opens, idle packing drain, two requested collections, then two 20-step undo and redo cycles. All states were checked after navigation against the expected x and Float64 digests. The harness measures active display geometry construction, excluding GPU upload and UI paint.

The primary five pairs alternated the starting revision, beginning with main. The five additional pairs reversed that order and requested two collections after dropping the previous project, before timing each repeat. That diagnostic control changes collection opportunity, excludes the explicit pause from timing and may leave other references alive. It does not represent a production fix. Both series already request collection before navigation. No GC trace or event timing is available. Run order and host contention can differ between series.

Heap uses 25 ms sampling plus loader checkpoints. Synchronous transients can be missed. RSS sums browser process samples every 50 ms through opening and settling, may double-count shared pages and excludes later navigation. It is separate from heap. Repeat time is the per-session average of opens two and three. Tables give median (range) across five sessions per arm and the median paired difference (sync minus main). Percentage changes below compare group medians unless labelled paired. With five pairs these are descriptive signals, not significance tests.

## Results and recommendation

All 60 opens passed count, active index, triangle and display checks. All 20 sessions completed 1,600 navigation steps in aggregate and matched exact geometry across all 21 states. No sessions were removed.

| Metric | Previous sync change | Fresh standard change | Median paired % change | Collection control change | Interpretation |
|---|---:|---:|---:|---:|---|
| Repeat import | +12.6% | +4.2% | −3.3% | +2.1% | Only two standard pairs slowed. Neither magnitude nor paired direction reproduced reliably. |
| First undo sweep | +28.1% | +32.0% | +32.0% | −31.1% | Three standard pairs slowed. The direction reversed in four control pairs. |
| Browser RSS | +5.4% | +10.5% | +10.9% | +0.9% | Four standard pairs increased. The control's paired median was −3.4%. |

**Memory pressure is the strongest remaining concern.** All five standard pairs showed higher sampled peak JS heap on sync, although two increases were at most about 1%. The 18.1% group median increase became a 4.5% decrease with collection requested. The cold peak moved by only 0.6 MiB in the standard series and the live median by 0.7 MiB in both. This points to transient overlap across opens. It does not establish a leak or eliminate the possibility of one. Upstream batches integrity checks where main awaits individual hashes. That is a plausible contributor to simultaneous buffers, but this comparison does not isolate it. Expansion and cold digest checkpoint medians differed by under 1 MiB in the standard runs.

**First-use latency is unstable.** The slowest standard individual step reached 327.5 ms on main and 299.9 ms on sync. Both had unusually long first sweeps, on different pairs. Repeated navigation is near clock resolution. Prior allocations, weak-reference survival, idle work, scheduling and collection can affect a first reconstruction. The control changes heap history, not only GC time, so it cannot assign a pause to GC. The repeat-import and undo data do not support a fixed synchronization penalty of the previously reported magnitude.

**Keep #5 in draft for independent review.** The normal repeat-open memory signal merits a trace of allocation lifetimes, digest concurrency and collection timing on a second host before sign-off. Compare first-use undo with actual UI frames. Do not rely on forced collection in production. The separate control is a sensitivity check only.

## Standard pairs

| Metric | Phase 2C | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 1240.8 (1032.7–1478.1) | 1465.3 (1293.5–1478.9) | +224.5 |
| Cold peak MiB | 771.2 (743.9–815.1) | 771.8 (748.7–848.2) | +4.8 |
| Higher of two repeat peaks MiB | 1240.8 (1032.7–1478.1) | 1465.3 (1293.5–1478.9) | +224.5 |
| Browser tree RSS peak MiB | 1906.6 (1722.5–2109.6) | 2107.5 (1925.3–2114.1) | +202.9 |
| Live heap after requested GC MiB | 434.0 (434.0–468.3) | 434.7 (434.7–434.7) | +0.7 |
| Import cold ms | 3360.5 (3041.7–3882.1) | 3412.7 (3045.8–4084.8) | +371.0 |
| Import repeat mean ms | 3228.9 (2879.4–3783.7) | 3363.3 (2830.8–3657.8) | -113.9 |
| Display geometry ready cold ms | 3465.9 (3230.0–4076.2) | 3573.5 (3120.5–4297.6) | +343.5 |
| Display geometry ready repeat mean ms | 3395.0 (3022.1–3908.3) | 3490.6 (2912.7–3781.5) | -146.6 |
| First undo sweep ms | 110.2 (106.0–592.3) | 145.5 (102.7–427.5) | +35.3 |
| First redo sweep ms | 0.1 (0.1–0.6) | 0.2 (0.1–0.5) | +0.0 |
| Second undo sweep ms | 0.2 (0.0–0.3) | 0.1 (0.1–0.3) | -0.1 |
| Second redo sweep ms | 0.2 (0.1–2.7) | 0.1 (0.1–0.2) | -0.1 |
| Slowest navigation step ms | 31.2 (28.3–327.5) | 37.7 (28.3–299.9) | +6.5 |
| Cold expanded checkpoint MiB | 513.1 (513.0–513.1) | 513.7 (513.7–513.8) | +0.7 |
| Cold hash checkpoint MiB | 513.2 (513.1–513.2) | 513.8 (513.8–513.9) | +0.7 |
| Cold decode checkpoint MiB | 771.2 (702.5–771.3) | 771.8 (703.2–806.2) | +0.6 |
| Cold history checkpoint MiB | 771.1 (702.5–771.2) | 771.8 (703.2–806.2) | +0.7 |
| Cold display checkpoint MiB | 744.2 (713.4–815.1) | 749.9 (746.2–848.2) | +4.8 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 743.9 / 935.8 / 1032.7 | 1722.5 | 434.0 | 3882.1 / 3264.8 / 2493.9 | 4076.2 / 3392.4 / 2651.7 | 106.0 / 0.1 / 0.0 / 0.2 | 31.2 |
| 1 / candidate | 748.7 / 1140.4 / 1293.5 | 1925.3 | 434.7 | 3139.8 / 3634.3 / 3092.2 | 3213.5 / 3729.6 / 3183.0 | 151.5 / 0.5 / 0.3 / 0.2 | 37.7 |
| 2 / base | 771.2 / 1240.8 / 1174.2 | 1906.6 | 434.0 | 3360.5 / 3849.1 / 2608.8 | 3465.9 / 3944.7 / 2845.4 | 110.2 / 0.1 / 0.2 / 0.1 | 32.5 |
| 2 / candidate | 848.2 / 994.0 / 1465.3 | 2114.1 | 434.7 | 4084.8 / 3677.2 / 3638.3 | 4297.6 / 3769.2 / 3793.9 | 145.5 / 0.1 / 0.1 / 0.2 | 44.0 |
| 3 / base | 815.1 / 950.4 / 1464.6 | 2095.2 | 434.0 | 3799.2 / 3784.7 / 3128.9 | 3891.7 / 3992.9 / 3281.5 | 108.1 / 0.1 / 0.2 / 0.2 | 28.3 |
| 3 / candidate | 771.8 / 1430.8 / 1478.9 | 2112.3 | 434.7 | 3045.8 / 3375.6 / 3310.3 | 3120.5 / 3597.0 / 3384.3 | 427.5 / 0.2 / 0.1 / 0.1 | 299.9 |
| 4 / base | 771.3 / 1430.1 / 1478.1 | 2109.6 | 434.0 | 3041.7 / 3673.3 / 3894.1 | 3230.0 / 3751.7 / 4064.8 | 592.3 / 0.6 / 0.3 / 2.7 | 327.5 |
| 4 / candidate | 771.8 / 1430.8 / 1478.9 | 2107.5 | 434.7 | 3412.7 / 3471.7 / 3706.1 | 3573.5 / 3620.2 / 3780.0 | 108.8 / 0.1 / 0.1 / 0.1 | 28.3 |
| 5 / base | 771.2 / 1206.8 / 931.5 | 1858.6 | 468.3 | 3094.0 / 3338.9 / 2632.1 | 3279.9 / 3416.2 / 2759.0 | 115.0 / 0.4 / 0.0 / 0.2 | 29.3 |
| 5 / candidate | 799.8 / 997.9 / 1465.1 | 2091.9 | 434.7 | 3506.0 / 2574.1 / 3087.6 | 3654.5 / 2648.2 / 3177.2 | 102.7 / 0.3 / 0.1 / 0.1 | 29.4 |

## Collection control pairs

| Metric | Phase 2C | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 869.0 (836.2–879.7) | 830.3 (789.6–881.4) | -6.2 |
| Cold peak MiB | 771.2 (771.2–795.0) | 782.8 (771.8–847.2) | +7.5 |
| Higher of two repeat peaks MiB | 869.0 (836.2–879.7) | 830.3 (789.6–881.4) | -6.2 |
| Browser tree RSS peak MiB | 1495.8 (1480.6–1596.2) | 1509.5 (1435.2–1533.9) | -53.9 |
| Live heap after requested GC MiB | 434.0 (434.0–434.0) | 434.7 (434.7–434.7) | +0.7 |
| Import cold ms | 3196.5 (2933.3–3843.5) | 3143.0 (2720.2–4375.9) | -2.5 |
| Import repeat mean ms | 2855.4 (2574.4–3310.5) | 2915.2 (2598.2–3001.8) | -40.2 |
| Display geometry ready cold ms | 3307.7 (3047.4–3934.6) | 3232.4 (2796.9–4465.1) | -54.6 |
| Display geometry ready repeat mean ms | 2955.0 (2662.5–3411.6) | 3055.3 (2766.0–3117.0) | +5.1 |
| First undo sweep ms | 144.5 (97.4–387.6) | 99.5 (90.6–121.8) | -22.7 |
| First redo sweep ms | 0.2 (0.0–1.1) | 0.1 (0.1–0.2) | +0.0 |
| Second undo sweep ms | 0.2 (0.1–0.3) | 0.1 (0.0–0.2) | -0.1 |
| Second redo sweep ms | 0.1 (0.1–1.8) | 0.1 (0.1–0.3) | -0.0 |
| Slowest navigation step ms | 56.9 (24.6–108.7) | 28.3 (22.6–32.3) | -24.6 |
| Cold expanded checkpoint MiB | 513.1 (513.0–513.1) | 513.7 (513.7–513.8) | +0.7 |
| Cold hash checkpoint MiB | 513.2 (513.1–513.2) | 513.9 (513.8–513.9) | +0.7 |
| Cold decode checkpoint MiB | 771.2 (736.8–771.2) | 754.7 (737.5–806.2) | +0.6 |
| Cold history checkpoint MiB | 771.1 (736.8–771.1) | 754.7 (737.5–806.2) | +0.7 |
| Cold display checkpoint MiB | 747.2 (743.5–795.0) | 782.8 (747.9–847.2) | +30.3 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 771.2 / 862.6 / 879.7 | 1563.4 | 434.0 | 2974.8 / 2796.3 / 2352.5 | 3047.4 / 2877.7 / 2447.3 | 107.1 / 0.1 / 0.2 / 0.1 | 32.7 |
| 1 / candidate | 847.2 / 868.5 / 881.4 | 1509.5 | 434.7 | 3365.2 / 3017.8 / 2812.6 | 3519.3 / 3107.3 / 3016.2 | 90.6 / 0.1 / 0.1 / 0.3 | 22.6 |
| 2 / base | 771.2 / 866.1 / 840.2 | 1495.8 | 434.0 | 3843.5 / 3542.0 / 3079.0 | 3934.6 / 3625.7 / 3197.4 | 144.5 / 0.2 / 0.1 / 0.1 | 56.9 |
| 2 / candidate | 778.7 / 789.6 / 789.4 | 1435.2 | 434.7 | 3143.0 / 2936.1 / 3067.4 | 3232.4 / 3039.4 / 3194.5 | 121.8 / 0.2 / 0.2 / 0.1 | 32.3 |
| 3 / base | 795.0 / 836.2 / 788.8 | 1480.6 | 434.0 | 3196.5 / 3291.7 / 2419.2 | 3307.7 / 3387.1 / 2523.0 | 169.6 / 1.1 / 0.3 / 1.8 | 72.8 |
| 3 / candidate | 801.3 / 830.3 / 812.4 | 1533.9 | 434.7 | 2720.2 / 2825.1 / 2752.6 | 2796.9 / 3005.6 / 2899.5 | 99.1 / 0.1 / 0.1 / 0.1 | 26.6 |
| 4 / base | 771.2 / 869.0 / 840.2 | 1493.2 | 434.0 | 3668.1 / 3212.8 / 2604.6 | 3851.2 / 3293.6 / 2684.6 | 387.6 / 0.2 / 0.1 / 0.1 | 108.7 |
| 4 / candidate | 771.8 / 862.8 / 840.9 | 1492.9 | 434.7 | 4375.9 / 3153.5 / 2701.2 | 4465.1 / 3327.7 / 2783.0 | 109.3 / 0.2 / 0.0 / 0.1 | 30.5 |
| 5 / base | 771.2 / 865.0 / 876.7 | 1596.2 | 434.0 | 2933.3 / 2671.9 / 2604.9 | 3070.8 / 2744.0 / 2777.8 | 97.4 / 0.0 / 0.2 / 0.1 | 24.6 |
| 5 / candidate | 782.8 / 827.8 / 812.3 | 1532.7 | 434.7 | 2930.8 / 2654.2 / 2542.2 | 3016.2 / 2901.8 / 2630.1 | 99.5 / 0.1 / 0.1 / 0.1 | 28.3 |

## Reproduction

Start in the synchronization checkout with lockfile dependencies installed, Chromium on PATH and the archive and expected.json from the [fixture instructions](phase-2c-project-reopening-optimization.md#reproduction) available. Use MEM_CONTAINER only in an isolated disposable container because it disables the browser sandbox. The following Bash uses a disposable clone for both arms. The collection edit exists only in that clone. Each output line contains all observations for one session.

```bash
set -eu
base=6e00b8d3f1a06e31e4de8a9fc85fe1ddfe91e92d
candidate=8b6f12a72554a0e309be65cd845adb0ad2022d69
out=$(mktemp -d)
echo "$out"
git clone -q --local --no-checkout . "$out/tree"
ln -s "$PWD/node_modules" "$out/tree/node_modules"
cd "$out/tree"
sha256sum /tmp/layerling-2b1/fixture.lyl
for series in normal gc; do
  order=(base candidate candidate base base candidate candidate base base candidate)
  if [[ $series = gc ]]; then order=(candidate base base candidate candidate base base candidate candidate base); fi
  for arm in "${order[@]}"; do
    git switch -q --detach "${!arm}"
    git show "$candidate":tests/perf/reopenBrowser.mjs > tests/perf/reopenBrowser.mjs
    if [[ $series = gc ]]; then
      sed -i '/^    project = undefined;/a\    if (n > 0) { host.gc(); host.gc(); }' tests/perf/reopenPage.ts
    fi
    MEM_CONTAINER=1 node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 >> "$out/$series-$arm.jsonl"
    git restore -- tests/perf/reopenBrowser.mjs tests/perf/reopenPage.ts
  done
done
```
