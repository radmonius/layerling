# Phase 2D.5.5B.1 — Project retention and process memory

Base `291f2eb708d73272a5331eaf5cf768bfd75184bd` includes PR #19. [Main CI](https://github.com/radmonius/layerling/actions/runs/53139034400) passed all 17 jobs. Application baseline unchanged from `a3cc59d389f5943cb0babc683c325f473a172e0e`. This follows the [production study](phase-2d-5-5b-production-stability-validation.md).

## Ownership and safety

Home hides an editor that can still be resumed. Its design stays live intentionally. On switching to a different design, `releaseIdleProjectShapes` requires the exact entry to be stored, inactive, outside the save queue and neither unsaved nor unlisted. During the baseline pilot, the latest revision with 21 entries was still in memory 10 seconds after switching. The earlier completed IndexedDB write was for an older revision. By 60 seconds the matching write had completed and the project had left the page map. Both current and alternate hook state lacked that entry. The history, sampled meshes and positions were still reachable even after diagnostic GC. A dashboard visit alone did not clear them. A second switch did.

The prior production snapshot attributed 367,632,352 bytes (350.6 MiB) to the discarded graph. The shortest path passed through a DevTools reference to a hidden file input, its alternate React props and onChange. Excluding those edges still left a path via window.layerlingViewQuaternion, viewport callbacks and a shared page closure to the old map. An intermediate build moved the debug projection into a helper. Next inlined it back into a map callback and a fresh snapshot still showed the camera path to the old history. That build retained 477.6 MiB after collection and is excluded from the comparisons.

The selected page change projects the debug summary in a loop, captures the active revision as a scalar in loading effects and looks up a duplication source through the existing current map ref before awaiting storage. This removes the old map from the shared callback scope. The effects still react to map changes. No change to history limits, undo/redo cursor, save order, idle release criteria, active view ownership, file input behavior or camera registration. No explicit clearing of a history, project mutation or production GC.

The bounded packing cache is separate. A late autosave can refill it after the switch clears it. Approximately 80 MiB of residual backing storage between collections is consistent with that path. This does not uniquely attribute every byte. No evidence warranted changing compression, decompression limits or cache policy.

## Upstream checkpoint

Reviewed the targeted delta from `f3f04f20de` through `4a17ff8ac73ff9e45ee2801a2f9161fc6c0d8d1f` (146 commits). No equivalent page, shape persistence, viewport keyboard or bounded ZIP fix. Archive changes include photo and light-letter settings. Drill jig Manifold and lithophane cache cleanup (`87b9e65253`), photo compatibility (`bbfab3cd04`) and PDF image bounds (`4a17ff8ac7`) address different lifetimes or formats. No upstream code integrated.

## Protocol

Linux, four CPU quota, 32 GiB cgroup, Node 24.22.3, Next 15.5.31, Playwright 1.62.1 and Chromium 156.0.8078.79 with SwiftShader. One browser tree at a time. Fresh profiles, blocked service workers, production React bundle type 0 and build IDs checked. A is base (H7rM2TfoP9lBRlNn_VV3t) and C is the page change in this PR (vXlDvdABt08udU5txonA4). Five independent blocks in AC, CA, AC, CA, AC order after pilots. Each imports the same 500,000-triangle archive, checks the tip, undoes and redoes, goes Home and opens a small painted design. Time starts at replacement editor readiness. Normal observations precede all CDP collections. Diagnostic checkpoints include 500 ms settling. The dashboard and next-switch checkpoints also use collection.

[Checkpoint data](phase-2d-5-5b-1-process-memory.csv) gives bytes, elapsed milliseconds and counts. JS is V8 used size. Backing storage is separate. Their sum is a page indicator and must not be added to process RSS. Linux ps tree RSS sampled every 500 ms includes shared mappings repeatedly. Role samples use ps and smaps_rollup in succession, so totals can differ slightly. Private and shared each combine clean and dirty pages. PSS apportions shared pages. Context losses are events, not proof of GPU memory returned. Weak markers do not own their targets. The driver also records only identifiers, revisions and transaction status for writes.

## Five paired results

MiB, medians across runs. Columns are independent medians, rounded.

| Checkpoint | Arm | JS | Backing | Sum | Tree RSS | Private | PSS | Renderer private | History marker alive |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 60 s idle | A | 242.3 | 236.5 | 478.7 | 1431.8 | 1028.6 | 1146.7 | 672.7 | 5/5 |
| 60 s idle | C | 242.0 | 236.4 | 478.4 | 1431.8 | 1028.7 | 1146.7 | 682.1 | 4/5 |
| Collected | A | 241.4 | 236.3 | 477.6 | 1425.6 | 1022.3 | 1140.5 | 667.3 | 5/5 |
| Collected | C | 35.3 | 91.6 | 126.9 | 1071.0 | 667.8 | 785.9 | 318.1 | 0/5 |
| Next switch, collected | A | 35.4 | 11.5 | 46.9 | 1020.0 | 597.8 | 725.2 | 247.9 | 0/5 |
| Next switch, collected | C | 35.5 | 11.5 | 46.9 | 1017.9 | 609.7 | 727.7 | 250.3 | 0/5 |

The reproducible gain is earlier eligibility for collection. After the first switch and diagnostic GC, the difference of medians is 350.7 MiB, of which about 206 MiB is JS. Renderer private memory falls by about 349 MiB. Without diagnostic GC only C3 released the graph by 30 s (127.6 MiB). No reliable 60 s RSS reduction or peak improvement. Both arms converge after the second switch. This isolates a bounded prior-design reference, and does not explain every historical high reading, including the 745 MiB observation.

| Metric | A runs 1–5 | C runs 1–5 | Median A → C |
|---|---|---|---|
| Collected sum MiB | 477.6, 477.7, 477.5, 477.7, 477.6 | 126.9, 127.0, 126.9, 126.9, 126.9 | 477.6 → 126.9 |
| Peak tree RSS MiB | 2676, 3059, 2837, 2684, 2969 | 2723, 2925, 3036, 2691, 2550 | 2837 → 2723 |
| Open s | 52.0, 33.4, 40.7, 44.6, 41.2 | 41.7, 43.9, 44.8, 41.2, 42.7 | 41.2 → 42.7 |
| Undo s | 4.4, 3.5, 3.2, 4.1, 3.6 | 3.0, 4.7, 4.1, 2.8, 5.0 | 3.6 → 4.1 |
| Redo s | 5.1, 4.6, 3.3, 7.3, 3.8 | 4.0, 7.9, 4.5, 3.8, 5.1 | 4.6 → 4.5 |
| Switch s | 6.2, 6.5, 5.4, 4.5, 4.3 | 7.0, 5.3, 6.4, 3.5, 4.5 | 5.4 → 5.3 |

Open includes Home and file input. History timings include two animation frames and exclude hashing. Undo was slower in three pairs, faster in two. These operations precede release of the large project. There is substantial pair variability and no change in traversal code. A small timing regression cannot be excluded with five pairs.

## History and recovery checks

- In a separate candidate session, save one step back from the tip. Switch away, wait for persistence and idle eviction, reload the entire page and reopen from storage. The cursor returned at 19 with redo available. Redo to 20, undo through 0 and redo through 20 all passed. At **every step** the driver checks 21 entries, cursor, translation, 500,000 triangles and SHA-256 of Float64 positions and available normals against the fixture manifest.
- A delayed IndexedDB completion callback left all five entries available. The physical transaction had completed. Only acknowledgement allowed eviction. A real transaction abort kept all six entries in memory across a switch. After the next successful edit and reload all seven entries survived, including movement through x = 19, 18, 16, 18, 19. This exercises acknowledgement and abort separately from a real disk-full event.
- Two rendered pages retained painted geometry. Two STEP downloads succeeded. Fault fallback and restart preserved the 8,000 mm³ volume. Switching during a held export terminated the worker and a late message caused no third download. Sampled pending requests were zero. OCCT reported 128 MiB capacity and zero shape handles after STEP and recovery. Native live bytes unavailable. Autosave restored x = 16 and paint after reload. The alternate viewport kept its original design.

## Extended candidate session

40 switches with small edits, undo/redo and viewport navigation, plus four separate imports of the same fixture at cycles 10, 20, 30 and 40. All four projects remain saved. Complete bidirectional traversal and hashes at cycles 20 and 40 passed. Open times 55.3, 64.1, 37.0 and 48.7 seconds. Peak tree RSS 3,579 MiB. Normal sampling at 1.8 seconds every cycle, also at 10 and 60 seconds every fifth cycle, followed by diagnostic GC. This is a mixed session, not a continuous natural-idle run.

| Cycle after collection | JS + backing MiB (approx.) | RSS | Private | PSS | Browser private | Renderer private | GPU private | Utility private |
|---|---|---|---|---|---|---|---|---|
| 5 | 47 | 912 | 509 | 627 | 82 | 250 | 147 | 28 |
| 10 | 125 | 1127 | 724 | 842 | 174 | 354 | 166 | 28 |
| 15 | 44 | 1081 | 678 | 796 | 174 | 296 | 178 | 28 |
| 20 | 45 | 1189 | 786 | 904 | 265 | 290 | 201 | 28 |
| 25 | 45 | 1180 | 777 | 895 | 265 | 289 | 193 | 28 |
| 30 | 477 | 1726 | 1322 | 1440 | 356 | 743 | 193 | 29 |
| 35 | 46 | 1311 | 908 | 1026 | 356 | 322 | 201 | 28 |
| 40 | 46 | 1413 | 1010 | 1128 | 447 | 332 | 201 | 28 |

- Cycle 30 is a counterexample to immediate release. The matching save completed, the current map had released the design and a React alternate still held its 21 entries after GC. By cycle 35 that path and the markers were gone. Do not mutate React internals or shorten history to force release.
- The earlier 966 → 1,482 MiB trend recurred in direction. Shared pages stayed near 403 MiB. Browser private accounted for 365 of 501 MiB net growth, about 91 MiB per new saved import and flat between imports. In a nonpersistent Chromium context, this is consistent with memory-backed project storage. No persistent-profile control or allocator tracing establishes the exact owner. Total RSS did not plateau while adding projects. Renderer memory dropped after transient peaks. Reuse is plausible but an allocator leak cannot be diagnosed from these samples.
- WebGL2 contexts created/lost went from 8/7 to 47/44. The difference stayed at three from cycle 10. GPU private varied around 193–201 MiB from cycle 20. At each collected checkpoint one React root, two worker targets and zero sampled pending requests. Active renderer counts varied from 13–21 geometries and 4–8 textures. SwiftShader does not quantify physical VRAM. Worker capacity and native counts come from the separate STEP control, not continuous telemetry.

## Validation and reproduction

Production build, typecheck, both driver syntax checks and 178 tests across 13 files passed. Full and production-only npm lockfile audits returned zero known vulnerabilities. No dependency change. See PR checks for hosted results.

Use two clean checkouts with matching dependencies and assets. Prepare [fixture.lyl and expected.json](phase-2d-5-1-renderer-listener-cleanup.md) and supply Playwright on the host as in the production study. Build and serve the base on 3188 and this branch on 3190 in separate shells. Run the driver from this branch. Set BASE to the absolute base checkout path. MEM_CONTAINER=1 was used only inside the isolated container without Chromium sandbox support.

```bash
# In each checkout, set PORT=3188 or PORT=3190 first
NEXT_TELEMETRY_DISABLED=1 npm run build
npm run start -- -H 127.0.0.1 -p "$PORT"

# Driver shell
set -e
out=$(mktemp -d)
run=(node tests/perf/productionSession.mjs /tmp/layerling-2b1)
for n in A1 C1 C2 A2 A3 C3 C4 A4 A5 C5; do
  if [[ $n == A* ]]; then
    SESSION_PORT=3188 SESSION_BUILD_ID_FILE="$BASE/apps/web/.next/BUILD_ID" "${run[@]}" 2 retention > "$out/$n"
  else
    SESSION_PORT=3190 "${run[@]}" 2 retention > "$out/$n"
  fi
done
export SESSION_PORT=3190
for mode in saves controls history; do "${run[@]}" 2 "$mode" > "$out/$mode"; done
"${run[@]}" 40 extended > "$out/extended"
npm run typecheck
npm test -- tests/unit/{heavyDesigns,editorHistory,historyMeshRelief,geometryWorker,ag9Autosave,projectBackup,restoreFromBackupFolder,audit-gp24-04-autosave-superseded,audit-gp5-23-late-autosave-unbound,gp37-b-renderer-listeners,projectShapePersistence,audit-gp33-15-backup-restore-validation,audit-gp33-42-last-complete-backup-stays}.test.ts --maxWorkers=2
npm audit --package-lock-only --json
npm audit --package-lock-only --omit=dev --json
```

Recommend independent review and merge if hosted checks pass. The evidence supports removing the obsolete callback reference. It does not justify evicting additional projects or changing the intended history policy. A persistent-profile comparison with the same saved project count would help separate storage costs from allocator behavior.
