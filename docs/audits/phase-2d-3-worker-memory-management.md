# Phase 2D.3 — Geometry worker memory management

PR #9 merged at `f8d17d572dd7901dbc4785ad730a48861eea8691`. The measured change is
`bdc72ade352e638fa3717c07d5857f6494fbf44d`. Both ran the same test-only probes.

## Why worker wrappers survived

The [Phase 2D.1](phase-2d-1-kernel-memory-profiling.md) control reproduced three live brepjs wrappers per worker box export.
The default XCAF read added none. OCCT restored its shape arena after each serialized task.
That checkpoint does not invoke the JS wrappers' disposal code or unregister their finalizers.
The installed brepjs createHandle disposal path captures a kernel and tracks wrapper lifetime separately.
The measured live count survived a worker-isolate collection. A restarted realm began counting from scratch.

The [Phase 2D.2](phase-2d-2-kernel-resource-cleanup.md) ownership scope now also applies in workers.
Each operation disposes its own tracked wrappers in finally before restoring the worker checkpoint for remaining native temporaries.
This includes the plain import fallback, which also creates an imported shape and two transformed copies.
The cached STEP body is valid until serialization completes. The original current-kernel guard, input alias exclusions,
early disposal checks, default XCAF path, page concurrency rules and worker checkpoint remain intact.
There is no production GC or change to the kernel, precision, protocol, dependencies or project data.

## Queue and retention review

- The worker serializes message events on a promise chain. Queued events retain payloads until processed.
  Each job builds a local received-list map. Packed buffers and prepared display buffers transfer back, while the page
  keeps shared lists and fallback arguments until settlement. A slow queue can therefore hold overlapping inputs.
- Settlement removes the pending entry, listener and timer. Aborting a request with other waiters suppresses delivery
  but can leave already queued computation running. The last abort normally drops the worker. Jobs that must finish to
  retain a reusable source are an exception. A crash falls back for surviving requests and stale worker responses are ignored.
- Simplification keeps one source key. Mold checks keep one master and its memo. Both have explicit forget paths.
  Worker termination clears page-side cache keys. Editor teardown requests idle release, which refuses a busy worker.
  There is no guarantee of immediate release if teardown occurs while busy. No idle timeout, cache eviction or
  queue changes were justified by the STEP measurements. Large concurrent payload peaks remain unquantified.

## Method

Five alternating baseline/candidate pairs with a fresh Linux Chromium 156.0.8078.79 profile per arm, Node 24.22.3 and Vite.
Each uses the Phase 2D.1 20 mm block for 100 serialized STEP exports and default imports.
The private Chromium debugging pipe attaches through the page to its dedicated worker.
At pairs 10 and 100 the harness reads Runtime.getHeapUsage, requests HeapProfiler.collectGarbage and reads usedSize again.
These are worker JS heap checkpoints. Page usedJSHeapSize is sampled after each pair.
The 50 ms RSS sampler sums Chromium descendants and the browser, so shared memory may count more than once.
The RSS window includes startup and the two probes, ending before idle release. End RSS is the last sample.
Pair timings include STEP requests, transfers, blob conversion and replies. Digest checks, explicit collection and
restart controls are outside the timers. The first pair includes worker and kernel startup.

## Results

All five controls ended at 300 live wrappers, including after collection, with 30 at pair 10.
All five candidates returned to zero after every export and import before collection. Native OCCT slots
were zero at every reply in both arms. OCCT capacity was 128 MiB and Manifold capacity 16 MiB.
The restarted worker had three live wrappers after its first round trip on baseline and zero on candidate.

**The cost was small but reproducible.** Median post-collection worker heap growth across 90 additional pairs
fell by 252.52 KiB (26.3% of incremental growth). At 100 pairs, median retained heap was about 0.27 MiB
lower (roughly 0.6% of worker heap). This measures the net effect of scoped disposal. It cannot establish an
exact object size or attribute the remaining 708 KiB to a leak. The worker heap before collection at pair 100
ranged from 43.56 to 45.76 MiB on baseline and 43.52 to 45.78 MiB on candidate. Neither RSS nor WASM
capacity shows a meaningful improvement. Native bytes in use are unavailable.

The table uses MiB for collected worker heap at 10 and 100, page heap maximum and RSS. Growth is KiB.
All times are milliseconds. Warm statistics cover pairs 2–100, with nearest-rank p95.
The first five paired runs include every observation, in arm order AB, BA, AB, BA, AB (A = base).
Medians are calculated independently for each column.

| Run | JS 10 | JS 100 | Growth | Page max | RSS peak | RSS end | Cold | Total | Warm median | Warm p95 | Warm sum |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| base 1 | 41.32 | 42.26 | 961.82 | 67.71 | 993.73 | 829.95 | 5822.90 | 9254.90 | 26.50 | 67.50 | 3432.00 |
| base 2 | 41.32 | 42.26 | 960.07 | 67.73 | 1005.18 | 828.96 | 5669.70 | 8647.80 | 26.10 | 46.90 | 2978.10 |
| base 3 | 41.32 | 42.25 | 959.86 | 68.70 | 995.96 | 835.12 | 4148.10 | 7204.40 | 25.30 | 74.80 | 3056.30 |
| base 4 | 41.32 | 42.25 | 959.80 | 68.41 | 998.89 | 824.42 | 3706.00 | 6594.00 | 24.80 | 66.90 | 2888.00 |
| base 5 | 41.33 | 42.26 | 961.28 | 68.67 | 1002.05 | 828.94 | 2809.70 | 5866.30 | 24.60 | 75.40 | 3056.60 |
| base median | 41.32 | 42.26 | 960.07 | 68.41 | 998.89 | 828.96 | 4148.10 | 7204.40 | 25.30 | 67.50 | 3056.30 |
| opt 1 | 41.30 | 41.99 | 707.55 | 67.72 | 997.97 | 827.94 | 13250.20 | 19468.30 | 52.20 | 138.30 | 6218.10 |
| opt 2 | 41.30 | 41.99 | 707.48 | 67.71 | 994.96 | 827.25 | 9061.70 | 11852.70 | 24.60 | 62.80 | 2791.00 |
| opt 3 | 41.30 | 41.99 | 708.39 | 67.19 | 1002.71 | 825.62 | 4399.20 | 7349.60 | 25.00 | 69.00 | 2950.40 |
| opt 4 | 41.30 | 41.99 | 706.63 | 68.06 | 997.90 | 830.45 | 3639.10 | 6673.70 | 24.20 | 74.70 | 3034.60 |
| opt 5 | 41.31 | 42.00 | 708.26 | 69.60 | 1005.78 | 826.62 | 2892.30 | 5858.40 | 25.00 | 50.10 | 2966.10 |
| opt median | 41.30 | 41.99 | 707.55 | 67.72 | 997.97 | 827.25 | 4399.20 | 7349.60 | 25.00 | 69.00 | 2966.10 |

Warm median latency was effectively unchanged. Median total duration increased 2.0%, while the warm sum fell 3.0%.
The first candidate had both a 13.25 s startup and 52.2 ms warm median. Its warm median was more than twice
that of every other candidate. The second startup was also slow. Host scheduling, runtime initialization and
instrumentation can affect these timings. The data do not establish a cause or a speedup.

Two additional checks in BA, AB order reproduced the heap reduction. Neither repeated the extreme
warm slowdown. Cold timing remained variable. Follow-up results stay separate from the five primary pairs.

| Follow-up | JS 10 | JS 100 | Growth | Page max | RSS peak | RSS end | Cold | Total | Warm median | Warm p95 | Warm sum |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| base 1 | 41.33 | 42.26 | 960.35 | 67.19 | 1011.12 | 827.02 | 4334.40 | 7296.00 | 25.70 | 58.90 | 2961.60 |
| base 2 | 41.33 | 42.26 | 960.26 | 68.42 | 996.65 | 837.43 | 3916.00 | 7454.40 | 29.60 | 73.70 | 3538.40 |
| base median | 41.33 | 42.26 | 960.30 | 67.81 | 1003.89 | 832.22 | 4125.20 | 7375.20 | 27.65 | 66.30 | 3250.00 |
| opt 1 | 41.30 | 41.99 | 707.61 | 68.08 | 1007.15 | 830.17 | 3568.80 | 6269.50 | 23.20 | 60.80 | 2700.70 |
| opt 2 | 41.30 | 42.00 | 707.14 | 67.68 | 986.74 | 827.46 | 5407.80 | 8639.80 | 28.60 | 64.20 | 3232.00 |
| opt median | 41.30 | 41.99 | 707.38 | 67.88 | 996.95 | 828.81 | 4488.30 | 7454.65 | 25.90 | 62.50 | 2966.35 |

## Correctness and limitations

Every round trip required a normalized STEP source and matched SHA-256
`0a1299c030d81f61ecfd1ee70155374febd2ec95149b65178bf73827ba8b5f89`
over Float64-encoded mesh positions and normals, including after restart.
This checks exact output coordinates for the fixture. It does not assert byte-identical STEP files or all CAD models.
Each profile released the idle worker, restarted it, queued three exports, cancelled one, refused idle
release while two remained and read the correct widths (12 and 24 mm) for both remaining requests.
A fake worker regression separately crashes with two waiters, checks fallback delivery, restarts and ignores a stale reply.
Real OCCT tests cover multipart cuts, plain reader disposal, cache reuse and exception cleanup.

Web TypeScript and a separate no-emit probe check passed. Focused Node 22 runs passed 62 unit and 22 E2E tests.
The local production build passed. Hosted CI and the full suites were not run. Initial debugging attempts filtering worker targets by URL
or attaching directly failed or timed out. The measured runs used page auto-attachment. No production debugging port,
telemetry or forced GC. The harness is Chromium-specific and has a single dedicated worker during sampling.

## Reproduction

Bash on Linux with Node 24, Chromium and ps. This server uses the existing generated box, no external project.
Only for an isolated disposable container as used here, export MEM_CONTAINER=1 to disable the browser sandbox.
Run from the candidate checkout.

```bash
set -e
out=$(mktemp -d)
git clone --local . "$out/base"
git -C "$out/base" switch --detach f8d17d572dd7901dbc4785ad730a48861eea8691
cp tests/perf/{reopenBrowser.mjs,stepWorkerPage.ts,workerHeap.mjs} "$out/base/tests/perf/"
npm ci
ln -s "$PWD/node_modules" "$out/base/node_modules"
for dir in "$PWD" "$out/base"; do
  (cd "$dir" && npm run copy:occt && npm run copy:manifold)
done
for arm in base opt opt base base opt opt base base opt opt base base opt; do
  dir=$PWD
  if [ "$arm" = base ]; then dir=$out/base; fi
  (cd "$dir" && node tests/perf/reopenBrowser.mjs /tmp --step-worker >> "$out/$arm.jsonl")
done
# Node 22
npm run typecheck
NEXT_TELEMETRY_DISABLED=1 npm run build
npm test -- tests/unit/{stepHandleScope,ag24StepImportRelease,ag17StepImportColor,geometryWorker,cadSolidHandles,audit-gp31-04-step-kernel-fault}.test.ts --maxWorkers=3
npm run test:e2e -- tests/e2e/{ag-r20-stepExportRelease,audit-gp15-07-step-roundtrip,audit-gp19-57-step-cache,audit-gp29-09-energy-chain-step-cache,audit-gp29-09-step-hole-spare-lifecycle,stepAssemblyImport}.e2e.ts --maxWorkers=2
```

Use the first 100 rows per profile for timings (exportMs + importMs). Row 101 is the restart control.
Read samples[].worker.after.usedSize for collected bytes and samples[].rss.phasePeak for window maxima.
Use the first five lines per arm for the primary comparison and the last two for the timing follow-up.
