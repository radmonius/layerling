# Phase 2D.4.4 — Upstream memory overlap

**Recommendation.** Review the renderer listener fix independently first. Port the close and switch hooks selectively. Keep worker fault recovery in a separate, dependency-aware change. A full synchronization is unnecessary for these objectives. None of the six patches establishes the cause of the 745 MiB observation.

## Evidence and limits

PR #13 merged at `459e6e6e18155b089c5478727650b4aab5e609cb`. Its merge base with the pinned henmedia/layerling main `69ddef1e1a7183446e99dd49e9a1d2acb49296ad` is the requested `16dcc36ec2206f38b7f6e5696fc21d5e30ec354e`. All six priority commits are in that upstream interval. This review compared source, relevant follow-ups, tests and existing observations. No application edits, integration, new tests or benchmarks were performed.

### What the old sample can tell us

The [rendering audit](phase-2d-4-rendering-memory-optimization.md) recorded **745.39 MiB** of page JS heap on baseline A5 (`dc99f8230`), roughly 594 MiB above the other nine profiles. This predates PR #13. The saved collected row reports 781,598,655 bytes, no watched scenes or pending releases, zero unplaced and painted entries, both shared maps empty, 1,131 buffer creates and deletes and three lost contexts. The short observation window included two test collections. The final editor held the 500k imported design after history navigation. The small painted scene had closed earlier.

The [synchronization profiles](phase-2d-4-2-upstream-synchronization.md) later ended at 151.3 and 156.4 MiB. No retaining path, duration or increasing series was captured for A5. A surviving event listener could hold a renderer after GL teardown. Conversely, counts of closed contexts cannot identify a retained document. A worker's separate heap, WASM capacity and process RSS cannot be added to explain a page heap sample. No conversion from cache size estimates to recovered heap is justified.

## Priority findings and independent integration

Paths below are relative to apps/web/src. I checked each original patch separately against the merged fork using `git show --format= <sha> | git apply --check`. Only the first passed unchanged. A failed context check calls for source review and does not by itself imply a design conflict. A clean check gives no runtime guarantee.

### 1. Renderer listeners — f2e7449dc

**Highest priority for repeated closes. Plausible contributor to A5, with no evidence of its magnitude.** A resource surviving a view can retain the renderer through its Three.js dispose listener. In components/workplane/rendererListeners.ts a one-time EventDispatcher prototype hook observes dispose registrations during synchronous render. A WeakMap associates each renderer with listener records, with weak target references and deduplication. viewportScene.ts and SecondViewWindow.tsx start tracking before drawing and remove the recorded listeners after renderer disposal. No blanket removal from shared objects.

**Standalone candidate.** Both trees declare Three.js ^0.187.0. Retain the fork's weak diagnostics view, shared-resource user counts, delayed cachedGeometryRelease sweeps, renderer disposal and context loss. The hook observes registrations made during render regardless of who added them. Verify nested draws, callbacks registering their own listeners, shared textures and geometries, disposal followed by redraw, and closing either view first. Check that other renderers' listeners survive and that repeated opens do not increase listeners on a persistent target. Include gp37-b-renderer-listeners and a real WebGL control. The hook cannot account for handlers installed outside render.

### 2. Session caches — d8ee84b7f

**High value for mixed long sessions. Weak match to the imported-only final scene.** lib/sessionCacheRelease.ts lets lazily loaded modules register clear functions. LayerlingEditor calls the registry on unmount. trimByteLru limits individual maps by count and estimated bytes, retaining at least the newest entry even when oversized. Geometry, energy-chain BREP, text, vase, tool choices and image data use different weight estimates. These are per-cache limits. Many populated maps can still consume substantial memory.

**Port the helper and selected owners together.** Context fails in LayerlingEditor, brailleGeometry, brickGeometry, cagedLadderGeometry, entryStairsGeometry, gratingPlatformGeometry and pictureFrameShape. The close hunk expects clearDecodedImagePlates from `2573678a9d`, an independently useful image fix. Adapt the hook if that module is absent. Preserve existing group, paint, pending history and idle worker cleanup. Use callbacks that capture module stores only, since the registry strongly holds them across closes. Confirm that closing one editor cannot invalidate another's live resources and that hidden or switched projects actually reach the intended boundary.

Include the vase Float64 typing correction `0b751a3816` and consider the later `3d433d0954` sizing revision before adopting budgets. Many geometry and BREP limits rose to 96 MiB, while surface images retain separate 16 MiB limits. Validate rebuild frequency, aggregate bytes and oversized entries before selecting budgets. `53cd61c601` separately bounds line materials and tracking maps. Its retain/release accounting must accompany any material eviction. Keep existing shared geometry and face-cache policies.

### 3. Measurement and shape snapshots — 3fbca5e57

**Relevant to current main, ruled out as the original strong measurement-cache cause.** A5's revision lacked measuredReaches. Current components/workplane/ViewportOverlays.tsx has a strong 256-entry recent list. Direct imported meshes bypass this list and use projection bounds with a weak mesh key. A live key can still keep the associated shape and its paint alive. Upstream clears the strong list at prune and registered close, and removes top-level paint from projection, measurement and unplaced snapshots. Both fork comparison key sets already ignore paint. Nested references can remain.

**Adapt locally.** Bring the registry first or wire equivalent explicit cleanup into existing teardown. The lib/editorMeshCore.ts hunk assumes upstream's forView discriminator and copies face tuples. Port only the snapshot change. Preserve cacheFaces, copyCachedFaces, exact coordinates and fresh mutable results. Later `525f7e568a` replaces the list with buckets and a 1,024-entry LRU. Its clear function empties both strong stores. That larger cache is optional and requires its own retention evidence. Use gp38-08 retention cases with the fork's ownership tests.

### 4. Painted mesh lifetime — bd326b8ab

**Useful for switching designs without unmount. Low likelihood for A5.** The fork already calls clearPaintedMeshCache on unmount. The upstream projectChanged hook closes the gap when LayerlingEditor survives a switch. Its broader patch adds indexed painted and sight caches and avoids caching intermediate picture-paint results. lib/paintMesh.ts diverges and picturePaint.ts is absent from the fork.

**Extract the switch hook first.** The current fork has projectChanged and the clear helper. A full paint port depends on picture painting (`1fc8922b58`), sight geometry ownership and related stale-work guards (`facc61458d`, `79804b2554`). In particular, include the paint-specific fix from `bcbe8ebbc5`. Weak keys alone can keep evicted entries alive while history retains keys. The tip uses weak values and checks membership before reuse. It also permits 600 painted entries versus 16 here, and 5,000 sight entries, subject to separate face budgets and minimum survivors. Avoid importing those limits without measurements. Preserve BVH disposal and revision invalidation. A future Set conversion must update the array-based tests/perf/renderProbe.mjs instrumentation.

### 5. Starting and faulted workers — c68f8f14d and ffd2c6f3f

**Important for session reliability. Indirect link to A5 only.** lib/geometryWorker.ts on the fork tests pending requests and an established worker at idle release. A warm-up can still be waiting for its handshake. A constructor exception inside the promise executor can also leave a resolved-null workerReady assigned. `c68f8f14d` constructs before assigning the promise, respects disabled fallback and tracks live starting waiters through finally. It can cancel an unused startup without discarding an awaited one. Construction failure still disables the worker.

**Separate startup from replay.** The constructor fix is narrow. Idle-start cancellation also needs the cancelStart, timer cleanup and stale-generation handling from `81660b6aff` or an equivalent local adaptation. Integrate with terminateGeometryWorker so creation and termination counters, capacity reset and tracked sessions remain accurate. The upstream test file is introduced by `ffd2c6f3f` before the startup test additions.

`ffd2c6f3f` recognizes a lost kernel even after the caller aborted and its pending entry vanished. It checks worker identity before replacement. This requires the fault signal and classification (`5086506ce6`), replacement queue and timeout handling (`b57cd52e52`, `81660b6aff`). The fork's dropWorker falls back to the page. Upstream replaceWorker reissues surviving work with fresh packing, lists and timers. Do not paste the response hunk alone. Preserve cancellation, single settlement, original input ownership, transfer accounting, idle cleanup and scoped STEP wrappers before worker checkpoint restoration. Validate that replay cannot resend detached buffers or retain cancelled arguments. A coordinated worker-only port is feasible. Defer that whole group if its protocol cannot be validated independently.

## Revised Phase 2D.5 scope — proposed only

1. **Establish whether the outlier represents persistent retention.** Keep an unchanged main control. Follow the original 500k open, edit, undo/redo and close sequence over 20 cycles per session. Separate true unmount, dashboard hiding, in-place design switches and a surviving second view. Sample close, after the existing 1.5-second sweep, 10 seconds and 60 seconds. Compare late-cycle plateaus across fresh profiles. Keep ordinary collection separate from diagnostic-only controlled GC.
2. **Find owners before changing budgets.** Capture retaining paths on a high sample and a matched normal close. Prioritize shared resource → dispose listener → renderer, React refs, scheduled callbacks, pending history packing, live design/history roots and worker waiters. Record listener counts, cache bytes by owner, worker generations, page JS, worker heap, WASM capacity and process RSS separately. Compare renderer-only changes first.
3. **Use targeted workloads.** Exercise painted and measured groups with large stroke histories, image plates, BREP and procedural caches, then live-view sharing. Compare switch-only cleanup, registered clears and byte limits separately. Include cache hit rates and rebuild latency. For backup sessions only, inspect the packing-cache cleanup in `1b9a09536a` and `95e10ac4fe`. The original editor-only workload did not run dashboard backups.
4. **Test worker boundaries separately.** Close during warm-up with zero, aborted and multiple live waiters. Exercise construction failure, delayed hello, abort followed by kernel loss, replacement, stale replies and recovery. Verify each surviving request completes once, cancelled results stay suppressed and idle state releases the correct generation.
5. **Decision rule.** Require a repeatable retaining path or sustained growth after idle, plus improvement under the matching isolated fix. Preserve exact geometry, complete history, autosave/recovery, archive protections and responsive surviving views. Do not rerun general synchronization or kernel audits. Defer wider cache tuning and stress expansion until session behavior is understood.

No fix is credited with resolving A5. Reuse upstream mechanisms where demonstrated and independently review each integration boundary.
