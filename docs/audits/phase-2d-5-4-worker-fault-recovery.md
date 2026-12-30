# Phase 2D.5.4 — Geometry worker startup and fault recovery

## Scope

PR #16 merged as `77cde19721deb98c90c1c52b90d12fd00379b8af`. Its [main checks](https://github.com/radmonius/layerling/actions/runs/52848895475) passed before branching. This change builds on the [overlap review](phase-2d-4-4-upstream-memory-overlap.md#5-starting-and-faulted-workers--c68f8f14d-and-ffd2c6f3f) and [worker ownership measurements](phase-2d-3-worker-memory-management.md). Scope is the geometry worker. Separate CAD modifier and texture workers are unchanged.

### What failed before implementation

- A cancelled request still awaiting the build handshake left an unowned worker until the handshake or 15-second timeout. The idle check saw no established worker. A speculative warm-up had the same problem. The timeout could also disable the worker for a subsequent editor. A synchronous constructor exception cleared the ready slot inside a Promise executor, then the outer assignment put the resolved-null promise back. The ordinary fallback worked, but the stored startup state was misleading.
- After a WebAssembly trap the old worker remained eligible for use. If the caller had already aborted, settlement found no pending entry and discarded the fault. A live failing call rejected normally but subsequent tasks still ran in the same realm. A callback cancelling synchronously on the first busy notification could also miss its abort listener and leave the request queued.
- Local test-server probes injected an actual WebAssembly.RuntimeError before Manifold setup completed in warm-up and, separately, immediately before a second STEP export after successful initialization. In each baseline profile the page reported one created worker and zero terminations at the fault and reused that worker on the next task. The runtime trap left the 128 MiB OCCT and 16 MiB Manifold capacity readings in place. This was a controlled exception, not memory corruption or a real OOM.

### Targeted adaptation

Reviewed upstream through `df7fd42b951430bb8efc6f07e8d7a4b9c6227ee1`. No upstream merge.

1. [c68f8f14d](https://github.com/henmedia/layerling/commit/c68f8f14d050aa0e89cc4d82fd34771959c1cad9), `81660b6aff` and `d278a99d81` informed startup ownership. Construct before publishing the promise. Track non-warm waiters, including the interval between hello and posting. Idle release can stop speculative or entirely cancelled startup, settle the handshake, clear its timer and count termination once. A live waiter blocks idle release. A deliberately retired warm-up cannot immediately restart itself. Late hello/error events cannot revive it. Constructor, startup timeout, build mismatch and startup errors retain the existing page fallback for the visit.
2. [ffd2c6f3f](https://github.com/henmedia/layerling/commit/ffd2c6f3f17fc652c418c2b6c8543f2af15986c7) and `5086506ce6` informed a narrow failure signal. The worker recognizes surfaced RuntimeError and OCCT trap errors using the existing kernel classifier, including during preload. Ordinary preload failures still allow the existing lazy path. A trapped realm stops consuming its queued jobs and sends a failure with optional `kernelLost`. The page checks worker identity and handles the signal even if the caller's entry is gone. It removes the failing request first so it receives its original error exactly once if still active.
3. Keep the fork's established crash policy. Surviving requests use their original page fallbacks once. No packed buffers are resent and no automatic retry of the faulting operation occurs. The next independent operation starts a fresh worker on demand. After two crashes or reported fatal traps, further work uses page fallback for this visit. The existing task timeout remains 180 seconds. The upstream replacement and replay queue (`b57cd52e52`) and newer program-file repair flow (`b1b6de9ae7`) are outside this change.
4. Install the abort listener before announcing busy and check that the entry is still present before transfer. Settlement still clears timers, abort listeners and traces. Termination clears simplified-source and mold keys and active diagnostic capacities. A cancelled operation intentionally delivers neither success nor error under the existing API. Its deliberately silent promise is distinct from an outstanding worker entry. All non-cancelled test waiters finished. No STEP ownership, checkpoint, precision, transfer or storage changes.

## Browser validation

The candidate recorded one termination and zero ready or pending jobs at each injected failure. The next operation succeeded in a second worker. Explicit idle release ended both probes at two created and two terminated. After the runtime trap the page reported null capacities until a fresh response. The recovered STEP import matched the geometry digest below. The post-recovery worker probe found zero live wrappers. A stopped realm releases ownership of partially initialized WASM resources to the browser. Exact release time, partial native byte counts and physical page reclamation are not exposed. A null sample means no current reading.

### Five interleaved pairs

A = `2557e49ec5ef5408ecf28fba2efcb6b368b7a92c` (validated main plus test probes). B = `e431eaefa9bc4427765f33453f075f9d43177d52`. Later changes were limited to tests and this report. Linux, Node 24.22.3, Chromium 156.0.8078.79, separate profiles, one host, AB BA AB BA AB. The first 100 serialized 20 mm box STEP export/default XCAF import pairs are timed. Controls after idle release run an extra round trip and cancel one of three concurrent exports, then verify the two survivors return widths 12 and 24. Only the test process requests collection.

Memory in MiB. W10 and W100 are collected worker JS usedSize via the private Chromium debugging pipe. Page max is sampled after each import. Browser RSS sums process and descendants at approximately 50 ms intervals, including shared pages more than once. Peak and last RSS end at the second worker probe. Times in ms include transfer and blob conversion, excluding hashing, collection and restart controls. Warm statistics exclude the first round trip.

| Arm | W10 | W100 | Page max | RSS peak | RSS end | Cold | Total | Warm median | Warm p95 | Warm sum |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1A | 42.61 | 43.31 | 71.22 | 1010.82 | 829.57 | 5537.90 | 14846.20 | 66.70 | 228.00 | 9308.30 |
| 1B | 42.61 | 43.31 | 71.69 | 1011.53 | 830.21 | 4095.50 | 10298.60 | 49.60 | 139.80 | 6203.10 |
| 2A | 42.61 | 43.31 | 70.20 | 1014.82 | 827.50 | 3326.20 | 11711.60 | 67.50 | 228.80 | 8385.40 |
| 2B | 42.60 | 43.30 | 69.62 | 1015.08 | 829.96 | 3911.10 | 9500.60 | 47.50 | 129.70 | 5589.50 |
| 3A | 42.62 | 43.32 | 70.17 | 1021.00 | 830.40 | 3941.90 | 10873.00 | 55.40 | 173.10 | 6931.10 |
| 3B | 42.61 | 43.31 | 71.74 | 1007.89 | 828.66 | 3904.80 | 9696.10 | 47.40 | 117.90 | 5791.30 |
| 4A | 42.61 | 43.31 | 71.00 | 1010.88 | 829.06 | 5283.70 | 15560.20 | 77.50 | 284.70 | 10276.50 |
| 4B | 42.61 | 43.31 | 72.40 | 1012.47 | 844.04 | 7410.90 | 14114.00 | 60.00 | 131.80 | 6703.10 |
| 5A | 42.62 | 43.32 | 70.12 | 1007.52 | 829.59 | 5226.10 | 10578.90 | 42.40 | 121.00 | 5352.80 |
| 5B | 42.61 | 43.31 | 71.65 | 1007.64 | 831.84 | 4694.20 | 10316.90 | 41.50 | 163.70 | 5622.70 |
| Median A | 42.61 | 43.31 | 70.20 | 1010.88 | 829.57 | 5226.10 | 11711.60 | 66.70 | 228.00 | 8385.40 |
| Median B | 42.61 | 43.31 | 71.69 | 1011.53 | 830.21 | 4095.50 | 10298.60 | 47.50 | 131.80 | 5791.30 |

Across all ten sessions, every export and import checkpoint reported zero tracked native shape slots and zero live brepjs wrappers. Worker capacity was 128 MiB OCCT and 16 MiB Manifold. This is reserved capacity, distinct from live native bytes. Each session counted two starts, two terminations and one cancellation, ending with zero pending requests and no ready worker. All 101 imports per session matched digest `0a1299c030d81f61ecfd1ee70155374febd2ec95149b65178bf73827ba8b5f89`.

Within-pair changes (B/A minus one) in peak RSS had a median of +0.03% (−1.28% to +0.16%). Collected worker heap at 100 changed by −0.02% at median. Sampled page maximum changed by +1.97%. Total time fell in all pairs (median −10.82%, range −30.63% to −2.48%). Cold times varied from −26.05% to +40.26%, warm p95 from −53.71% to +35.29% and warm sum from −34.77% to +5.04%. No consistent material slowdown or meaningful steady-state worker memory change surfaced. Scheduling variation and the small sample prevent attributing faster timings to the fix. The demonstrated benefit is reliable retirement on faults and idle release.

### Regression checks and limits

- Candidate passed 158 tests across 17 files, application typecheck and a separate TypeScript check of the browser probes. Both full and production-only npm audits reported zero known vulnerabilities. The focused suite covers startup and crash fallback, concurrent cancellation, late replies, STEP ownership, autosave ordering and supersession, backup restoration and history. An initial run under load hit worker test timeouts and a test used quiet STEP export for a busy notification. Switching that assertion to a non-quiet grouping job and running in isolation gave exactly five expected failures on baseline (49 passed), including synchronous cancellation. The candidate passed with unchanged timeouts.
- The 500,000-triangle fixture (SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`) opened three times. All 21 history states passed exact coordinate and normal checks through navigation. Storage and history checks ran separately from injected traps.
- Only surfaced faults are detectable. A swallowed kernel error or a hang may escape classification. Idle release requires an explicit call and protects already posted work, including warm-up. A failed page fallback can still reject. Browser-level OOM, tab loss and OS termination can stop JavaScript entirely. Recovery then depends on the last durable save or backup. Unsaved edits cannot be guaranteed.

**Recommendation** — Review independently and merge only after [hosted checks](https://github.com/radmonius/layerling/pull/17/checks) pass. See the PR for final CI status.

## Reproduction

Use a disposable full checkout on Linux with Node 24 and Chromium. Generate the archive and expected.json following the [Phase 2D.5.1 fixture instructions](phase-2d-5-1-renderer-listener-cleanup.md#reproduction). Use the PR checkout for B. Temporary worktrees here contain only source and generated test assets. The container runs used MEM_CONTAINER=1 in an isolated environment. Leave the browser sandbox enabled on a normal desktop.

```bash
set -e
out=$(mktemp -d)
git worktree add --detach "$out/base" 2557e49ec5ef5408ecf28fba2efcb6b368b7a92c
npm ci --no-audit --no-fund
ln -s "$PWD/node_modules" "$out/base/node_modules"
for dir in "$PWD" "$out/base"; do
  (cd "$dir" && npm run copy:occt && npm run copy:manifold)
done
for arm in A B; do
  dir=$PWD
  if [ "$arm" = A ]; then dir=$out/base; fi
  for mode in worker-init-fault worker-fault; do
    (cd "$dir" && node tests/perf/reopenBrowser.mjs /tmp "--$mode" > "$out/$arm-$mode.json")
  done
done
node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 > "$out/history.json"
for tag in 1A 1B 2B 2A 3A 3B 4B 4A 5A 5B; do
  dir=$PWD
  if [[ "$tag" = *A ]]; then dir=$out/base; fi
  (cd "$dir" && node tests/perf/reopenBrowser.mjs /tmp --step-worker > "$out/$tag.json")
done
npm run typecheck
npm audit --json
npm audit --omit=dev --json
npm test -- tests/unit/{geometryWorker,ag34ATubeProfile,audit-gp-11-worker-clients,audit-gp19-27-worker-and-cache-release,stepHandleScope,ag24StepImportRelease,ag17StepImportColor,cadSolidHandles,audit-gp31-04-step-kernel-fault,editorHistory,ag35EHistoryReliefSave,ag9Autosave,audit-gp19-27-autosave-perf-parity,audit-gp24-04-autosave-superseded,audit-gp5-23-late-autosave-unbound,projectBackup,restoreFromBackupFolder}.test.ts --maxWorkers=2
```

For the fault baseline, copy the PR's tests/unit/geometryWorker.test.ts to the base worktree and run that test file there. Read samples[].worker.after.usedSize, samples[].rss, current and rows from the STEP output. For each of the first 100 rows sum exportMs and importMs. Warm p95 is the 95th smallest of the final 99. The additional untimed row belongs to the restart control.
