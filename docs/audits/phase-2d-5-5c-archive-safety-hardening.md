# Phase 2D.5.5C — Archive safety hardening

Base `9e48287ba41d1a6210418144616ed01e6205897c` includes PR #21. [Main CI](https://github.com/radmonius/layerling/actions/runs/53204013144) passed 17/17. Reviewed archive changes through henmedia/layerling `b85614de4eda257f22385ab3e0a62d2c7856dec5` using the [readiness review](phase-2d-5-5a-upstream-readiness-review.md). No upstream merge, dependency, kernel or format change.

## Baseline and decisions

Before editing the application, a persistent production pilot imported the 500,000-triangle project and verified its 21 saved states after restart. The baseline selection passed 33 tests including a temporary characterization test. A silently stalled compressor was still pending at 180 simulated seconds and required an injected error to settle. The old deep-object regression accepted 4,000 levels and a 501-level wrapper reached schema validation. Existing streaming inflation already had a 60 s deadline. The asynchronous fflate fallback lacked one.

- **33ce6bb9f6 and 9e012738f7.** Count the root and cap project JSON at 500 containers, including history outside the selected scene. Adapted the guard to scan structural characters before JSON.parse allocates the graph. It skips quoted delimiters and escaped characters. Long numeric runs require no per-number object walk or copied list. JSON.parse still validates syntax. The guard applies to packaged, bounded inspection, metadata and legacy reads. Check generated text before writing so a newly over-deep save cannot replace a readable file. Localized the depth error using the upstream message entries. This intentionally rejects previously tolerated extreme inputs. Supported format versions and undo depth policies are unchanged.
- **ea960bfa87, d1b4c30be0 and 28eff89072.** Compression and asynchronous fallback inflation use per-worker inactivity deadlines of 60 s plus one second per started MiB of input or expected output. A separate 15 s timer gives queued replies a turn after a delayed timer. The existing streaming worker retains its nominal 60 s total as 45 + 15. Browser suspension can delay both stages. A timer cannot interrupt synchronous code or guarantee recovery from a process kill.
- **c57ed2b312 and 0f85e74360.** Deflate changing large entries in 1 MiB pieces and yield between them on visible pages. Refresh on input and output progress. Preserve two compressor slots and the existing hidden-page fast path. Retain single direct transfers for owned, hash-keyed lazy assets on cache misses. Caller-owned inputs stay attached. CRC handling remains with fflate.
- **Later review.** Adopted the save-side node-count check from 56eee340f3 to match the existing 100,000-object read limit. Reviewed 95a341ea0d, b69f47de1b and 892d4e21c9 separately. Their shape-specific dimension, tessellation and normalization changes require separate geometry compatibility testing and were excluded. No adoption of pooled states, new shape formats or upstream recovery features absent here.

## Failure boundaries

The backpressured streaming worker retains its original input/output reservations, browser capability checks, exact output and build checks. The fflate fallback still drains bounded slices. It now rejects short final output as well as overflow. A stall rejects and terminates siblings instead of retrying a large inflate on the UI thread. Optional AbortSignal support covers archive processing. It does not add UI cancellation controls. Late replies are ignored after termination. Existing size, ratio, path, entry-count and asset hash checks remain in place.

Save packaging must resolve before the page can write its package. Existing IndexedDB revision ordering and transactions, idle eviction, file staging, backup rotation and unsaved history ownership are unchanged. The browser control withheld acknowledgement, then aborted a subsequent transaction. SHA-256 of the previously saved package matched before and after the abort. Retry and reload restored all seven test entries and the failed edit was still navigable. Separate controls verified autosave reload, two viewports, backup export/reimport, worker fault fallback and cancellation with a late reply. Unit tests cover last-complete backup retention, write refusal and file errors. These tests cannot guarantee durability against hardware loss, browser eviction or a process killed during an external write.

## Measurements

Reused [the disk-backed driver](phase-2d-5-5b-2-persistent-browser-validation.md), Node 24.22.3, Chromium 156.0.8078.79, SwiftShader, 1100 × 720 and Next 15.5.31 production builds on Linux (four CPU quota, 32 GiB cgroup). One fresh profile per run, sequential browsers, service workers blocked. Base build `vXlDvdABt08udU5txonA4` matches main application sources. Pilot excluded. Each comparison used five pairs followed by five with reversed starting order to check variability. Each arm ran nine small edit/undo/redo/switch cycles and one large import, undo, redo, switch and 60 s idle. Diagnostic collection only in the driver. Reopen after browser restart and verify 21 states, x translation, triangle count and SHA-256 of Float64 positions and available normals. No history discarded.

Open includes Home and file-input handling. Undo and redo include two animation frames. First and last revision-to-commit values use the large project's revision timestamp through the IndexedDB completion callback. They include scheduling and other work, not isolated compression time. Peak tree RSS samples at 500 ms include shared mappings and restart verification. Collected readings are from cycle 10 after idle and diagnostic GC, before restart.

**Rejected variant.** Splitting every large entry, including already owned mesh buffers, added copies. In [ten exploratory pairs](phase-2d-5-5c-exploratory.csv) (A base, B all sliced), median peak tree RSS went from 2,914 to 3,142 MiB (+7.8%) with a 4,116 MiB candidate maximum. The first five pairs suggested slower opening (24.16 → 27.64 s), which reversed over ten (23.75 → 22.52 s). The final version avoids the extra mesh copies. Each build has its own contemporaneous main runs. Host speed varied across batches, so comparisons across batches are descriptive only.

### Selected version

[Ten final pairs](phase-2d-5-5c-archive-safety-hardening.csv), candidate production build `MRgrKYcm0klwdE7rpea9n`. Columns show independent medians and ranges, then the median of differences within pairs. Positive differences indicate a higher candidate measurement.

| Metric | Main | Candidate | Paired difference |
|---|---|---|---:|
| Open s | 20.48 (18.26–24.30) | 20.27 (19.16–23.68) | +0.52 |
| First revision to commit s | 12.12 (10.17–15.37) | 11.75 (10.96–14.69) | +0.05 |
| Last revision to commit s | 14.66 (13.03–16.22) | 14.43 (12.72–20.03) | +1.00 |
| Undo s | 2.41 (1.37–3.43) | 2.50 (2.17–3.17) | +0.22 |
| Redo s | 2.65 (1.53–3.37) | 2.60 (1.74–4.64) | +0.57 |
| Switch s | 2.71 (2.29–3.19) | 2.71 (2.29–3.43) | −0.02 |
| Peak tree RSS MiB | 2862 (2658–3202) | 2859 (2695–3784) | +26 |
| Collected RSS MiB | 1040 (1032–1393) | 1039 (1021–1386) | +3.5 |
| Collected JS MiB | 37.91 (37.71–244.06) | 37.86 (37.70–244.09) | +0.03 |
| Collected backing MiB | 91.64 (91.64–236.18) | 91.64 (91.64–236.19) | 0.00 |

All 20 final sessions passed exact geometry, complete 21-state verification and backup checks. Two runs per arm retained a prior history marker at the collected checkpoint. Peak RSS means were 2,877 vs 2,975 MiB (+3.4%) including a high first candidate run. No consistent median opening or peak regression. This is not evidence of a general speedup or a worst-case bound.

Redo was slower in four of the first five pairs and two of the next five. Its mean rose from 2.51 to 2.84 s. The slowest candidate redo and longest final save coincided in pair 7. The history code did not change. Autosave, rendering and collection may overlap, and these timings cannot isolate causality. The fixture has only 21,182 bytes of project JSON and the final branch transfers its large lazy meshes directly. The fixture therefore does not measure the UI gain of yielding on very large JSON. Unit tests directly exercise multi-piece compression, deferred buffers, cancellation and exact output.

## Validation and reproduction

TypeScript and production build passed. 460 focused tests passed in 71 files, including malformed, corrupt, truncated and oversized input, legacy compatibility, 500/501 and 4,000-level nesting, long numeric lists, worker silence, cancellation, late responses, wake-up grace, backup protection and history. The former 4,000-level acceptance case is explicitly a refusal now. The picture round trip remains covered at 499 levels. During development a misplaced signal check broke thumbnail processing and type checking. Removed it and reran the checks. A concurrent test hit its 5 s timeout and passed on isolated and final runs with no timeout changes. Both full and production lockfile npm audits returned zero known vulnerabilities. Hosted result tracked on the PR.

Use matching dependencies and the [fixture generator](phase-2d-5-1-renderer-listener-cleanup.md), archive SHA-256 `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. Build the base and branch in separate checkouts, serving on 3190 and 3191 respectively. Use a Linux host with Playwright 1.62.1 and Chromium 156.0.8078.79. The isolated host set MEM_CONTAINER=1. BASE points to the base checkout. Run the comparison driver from this branch.

```bash
# In each checkout with PORT set
NEXT_TELEMETRY_DISABLED=1 npm run build
npm run start -- -H 127.0.0.1 -p "$PORT"

# Separate shell
set -e
export SESSION_PROFILE_PARENT=$(mktemp -d "$PWD/../archive-profiles.XXXXXXXX")
export SESSION_DISK=1
run=(node tests/perf/productionSession.mjs /tmp/layerling-2b1 10)
SESSION_PORT=3191 "${run[@]}" saves
for tag in A1 B1 B2 A2 A3 B3 B4 A4 A5 B5 B6 A6 A7 B7 B8 A8 A9 B9 B10 A10; do
  if [[ $tag == A* ]]; then
    SESSION_PORT=3190 SESSION_BUILD_ID_FILE="$BASE/apps/web/.next/BUILD_ID" "${run[@]}" persistent > "$SESSION_PROFILE_PARENT/$tag.jsonl"
  else
    SESSION_PORT=3191 "${run[@]}" persistent > "$SESSION_PROFILE_PARENT/$tag.jsonl"
  fi
done
SESSION_PORT=3191 "${run[@]}" controls
npm run typecheck
npm test -- tests/unit/{archiveSafety,*[Ll]yl*,*Zip*,*zip*,*Backup*,*backup*,*autosave*,*Autosave*,projectInflate,projectShapePersistence,historyMeshRelief,userErrors}.test.ts --maxWorkers=2
npm audit --ignore-scripts --package-lock-only --json
npm audit --ignore-scripts --package-lock-only --omit=dev --json
```

**Recommendation.** Review for merge after hosted checks. Retain the owned-buffer exception and existing save protections. Check interactive redo latency and real background-tab recovery on hardware during independent review. Timers were tested with simulated stalls and delayed responses, not physical sleep. Browser OOM and storage durability beyond the tested transaction boundaries remain outside these guarantees.
