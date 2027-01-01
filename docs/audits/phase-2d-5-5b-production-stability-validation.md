# Phase 2D.5.5B — Packaged production stability

**Historical 745.39 MiB post-collection observation — not reproduced in the packaged profiles.** The highest explicitly collected page reading in the four extended sessions was 477.0 MiB (477.6 MiB in the separate snapshot control). Earlier uncollected readings exceeded 1 GiB. The old event had different timing and no snapshot, so the original cause remains unresolved.

All 100 cycles finished without detected geometry or history corruption, browser loss or a headroom stop. Five full traversals checked every one of the 21 states both ways. No progressive pile-up of observed histories appeared. However, a prior project could remain reachable through 60 seconds and collection. Browser RSS also rose across the long session. **Recommend independent review of this evidence and a separate isolated attribution run before considering any production fix.** These results do not certify a flat process footprint or quantify gains over earlier releases.

## Baseline and protocol

[PR #18](https://github.com/radmonius/layerling/pull/18) merged at `dcf42fce646f7ca251cd879bd7b494e1938ecd96`. [Main CI](https://github.com/radmonius/layerling/actions/runs/53045674598) passed 17/17. The only change since `a3cc59d389f5943cb0babc683c325f473a172e0e` was the [readiness review](phase-2d-5-5a-upstream-readiness-review.md). Application, lockfile and build configuration are identical. No upstream integration or runtime changes.

- Node 24.22.3, Linux, 4 CPU quota, 32 GiB cgroup. Next.js 15.5.31 built with npm run build and served by next start on loopback. The driver checked the HTML build ID `H7rM2TfoP9lBRlNn_VV3t` against .next/BUILD_ID and required React renderer bundleType 0. Next loaded **19.2.0-canary-0bdb9206-20250818**. Reading the React DOM package version alone would give the wrong answer for this build.
- Playwright 1.62.1 on the test host, Chromium 156.0.8078.79, headless SwiftShader, 1100 × 720 CSS pixels, en-US. Each profile used a separate browser process, clean context, cleared origin and blocked service workers. The Next application ran unchanged. A test init script registered a React DevTools hook, used weak root references, inspected current props, invoked production handlers, kept the existing memoryDiagnostics query and counted worker and GL calls. This measures a real production bundle with automation overhead. It does not measure physical GPU memory, offline upgrades or pointer accuracy.
- Reused sessionRetention.ts from feature/extended-session-stability (`cff7f25bea59e923ce52a9ff9de403f3cfb3b56c`) and its snapshot graph traversal, adapted to exclude a specific project key. The Vite driver was not used to render the editor. Raw snapshots and files stay private.
- Small pilot first. Create a 20 mm box, apply a white fill, add a ruler, download an unlimited-history .lyl, restore it through the dashboard backup input and open the original from browser storage. Check a distinct restored ID, four entries, two shapes, placement and colour. Then edit, undo, redo, zoom, return Home and switch designs twice. Initial pilot development corrected the paint pick vector shape and used the download stream because Playwright's remote connection does not expose a local download path.
- Sessions started D, A, B, C at 90-second intervals. Each used isolated browser storage on the same host. Heavy periods overlapped, including the separate attribution run. These are stability observations under contention. They cannot estimate an isolated user's latency or the speedup versus a different revision.
- On nine cycles per ten, select and translate the box with the ruler present, verify undo and redo, wheel the viewport, go Home and switch to the other saved project. Recheck saved coordinates and paint on return. Paint and backup restoration ran during each profile's setup. No independent ruler accuracy oracle. At each tenth cycle import the same trusted archive from the dashboard, navigate and replace the editor with a small design. At cycles 10 and 30 move one step back and forward. At 20 and 40 traverse every state in both directions. At each visited state require 21 entries, the expected index, x, 500,000 triangles, SHA-256 over Float64 positions and the matching normals digest or absence. Hashing happens outside operation timing. These checks cover the fixture's mesh and placement, not every kind of CAD object.
- Home leaves the current editor behind the dashboard. Its memory is **intentional**. Switching IDs replaces the keyed SafeModeErrorBoundary subtree (apps/web/src/app/page.tsx). The page root survives. This exercises real editor unmounting without deliberately crashing the app. Time zero is the first ready replacement with a renderer and history ref. The previous design can still have a save in flight. This is a replacement test, not an instruction to erase a user's stored project.

## Measurements

[All checkpoints](phase-2d-5-5b-checkpoints.csv) include the dashboard, immediate replacement, 1.8, 10 and 60 seconds for each cycle. A/B ran without forced collection. In C/D only, after recording normal idle at 60 seconds on multiples of five, CDP requested collection and sampled again after 500 ms. No GC calls were added to application code. Weak-reference counts measure observed identities. The view counter tracks the editor's diagnostic ref container. A weak reference surviving a normal sample alone does not establish a strong path.

Page MiB below sums CDP Runtime.getHeapUsage usedSize and backingStorageSize for comparison with the old Chromium page reading. CSV reports both separately. This is sampled page memory, not a continuous peak, worker heap or process RSS. RSS samples sum the Chromium process tree every 500 ms and at checkpoints. Shared mappings can count multiple times. Peaks may fall between samples. All times are wall-clock and can include browser scheduling.

### Session summary

MiB. Page max is the highest sampled sum at checkpoints. Late values are min / median / max at 60 seconds across all cycles. D ran alone in the later cycles.

| Profile | Cycles | Mode | Page max | Late page | Tree peak | Late tree |
|---|---:|---|---:|---|---:|---|
| A | 20 | idle | 1773.1 | 42.8 / 47.9 / 475.3 | 2939.2 | 896.4 / 1080.2 / 1462.9 |
| B | 20 | idle | 1135.8 | 42.1 / 48.1 / 475.0 | 2747.5 | 877.6 / 1090.9 / 1470.8 |
| C | 20 | diagnostic | 1177.5 | 43.2 / 49.5 / 475.4 | 2834.4 | 887.6 / 1090.3 / 1471.6 |
| D | 40 | diagnostic | 1364.3 | 43.7 / 48.5 / 477.4 | 3679.5 | 890.0 / 1289.5 / 1817.9 |

### Large-project replacement

Page MiB. The Home reading precedes replacement. Last column counts tracked large histories after normal idle at 60 seconds.

| Cycle | Home | Switch | 1.8 s | 10 s | 60 s | Diagnostic GC | Histories |
|---|---:|---:|---:|---:|---:|---:|---:|
| A10 | 1394.3 | 1404.6 | 1443.8 | 1773.1 | 475.3 | — | 1 |
| A20 | 1091.0 | 1181.9 | 1176.7 | 45.5 | 45.8 | — | 0 |
| B10 | 528.7 | 493.4 | 495.0 | 714.2 | 475.0 | — | 1 |
| B20 | 1124.8 | 1135.8 | 1130.4 | 249.4 | 249.8 | — | 1 |
| C10 | 556.6 | 584.9 | 556.6 | 846.3 | 475.4 | 475.0 | 1 |
| C20 | 1175.6 | 1177.5 | 385.0 | 649.2 | 329.9 | 329.7 | 1 |
| D10 | 522.5 | 560.5 | 562.4 | 845.2 | 475.1 | 474.8 | 1 |
| D20 | 1331.9 | 1301.6 | 1297.0 | 45.3 | 45.7 | 45.1 | 0 |
| D30 | 480.4 | 699.2 | 701.6 | 1104.4 | 477.4 | 477.0 | 1 |
| D40 | 1364.3 | 1081.1 | 1052.9 | 46.5 | 46.9 | 46.5 | 0 |

### Responsiveness

Seconds, min / median / max where more than one observation. Open begins before Home and includes actual .lyl dashboard import until the editor is ready with 21 states. Undo and redo run to the requested cursor plus two animation frames. First large entry per 20 cycles uses one step, second uses 20 each way.

| Cycle | Open | Undo | Redo |
|---|---:|---|---|
| A10 | 45.8 | 5.0 | 6.3 |
| A20 | 67.2 | 7.3 / 10.9 / 31.7 | 9.0 / 11.3 / 41.9 |
| B10 | 55.9 | 4.8 | 5.2 |
| B20 | 69.5 | 9.4 / 12.4 / 25.2 | 8.4 / 12.0 / 37.3 |
| C10 | 42.4 | 4.7 | 5.2 |
| C20 | 89.3 | 10.5 / 16.1 / 28.6 | 2.9 / 8.6 / 28.5 |
| D10 | 42.0 | 3.4 | 4.7 |
| D20 | 58.7 | 5.0 / 8.4 / 24.2 | 9.1 / 15.2 / 49.6 |
| D30 | 38.5 | 3.3 | 3.8 |
| D40 | 38.6 | 1.1 / 3.6 / 6.2 | 1.5 / 3.4 / 5.2 |

Small edits and switches, seconds. Switch spans open request to replacement renderer/history readiness, including switches away from large fixtures.

| Profile | Undo | Redo | Switch |
|---|---|---|---|
| A | 0.4 / 1.1 / 4.0 | 0.5 / 1.0 / 3.5 | 2.1 / 3.3 / 9.1 |
| B | 0.5 / 1.1 / 3.2 | 0.6 / 1.1 / 2.2 | 2.4 / 4.6 / 9.8 |
| C | 0.8 / 1.5 / 4.6 | 0.4 / 1.3 / 3.5 | 2.0 / 3.7 / 12.7 |
| D | 0.5 / 1.0 / 3.4 | 0.4 / 0.9 / 2.3 | 2.1 / 3.8 / 9.0 |

## Interpreting the trend

At all 100 ordinary 60-second samples there was one observed page root, two dedicated worker targets and zero pending tracked worker requests. Renderer resources ranged from 13–21 geometries and 4–8 textures. Document listeners varied from 738 to 1,688 at 60 seconds and returned to 738 at every diagnostic collection. The maximum sampled V8 used space was 487.5 MiB and maximum backing storage 1,331.6 MiB, at different checkpoints. A large combined value does not imply identical V8 object usage.

D's collected page reading rose from 42.1 MiB at cycle 5 to 46.5 MiB at cycle 40. Its 60-second process-tree RSS went from 966 MiB at cycle 5 to 1,113 at 15, 1,333 at 25, 1,440 at 35 and 1,482 at 40. At cycle 40 the post-collection tree was still 1,478 MiB. The extra RSS is unassigned. Inspect per-process private memory and GPU context turnover on a dedicated host before attributing it to allocator reuse, driver caches or native retention. No process-level leak is demonstrated. Keep save-completion timing and pending writes in that comparison.

D40, with no other long profiles active, still needed 38.6 s to open and median 3.6/3.4 s for undo/redo. Repeated heavy navigation was slow on software rendering. The extremes during overlapping runs warrant separate hardware-backed measurements before judging interaction speed. This test has no historical comparison arm.

## Why some closed designs remain reachable

All four cycle-10 readings converged near 475 MiB at 60 seconds. The tracked view was gone, while a prior history and two visited meshes survived. The late sample of each next cycle had zero tracked histories and meshes. D30 repeated the pattern. This is a measurable lifetime across a switch even when the next design is small. B20 and C20 ended with a previous history still observable. No subsequent switch was measured in those two profiles.

A separate disposable profile used the same short navigation, switched to the small backup, waited 60 seconds, collected and took a private heap snapshot. It switched to the other small project, waited ten seconds and repeated. Page readings changed from 477.6 MiB to 46.9 MiB. Tracked histories went from one to zero. Both snapshots came from an application with one React root and a live replacement viewport.

- One retaining path went through a hidden file input's React fiber alternate, pending props and onChange closure to a context containing a project-ID map, then through the old entry's history, shapes, importedMesh and positions. Excluding DevTools, probe and DOM fiber shortcuts also exposed a path from window.layerlingViewQuaternion via callback contexts into the same map. A path is evidence of reachability, not proof that the first callback is the sole owner.
- The offline analyzer starts from the synthetic snapshot root and ignores weak edges. It follows a WeakMap value when its table and key are reachable. Excluding **all** property edges named for this old project made 1,621 objects and 367,632,352 bytes unreachable in the first graph (350.6 MiB, including 151,561,416 backing bytes and six coordinate-sized element stores). In the next graph this delta was zero. This is an estimate using Chromium 156's snapshot encoding, not measured RSS savings.
- A separate path through a project module and Map reached compressed Uint8Array data, consistent with the 96 MiB deflated-entry budget in boundedProjectZip.ts. Do not add assumed cache budgets to the measured graph delta. page.tsx protects active, saving and unsaved entries in releaseIdleProjectShapes and asks to clear packing caches on project change. The graph alone cannot distinguish an older callback closure from a still-required save at every checkpoint. Dropping live save references prematurely risks data loss.

The [historical rendering observation](phase-2d-4-rendering-memory-optimization.md) used a short collection window after standalone teardown. The prior development-only reference through React's rootWithPassiveNestedUpdates does not establish the cause of these production paths. The packaged editor has a different owner and measurement schedule. Do not credit this validation with fixing the historical event.

## Worker, storage and rendering controls

- The separate controls opened the original and restored designs in two pages in the same context, checked both live renderers and rechecked the survivor after closing its peer. This covers simultaneous page viewports, not multiple panes in a single editor.
- A real STEP export returned a STEP envelope. During a subsequent solid volume estimate the test worker wrapper dispatched an error event. The page fallback and a new worker matched the original volume exactly (7,999.999999999999 mm³). A second STEP download completed. Each sampled STEP reply reported 128 MiB worker OCCT capacity and zero occupied shape handles. Before and after the fault there were respectively six starts/four stops and seven starts/five stops on the main page. Retained linear memory is capacity. Live native bytes and some unloaded page/Manifold capacity counters were unavailable. No exhaustive native lifetime conclusion follows from two checkpoints.
- A third STEP response was held at the message boundary. Changing designs cancelled the outstanding request and terminated its worker. Releasing the late response caused no third download. The two small project cards still matched. This tests a pending result and controlled error, not physical OOM or interruption inside a native instruction.
- An independent edit moved the box to x=16, waited eight seconds and reloaded the active project. The value, fill and ruler returned. The backup test used a downloaded .lyl through the restore picker. Folder permissions, ZIP backups, quota exhaustion, abrupt process loss and exact recovery of a large unsaved edit were outside the checks. Normal cycles checked each returned small design against its last saved state.
- Renderer counts come from renderer.info.memory. The driver also counts WebGL2 calls and CDP document listeners. A GL creation without an explicit deletion can be reclaimed when its context is lost. Document listener counts are not a count of Three.js disposal callbacks. React roots, editor views and history objects were observed weakly, so zero counts apply only to tracked identities.

## Reproduction

Use a disposable checkout at this PR with the Phase 2D.5.5B test files. Prepare the [existing fixture and expected.json](phase-2d-5-1-renderer-listener-cleanup.md#reproduction) in /tmp/layerling-2b1. The required fixture digest is `a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f`. Use a Linux cgroup v2 host with Node 24 and externally available Playwright (resolvable via Node, e.g. NODE_PATH) and Chromium. The test host used MEM_CONTAINER=1 in its isolated container. Leave the sandbox enabled on a desktop. No dependency is added to the application.

```bash
npm ci --no-audit --no-fund
NEXT_TELEMETRY_DISABLED=1 npm run build
NEXT_TELEMETRY_DISABLED=1 npm run start -- -H 127.0.0.1 -p 3188
```

In a second shell from the repository root, use a private output directory. The runner writes JSON lines. Stop on failed assertions, loss of a browser or unsafe memory pressure. The measured runs used a 28 GiB cgroup guard, fresh profiles and separate processes. For isolated timings run profiles serially and label those results separately.

```bash
set -e
out=$(mktemp -d)
run=(node tests/perf/productionSession.mjs /tmp/layerling-2b1)
"${run[@]}" 2 idle > "$out/pilot"
"${run[@]}" 2 controls > "$out/controls"
# Staggered sessions, bash 5.1+. Stop all remaining drivers on failure.
pids=()
for spec in "D 40 diagnostic" "A 20 idle" "B 20 idle" "C 20 diagnostic"; do
  read -r label count mode <<< "$spec"
  "${run[@]}" "$count" "$mode" > "$out/$label" &
  pids+=("$!")
  if [[ $label != C ]]; then sleep 90; fi
done
for pid in "${pids[@]}"; do
  if ! wait -n; then
    kill "${pids[@]}" 2>/dev/null || true
    exit 1
  fi
done
```

For attribution use only synthetic data. Never commit a raw heap snapshot. The final driver prints the discarded project ID in the snapshot profile. Pass that same ID to both graph analyses.

```bash
SESSION_SNAPSHOT_DIR="$out" "${run[@]}" 2 snapshot > "$out/trace"
id=$(node -e 'for(const line of require("fs").readFileSync(process.argv[1],"utf8").trim().split("\n")){const r=JSON.parse(line);if(r.discarded)console.log(r.discarded)}' "$out/trace")
for name in before after; do
  node tests/perf/productionSnapshot.mjs "$out/$name.heapsnapshot" "$id"
done
npm run typecheck
npm test -- tests/unit/{gp37-b-renderer-listeners,cachedGeometryRelease,historyMeshRelief,audit-gp19-27-worker-and-cache-release,editorHistory,geometryWorker,ag9Autosave,projectBackup,restoreFromBackupFolder}.test.ts --maxWorkers=2
```

The driver evolved during validation. The fault and snapshot modes were added separately to the same harness. The final version adds input guards, reports the discarded ID and has formatting changes. The fault controls passed again on that version. The graph reader was checked against both private captures. Application typecheck and all 135 tests across nine files passed.
