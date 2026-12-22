# Phase 2C.5 — upstream synchronization

## Scope and ancestry

[PR #5](https://github.com/radmonius/layerling/pull/5) was still open at the first check and merged during review. The provisional comparison was stopped and discarded. This report uses the rebuilt branch from the published squash commit and fresh paired sessions.

| Role | Exact revision |
|---|---|
| Fork main after #5 and benchmark baseline | `f90290e7aad0d70b5ef5de0e885454ed841b3704` |
| #5 head | `6dec945e8c4fd8ef04e74302d888c4527131a4c8` |
| Previous included henmedia main | `d09b90bbce0710e204ea6fc20ecc964f753d125f` |
| Ancestry reconciliation, no file changes | `7fda2af4b042b4e7bf70f894bf58e841acd96652` |
| henmedia main at integration | `c793764ac16a64a0869b1fc6b89e9f9c92319079` |
| Measured merge on sync/upstream-phase-2c-5 | `2662b2c7e248997bdbdb0c8e2c6ac2954de5e152` |

Git did not recognize the prior upstream history after the squash. Main and the #5 head have identical tree `c29675db568047d54b4e21524b57a9718f0db51a`. The previous upstream tip is an ancestor of the #5 head. After checking both facts, we used an ancestry-only merge of that **old** tip to avoid replaying already integrated changes. The **new** upstream changes were merged normally in two steps. The initial 298 commits through `d631de4e7` were followed by seven more through `c793764ac` during validation. The second merge was clean. We froze that revision for final validation. The commit list includes historical ancestors. The net file diff covers the new upstream range plus this report.

## Review of the upstream range

Reviewed the commit log and file inventory for [305 upstream commits](https://github.com/henmedia/layerling/compare/d09b90bbce0710e204ea6fc20ecc964f753d125f...c793764ac16a64a0869b1fc6b89e9f9c92319079), with detailed review of the fork overlap and lifecycle changes. The range changes 615 files (+39,637 / −2,783 lines). This is an integration review, not a line-by-line audit of translated guides or binary illustrations.

| Area | Changes and disposition |
|---|---|
| Application (164 paths) | Braille and energy-chain shapes, precision and placement fixes for cutters, holes, section bodies, Gridfinity, frames, threads, molds and bricks. Also includes 3D mouse integration, panel-aware camera positioning, view habits, color previews, texture defaults, selection, pointer, sketch and settings behavior. Retained upstream behavior. No new native installation is required. |
| Mesh and rendering lifetime | Upstream reduces per-face work and temporary vertex data in cutter widening, optimizes surface fitting and segmentation, reduces repeated booleans and solid validation, compacts tape caches and releases flush-hatch and split geometry references sooner. The final seven commits add chain-part validation, handle uniform scale, discard obsolete exact metadata after mesh edits and release intermediate OCCT handles in energyChainSolid and on CAD worker fallback. Retained these changes. They operate on construction, display and interaction rather than replacing historical mesh storage. |
| Exchange and validation | Retained STL, OBJ, DXF, 3MF and STEP import/export changes including sparse 3MF handling, STEP graph caching and checked fallback cuts. Also retained multi-plate filename and SVG error handling, CAD modifier worker changes and project image checks. |
| Documents, history and recovery | Preserved date bounds, image references and metadata validation including zero-size SVG compatibility, Braille and energy-chain validation, edge-treatment scaling, sketch slider history coalescing, server/shared-project changes, storage failure feedback and quota retry controls. No new history limit, precision reduction or storage migration from the fork. |
| Remaining paths | 195 test paths (146 unit, 48 E2E, one tool), 248 documentation paths, three MCP scripts, two skill documents, README and two npm files. Includes localized guides, release notes, tool and shape settings. No workflow edits in the upstream range. |

### Overlap and conflict resolution

Five upstream files intersected the fork's application delta. Three conflict regions occurred in the first two files below.

- **LayerlingEditor.tsx** — kept upstream previewShapeColor alongside MemoryPanel and the diagnostic view type. Passed both the sketch empty hint and optional diagnostic reference to the viewport. The normalization import and teardown cleanup remain in place.
- **WorkplaneViewport.tsx** — registered the opt-in weak reference after initialization and preserved teardown clearing. Capture uses upstream centered projection with color preview suspended. Retaining the older capture assignment would have bypassed that behavior.
- **page.tsx** — verified the automatic merge preserves supersession and optional diagnostic timing alongside direct-save quota retries and suppression of repeated failed retries during batch recovery.
- **geometryWorker.ts** — retained upstream cancellation for direct page fallbacks, including text and no-kernel paths, together with trace settlement and existing listener cleanup. The worker transfer protocol and conditional metrics remain intact.
- **lylProject.ts** — retained new validation and image asset lookup checks. Verified the historical Float64 eligibility and finite-value checks, decoded asset identity, eager window, release of expanded references, parallel integrity checks and lossless idle reconstruction. No change to the scheduling decision in [Phase 2C.4](phase-2c-4-memory-regression-remediation.md).

The diagnostics modules and panel, geometryTransfer first-number check, historyMeshRelief, editorHistory, projectAssets, resourceSignature and geometry worker implementation are byte-identical to main. Both directions of the application diff also have matching stable zero-context patch IDs. This checks the textual changes independently of line offsets. Tests below cover runtime behavior.

| Comparison | Stable patch ID for apps |
|---|---|
| Old upstream → #5 head and new upstream → measured merge | `2f7ed55c0bbaf9f6e7f5f6a1c5d66f69f3b2e135` |
| Old upstream → new upstream and main → measured merge | `f6f802675e72c41c2377652f6b0352f1b6b927e5` |

## Dependency and CVE check

The manifests move Layerling from 1.209.0 to 1.210.0. The 219 non-root lock entries are identical to main and the candidate lock matches upstream. No runtime or development dependency changed. The candidate lockfile SHA-256 is `6fb68eb0326589028aa83b2e60f303296f52111140a4fd2fe85a6e30534c8c7b`.

- npm 11.19.1 returned zero advisories in production-only and full lockfile audits. Both exited 0. These cover 16 production and eight development declarations plus their locked dependencies.
- GitHub's global advisory API was queried in batches of up to 40 exact npm name/version pairs across all 219 records. **No active match** was returned. One historical result for dev-only picomatch 4.0.7, [GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) / CVE-2026-112366, was originally rated high for versions through 4.0.7. GitHub withdrew it on 2026-11-18 as not a security issue. No fix was listed or applied.
- The additional OSV batch endpoint was unavailable (HTTP 403 on connection, including retry). No OSV conclusion is drawn. This checks published npm advisories at review time and does not assess native internals or unpublished issues. The [earlier security assessment](phase-2c-2-security-assessment.md) was not rerun.

## Chromium comparison

Five interleaved pairs alternated the leading revision on one Linux host using Node 24.22.3 and Chromium 156.0.8078.79, a shared dependency tree and the existing [reopening harness](../../tests/perf/reopenBrowser.mjs). Each fresh profile opened the same 500,000-triangle package three times with no requested collection between opens. SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f` matches the [original fixture](phase-2c-project-reopening-optimization.md). It contains 11 derived assets and 21 history entries, active index 20.

Peak JS heap uses loader checkpoints plus 25 ms sampling. Peak RSS sums the browser process tree every 50 ms and can double-count shared pages. Do not add the two. Live heap follows the final idle queue drain and two test-only collection requests. Geometry-ready time excludes UI painting and GPU upload. Repeat times average opens two and three per session. Tables give medians (min–max) and median within-pair differences (sync minus main). Comparisons are descriptive for this fixture and machine. Short peaks can escape sampling and idle packing and GC timing vary.

### Final results

All 30 opens passed the triangle count, display vertex count, 21-entry history and active-index checks. Each of ten sessions completed two full undo/redo cycles (800 navigation steps overall). After navigation, every state matched its expected x position and SHA-256 over Float64 coordinates and any normals. The fixture covers derived geometry only. The independent regression tests cover current-only reads, legacy projects, image validation, quota handling, worker errors and cancellation.

Median session peak heap decreased 1.36% and RSS increased 0.06% by group medians. Live heap was 0.8 MiB higher. The ranges overlap and do not support a general speed or memory claim. Cold geometry readiness took 5.0% longer by group medians, but the paired median favored sync. The first undo sweep median improved by 4.7%, with a 312 ms candidate sweep including a 201 ms step. Keep first-use latency under review. Warm timings near clock resolution do not represent interactive frame times.

| Metric | Main | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 1465.3 (1363.4–1934.6) | 1445.4 (1251.4–1479.7) | -122.8 |
| Cold peak MiB | 816.6 (771.8–866.1) | 772.7 (713.1–817.0) | -86.6 |
| Higher of two repeat peaks MiB | 1465.3 (1363.4–1934.6) | 1445.4 (1251.4–1479.7) | -122.8 |
| Browser tree RSS peak MiB | 2074.2 (2033.7–2592.8) | 2075.5 (1921.3–2109.4) | -95.2 |
| Live heap after requested GC MiB | 434.7 (434.7–434.7) | 435.5 (435.5–435.5) | +0.8 |
| Import cold ms | 3257.9 (2889.9–4027.0) | 3344.8 (2871.5–3732.7) | -18.4 |
| Import repeat mean ms | 3340.6 (2611.6–3567.4) | 3284.4 (2953.0–4438.9) | +73.4 |
| Display geometry ready cold ms | 3338.6 (3085.1–4277.1) | 3504.2 (2944.6–3816.8) | -78.3 |
| Display geometry ready repeat mean ms | 3412.5 (2726.2–3692.9) | 3407.8 (3040.3–4586.1) | +78.1 |
| First undo sweep ms | 102.4 (93.4–158.9) | 97.6 (80.0–312.0) | -2.7 |
| First redo sweep ms | 0.2 (0.1–0.3) | 0.2 (0.1–0.2) | -0.1 |
| Second undo sweep ms | 0.1 (0.0–0.2) | 0.1 (0.1–0.2) | +0.0 |
| Second redo sweep ms | 0.1 (0.1–0.3) | 0.1 (0.0–0.2) | -0.1 |
| Slowest navigation step ms | 25.7 (23.3–43.6) | 24.7 (20.3–201.0) | -1.0 |
| Cold expanded checkpoint MiB | 513.8 (513.7–513.8) | 514.6 (514.6–514.6) | +0.8 |
| Cold hash checkpoint MiB | 513.8 (513.8–513.9) | 514.7 (514.7–514.7) | +0.8 |
| Cold decode checkpoint MiB | 771.8 (754.7–806.2) | 772.7 (688.8–772.7) | -33.5 |
| Cold history checkpoint MiB | 771.8 (754.7–806.2) | 772.7 (669.7–772.7) | -33.5 |
| Cold display checkpoint MiB | 816.6 (746.4–866.1) | 747.2 (711.1–817.0) | -105.5 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 862.5 / 994.0 / 1465.3 | 2074.2 | 434.7 | 4027.0 / 3623.3 / 3057.9 | 4277.1 / 3704.3 / 3120.8 | 94.0 / 0.2 / 0.0 / 0.2 | 24.7 |
| 1 / candidate | 747.2 / 1318.6 / 996.2 | 1984.5 | 435.5 | 3238.2 / 2944.0 / 2961.9 | 3317.2 / 3021.8 / 3058.8 | 91.3 / 0.1 / 0.1 / 0.1 | 23.7 |
| 2 / base | 866.1 / 1313.1 / 1934.6 | 2592.8 | 434.7 | 2889.9 / 2932.0 / 2291.2 | 3085.1 / 3094.9 / 2357.6 | 158.9 / 0.2 / 0.2 / 0.1 | 43.6 |
| 2 / candidate | 772.7 / 1431.7 / 1479.7 | 2109.4 | 435.5 | 2871.5 / 3341.0 / 3227.8 | 2944.6 / 3496.3 / 3319.3 | 80.0 / 0.1 / 0.2 / 0.0 | 20.3 |
| 3 / base | 816.6 / 1086.3 / 1568.2 | 2170.7 | 434.7 | 3104.1 / 3363.9 / 3700.9 | 3199.7 / 3436.4 / 3912.3 | 102.4 / 0.3 / 0.2 / 0.3 | 25.7 |
| 3 / candidate | 772.7 / 1397.4 / 1445.4 | 2075.5 | 435.5 | 3344.8 / 4925.6 / 3952.1 | 3504.2 / 5128.8 / 4043.4 | 97.6 / 0.2 / 0.1 / 0.2 | 25.4 |
| 4 / base | 771.8 / 1430.8 / 1231.3 | 2056.5 | 434.7 | 3757.4 / 3844.0 / 3290.8 | 3895.1 / 4019.6 / 3366.3 | 93.4 / 0.1 / 0.1 / 0.1 | 23.3 |
| 4 / candidate | 817.0 / 940.5 / 1466.1 | 2101.7 | 435.5 | 3732.7 / 3514.6 / 3767.0 | 3816.8 / 3598.1 / 3943.9 | 312.0 / 0.2 / 0.1 / 0.2 | 201.0 |
| 5 / base | 799.7 / 1363.4 / 1298.5 | 2033.7 | 434.7 | 3257.9 / 3409.2 / 2661.1 | 3338.6 / 3570.1 / 2744.5 | 105.3 / 0.2 / 0.0 / 0.1 | 34.5 |
| 5 / candidate | 713.1 / 1106.9 / 1251.4 | 1921.3 | 435.5 | 3515.0 / 2924.9 / 3035.2 | 3599.0 / 3004.4 / 3155.6 | 111.3 / 0.2 / 0.1 / 0.0 | 24.7 |
### Validation

TypeScript and 461 targeted tests across 68 files passed locally on Node 22. The production build, generated-file check, export and complete six-unit and nine-E2E shard results are tracked in [PR #6](https://github.com/radmonius/layerling/pull/6). No assertions were weakened for this merge.

<details>
<summary>Intermediate checkpoint before the last seven commits</summary>

The first synchronization through d631de4e7 produced `f3f43bb3de4a98dfd312da06a6467b8c6788ebbb`. All five pairs and 457 focused tests passed. These observations are kept separate from the final measurements above.

| Metric | Main | Sync | Median paired change |
|---|---:|---:|---:|
| Highest sampled JS heap MiB | 1478.9 (1329.1–1499.5) | 1479.7 (1445.4–1557.7) | -13.5 |
| Cold peak MiB | 771.8 (745.3–814.6) | 772.7 (746.7–850.0) | +0.8 |
| Higher of two repeat peaks MiB | 1478.9 (1329.1–1499.5) | 1479.7 (1445.4–1557.7) | -13.5 |
| Browser tree RSS peak MiB | 2089.9 (2012.8–2147.6) | 2103.8 (2071.5–2241.5) | -18.4 |
| Live heap after requested GC MiB | 434.7 (434.7–434.7) | 435.5 (435.5–435.5) | +0.9 |
| Import cold ms | 3025.0 (2867.8–3568.7) | 3028.9 (2818.5–3403.6) | -104.6 |
| Import repeat mean ms | 3192.3 (2558.4–3600.3) | 3146.2 (2556.7–3508.7) | +172.4 |
| Display geometry ready cold ms | 3189.5 (2945.7–3651.4) | 3145.7 (2909.3–3516.2) | -135.2 |
| Display geometry ready repeat mean ms | 3358.1 (2630.0–3671.3) | 3265.6 (2670.2–3623.1) | +65.5 |
| First undo sweep ms | 99.3 (86.4–147.3) | 104.3 (92.4–140.6) | +17.7 |
| First redo sweep ms | 0.1 (0.1–0.2) | 0.2 (0.1–0.3) | +0.1 |
| Second undo sweep ms | 0.2 (0.1–0.2) | 0.1 (0.1–0.2) | -0.1 |
| Second redo sweep ms | 0.1 (0.0–0.2) | 0.1 (0.1–0.2) | +0.0 |
| Slowest navigation step ms | 26.1 (22.0–33.4) | 28.4 (25.0–55.0) | +6.1 |
| Cold expanded checkpoint MiB | 513.8 (513.7–513.8) | 514.6 (514.6–514.6) | +0.8 |
| Cold hash checkpoint MiB | 513.9 (513.8–513.9) | 514.7 (514.6–514.7) | +0.8 |
| Cold decode checkpoint MiB | 771.8 (703.2–771.8) | 772.7 (704.1–807.0) | +0.9 |
| Cold history checkpoint MiB | 771.8 (703.2–771.8) | 772.7 (704.1–807.0) | +0.9 |
| Cold display checkpoint MiB | 764.5 (744.6–814.6) | 748.0 (715.1–850.0) | -18.6 |

### Individual sessions

Each triple lists cold, second and third opens. Navigation columns give total milliseconds per 20-step sweep.

| Pair / revision | Heap peaks MiB | RSS MiB | Post-GC MiB | Import ms | Geometry ready ms | Undo / redo / undo / redo ms | Slowest step ms |
|---|---|---:|---:|---|---|---|---:|
| 1 / base | 745.3 / 1017.7 / 1396.4 | 2012.8 | 434.7 | 3248.2 / 3254.2 / 3130.4 | 3367.9 / 3336.8 / 3379.5 | 147.3 / 0.2 / 0.2 / 0.2 | 33.4 |
| 1 / candidate | 816.6 / 1087.2 / 1534.7 | 2167.1 | 435.5 | 3029.4 / 3339.1 / 2953.3 | 3188.2 / 3465.9 / 3065.4 | 104.3 / 0.2 / 0.1 / 0.2 | 25.4 |
| 2 / base | 771.8 / 1447.9 / 1479.6 | 2126.3 | 434.7 | 3025.0 / 3614.0 / 3586.6 | 3130.1 / 3682.9 / 3659.7 | 86.4 / 0.1 / 0.2 / 0.0 | 22.0 |
| 2 / candidate | 850.0 / 1244.3 / 1466.1 | 2094.7 | 435.5 | 2920.4 / 2880.5 / 2232.8 | 2994.1 / 2972.5 / 2368.0 | 104.1 / 0.2 / 0.1 / 0.1 | 28.4 |
| 3 / base | 765.3 / 1329.1 / 1298.5 | 2018.2 | 434.7 | 2867.8 / 2985.9 / 2432.6 | 2945.7 / 3136.3 / 2523.0 | 97.5 / 0.1 / 0.1 / 0.1 | 23.9 |
| 3 / candidate | 746.7 / 1380.0 / 1557.7 | 2241.5 | 435.5 | 2818.5 / 2902.3 / 2998.4 | 2909.3 / 3024.2 / 3157.5 | 133.6 / 0.2 / 0.2 / 0.1 | 30.0 |
| 4 / base | 771.8 / 1430.9 / 1478.9 | 2089.9 | 434.7 | 2984.7 / 3277.8 / 3193.4 | 3189.5 / 3440.1 / 3474.9 | 99.3 / 0.1 / 0.2 / 0.2 | 26.1 |
| 4 / candidate | 772.7 / 1397.3 / 1445.4 | 2071.5 | 435.5 | 3028.9 / 3278.3 / 3537.7 | 3145.7 / 3391.8 / 3654.2 | 92.4 / 0.3 / 0.1 / 0.2 | 25.0 |
| 5 / base | 814.6 / 1158.7 / 1499.5 | 2147.6 | 434.7 | 3568.7 / 2799.9 / 2316.8 | 3651.4 / 2876.4 / 2383.6 | 106.4 / 0.2 / 0.1 / 0.1 | 26.3 |
| 5 / candidate | 772.7 / 1431.7 / 1479.7 | 2103.8 | 435.5 | 3403.6 / 3710.1 / 3307.3 | 3516.2 / 3869.9 / 3376.3 | 140.6 / 0.1 / 0.1 / 0.1 | 55.0 |
</details>

## Reproduction

Use Bash from a checkout containing both revisions. Install dependencies with npm ci. For the browser run, use the fixture and expected.json from the [existing generator instructions](phase-2c-project-reopening-optimization.md#reproduction) at the original generator revision. Verify the checksum first. Use MEM_CONTAINER=1 only in an isolated disposable environment because it disables Chromium sandboxing.

```bash
set -eu
base=f90290e7aad0d70b5ef5de0e885454ed841b3704
candidate=2662b2c7e248997bdbdb0c8e2c6ac2954de5e152
old=d09b90bbce0710e204ea6fc20ecc964f753d125f
new=c793764ac16a64a0869b1fc6b89e9f9c92319079
git diff --shortstat "$old" "$new"
git log --oneline "$old..$new"
git diff -U0 "$old" "$base" -- apps | git patch-id --stable
git diff -U0 "$new" "$candidate" -- apps | git patch-id --stable
git diff -U0 "$old" "$new" -- apps | git patch-id --stable
git diff -U0 "$base" "$candidate" -- apps | git patch-id --stable
npm audit --package-lock-only --omit=dev --json
npm audit --package-lock-only --include=dev --json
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
echo 'a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f  /tmp/layerling-2b1/fixture.lyl' | sha256sum -c -
out=$(mktemp -d)
echo "$out"
git clone -q --local --no-checkout . "$out/tree"
ln -s "$PWD/node_modules" "$out/tree/node_modules"
(
  cd "$out/tree"
  for arm in base candidate candidate base base candidate candidate base base candidate; do
    git switch -q --detach "${!arm}"
    MEM_CONTAINER=1 node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 >> "$out/$arm.jsonl"
  done
)
```

Node 22 regression commands follow. The CI matrix executes the unit and E2E shards as separate jobs. LAYERLING_TYPES_CHECKED is set only after separate type validation.

```bash
export CI=true NEXT_TELEMETRY_DISABLED=1
npm run typecheck
npm test -- tests/unit/{layerlingMcpRemote,sameOrigin,projectShapesDb,geometryViewTransfer,reopenGeometry,geometryWorker,geometryPacking,historyMeshRelief,projectAssets,editorHistory,historyRestore,memoryDiagnostics,memoryPanel}.test.ts tests/unit/*lyl*.test.ts tests/unit/*utosave*.test.ts tests/unit/*ecovery*.test.ts tests/unit/*vgImport*.test.ts tests/unit/*gp26-08*.test.ts tests/unit/*gp29-0[12]*.test.ts tests/unit/*worker-faults.test.ts --maxWorkers=3
for n in {1..6}; do npm test -- --shard="$n/6"; done
for n in {1..9}; do npm run test:e2e -- --shard="$n/9"; done
LAYERLING_TYPES_CHECKED=1 npm run build
git diff --exit-code
LAYERLING_TYPES_CHECKED=1 npm run export
```
