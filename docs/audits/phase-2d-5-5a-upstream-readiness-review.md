# Phase 2D.5.5A — Upstream overlap and benchmark readiness

**Proceed directly to extended-session benchmarking on pinned builds.** Start with production dashboard behavior. Two development profiles now explain how a closed test root can retain nearly 594 MiB. No reviewed upstream change addresses that reference directly. Integrating first would change file encoding, worker retry policy and cache ownership simultaneously, losing a clean comparison. Keep the new archive guards and watchdogs on a separate, high-priority safety track. Use trusted fixtures only.

## Evidence and boundaries

[PR #17](https://github.com/radmonius/layerling/pull/17) merged to main at F. [Post-merge CI](https://github.com/radmonius/layerling/actions/runs/52869710169) passed all 17 jobs, including build, static export, six unit and nine E2E shards. This report changes no runtime or test files. No new benchmarks, dependency installs, upgrades or integrations were performed.

| Arm | Locked commit | Purpose |
|---|---|---|
| A · original fork 1.203.0 | `f9e29033fc7e59c4ef38ef5e656ad89f40885141` | [Phase 1](phase-1-memory-audit.md) source, ancestor of F before diagnostics and optimizations |
| F · validated fork 1.212.0 | `a3cc59d389f5943cb0babc683c325f473a172e0e` | Current main including #14–17. Excludes local profiling tools |
| U · upstream 1.220.0 | `f3f04f20de6df6ddc3cf4c1d3d3c5f4b1ba3a601` | henmedia/layerling main at fetch. Comparison target only, CI status not assessed |

The [2D.4.4 review](phase-2d-4-4-upstream-memory-overlap.md) ended at R = `69ddef1e1a7183446e99dd49e9a1d2acb49296ad`. R is an ancestor of U. R..U contains 1,109 commits including merges, 1,026 excluding merges. The fork/upstream merge base remains `16dcc36ec2206f38b7f6e5696fc21d5e30ec354e` (52 fork-only and 3,104 upstream-only commits). The latter is **not** the review interval. I filtered non-merge subjects and inspected affected paths and tip implementations. This is a targeted source review, not a compatibility certification. Short hashes below refer to henmedia/layerling.

## What overlaps and what to preserve

| Classification | Evidence and decision |
|---|---|
| Already implemented in F | [Renderer listener ownership](phase-2d-5-1-renderer-listener-cleanup.md) covers f2e7449dc. [Measurement cleanup](phase-2d-5-2-session-cache-cleanup.md) removes stale paint from strong geometry keys and clears reaches on design change. [Painted mesh cleanup](phase-2d-5-3-painted-mesh-cache-cleanup.md) clears painted lookups on switch and close, as U still does. Preserve surviving views, shared buffers and BVH ownership. Do not reapply these changes. |
| Equivalent upstream mechanism | U and [F's worker](phase-2d-5-4-worker-fault-recovery.md) track startup waiters, cancel unused handshakes and retire faulted workers even after caller cancellation. U also clears pending history relief and idle workers on editor unmount. These lifecycle endpoints overlap despite different retry behavior. |
| Fork-specific in this comparison | Retain [opt-in telemetry](phase-2a-memory-baseline.md), [first-element packing guard](phase-2b-allocation-optimization.md), [cold Float64 reconstruction](phase-2c-project-reopening-optimization.md) and [backpressured inflate](phase-2c-8-bounded-decompression-optimization.md). U's geometryTransfer.numberList still allocates before type rejection. Its lylProject.decodeMeshCache has no cold parameter. Neither geometryTransfer.ts nor historyMeshRelief.ts changed in R..U. U's state pooling targets a different cost. Keep [sequential face counts](phase-2d-4-rendering-memory-optimization.md) where U still copies face triples into the unplaced cache. |
| Fork-specific ownership | [Page STEP scope](phase-2d-2-kernel-resource-cleanup.md) and [worker disposal before checkpoint restoration](phase-2d-3-worker-memory-management.md) previously eliminated measured slot and wrapper accumulation. U lacks F's stepHandleScope module. That difference alone cannot establish a leak. 5f4e6a61e7 propagates broken STEP cut/fuse operations, 97fdde82b3 and bec761ecd6 change exact bundle handling. Keep fault propagation separate from disposal, preserve borrowed solids and test failure paths. BREP repair 48773345c8 was reverted by 96b415421b. |
| Worth isolating | 320a75066d stops polling when released GPU attributes remain shared. Test eventual disposal on next release/unwatch and a still-visible survivor. 44ca8b4022 caches section materials. 6813682c7b moves section work off-thread. Count rebuilds and GPU resources before adopting either. 2a4b326490 changes first-load timing, so record cold and warm operations separately. |
| Worth isolating | 844c835ee4 memoizes canonical shape serialization via WeakMap (JSON up to 16,384 characters), with 40bc2ef09f invalidating stale BREP signatures. Treat as a pair. Verify edits, identical references and undo identity. 45da8c88e2 removes passive history/index/notes ref write-backs. This could change effect timing but cannot directly clear a React root. |
| Worth isolating | ea960bfa87 adds ZIP/inflate watchdogs, 28eff89072 covers sleep grace, c57ed2b312 yields between 1 MiB compression pieces and 0f85e74360 renews the deadline per piece. F's custom inflate path needs its own bounded cancellation and late-answer tests. Keep size, integrity, truncation and backpressure checks. Check stalled autosave, suspended tabs and quota refusal before adoption. |
| Potential conflict | U's geometryWorker.replaceWorker re-hands pending jobs to a worker. F budgets two crashes, rejects the faulting operation and falls back on the page for survivors. b1b6de9ae7, 82bb13912f, cee31e7321 and a8101bc7c2 involve program-file retry and language fallback. 33e97b1f64 addresses vase/texture startup. 65ff82f7d0, d4c8d5310d and 0028504113 improve abort propagation and listener/loop cleanup. Validate detached buffers, multiple waiters, abort after posting and bounded retries before any port. |
| Potential conflict | ddf4937eea defers autosave capture with close flush. fc686f3b90 and 30d0ccca48 change timer and cross-tab ordering. 8e6937f712 guards async edits across undo, but ae378cf5ff specifically allows a running import to land as a new step. 661f45f04c and fc5d3ea411 salvage readable bodies as a separate copy. Never count salvage as intact history or overwrite a good backup. |
| Potential conflict | 9eb3d9cdc2 introduces format 7 pooled nodes. 765792be78, 0b73df4ebf, e9b6a3eab3, 8299d51199, dc710b3017 and 0afcf6703c refine bounds, fallback, validation and reuse. Preserve this chain if later considered. Writer and reader must agree and all history entries must survive. |
| Unrelated to the measured bottleneck | dca11e7474 changes memory meter visibility. Catalogue, translation and shape-setting changes without a lifecycle effect are excluded. A meter display change supplies no retention evidence. |

### Reconsidering the deferred caches

The upstream helper sessionCacheRelease.ts is still the d8ee84b7ff implementation. In R and U the resolved energy-chain mesh, built BREP and built/fitted vase maps each have 96 MiB allowances. Own-image cache has 16 MiB. Energy-chain BREP estimates two bytes per character. trimByteLru sums estimated bytes and evicts oldest entries subject to count and bytes, allowing a single oversized newest item. These are per-map soft limits. Shared backing buffers, native handles, JS overhead and aggregate peak require separate measurement.

The number of files mentioning `registerSessionCacheCleanup(` under apps/web/src grew from 17 to 23 including the helper. Added modules cover egg geometry/open walls, lattice tower, panel scale geometry/text and section caps (see ba1df4214d, 9dba5d3aad and 2f2a675573). Lazy registration avoids eager imports. The global callback set runs at editor unmount in LayerlingEditor. Dashboard hiding normally keeps the editor mounted in both F and U. Invoking every callback on each switch could evict another editor's working set. F's project-keyed reach cleanup remains important.

**Defer global adoption.** The prior paint-heavy 41.1 MiB collected improvement came with about 19 ms extra for 64 remeasurements. It gives no estimate for chains, vases or images. Add independent workloads below and above each budget, one oversized entry, shared buffers and concurrent views. Count unique retained bytes, hit/miss and eviction deltas, rebuild time, frame tails and post-close survivors. Port an individual cap only if retained bytes fall without harmful churn. Require per-owner or last-consumer release before global cleanup. Do not dispose borrowed or in-flight objects.

### Interpreting the old outlier

The [original A5](phase-2d-4-rendering-memory-optimization.md) read 745.39 MiB after collection. Prior local Phase 2D.5.5 evidence is preserved separately on feature/extended-session-stability at `cff7f25bea59e923ce52a9ff9de403f3cfb3b56c`. Its test tooling is outside this PR. Two development profiles reached 747.9 MiB. Excluding the React DOM development context edge `rootWithPassiveNestedUpdates` in one offline snapshot removed 622,708,048 reachable bytes (593.9 MiB), through the old root's alternate, initialHistory and mesh positions. Both high samples had zero monitored live renderers and dedicated worker targets. The extended profile returned to 154.3 MiB by cycle 25. A Vite profile with production React reached 149.4 MiB by ten seconds after cycle 20. These are previous results, not new measurements.

F and U lock the same React DOM. No reviewed change establishes a fix for that root. Signature caching, smaller saved histories and idle capture may affect transient allocation or timing. They do not remove the root's history reference. The old sample has no snapshot, and a direct editor unmount differs from a packaged dashboard transition. Keep the original event unclassified. Test which **previous** design remains reachable while the current one stays usable.

## Security and dependency readiness

R..U's root lockfile diff changes application version metadata only. Compare **resolved** versions, not package ranges.

| Arm | Next / React DOM / Three | brepjs / Manifold / fflate | All npm findings | Production only |
|---|---|---|---|---|
| A | 15.5.29 / 19.2.6 / 0.184.0 | 20.32.2 / 3.5.5 / 0.8.3 | 11 (3 critical, 2 high, 6 moderate) | 6 moderate |
| F | 15.5.31 / 19.3.1 / 0.187.0 | 20.32.2 / 3.5.5 / 0.8.4 | 0 | 0 |
| U | 15.5.31 / 19.3.1 / 0.187.0 | 20.32.3 / 3.5.5 / 0.8.4 | 0 | 0 |

Fresh npm audits on isolated manifests and lockfiles. Counts include affected parents. A's three underlying advisory records, cross-checked via GitHub, are below. Patched versions refer to the affected release lines.

| A dependency | Advisory | Severity | First patched |
|---|---|---|---|
| Vite 8.3.5 | [GHSA-p4f5-76q4-ffq7](https://github.com/advisories/GHSA-p4f5-76q4-ffq7) · CVE-2026-140097 | Critical | 8.3.7 |
| parse5 8.0.1 | [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84) · CVE-2026-133245 | High | 8.1.1 |
| semver 7.8.5 | [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6) · CVE-2026-137201 | Moderate | 7.8.6 |

Use disposable, credential-free builds and isolated loopback production serving. Never expose A's dev server. Restrict inputs to known synthetic assets and disable external requests during measurement. If isolation fails, omit A and report the missing comparison. No lockfile edits. npm coverage excludes vendored WASM, GPU drivers, application logic and runtime reachability.

New safety candidates include 33ce6bb9f6 and 9e012738f7 (500-level project JSON limit with a numeric-list fast path), 4e4bb101c7 and cd1f704b83 (PDF size and numeric checks) and 587216d694 (freehand resampling bound). Prioritize the JSON guard separately after baseline capture. Confirm applicable fork entry points before porting feature-specific limits. Use existing negative tests for corrupt members, declared lengths, integrity, cancellation and backup preservation. Do not relax validation to obtain comparable timings.

## Revised Phase 2D.5.5 — production stability gate

1. Freeze F and use the existing synthetic archive. Run the packaged Next.js app with its normal React root and production bundles. Verify the served build ID, clear site data between profiles and avoid stale service-worker assets. Start with one small correctness pilot, then at least three independent 20-cycle sessions with one 40-cycle extension if memory permits. No full workload has been run as part of this review.
2. Distinguish editor hidden on dashboard, same-root design X→Y→X replacement, actual editor unmount and a surviving second view. Use distinguishable design IDs with identical payloads. Do not count the intentional current design or a discarded tab as a closed editor. If production cannot expose an unmount, report that scenario separately in the harness. Track prior history, mesh and position identity via weak test probes only. Verify the new view still paints and responds.
3. Alternate small edits, measurements and paint switches with large opens every tenth cycle. At 10/30 undo and redo once, at 20/40 traverse all states in both directions. Sample immediately, after the 1.5-second sweep (1.8 s), 10 and 60 seconds. Separate untouched idle runs from controlled test collection at 60 and 65 seconds. Capture private matched normal/high snapshots in a separate diagnostic run if a previous design survives. Check delayed packing, listeners, React roots, saved closures and worker generations before attribution. Never publish snapshots.
4. Verify normal save, autosave completion, re-open after reload, stale-tab protection, quota refusal and restore from backup. Confirm references and exact history after cancellation or worker failure. Stop on corruption, missing history, hung operations, browser loss or inadequate headroom. Require reproducible retention of discarded state or growth across late checkpoints before proposing an isolated fix. A single high RSS or WASM capacity reading is insufficient.

## Phase 2D.6 — proposed cumulative comparison only

**Compatibility first.** The existing fixture SHA-256 is `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. Inspected ZIP directory and manifest only. Format 2, 21 history entries, active index 20, 11 distinct mesh assets of 36,000,016 bytes each and 21,182 bytes of project JSON. Use the matching expected.json and [fixture instructions](phase-2d-5-1-renderer-listener-cleanup.md#reproduction). All three readers advertise format 2 support. Actual round trips are a future gate.

A and F read through format 5. U supports external paint files (6) and pooled nodes (7). Pooling requires multiple states, over 8,388,608 characters of state JSON and a fitting pool. The fixture's large binary payload does not imply that threshold is met. Never use a U-resaved file as another arm's source. Inspect actual output versions, reopen each arm's own save, and score cross-reading only for mutually supported formats. Add a separate U-only long-sketch and heavy-paint lane for 6/7. Do not count unavailable tools or missing counters as zeros.

| Common lane | Fixed work and correctness oracle |
|---|---|
| Reopen and edit | Cold open, two repeat opens, paired project switches and the above session schedule. Measure decode, first usable frame accepting input, save and recovery separately. Keep edits, camera and operation order fixed. Compare each state's x, triangle count, Float64 position and available normal hashes to the manifest on undo and redo. Check active index and shared geometry identity within each arm. Hash outside timed regions. |
| STEP and kernel | Same 20 mm box, plain and XCAF import where supported, then the same multi-part assembly. Separate cold setup from 100 serialized worker round trips and separate page control. Verify known dimensions, topology, exact common mesh digests and preserved STEP source. Record kernel-version or tessellation mismatches independently. Never mask a coordinate mismatch with a tolerance. |
| Paint and measure | Common fill/stroke palette, cancellation, undo/redo, 64 measured shapes, switch away and revisit. Check colors, distances, pixel hashes and surviving view. Count cache hits, misses, evictions and reconstructed bytes. Isolate chains, BREP, vase and image budget stress by supported feature. |
| Worker faults | Separate fault lane using matched startup failure, crash after warm-up, kernel trap and one cancelled caller among three. Count starts, terminations, outstanding requests, fallback or replay, stale replies, survivor completion and next successful operation. Use a deadline and record unsupported injection points. No induced OS OOM. |

**Controls and reporting.** Use separate clean worktrees and each locked dependency tree. Pin one host, Node version supported by all, Chromium binary, GPU backend/driver, viewport, DPR, locale, power profile and background load. Record hashes of WASM and assets. Use the same external browser driver, new profiles per arm and warmed repeats only inside each arm. Run sequentially in six balanced blocks AFU, FUA, UAF, AUF, UFA, FAU. Preserve failed rows and record throttling. Repeat on another host if conclusions change with order. No mixing instrumented and clean timings.

Measure page and worker heaps separately via CDP, including backing storage separately from V8 used bytes. Sample browser-tree RSS about every 50 ms, reporting peak and idle values with the shared-page caveat. Record WASM capacity per kernel, native shape slots and live wrappers before/after operations, renderer resources, listener counts and cache bytes in separate diagnostic passes. Use equivalent temporary adapters outside production and verify each probe against a positive control. F's diagnostics cannot be assumed present in A/U. Keep warm p50/p95, first-use latency, raw observations, block deltas, medians and ranges. Investigate repeated regressions above 5% against run variability before attribution. A→F includes intervening upstream and library changes. F→U includes feature drift. Neither contrast alone isolates a patch.

**Effort and exit.** Estimate 1–2 engineer-days for packaged lifecycle controls, 2–4 more for three compatible adapters, then 1–2 unattended host-days for the initial matrix and analysis, subject to pilot timing. The direct path preserves attribution at the cost of temporarily deferring safety and responsiveness improvements. A selective port would require another focused baseline and regression pass per change. A full synchronization adds format, lifecycle and ownership validation across 3,104 divergent upstream commits. Reconsider only after the production gate and a separately approved comparison. Phase 2D.6 has not started.

## Review reproduction

Set A, F, R and U to the full hashes above in a clone containing both histories. No integration is needed.

```bash
git merge-base "$F" "$U"
git rev-list --left-right --count "$F...$U"
git rev-list --count "$R..$U"
git log --no-merges --format='%h %s' "$R..$U"
git diff "$R" "$U" -- package-lock.json apps/web/src/lib/{editorHistory,geometryWorker,lylProject,boundedProjectZip,cachedGeometryRelease,sessionCacheRelease}.ts
for ref in "$A" "$F" "$U"; do
  dir=$(mktemp -d)
  git archive "$ref" package.json package-lock.json | tar -x -C "$dir"
  (cd "$dir" && npm audit --ignore-scripts --package-lock-only --json > all.json)
  (cd "$dir" && npm audit --ignore-scripts --package-lock-only --omit=dev --json > prod.json)
done
```

Audit exits nonzero on findings. Inspect JSON for scanner errors separately. Registry results can change.
