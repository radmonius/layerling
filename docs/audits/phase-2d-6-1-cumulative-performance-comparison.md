# Phase 2D.6.1 — Cumulative memory and performance comparison

**Use the fork as the 500k reference for a separately approved scalability pilot.** It had the lowest peak page heap, peak process-tree RSS and average stored reopening time in **all six blocks**. Relative to the historical build, the median reductions were 51.8%, 20.1% and 52.4%. The first file import was much closer. Upstream won all six blocks against the fork for median large-design undo and redo. No change to the application or its data is proposed here.

## What was compared

| Arm | Packaged revision | Next / Three / OCCT / brepjs |
|---|---|---|
| A · historical | `f9e29033fc7e59c4ef38ef5e656ad89f40885141` | 15.5.29 / 0.184.0 / 5.27.1 / 20.32.2 |
| F · fork | `2bd6d46ba1e682f70aa48002a50e0238e17f3094` | 15.5.31 / 0.187.0 / 5.28.0 / 20.32.2 |
| U · upstream | `ce9796ca7bedca82b21ae2b2fddc4537a59c0d10` | 15.5.31 / 0.187.0 / 5.29.0 / 20.32.3 |

[PR #22](https://github.com/radmonius/layerling/pull/22) merged at F. [Main CI](https://github.com/radmonius/layerling/actions/runs/53292681285) passed all 17 checks. Pinned henmedia/main independently. No upstream integration. Manifold stayed at 3.5.5. fflate moved from 0.8.3 to 0.8.4. All three pages reported React `19.2.0-canary-0bdb9206-20250818`, production bundle type 0.

The [readiness plan](phase-2d-5-5a-upstream-readiness-review.md) used an earlier upstream pin. Since the [archive review](phase-2d-5-5c-archive-safety-hardening.md), the 362 commits from `b85614de4e` exclusive through U include write-failure and cross-tab changes (`796e2e063a`), avoiding backup repacking on preference changes (`bdf8acbc03`), continuing mesh and drawing exports on editor exit (`c0239c750d`) and STEP freeform, readback and naming changes (`c28e198d05`, `02214c033b`, `69344fa037`). These complicate attribution. A→F includes intervening upstream development. F→U also changes features, dependencies and storage behavior. Neither comparison isolates any one patch.

## Compatibility and execution

- Three successful preflight round trips. Each arm read the same trusted 84,079,707-byte format 2 fixture and reopened its own unlimited-history download, checking all 21 states. A/F accept through format 5. U supports external paint and pooled state formats 6/7. The fixture's 21,182 bytes of state JSON do not exercise large-state pooling. No newer export was fed into an older build. Export format numbers, cross-version resaves and shared object identity were not independently verified.
- Six sequential blocks **AFU, FUA, UAF, UFA, FAU, AUF** cover all permutations, twice per ordinal position. All 18 completed on one Linux AMD EPYC 9V74 host, four CPU quota, 32 GiB cgroup, 28 GiB stop threshold. Same Node 24.22.3, Playwright 1.62.1, headless Chromium 156.0.8078.79, SwiftShader, 1100×720, en-US. Fresh disk-backed persistent directory per run, service workers blocked. Production Next builds with separate locked installations. A has known vulnerable dependencies. Builds and browser runs used credential-free isolated namespaces with loopback only and synthetic inputs.
- Cold means first fixture import into a running editor after identical small-design setup. The endpoint requires a mounted renderer and live history at index 20. It does not time browser startup or prove the last pixel has painted. Each session navigated 20 undos and 20 redos, exported the large project, went home, switched to a painted design, waited for completed storage and released project-card geometry, then reopened the large saved project twice with intervening switches. Both reopens verified all states. The dashboard can still own the current design. **No history was pruned.**
- Every large history transition checked index, count, 500,000 triangles, x and exact SHA-256 of Float64 positions and available normals against the independent manifest. Two-frame history timing excludes that step's hashing. Hashing does allocate, materializes geometry and can affect subsequent GC and autosave. Peak memory includes verification. These are instrumented session measurements.
- 20 further edit cycles per run alternated two small projects, moving a box, undoing and redoing, navigating the viewport and checking position, white paint and ruler after switching. That is 360 edits across the matrix. The large project was switched out during this portion. Paint timing covers entering paint, one face and exit. These tests use live editor callbacks and file inputs. They do not simulate a full UI click path.
- After the natural idle series and diagnostic collection, each session measured a 20 mm cube, exported STEP, checked the file envelope, imported one shared STEP file, checked positive mesh data and each 20 mm dimension within 0.01 mm, and undid insertion. Each run then dispatched a worker error on an estimate, verified identical fallback and next result (8,000 mm³), a worker termination and zero outstanding tracked requests. **18/18 recovered**. This checks one fault path, not process death or OOM. STEP dimensions are a separate control from exact project coordinates.

## Results

[Individual sessions](phase-2d-6-1-runs.csv) in execution order and [individual operation times](phase-2d-6-1-steps.csv) in milliseconds. The digit identifies the block. Cells give the median of six session summaries and [minimum–maximum]. Percentages are ratios of medians minus one. Negative means smaller. Ranges and paired direction matter with six observations. No statistical significance assumed.

### Memory

MiB except counts. Page V8 used bytes and backing storage sampled independently via CDP every 200 ms when responsive (618–770 samples per session, no rejected samples). Process-tree RSS sampled every 500 ms including setup. These are sampled lower bounds through endIdle. Do not add peaks. RSS counts shared pages more than once. PSS and private clean plus dirty come from Linux smaps_rollup at checkpoints. Browser and renderer columns aggregate just the named role. Neither includes all GPU memory.

| Metric | A | F | U | F vs A | U vs A | F vs U |
|---|---:|---:|---:|---:|---:|---:|
| js | 1226.6 [999.5–1454.2] | 591.4 [517.5–670.7] | 1596.9 [1282–2031.5] | -51.8% | +30.2% | -63.0% |
| backing | 2158 [1736.4–2252.9] | 1738 [1604.3–1913.2] | 3481.5 [2973.5–4115.1] | -19.5% | +61.3% | -50.1% |
| rss | 4210.4 [3861–5130.3] | 3365.9 [3198.2–3502.5] | 5606.4 [5133.1–6715.3] | -20.1% | +33.2% | -40.0% |
| openedJS | 425.8 [415.8–439.5] | 449.1 [420–496.1] | 428.1 [426.8–503.4] | +5.5% | +0.5% | +4.9% |
| openedBuf | 1375.3 [1135–1444] | 862 [724.9–1033.9] | 1562.8 [1562.5–1563] | -37.3% | +13.6% | -44.8% |
| openedPSS | 2459 [2195.9–2510.5] | 1816.7 [1663.5–2190.7] | 2728.1 [2678.6–2805.1] | -26.1% | +10.9% | -33.4% |
| openedbrowser | 84.7 [84.1–85] | 85.2 [84.5–85.7] | 84.2 [83.5–85] | +0.6% | -0.6% | +1.1% |
| openedrenderer | 2029.5 [1760.4–2079.4] | 1382.6 [1227.1–1751.3] | 2288.9 [2245.3–2375.6] | -31.9% | +12.8% | -39.6% |
| traversedJS | 413.3 [411.6–423] | 277.6 [271.8–282.9] | 421.3 [420.2–423.1] | -32.8% | +1.9% | -34.1% |
| switchedJS | 915.2 [434.4–963.6] | 454.9 [423.9–657] | 1132.1 [808.4–1569.5] | -50.3% | +23.7% | -59.8% |
| idleJS | 640.9 [411.4–901] | 32.1 [31.8–462.8] | 789 [415–1083.9] | -95.0% | +23.1% | -95.9% |
| idleRSS | 2121.8 [1744.5–3468.3] | 959 [940.6–2473] | 2503.4 [1746.1–3357.4] | -54.8% | +18.0% | -61.7% |
| endIdleJS | 37 [36.8–37.2] | 34.2 [33.8–50.2] | 430.7 [417.3–472.8] | -7.5% | +1064.8% | -92.1% |
| endIdleBuf | 10.1 [10.1–10.1] | 11.5 [11.5–14.2] | 402.7 [401.8–412.3] | +13.4% | +3883.4% | -97.2% |
| endIdleRSS | 1042.9 [1027.3–1066.2] | 1041 [1022.4–1749.2] | 2060.9 [1853.8–2636.3] | -0.2% | +97.6% | -49.5% |
| endIdlePSS | 760.9 [745.6–784.1] | 755.7 [737.9–1464.6] | 1772.7 [1565.7–2348.1] | -0.7% | +133.0% | -57.4% |
| endIdlebrowser | 85.2 [84.5–85.3] | 85.8 [84.9–86] | 86.6 [85.2–86.8] | +0.8% | +1.6% | -0.8% |
| endIdlerenderer | 343 [327.7–357.6] | 325.4 [315.8–1032.4] | 1344.8 [1137.5–1918.8] | -5.1% | +292.1% | -75.8% |
| endIdlegeometries | 20 [19–21] | 14 [14–14] | 14 [14–14] | -30.0% | -30.0% | +0.0% |
| endIdletextures | 7 [7–8] | 5 [5–5] | 5 [5–5] | -28.6% | -28.6% | +0.0% |
| endIdleWorkers | 2 [2–2] | 2 [2–2] | 2 [2–2] | +0.0% | +0.0% | +0.0% |
| endIdlePositions | 0 [0–0] | 0 [0–0] | 11 [11–11] | — | — | -100.0% |
| collectedJS | 36.7 [36.6–37] | 34 [33.7–34.2] | 417.2 [417–417.6] | -7.5% | +1036.5% | -91.9% |
| collectedBuf | 10.1 [10.1–10.1] | 11.5 [11.5–11.5] | 401.8 [401.8–401.8] | +13.4% | +3874.0% | -97.1% |
| collectedRSS | 1036.7 [1024.2–1064.1] | 1035.2 [1020.7–1050.9] | 1847.7 [1823–1859.3] | -0.1% | +78.2% | -44.0% |
| collectedPSS | 754.7 [742–782] | 749.9 [736.2–766.4] | 1559.6 [1534.8–1571.1] | -0.6% | +106.7% | -51.9% |
| collectedrenderer | 336.8 [324.4–354.6] | 320 [314.1–334.4] | 1131.3 [1108.7–1133.6] | -5.0% | +235.9% | -71.7% |
| collectedPositions | 0 [0–0] | 0 [0–0] | 11 [11–11] | — | — | -100.0% |

**When the memory falls matters.** Switched is immediately after the second large-to-small switch. Idle is ten seconds later. EndIdle is after the subsequent 20 small edits and ten more idle seconds. Collected is a separate test-only CDP collection plus 500 ms. Resource counts are current Three renderer geometries/textures and browser worker targets. Positions counts weakly observed coordinate arrays from the large project.

The fork's opening checkpoint actually used 5.5% more JS heap than A, while its backing storage was 37.3% smaller. The larger advantage emerges over traversal and reopens. This fits F's deferred reconstruction and project-reference cleanup. F's peak advantage did not translate into a material final RSS advantage over A. One F session still had 1,032 MiB of renderer private memory at endIdle. After collection all six were under 335 MiB.

U retained 11 tracked position arrays after collection in every session, even with no tracked history array remaining. A and F retained none then. The corresponding U heap and backing storage merit a retaining-path investigation. A single project can remain cached. This does not establish unbounded growth or identify an owning reference. Releasing persisted in-memory data did not prevent reopening the full history.

### Latency and writes

Milliseconds except writes. Reopen is the per-session mean of both stored opens. Undo and redo are per-session medians, suffix 1 denotes first use and 95 the nearest-rank 95th percentile of 20. Edit includes small undo, redo, wheel and a fixed 450 ms pause. Switch is opening the small design from home, switchMs includes returning home during edits. Measure is the first print-volume estimate after opening the edited block. Fault is fallback latency and recovery the next request.

| Metric | A | F | U | F vs A | U vs A | F vs U |
|---|---:|---:|---:|---:|---:|---:|
| cold | 24970 [22538–27162] | 23804.5 [20566–29624] | 24922.5 [22716–28210] | -4.7% | -0.2% | -4.5% |
| switch | 2330 [1785–3362] | 1666.5 [1564–2233] | 2107 [1667–2617] | -28.5% | -9.6% | -20.9% |
| reopen1 | 14690 [12006–18921] | 9581 [6540–11555] | 15085 [12401–17990] | -34.8% | +2.7% | -36.5% |
| reopen2 | 24530.5 [15018–33721] | 10069.5 [8132–17649] | 26176.5 [19893–36753] | -59.0% | +6.7% | -61.5% |
| reopen | 19962.2 [14485.5–24703] | 9496.8 [7589–13954] | 20235 [17608–27069.5] | -52.4% | +1.4% | -53.1% |
| projectExport | 20508.5 [16932–22341] | 18090 [16260–22739] | 17756 [14951–19416] | -11.8% | -13.4% | +1.9% |
| writes | 13 [11–14] | 22 [21–24] | 7.5 [6–10] | +69.2% | -42.3% | +193.3% |
| save | 6219 [3786–11463] | 3326.5 [2011–4275] | 2730 [2295–5991] | -46.5% | -56.1% | +21.8% |
| transaction | 1951.8 [1168.8–4293.1] | 2045.4 [837.6–3491] | 2290.1 [796.7–2699.7] | +4.8% | +17.3% | -10.7% |
| undo1 | 3791.5 [2062–5323] | 2631 [2291–3344] | 3253.5 [2325–6958] | -30.6% | -14.2% | -19.1% |
| undo | 2804.5 [2432.5–3305.5] | 2833 [2453–3331.5] | 2479.5 [2247.5–2786.5] | +1.0% | -11.6% | +14.3% |
| undo95 | 4351 [3769–4460] | 4019 [3143–6876] | 3488 [3070–5567] | -7.6% | -19.8% | +15.2% |
| redo1 | 2349 [1100–3280] | 2030 [1388–8213] | 2290.5 [1832–3141] | -13.6% | -2.5% | -11.4% |
| redo | 2680.8 [2021–2721] | 2515 [2222.5–3996] | 2143 [1916.5–2355] | -6.2% | -20.1% | +17.4% |
| redo95 | 3623 [3162–4317] | 3069.5 [2690–6803] | 3306.5 [2919–3890] | -15.3% | -8.7% | -7.2% |
| editMs | 2036 [1786.5–2346.5] | 1903.5 [1822.5–2052] | 1906 [1880.5–2036] | -6.5% | -6.4% | -0.1% |
| switchMs | 2702.8 [2443–3266.5] | 2537.2 [2246–2837] | 2736.8 [2624–2813.5] | -6.1% | +1.3% | -7.3% |
| smallundo | 662.8 [593.5–839] | 655.2 [601–696.5] | 618.8 [595.5–669.5] | -1.1% | -6.6% | +5.9% |
| smallundo95 | 1002 [789–1457] | 1408 [1109–1620] | 1138 [924–1480] | +40.5% | +13.6% | +23.7% |
| smallredo | 542.8 [471–692.5] | 517.5 [448–558] | 536 [497.5–567] | -4.7% | -1.2% | -3.5% |
| paint | 650 [495–1648] | 863.5 [433–1392] | 792 [656–1087] | +32.8% | +21.8% | +9.0% |
| measure | 23 [15–51] | 595 [465–2061] | 938 [692–2290] | +2487.0% | +3978.3% | -36.6% |
| stepExport | 1153.5 [630–1650] | 645 [555–1470] | 1131 [869–1626] | -44.1% | -2.0% | -43.0% |
| stepImport | 844 [449–987] | 671 [452–824] | 405.5 [220–610] | -20.5% | -52.0% | +65.5% |
| fault | 13 [4–16] | 7.5 [6–35] | 9 [8–11] | -42.3% | -30.8% | -16.7% |
| recovery | 552 [481–1215] | 568 [487–1571] | 841 [664–1126] | +2.9% | +52.4% | -32.5% |

Writes counts observed large-project package puts by the saved checkpoint, including initial persistence. Save spans the last observed revision timestamp to transaction completion, including scheduling. Transaction spans put to completion. No failed writes observed. Save cadence and coalescing differ substantially. F wrote more often than either comparator in every block. Its shorter last-save interval against A cannot establish lower total save work.

U's median STEP import was 405.5 ms versus F's 671 ms, with overlapping ranges. U also had the shortest median archive export, beating F in three of six blocks. F had the fastest median STEP export. The first estimate was slower in both modern builds than A in every block. All use idle kernel warm-up. The first request can include startup, whereas the next estimate after failure was comparable between F and A. Separate cold kernel readiness from steady-state estimation before assigning a cause. Paint is noisy. F beat A on cold import in only two blocks despite the lower median. History tail latency, especially F's 8.2 s first redo outlier and small undo p95, deserves follow-up alongside save frequency.

### Separate kernel controls

One extra box run per build observed the worker memories visible through WebAssembly instantiation using weak references. After STEP import and undo, **each arm** exposed one worker with 128 MiB and another with 16 and 128 MiB. These are capacities. Native allocation bytes, individual worker heaps, wrapper counts and unobserved memories are unavailable. Only F's separate diagnostics control could identify OCCT capacity (128 MiB) and native shape slots (0 after STEP export, 0 after recovery). Native slots for A and U are unavailable. F also passed simultaneous-page isolation, cancellation with a late reply and persisted edit reload. These extra controls do not enter the matrix.

## Failures and limits

No failed primary runs or retries. Excluded setup attempts are retained here so they are not mistaken for successful samples.

| Attempt | Observation and disposition |
|---|---|
| A pilot 1/2 | Chromium launcher needed host configuration absent from the namespace. Then the first React wrapper lacked editor state. Used the binary directly and matched the editor history hook in all arms. |
| F STEP pilot | First file input opened another project. Selected the editor STEP input and reran with dimension and undo checks. |
| U compatibility pilot | All assertions completed, then a CDP sample raced teardown and the run failed. Drained sampling and repeated successfully. |
| U STEP pilot | The control completed but an experimental worker `Runtime.queryObjects` probe crashed Chromium. Removed it before timed runs. Repeated successfully and used separate weak capacity observation. |

Partial pilot measurements in ms, excluded above. A produced no timings. F STEP recorded paint 1204, measure 16 and export 967. U compatibility recorded paint 3101, cold 34012, export 24957, switch 2691 and reopens 14997 and 12066. U STEP recorded paint 2163, measure 20, export 1999, import 635, fallback 11 and recovery 1506.

This implements the common subset of the readiness plan. It does not cover a second host, deliberate kernel traps, sustained multi-part STEP, 64-object measurement, pixel comparisons, cache hit counters, per-worker peak heap, hardware GPU bytes, or many unique large projects. The large-project trial is one cold import plus two stored reopens per profile. Large undo timings include main-thread contention and 120 ms readiness polling. Browser load and software rasterization limit generalization to desktops. All arms use the same test-only hook inspection, weak references and worker/IDB observation with the fork panel disabled. The test relies on the pinned builds' internal hook and prop layout.

## Reproduction

Follow the [fixture generator](phase-2d-5-1-renderer-listener-cleanup.md#reproduction) for `/tmp/layerling-2b1`. The driver rejects any other fixture digest than `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. The shared 20 mm STEP input from F had SHA-256 `b4ff879247934106dfaf98cd24f94e76c4a3cb6f9d727f9025ca18e680b3fb70`. A new export may differ in header metadata. Generate once and reuse unchanged.

Run on a disposable Linux benchmark host with no secrets, a disk-backed scratch directory, Chromium, Bubblewrap and a standalone Node tree including Playwright. Do not expose real profiles or projects. Stage locked packages without lifecycle scripts. Adjust the Node directory to the host. The network-isolated wrapper below is specific to the benchmark machine. Never run the old application outside isolation.

```bash
set -euo pipefail
d=$(mktemp -d /workspace/cumulative.XXXXXX)
mkdir "$d"/{A,F,U,driver,profiles,empty}
A=f9e29033fc7e59c4ef38ef5e656ad89f40885141
F=2bd6d46ba1e682f70aa48002a50e0238e17f3094
U=ce9796ca7bedca82b21ae2b2fddc4537a59c0d10
git fetch https://github.com/henmedia/layerling.git "$U"
cp tests/perf/{productionSession.mjs,cumulativeSession.mjs,processMemory.mjs,sessionRetention.ts,storageSession.mjs} "$d/driver/"
for arm in A F U; do
  git archive "${!arm}" | tar -x -C "$d/$arm"
  (cd "$d/$arm" && HOME="$d/empty" npm ci --ignore-scripts --no-audit --no-fund --cache="$d/npm")
done
cd "$d"
cat >box <<'BOX'
#!/bin/bash
set -eu
d=$PWD
arm=$1
shift
case $arm in A|U|F);; *)exit 2;;esac
node=/opt/codex/runtimes/codex-primary-runtime/dependencies/node
exec bwrap --die-with-parent --unshare-all --clearenv --new-session \
 --ro-bind /usr /usr --symlink usr/bin /bin --symlink usr/lib /lib --symlink usr/lib64 /lib64 \
 --proc /proc --dev /dev --tmpfs /dev/shm --tmpfs /tmp --dir /tmp/home --dir /run \
 --ro-bind /etc/fonts /etc/fonts --ro-bind /etc/hosts /etc/hosts --ro-bind /etc/ld.so.cache /etc/ld.so.cache \
 --ro-bind /sys/fs/cgroup/memory.max /sys/fs/cgroup/memory.max --ro-bind /sys/fs/cgroup/memory.current /sys/fs/cgroup/memory.current \
 --ro-bind "$node" /node --bind "$d/$arm" /app --ro-bind "$d/driver" /driver --bind "$d/profiles" /profiles \
 --ro-bind /tmp/layerling-2b1/fixture.lyl /fixture/fixture.lyl --ro-bind /tmp/layerling-2b1/expected.json /fixture/expected.json \
 --setenv HOME /tmp/home --setenv PATH /node/bin:/usr/bin --setenv NODE_PATH /node/node_modules \
 --setenv MEM_CONTAINER 1 --setenv NEXT_TELEMETRY_DISABLED 1 --setenv LANG C.UTF-8 --setenv TZ UTC \
 --setenv SESSION_PROFILE_PARENT /profiles --setenv SESSION_DISK 1 --setenv ARM "$arm" --chdir /app "$@"
BOX
cat >driver/run <<'RUN'
set -eu
node node_modules/next/dist/bin/next start apps/web -H 127.0.0.1 -p 3188 >/tmp/server.log 2>&1 &
export CHROME_BIN=/usr/lib/chromium/chromium
pid=$!
trap 'kill "$pid" || true; tail -c 400 /tmp/server.log >&2' EXIT
for n in {1..100};do grep -q Ready /tmp/server.log && break; sleep .3;done
node /driver/productionSession.mjs /fixture "$1" "${2:-cumulative}"
RUN
for arm in A F U; do bash box "$arm" npm run build; done
for arm in F A U; do
  bash box "$arm" bash /driver/run 1 >"$arm-cap.jsonl"
  bash box "$arm" bash /driver/run 2 >"$arm-pilot.jsonl"
done
sha256sum profiles/block.step
for tag in A1 F1 U1 F2 U2 A2 U3 A3 F3 U4 F4 A4 F5 A5 U5 A6 U6 F6; do
  bash box "${tag:0:1}" bash /driver/run 20 >"$tag.jsonl" 2>"$tag.err"
  grep '"recovered":true' "$tag.jsonl"
  grep '"completed":20' "$tag.jsonl"
done
bash box F bash /driver/run 2 controls >Fcontrol.jsonl
```

The short controls use count 1 for STEP and count 2 for compatibility. Count 20 runs the matrix workload. Retain JSONL and stderr privately. CSVs omit random project IDs. Session values use MiB (bytes divided by 1,048,576), elapsed milliseconds and counts. JS and backing peaks come from maxima, RSS from peak. Checkpoints use heap.usedSize, heap.backingStorageSize, rss, summed role PSS, role private bytes, resources, workerTargets and tracked.positions. Samples and miss count completed and rejected peak queries. Empty cells mean unavailable. Each steps row lists the 20 observations in execution order.

## Phase 2D.6.2 recommendation

Use F's upper observed 500k bounds of 671 MiB page heap, 1,914 MiB backing storage and 3,503 MiB tree RSS as reference points on this host, never as additive requirements or a linear forecast. First isolate save churn during traversal and compare warmed volume estimates. Preserve full history and the exact hash gate. If separately approved, preflight a single larger synthetic project with private-memory, disk quota and cgroup headroom checks before any extended run. Stop on a mismatch, storage failure, crash or pressure threshold. No million-triangle workload ran here.
