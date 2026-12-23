# Phase 2C.8 — bounded project decompression

**The reopening performance hold can be lifted.** Median peak JS heap and RSS are within 5% of main, and imports are faster. See the [validation and recommendation](#validation-and-merge-recommendation).

## Decision context

The [Phase 2C.7 controls](phase-2c-7-upstream-synchronization.md#decompression-control) isolated the regression to large-member expansion. This experiment keeps upstream fixed at `f2755c046398d9d5ed1a570a6c4332fd2d24df96`. No further synchronization, dependency change or project format change.

| Version | Commit |
|---|---|
| main after PR #6 | `020923a22f11b7b2497db01d4b07f81a98779bc2` |
| pr, unmodified PR #7 | `5278d3a892c25b67d1d3bc1c88e32546aa36a30d` |
| opt, optimized PR #7 | `1670dc7c85e818526828751fd1d36b0686ac580c` |

## Transfer and allocation experiments

The fixture contains eleven 36,000,016-byte mesh members, each about 7.64 MB compressed. The prior path sent 467 slices per mesh and accumulated output before a final join. The 396,000,176 bytes of join destinations overlap the chunks being copied. This is cumulative traffic, not an estimate of peak savings.

A disposable Chromium harness replayed those eleven compressed ranges outside project parsing. Three passes per configuration, reversing order on the middle pass, requested GC between cases. Every decoder consumed at most 16 KiB per input step. The first series varied input transfer size with fflate Inflate and returned chunks, then changed output ownership, concurrency and copy timing one at a time. The second series kept direct assembly and compared the browser decoder to fflate. All cases checked emitted lengths. Full coordinate validation follows separately.

Medians below include worker startup. Output messages include the finish reply but exclude drain acknowledgments. Assembly is summed handler time across workers including output dispatch or writes and final joins, excluding decode. It can overlap in wall time. Heap is sampled on the page, excluding worker heaps. These short probes are directional and include warmup effects.

| Series and configuration | Input transfers | Output messages | Assembly ms | Wall ms | Page peak MiB |
|---|---:|---:|---:|---:|---:|
| 1. 16 KiB transfers, return parts | 5137 | 5148 | 498 | 2225 | 730 |
| 1. 128 KiB transfers | 649 | 5148 | 902 | 2545 | 729 |
| 1. 1 MiB transfers | 88 | 5148 | 1044 | 2186 | 729 |
| 1. Whole member, return parts | 11 | 5148 | 1208 | 2578 | 710 |
| 1. Whole member, join in worker | 11 | 11 | 352 | 2317 | 659 |
| 1. Direct worker writes, four slots | 11 | 11 | 333 | 2168 | 571 |
| 1. Direct, two slots | 11 | 11 | 332 | 2879 | 585 |
| 1. Direct, four, copy at dispatch | 11 | 11 | 326 | 2062 | 527 |
| 2. fflate direct, four, copy at dispatch | 11 | 11 | 545 | 2347 | 527 |
| 2. Browser direct, four, copy at dispatch | 11 | 11 | 195 | 614 | 561 |
| 2. Browser direct, two, copy at dispatch | 11 | 11 | 242 | 1179 | 527 |
| 2. Browser direct, four, existing snapshot | 11 | 11 | 231 | 630 | 571 |

Larger transfers alone gave inconsistent timings. Keeping output local and transferring the finished allocation removed thousands of messages. Direct writes eliminate the retained parts list and final concatenation, though the decoder still emits temporary blocks. With identical members a 96 MiB output budget admits two at once, versus four at 160 MiB. Two slowed both decoders. A dynamic byte scheduler for heterogeneous archives was not tested. Delaying the input copy saved some sampled heap but risked observing later mutations of caller-owned bytes. Keep the established snapshot boundary.

## Selected path and safeguards

- [Reader](../../apps/web/src/lib/lylProject.ts) retains ZIP inspection, file/path and size checks, member selection, four slots, integrity checks and existing failure fan-out. Stored, small and poorly compressible members keep their original paths.
- [Admission](../../apps/web/src/lib/projectInflate.ts) and the worker both require 512 KiB to 40 MiB declared output, at most 12 MiB compressed input and at most 8 times packed length. Output reservations are bounded by 160 MiB per archive across four optimized slots. This is not a global browser memory bound. Ineligible members and browsers without raw DEFLATE support keep the bounded fflate implementation. No new end-user installation.
- Transfer only an isolated compressed copy. The [worker](../../apps/web/src/workers/projectInflate.worker.ts) feeds a browser DecompressionStream with backpressure and zero queued source high-water mark. Check each result against remaining room before writing. Require exact final length and decoder completion, cancel on error, transfer the exact destination back and terminate. A wrong declaration cannot trigger a larger destination or silent truncation. A strict decoder may reject nonconforming archives tolerated by older readers.
- [Worker lifecycle](../../apps/web/src/lib/projectInflateWorker.ts) checks build compatibility, reply type and size. A failed start before transfer can use the existing path. A decode, messaging, timeout (60 seconds per member), build or transfer error after worker setup fails the archive and stops siblings. Late callbacks cannot revive a cancelled task. No retries on corrupt input, additional telemetry or production GC.

## Five interleaved comparison blocks

Order was main/pr/opt, pr/opt/main, opt/main/pr, main/opt/pr, opt/pr/main. Fresh profiles on Linux, Chromium 156.0.8078.79, Node 24.22.3, four CPU equivalents and 32 GiB. Shared dependencies and identical optimized harness on all three revisions. The Vite harness supplies the Next.js build stamp to page and worker. Two preliminary pilot starts failed before timing because Vite lacked that substitution. An initial isolated probe also read the length of an already transferred chunk. All reported runs used the corrected probes.

Fixture SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. Each profile opens the same 500,000-triangle archive three times without requested collection between opens. JS heap samples every 25 ms plus stage checkpoints and browser tree RSS every 50 ms cover reopening. RSS can count shared pages multiple times. Ready means display geometry constructed, excluding paint. Retained heap follows packing and two test-only collection requests. Each sweep has 20 steps. Navigation timings exclude final Float64 verification.

Medians (range) across profiles. Repeat time averages the two warm opens within each profile. Percentages compare optimized median to each reference median, omitted for sub-millisecond references.

| Metric | Main | PR before | Optimized | vs main | vs PR before |
|---|---:|---:|---:|---:|---:|
| Session peak JS MiB | 1431.7 (1024.4–1479.8) | 1698.1 (1541.5–1853.3) | 1450.9 (1220.6–1571.3) | +1.3% | -14.6% |
| Cold peak JS MiB | 781.9 (745.7–847.6) | 900.7 (881.5–958.2) | 775.1 (746.8–852.4) | -0.9% | -13.9% |
| Higher repeat peak JS MiB | 1431.7 (1024.4–1479.8) | 1698.1 (1541.5–1853.3) | 1450.9 (1220.6–1571.3) | +1.3% | -14.6% |
| Cold expansion JS MiB | 514.6 (514.6–514.6) | 700.2 (665.8–700.3) | 516.9 (516.9–516.9) | +0.4% | -26.2% |
| Peak browser RSS MiB | 2045.4 (1748.1–2113.6) | 2385.8 (2228.4–2541.9) | 2112.8 (1884.0–2220.5) | +3.3% | -11.4% |
| Retained JS MiB | 435.5 (435.5–435.5) | 437.8 (437.8–437.9) | 437.8 (437.8–437.9) | +0.5% | +0.0% |
| Import cold ms | 3728.8 (3092.7–4371.7) | 4339.6 (4004.3–5971.4) | 2617.8 (2550.6–3118.4) | -29.8% | -39.7% |
| Import repeat ms | 3278.1 (2886.7–3343.9) | 4331.9 (4197.3–4649.2) | 2759.2 (1957.7–3070.8) | -15.8% | -36.3% |
| Ready cold ms | 3816.3 (3498.2–4541.2) | 4457.1 (4076.3–6063.6) | 2935.7 (2659.6–3223.6) | -23.1% | -34.1% |
| Ready repeat ms | 3409.7 (3013.1–3487.9) | 4440.7 (4281.7–4754.3) | 2870.5 (2159.4–3185.7) | -15.8% | -35.4% |
| First undo ms | 190.5 (111.8–581.6) | 103.3 (90.1–174.7) | 105.5 (96.7–189.7) | -44.6% | +2.1% |
| First redo ms | 0.2 (0.1–0.2) | 0.2 (0.0–0.2) | 0.2 (0.1–0.2) | — | — |
| Second undo ms | 0.1 (0.1–0.2) | 0.0 (0.0–0.2) | 0.1 (0.0–0.1) | — | — |
| Second redo ms | 0.1 (0.0–0.3) | 0.1 (0.1–0.2) | 0.2 (0.0–0.3) | — | — |
| Longest step ms | 58.0 (29.4–372.1) | 26.1 (22.8–82.3) | 28.6 (26.3–73.6) | -50.7% | +9.6% |

### Individual sessions

Triples are cold and two repeats. Sweeps are undo, redo, undo, redo.

| Block / version | JS peaks MiB | RSS MiB | Retained MiB | Import ms | Ready ms | Sweeps ms | Longest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / main | 847.6 / 994.8 / 1466.1 | 2091.5 | 435.5 | 4371.7 / 3297.4 / 3390.4 | 4541.2 / 3417.1 / 3558.7 | 420.3 / 0.2 / 0.2 / 0.0 | 250.7 |
| 1 / pr | 958.2 / 1497.3 / 1853.3 | 2541.9 | 437.9 | 4277.6 / 5089.5 / 4208.9 | 4457.1 / 5202.8 / 4305.8 | 90.1 / 0.0 / 0.0 / 0.2 | 22.8 |
| 1 / opt | 850.3 / 1096.8 / 1571.3 | 2172.4 | 437.9 | 3005.8 / 2652.6 / 2865.7 | 3180.9 / 2738.5 / 3002.6 | 189.7 / 0.2 / 0.1 / 0.3 | 73.6 |
| 2 / main | 847.1 / 1013.3 / 1024.4 | 1748.1 | 435.5 | 3269.4 / 3204.1 / 3352.0 | 3681.6 / 3276.8 / 3542.5 | 190.5 / 0.1 / 0.2 / 0.3 | 58.0 |
| 2 / pr | 900.7 / 1086.0 / 1726.2 | 2385.8 | 437.8 | 4810.7 / 3897.1 / 4760.5 | 4915.8 / 4035.3 / 4846.2 | 103.3 / 0.2 / 0.2 / 0.2 | 26.1 |
| 2 / opt | 852.4 / 1096.8 / 1450.9 | 2103.7 | 437.8 | 2617.8 / 2558.3 / 2574.5 | 2703.9 / 2637.4 / 2656.7 | 101.4 / 0.1 / 0.0 / 0.2 | 26.3 |
| 3 / main | 745.7 / 1018.5 / 1431.7 | 2045.4 | 435.5 | 3829.9 / 2988.5 / 3251.6 | 3935.3 / 3074.6 / 3361.2 | 581.6 / 0.1 / 0.1 / 0.1 | 372.1 |
| 3 / pr | 881.5 / 1085.5 / 1541.5 | 2237.9 | 437.8 | 5971.4 / 5450.8 / 3725.1 | 6063.6 / 5655.0 / 3827.6 | 174.7 / 0.2 / 0.0 / 0.1 | 82.3 |
| 3 / opt | 746.8 / 1382.3 / 1446.0 | 2220.5 | 437.8 | 2550.6 / 2830.5 / 2812.0 | 2935.7 / 2958.5 / 2927.9 | 105.5 / 0.2 / 0.1 / 0.1 | 28.6 |
| 4 / main | 781.9 / 1009.8 / 1431.5 | 2042.9 | 435.5 | 3092.7 / 3087.2 / 2686.1 | 3498.2 / 3156.9 / 2869.2 | 130.3 / 0.2 / 0.1 / 0.1 | 37.1 |
| 4 / pr | 883.1 / 1083.9 / 1698.1 | 2392.6 | 437.8 | 4004.3 / 4354.5 / 4309.2 | 4076.3 / 4423.6 / 4411.7 | 137.9 / 0.2 / 0.0 / 0.1 | 32.5 |
| 4 / opt | 768.9 / 1212.3 / 1220.6 | 1884.0 | 437.8 | 2582.5 / 2235.9 / 1679.5 | 2659.6 / 2528.7 / 1790.2 | 125.6 / 0.2 / 0.0 / 0.2 | 30.0 |
| 5 / main | 772.7 / 1431.7 / 1479.8 | 2113.6 | 435.5 | 3728.8 / 3555.8 / 3054.1 | 3816.3 / 3676.7 / 3275.1 | 111.8 / 0.2 / 0.1 / 0.2 | 29.4 |
| 5 / pr | 958.2 / 1505.8 / 1566.0 | 2228.4 | 437.8 | 4339.6 / 4420.9 / 3973.7 | 4412.8 / 4505.4 / 4057.9 | 93.9 / 0.2 / 0.1 / 0.1 | 24.0 |
| 5 / opt | 775.1 / 1434.0 / 1482.1 | 2112.8 | 437.9 | 3118.4 / 2988.0 / 3153.7 | 3223.6 / 3132.0 / 3239.4 | 96.7 / 0.2 / 0.1 / 0.0 | 26.9 |

## Interpretation

The optimized medians meet the target against main. Relative to unmodified PR #7 the session peak fell 14.6%, RSS fell 11.4%, cold import fell 39.7% and repeat import fell 36.3%. All five blocks improved on all four measures against the unmodified PR. Median within-block changes against that PR were −275.2 MiB heap, −282.1 MiB RSS, −1421.8 ms cold and −1766.7 ms repeat. Retained memory was effectively unchanged. The early expansion checkpoint returned to within 2.3 MiB of main.

Against main the corresponding paired differences were +14.3 MiB, +80.9 MiB, −651.6 ms and −584.8 ms. The 5% goal applies to median results. Some individual runs exceeded it, particularly block two with unusually low baseline memory. GC timing, changing host load, one Chromium version and one archive limit generalization. Other browsers or entry sizes taking the fallback may retain the prior performance. No evidence here of a consistent navigation regression. First undo and maximum step medians differ from unmodified PR by +2.2 and +2.5 ms, but the paired differences are −1.9 and +0.2 ms. Main had large outliers. Avoid attributing faster undo to decompression.

All 45 opens restored 21 entries at index 20 and 500,000 triangles. Each of 15 sessions traversed the full history twice in both directions (1,200 steps overall), checking placement and coordinate counts, then verified Float64 position and available normal digests for every state. No geometry or history changes.

## Liblouis 3.40.0 review

**No confirmed applicable published CVE found in the sources checked.** This is a separate vendored component, outside npm audit. The [GitHub public project advisories](https://github.com/liblouis/liblouis/security/advisories) and global package query returned no entries. A complementary [CVE list search](https://github.com/search?q=repo%3ACVEProject%2FcvelistV5+liblouis&type=code) returned 22 records. Their descriptions refer to older releases or distributions. The newest, CVE-2023-26767, CVE-2023-26768 and CVE-2023-26769, identify 3.24.0. CVE-2022-31783 and [CVE-2022-26981](https://github.com/advisories/GHSA-xrp8-mw8v-p6mq) describe 3.21.0 or earlier. [Release notes](https://github.com/liblouis/liblouis/releases/tag/v3.40.0) document memory safety fixes in 3.40.0. The Debian tracker returned HTTP 403 on both attempts, so that source was unavailable. Indexed text searches cannot guarantee complete coverage.

The browser loader uses the bundled UEB tables and forward translation. Public upstream reports [2264](https://github.com/liblouis/liblouis/issues/2264), [2280](https://github.com/liblouis/liblouis/issues/2280) and [2281](https://github.com/liblouis/liblouis/issues/2281) concern hangs with other or custom tables. Applicability to this fixed table set is unconfirmed. Track upstream resolution. No exploit testing or translation changes here.

**Provenance.** Files are unchanged from pinned Layerling upstream, introduced by `2bca9f6770f3d4196aafa53735ab1ce5b515dc84`. GitHub verified annotated [tag v3.40.0](https://github.com/liblouis/liblouis/releases/tag/v3.40.0) object `e0428b180fc0617f6421c0708d1b6f37f9b4a2a5` at source commit `de59b54672b1e498a39ae3ca64cc24ec4af9667e`. The runtime's lou_version returns 3.40.0. All nine tables and COPYING.LESSER compare byte-for-byte with the tag. The [build script](../../scripts/build-liblouis.mjs) identifies source units and exports. Emscripten was unavailable and its version is unpinned. The hashes identify the delivered files, without proving a source-to-binary match.

| Asset | SHA-256 |
|---|---|
| liblouis.js | `e13ebae92d8e414115a3c33b95662520ae58cfaf7108300bc69659619f3617fb` |
| liblouis.wasm | `ce10698cd8e167c2275a67dff06f1a10e6856bbd0f5166d542d5d7be84e1bafc` |

**Distribution.** The [notice](../../apps/web/public/liblouis/README.txt) identifies LGPL-2.1-or-later, links corresponding source and explains replacement. The license, table notices, distinct JS/WASM files and translated README notices are present. Before redistribution, ensure recipients have equivalent access to complete corresponding source and build materials alongside binaries, can replace the module and debug modifications, and receive notices with offline copies. Retain a pinned toolchain and matching source archive for reproducibility. A third-party release URL alone is insufficient evidence of fulfillment for every distribution channel. This review does not certify downstream legal compliance.

## Validation and merge recommendation

**Lift the Phase 2C.7 performance hold. Recommend independent review and a merge commit after normal review and required checks.** Keep the Liblouis source distribution and reproducibility follow-up visible before release. The pinned upstream ancestry remains intact. No automatic merge.

GitHub reported no hosted checks for the implementation head. The following ran locally on Linux with Node 22 using the existing dependency tree and repository CI shard layout.

- TypeScript, production build, generated-file diff and static export passed. Static export verified five worker public paths and staged 1,028 offline files. Exported liblouis files match the source tree.
- Chromium loaded the emitted decompression worker directly from the static export. It consumed a transferred copy of the first fixture member, returned bytes matching an independent Python ZIP SHA-256, and rejected smaller and larger declarations, truncation, invalid data and an over-cap reservation.
- Focused suite passed 199 tests across 25 files, including archive limits, malformed input, ownership, cancellation, timeout, history, legacy projects, autosave, recovery and Liblouis. These overlap the full suite.
- Six unit shards, 15,587 passed and 3 skipped. During concurrent static export the vasePatterns family test on shard 3 hit its 120-second timeout. The entire shard passed alone with three workers and unchanged timeouts and assertions. Two slide-lid cases are explicitly skipped upstream and one MCP filename test requires Windows.
- All nine E2E shards passed, 4,289 tests. These are repository Vitest suites. Browser measurements and the production worker smoke test ran separately.

## Reproduction

Use Bash, a checkout containing the three commits and the [original fixture generator](phase-2c-project-reopening-optimization.md#reproduction). Put fixture.lyl and expected.json in /tmp/layerling-2b1. Use normal Chromium sandboxing where available. MEM_CONTAINER=1 was required in this disposable isolated container and disables Chromium sandboxing.

```bash
set -e
npm ci
sha256sum /tmp/layerling-2b1/fixture.lyl
main=020923a22f11b7b2497db01d4b07f81a98779bc2
pr=5278d3a892c25b67d1d3bc1c88e32546aa36a30d
opt=1670dc7c85e818526828751fd1d36b0686ac580c
d=$(mktemp -d)
git clone --local --no-checkout . "$d/tree"
ln -s "$PWD/node_modules" "$d/tree/node_modules"
(
cd "$d/tree"
for arm in main pr opt pr opt main opt main pr main opt pr opt pr main; do
 git switch -q --detach "${!arm}"
 git show "$opt":tests/perf/reopenBrowser.mjs >tests/perf/reopenBrowser.mjs
 MEM_CONTAINER=1 node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 >> "$d/$arm.jsonl" 2>> "$d/$arm.err"
 git restore -- tests/perf/reopenBrowser.mjs
 echo "$arm $(date -u +%T)" >> "$d/progress"
done
)
# Node 22 for CI
export CI=true NEXT_TELEMETRY_DISABLED=1
npm run typecheck
npm test -- tests/unit/{projectInflate,ag31FindingsA,ag32AImport,projectAssets,reopenGeometry,historyMeshRelief,historyRestore,geometryPacking,designListStorage,restoreFromBackupFolder,saveRescueCopy,projectBackup,serviceWorker}.test.ts tests/unit/lylProject*.test.ts tests/unit/*bounded-unzip*.test.ts tests/unit/*lyl-large-bomb*.test.ts tests/unit/*liblouis*.test.ts tests/unit/*utosave*.test.ts --maxWorkers=3
for i in {1..6}; do npm test -- --shard=$i/6 --maxWorkers=4; done
# Isolated rerun of the initial timeout
npm test -- --shard=3/6 --maxWorkers=3
for i in {1..9}; do npm run test:e2e -- --shard=$i/9 --maxWorkers=4; done
export LAYERLING_TYPES_CHECKED=1 LAYERLING_BUILD_CPUS=3
npm run build
git diff --exit-code
npm run export
git diff --exit-code f2755c046 "$opt" -- apps/web/public/liblouis scripts/build-liblouis.mjs
git clone --depth 1 --branch v3.40.0 https://github.com/liblouis/liblouis.git "$d/louis"
gh api repos/liblouis/liblouis/git/tags/e0428b180fc0617f6421c0708d1b6f37f9b4a2a5 --jq .verification.verified
gh api 'search/code?q=liblouis+repo%3ACVEProject%2FcvelistV5+in%3Afile&per_page=100' --jq '.items[].path'
gh api repos/liblouis/liblouis/security-advisories
gh api 'advisories?affects=liblouis&per_page=100'
cd apps/web/public/liblouis
for f in COPYING.LESSER tables/*; do cmp "$f" "$d/louis/$f"; done
sha256sum liblouis.js liblouis.wasm
node --input-type=module -e 'import init from "./liblouis.js"; console.log((await init()).ccall("lou_version","string",[],[]))'
```
