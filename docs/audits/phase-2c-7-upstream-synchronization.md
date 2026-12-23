# Phase 2C.7 — upstream synchronization

## Scope and ancestry

[PR #6](https://github.com/radmonius/layerling/pull/6) merged at `020923a22f11b7b2497db01d4b07f81a98779bc2` (main and performance baseline). Its reviewed head `6bdeeee94a31ab3d6d4a3bd65279e19743a424b6` and integrated upstream `c793764ac16a64a0869b1fc6b89e9f9c92319079` remain ancestors. The latter was the merge base.

The two parents of candidate `89b6aad4651d2cc9d039cc62a15ee058bff01a41` are that main commit and pinned henmedia/layerling `f2755c046398d9d5ed1a570a6c4332fd2d24df96`, in that order. The pin stayed fixed. Preserve both parents with a merge commit on eventual integration.

- Matched all 221 IDs in the saved Phase 2C.6 inventory through `d37e3b0017dade13f2d6cfbb671da60314fb2384`. Adopted bounded ZIP inflation, history and metadata validation, storage estimates, stale operation guards, STEP cleanup and solid reuse, kernel fault handling, cache key corrections and sketch preview improvements. See also the new Grade 2 Braille runtime below.
- Reviewed the [17 subsequent commits](https://github.com/henmedia/layerling/compare/d37e3b0017dade13f2d6cfbb671da60314fb2384...f2755c046398d9d5ed1a570a6c4332fd2d24df96) including merges. Adapter generation and sectional hollowing add worker tasks and previews. Other changes cover bent tube lids, head profiles, manual hook and peg placement, settings validation, controls, translations, release notes and tests. Missing hook marks retain automatic placement. These additions do not replace the memory work.
- Total upstream range spans 238 commits and 705 paths. Seven files overlapped. Git resolved separate hunks without textual conflicts. The resulting tree matches the preflight merge. Stable zero-context application patch IDs agree before and after integration in **both** directions (fork `2f7ed55c0bbaf9f6e7f5f6a1c5d66f69f3b2e135`, upstream `a7ed52ae7f47930f6da1db9e7a58587fb33372c4`). No manual application edits. Whitespace warnings against main are confined to six upstream liblouis table files, left unchanged.

## Overlap review

| Area | Integrated behavior |
|---|---|
| page.tsx, LayerlingEditor.tsx, WorkplaneViewport.tsx | Announcements, editor tools, viewport updates and storage estimates coexist with opt-in sampling, weak viewport access and autosave tracing. Stored size and live memory remain distinct. |
| geometryWorker.ts, geometryWorkerTypes.ts, geometry.worker.ts | Both new task names reach matching dispatch handlers through existing worker machinery. Cancellation, fallback and stale result guards coexist with trace completion and optional telemetry. Phase 2B's first-element guard, transfer ownership and reference reuse survive unchanged. |
| lylProject.ts | Bounded inflation and validation precede deferred Float64 reconstruction. Cold entries retain compact views, shared and active geometry retain eager reuse. Digest handling, release of expanded references, mesh relief and signature caching remain in place. Invalid history is rejected explicitly. |

## Dependencies and security

Both production-only and inclusive npm lock audits reported **zero** vulnerabilities. GitHub's npm advisory API returned no active matches across 219 exact package/version pairs. Its sole match was withdrawn [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf), CVE-2026-112366 for dev-only picomatch 4.0.7, withdrawn 2026-11-18. The manifests change only the application version from 1.210.0 to 1.211.0. Workflows are unchanged.

Upstream also ships [liblouis 3.40.0](../../apps/web/public/liblouis/README.txt) as JS, WASM and tables under LGPL-2.1-or-later. No native user installation is required. GitHub public repository advisories and the global liblouis package query returned no entries. npm cannot attest to vendored code. Those searches do not establish full CVE coverage, binary provenance or license compliance. Verify source-to-binary provenance and redistribution obligations before release. No independent binary rebuild or fresh application-wide security audit here.

## Reopening experiment

Five adjacent comparisons ran in order AB, BA, AB, BA, AB (A main, B candidate). Each session used a fresh Chromium 156.0.8078.79 profile on the same Linux host with four CPU equivalents, 32 GiB cgroup limit, Node 24.22.3 and shared dependencies. The unchanged harness checks SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f` on the 500,000-triangle archive with 11 mesh assets.

Each session opens three times without forced collection between loads. The harness samples JS heap every 25 ms and at stage boundaries. Browser process tree RSS is sampled every 50 ms through reopening and can double-count shared pages. Peaks can miss short allocations. Geometry ready includes display geometry construction, excluding paint. After packing and two test-only GC requests, each profile performs two complete undo/redo cycles and checks placements and exact Float64 position and available normal digests for all 21 entries. Navigation times exclude the final digest checks.

Cells show median (range) across five profiles per revision. Last column gives median of within-pair differences in row units. Repeat mean uses the last two opens per profile.

| Metric | Main | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 1335.4 (1040.4–1901.1) | 1638.2 (1562.0–1904.7) | +302.8 |
| Cold peak MiB | 782.8 (745.5–853.3) | 958.2 (879.1–987.0) | +108.4 |
| Higher of two repeat peaks MiB | 1335.4 (1040.4–1901.1) | 1638.2 (1562.0–1904.7) | +302.8 |
| Browser tree RSS peak MiB | 1999.7 (1766.4–2551.9) | 2274.2 (2239.3–2593.8) | +274.5 |
| Live heap after requested GC MiB | 435.5 (435.5–435.6) | 437.8 (437.8–437.8) | +2.3 |
| Import cold ms | 2961.4 (2851.8–3780.7) | 4456.0 (4095.3–5031.5) | +1202.5 |
| Import repeat mean ms | 2847.4 (2694.4–2988.0) | 4192.2 (3832.2–4385.5) | +1359.4 |
| Display geometry ready cold ms | 3114.9 (2922.1–3856.5) | 4615.6 (4183.0–5107.6) | +1205.1 |
| Display geometry ready repeat mean ms | 2990.2 (2782.8–3098.1) | 4440.3 (3915.7–4485.4) | +1436.6 |
| First undo sweep ms | 113.9 (92.2–181.7) | 101.1 (97.9–126.1) | -16.0 |
| First redo sweep ms | 0.3 (0.1–0.3) | 0.2 (0.1–0.3) | +0.0 |
| Second undo sweep ms | 0.1 (0.1–0.2) | 0.1 (0.0–0.2) | -0.1 |
| Second redo sweep ms | 0.2 (0.1–0.3) | 0.1 (0.0–0.2) | -0.1 |
| Slowest navigation step ms | 30.5 (23.7–51.0) | 25.2 (23.7–35.9) | -6.8 |
| Cold expanded checkpoint MiB | 514.6 (514.6–514.6) | 700.2 (665.9–700.3) | +185.6 |
| Cold hash checkpoint MiB | 514.7 (514.7–514.7) | 700.3 (666.0–700.4) | +185.6 |
| Cold decode checkpoint MiB | 738.4 (704.0–807.1) | 941.1 (824.0–958.4) | +151.3 |
| Cold history checkpoint MiB | 738.4 (704.0–807.1) | 941.1 (821.0–958.2) | +151.2 |
| Cold display checkpoint MiB | 782.8 (745.5–853.3) | 879.1 (832.9–987.0) | +50.8 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 853.3 / 986.3 / 1040.4 | 1766.4 | 435.5 | 3780.7 / 2715.7 / 2673.0 | 3856.5 / 2801.6 / 2764.1 | 107.7 / 0.1 / 0.1 / 0.1 | 26.1 |
| 1 / candidate | 879.1 / 1082.0 / 1602.6 | 2244.0 | 437.8 | 4456.0 / 3874.1 / 3952.9 | 4615.6 / 3962.4 / 4060.9 | 126.1 / 0.2 / 0.0 / 0.1 | 35.9 |
| 2 / base | 782.2 / 1175.6 / 1294.4 | 1924.4 | 435.5 | 2893.9 / 3298.9 / 2547.1 | 2977.9 / 3391.6 / 2615.7 | 181.7 / 0.3 / 0.1 / 0.2 | 51.0 |
| 2 / candidate | 958.2 / 1501.6 / 1904.7 | 2593.8 | 437.8 | 4096.4 / 4680.4 / 3984.3 | 4183.0 / 4758.5 / 4122.1 | 101.1 / 0.1 / 0.2 / 0.1 | 25.4 |
| 3 / base | 745.5 / 1329.9 / 1335.4 | 1999.7 | 435.5 | 2961.4 / 3260.7 / 2405.0 | 3114.9 / 3442.6 / 2507.7 | 159.5 / 0.3 / 0.2 / 0.1 | 50.8 |
| 3 / candidate | 987.0 / 1320.4 / 1638.2 | 2274.2 | 437.8 | 5031.5 / 4440.5 / 3944.0 | 5107.6 / 4525.4 / 4445.4 | 100.8 / 0.3 / 0.1 / 0.2 | 25.2 |
| 4 / base | 850.0 / 1148.6 / 1534.7 | 2169.6 | 435.5 | 3538.3 / 3079.0 / 2615.9 | 3620.1 / 3156.1 / 2824.4 | 92.2 / 0.1 / 0.1 / 0.3 | 23.7 |
| 4 / candidate | 958.4 / 1500.8 / 1562.0 | 2239.3 | 437.8 | 4674.2 / 4897.8 / 3873.3 | 4800.7 / 4975.0 / 3974.6 | 102.5 / 0.3 / 0.1 / 0.1 | 24.7 |
| 5 / base | 782.8 / 1364.2 / 1901.1 | 2551.9 | 435.6 | 2851.8 / 3342.3 / 2633.7 | 2922.1 / 3492.2 / 2704.1 | 113.9 / 0.3 / 0.1 / 0.3 | 30.5 |
| 5 / candidate | 881.4 / 1086.0 / 1698.2 | 2346.9 | 437.8 | 4095.3 / 3869.0 / 3795.4 | 4208.9 / 3938.4 / 3892.9 | 97.9 / 0.2 / 0.0 / 0.0 | 23.7 |

## Regression investigation and decision

**Hold for remediation.** All ten sessions passed, including 30 imports and 800 navigation steps. Median cold and repeat import times rose **50.5% and 47.2%** respectively. Both slowed in every pair, with disjoint ranges. Display readiness followed import. Navigation showed no consistent slowdown and sub-millisecond sweeps are sensitive to timer resolution.

Median session peak JS heap rose **22.7%**, browser RSS **13.7%** and post-GC heap **0.5%** (ratios of medians). Four of five pairs had higher peak heap and RSS. Ranges overlap and pair five reversed both signs. Collection timing can affect peaks. The cold expansion checkpoint already shows an extra 185.6 MiB at the median, before JSON parsing, hashing, mesh decoding or history restoration. The small post-GC difference is consistent with temporary allocation pressure. It cannot rule out longer-session leaks.

Main hands each large compressed member to one-shot inflate. The pin retains four concurrent slots but streams 16 KiB owned slices with drain callbacks. This adds transfers and scheduling. The reader checks emitted bytes, holds output chunks, then joins multi-chunk entries into contiguous arrays while earlier decoded members remain in the archive map. Phase 2C.6 already measured 11 joins totaling 396,000,176 output bytes per open. That is cumulative work, not simultaneous live memory. Preserve the size checks, termination paths and asset integrity validation.

### Decompression control

To separate this path from all other upstream changes, three additional interleaved pairs used disposable baseline sources (original, stream, stream, original, original, stream). For the stream arm only, replace the fflate import of inflate with AsyncInflate and copy from `const UNZIP_WORKERS =` up to but excluding `function unzipAsync(` in lylProject.ts from the candidate. For both arms record performance.now() minus start at the existing expanded marker in reopenPage.ts and include it in opens. Run the same harness with the same archive. The stream arm still reports the baseline Git SHA because the change is temporary. No probe edits ship.

| Control metric | Original median (runs) | Stream median (runs) |
|---|---|---|
| Cold through expansion ms | 1597 (1597, 1829, 1424) | 2622 (2693, 2354, 2622) |
| Repeat mean through expansion ms | 1801 (1801, 1841, 1755) | 2771 (2771, 2698, 2850) |
| Cold remaining import ms | 1504 (1460, 2046, 1504) | 1495 (1476, 1637, 1495) |
| Repeat mean remaining import ms | 1115 (1138, 1115, 1106) | 1005 (1005, 1098, 988) |
| Cold heap peak MiB | 751 (783, 751, 748) | 956 (863, 956, 956) |
| Mean of two repeat heap peaks MiB | 1201 (1218, 1201, 1201) | 1657 (1311, 1678, 1657) |
| Browser tree RSS peak MiB | 1991 (1925, 2002, 1991) | 2503 (2180, 2511, 2503) |

Changing only the decompressor reproduced the slowdown and memory pressure in all three pairs. Approximately one second of extra work occurs before parsing, with no comparable increase in the rest of import. This implicates the bounded reader as a major contributor. The control cannot assign all of the full-branch difference to that reader or distinguish transfer overhead from chunk assembly and GC. One host, browser and synthetic archive limit generalization.

## Validation and next priorities

Local TypeScript and 447 tests in 57 files passed. Coverage includes worker and transfer paths, diagnostics, history, legacy and packaged project handling, autosave supersession and thumbnails, save retry, orphan recovery selection, rescue copies, backup restore and new upstream tools. These automated checks do not simulate a real device crash. See the PR checks for the full six unit shards, nine E2E shards, production build, generated-file check and static export on the report commit.

Before merging, address the reopening regression with security checks intact and repeat the paired tests. Review the following Phase 2D priorities separately. No Phase 2D implementation is included.

1. Measure transfer frequency, output chunk lifetime and join overlap under bounded inflation, including constrained devices and multiple archive shapes.
2. Measure actual painted-frame latency, first undo and long-session retention on mixed projects. Keep the upstream storage meter separate from live-memory measurements.
3. Focus kernel and GPU work on remaining cache retention and native lifetimes. Reuse upstream cancellation, bounds validation and STEP cleanup.

## Reproduction

Use Bash, a checkout containing both parents and the merge, and the [original generator instructions](phase-2c-project-reopening-optimization.md#reproduction) to prepare fixture.lyl and expected.json in /tmp/layerling-2b1. Verify the digest above. Use normal sandboxed Chromium where supported. This isolated container required MEM_CONTAINER=1, which disables Chromium sandboxing.

```bash
set -e
base=020923a22f11b7b2497db01d4b07f81a98779bc2
candidate=89b6aad4651d2cc9d039cc62a15ee058bff01a41
pin=f2755c046398d9d5ed1a570a6c4332fd2d24df96
git merge-base --is-ancestor c793764ac "$base"
git merge-base --is-ancestor "$pin" "$candidate"
git show -s --format='%H %P' "$candidate"
git log --oneline d37e3b001.."$pin"
for edge in "c793764ac $base" "$pin $candidate" "c793764ac $pin" "$base $candidate"; do
  git diff -U0 $edge -- apps | git patch-id --stable
done
npm ci
npm audit --package-lock-only --omit=dev --json
npm audit --package-lock-only --include=dev --json
gh api 'advisories?affects=liblouis&per_page=100'
gh api repos/liblouis/liblouis/security-advisories
# Repeat the batched GitHub npm queries from Phase 2C.5, reproduced below.
python3 - <<'PY'
import json, subprocess, urllib.parse
lock=json.load(open("package-lock.json"))["packages"]
pairs=sorted(set((v.get("name") or k.split("node_modules/")[-1],v["version"]) for k,v in lock.items() if k))
for i in range(0,len(pairs),40):
    names=[name+"@"+version for name,version in pairs[i:i+40]]
    query=urllib.parse.urlencode(dict(ecosystem="npm",affects=",".join(names),per_page=100))
    subprocess.run(["gh","api","--paginate","advisories?"+query,"--jq",
                    ".[]|[.ghsa_id,.cve_id,.severity,.withdrawn_at]"],check=True)
PY
out=$(mktemp -d)
git clone --local --no-checkout . "$out/tree"
ln -s "$PWD/node_modules" "$out/tree/node_modules"
(
  cd "$out/tree"
  for arm in base candidate candidate base base candidate candidate base base candidate; do
    git switch -q --detach "${!arm}"
    MEM_CONTAINER=1 node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 >> "$out/$arm"
  done
)
# Node 22 for CI
npm run typecheck
npm test -- tests/unit/{reopenGeometry,historyMemoryMeter,historyMeshRelief,historyStepSizes,editorHistory,geometryWorker,geometryPacking,projectAssets,memoryPanel,memoryDiagnostics}.test.ts tests/unit/*gp31-01*.test.ts tests/unit/*gp31-04*.test.ts tests/unit/*gp31-05*.test.ts tests/unit/*gp29-07*.test.ts tests/unit/lylProject*.test.ts tests/unit/{designListStorage,ag35EHistoryReliefSave,projectShapesDb,projectShapePersistence,projectBackup,saveRescueCopy,restoreFromBackupFolder,historyRestore,geometryViewTransfer,serviceWorker,audit-gp31-07-braille-liblouis}.test.ts tests/unit/*utosave*.test.ts tests/unit/*ecovery*.test.ts tests/unit/*save-retry*.test.ts $(git diff --name-only d37e3b001 f2755c046 -- tests/unit) --maxWorkers=3
for i in {1..6}; do npm test -- --shard=$i/6; done
for i in {1..9}; do npm run test:e2e -- --shard=$i/9; done
LAYERLING_TYPES_CHECKED=1 npm run build
LAYERLING_TYPES_CHECKED=1 npm run export
```
