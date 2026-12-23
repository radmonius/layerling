# Phase 2D.2 — Page STEP resource cleanup

PR #8 merged at `746498d31780bdb6bc89e2933d3024263bd024c7` (baseline).
The application and probe under test are at `83b351e8446b51418c7a9f10f8776bffe3b73f2e`.
Subsequent test and report edits do not change the measured code.

## Ownership

[Phase 2D.1](phase-2d-1-kernel-memory-profiling.md) found 120 occupied OCCT slots after 20 page pairs.
For this box, export constructs, translates and rotates a solid. The plain reader imports, rotates and translates another.
The page previously left those wrappers to finalization. Each wrapper's explicit delete unregisters the finalizer
and disposes its captured native shape. Once the STEP string or the mesh and normalized STEP text exist, the caller needs none of the six handles.

A targeted comparison through henmedia/layerling `d1829f09050300f7a7a2198819aed5e0ec029c32` found gp33-01
(`eaeb0bfb0`, `3348f0f7d`) already tracking export factories. We adapted that approach for both operations.
The plain reader still used worker-only checkpoints upstream. No merge, group joining changes or other export behavior changes were needed.

- Each page invocation gets its own view of the frozen-capable brepjs module. Only listed shape factories, successful results and subshape lists enter its identity set. Input aliases are excluded. A new shape-producing call needs an ownership review and possibly a list update.
- The imported STEP cache shares an owned wrapper through the end of that export. Raw chain cache handles keep their individual release path. Cleanup requires the original kernel to remain current. Existing early disposal is respected. An individual deletion failure cannot prevent attempts on the remaining wrappers or replace the operation error.
- The adapter owns its XCAF document and retained compound during writing. The application keeps its document finally block. Default XCAF reading is unchanged. No page-wide sweep across awaits. Existing synchronous local scratch checkpoints and serialized worker checkpoints remain in place.
- Cancelling an in-progress page fallback suppresses delivery. Its own finally runs when execution unwinds. No promise or abort semantics changed. A terminated worker loses its own runtime. Worker wrapper accounting from Phase 2D.1 remains separate.

## Chromium measurements

Linux, Chromium 156.0.8078.79, Node 24.22.3, Vite and the existing Phase 2D.1 server.
Ten fresh profiles in five pairs, alternating which arm ran first. Each ran 100 consecutive 20 mm box exports and plain imports after loading OCCT.
Times in ms sum the operations, including blob conversion on import. Digest checks and post-loop collection are outside timing.
JS is maximum sampled used JS heap at pair boundaries and after two test-only collections.
RSS is summed Chromium process-tree RSS sampled every 50 ms over the loop and after collection. It can double-count shared pages.
All memory columns are MiB. Runs are listed chronologically within each arm. Medians are per column.

| Arm | Export | Import | Total | JS max | JS retained | RSS peak | RSS retained |
|---|---:|---:|---:|---:|---:|---:|---:|
| base | 1045.4 | 2587.0 | 3632.4 | 86.2 | 77.2 | 946.2 | 863.3 |
| base | 806.5 | 2159.6 | 2966.1 | 86.3 | 77.2 | 945.2 | 863.3 |
| base | 787.0 | 2149.0 | 2936.0 | 86.2 | 77.2 | 945.1 | 863.2 |
| base | 943.3 | 2616.9 | 3560.2 | 86.1 | 77.2 | 937.7 | 722.0 |
| base | 923.4 | 2287.1 | 3210.5 | 86.3 | 77.2 | 945.4 | 870.0 |
| base median | 923.4 | 2287.1 | 3210.5 | 86.2 | 77.2 | 945.2 | 863.3 |
| opt | 940.4 | 2366.5 | 3306.9 | 86.5 | 76.5 | 946.6 | 867.8 |
| opt | 730.7 | 2083.6 | 2814.3 | 86.5 | 76.5 | 946.4 | 860.5 |
| opt | 810.3 | 2231.0 | 3041.3 | 86.6 | 76.5 | 947.0 | 721.0 |
| opt | 885.1 | 2290.2 | 3175.3 | 86.5 | 76.6 | 949.3 | 766.5 |
| opt | 779.9 | 2233.0 | 3012.9 | 86.6 | 76.5 | 952.9 | 856.6 |
| opt median | 810.3 | 2233.0 | 3041.3 | 86.5 | 76.5 | 947.0 | 856.6 |

**All five baselines** grew by three slots per export and three more per plain import. At 100 pairs all had 600 slots and 600 live wrappers, including after GC.
**All five candidates** returned to zero slots after every export and zero slots and wrappers after every pair, before GC. Peak wrapper count during the loop fell from 600 to 4.
OCCT capacity remained 128 MiB at all pair boundaries. Live native bytes are unavailable. Slot counts do not measure bytes.
Median total time fell 5.3% with overlapping ranges (one candidate slower in five). There is no clear slowdown or evidence of a meaningful RSS saving.
The small JS differences and variable post-GC RSS do not support extrapolating to large designs.

Every pair produced the same SHA-256 over the Float64 encoding of imported positions followed by normals
(`97e043fb3e85787345c0c97c24635e98e08c8b3628e3a26cdd3b113ab86da121`).
Outside timing, each profile exported a block and cylindrical pin. All ten raw STEP reads yielded a valid two-solid, nine-face assembly,
volume 10356.19449019309 mm³ and identical bounds (55 × 20 × 30 mm within rounding).
Default XCAF reads returned both named parts with identical dimensions and per-part coordinate and normal hashes across arms.
The tessellated pin depth was 9.927088737487793 mm in both arms for a nominal 10 mm diameter.
Slots and live wrappers after this control were 606 baseline and zero candidate. These comparisons cover the existing mesh precision and measured topology,
without implying byte-identical STEP metadata or validation in third-party CAD software.

## Validation

Web TypeScript and a separate no-emit check including the new probe and tests passed. Node 22 focused suites passed 61 unit and 22 real-kernel E2E tests.
Coverage includes concurrent reads and writes with an independent box created mid-read, shared STEP source reuse, default XCAF through worker-unavailable fallback,
malformed data, cuts, round trips, cache and spare lifetimes, kernel faults, abort during fallback writing and writer exceptions.
An initial fault mock bypassed the entire adapter writer, including its own finally, leaving one retained compound.
The final test injects at the underlying root-label read so the real adapter unwinds. The production writer was unchanged.
Full sharded checks, build and static export are tracked on PR #9.

The unchanged lockfile returned zero npm audit findings both production-only and including development.
GitHub's advisory API queried with locked npm names and versions returned only withdrawn GHSA-fc5q-39xc-vjpf (CVE-2026-112366).
These checks cover known advisories and do not certify native library internals.

## Reproduction

Bash from the PR checkout, with Linux Chromium and ps. This mode generates its own STEP data. Use a sandboxed browser by default. Only in an isolated disposable container as used here, set `MEM_CONTAINER=1` to disable Chromium sandboxing.

```bash
set -e
# Node 24
base=746498d31780bdb6bc89e2933d3024263bd024c7
out=$(mktemp -d)
git clone --local . "$out/base"
git -C "$out/base" switch --detach "$base"
cp tests/perf/{reopenBrowser.mjs,stepPage.ts} "$out/base/tests/perf/"
npm ci
npm run copy:occt
ln -s "$PWD/node_modules" "$out/base/node_modules"
(cd "$out/base" && npm run copy:occt)
for arm in base opt opt base base opt opt base base opt; do
  dir=$PWD
  if [ "$arm" = base ]; then dir=$out/base; fi
  (cd "$dir" && node tests/perf/reopenBrowser.mjs /tmp --step-page >> "$out/$arm.jsonl")
done
# Node 22 for regression checks
npm run typecheck
npm test -- tests/unit/{stepPageScope,ag24StepImportRelease,ag17StepImportColor,geometryWorker,cadSolidHandles,audit-gp31-04-step-kernel-fault}.test.ts --maxWorkers=3
npm run test:e2e -- tests/e2e/{ag-r20-stepExportRelease,audit-gp15-07-step-roundtrip,audit-gp19-57-step-cache,audit-gp29-09-energy-chain-step-cache,audit-gp29-09-step-hole-spare-lifecycle,stepAssemblyImport}.e2e.ts --maxWorkers=2
npm audit --package-lock-only --omit=dev
npm audit --package-lock-only --include=dev
```
