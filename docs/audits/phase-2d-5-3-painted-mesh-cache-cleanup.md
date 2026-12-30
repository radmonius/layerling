# Phase 2D.5.3 — Painted mesh cache cleanup

## Evidence and change

PR #15 merged at `27da40d95e6beb10b959a86dd54a7b8c7944241e`. Its [main CI](https://github.com/radmonius/layerling/actions/runs/52752946559) passed before branching. The [overlap review](phase-2d-4-4-upstream-memory-overlap.md) identified a gap on in-place switches. [Phase 2D.5.2](phase-2d-5-2-session-cache-cleanup.md) removed stale paint from geometry-only keys and released measurement entries. The separate painted-result cache needs the actual strokes to compute face colours.

**Pre-change pilot.** A two-cycle Chromium run on the unmodified application left six entries (64,536 faces) after switching to an unpainted design and requesting test collection. The numeric payload was 2,323,584 bytes before and after the switch. Unmount already left zero. Repeating the pilot with the switch hook left zero entries at both boundaries. This isolated the problem to the surviving editor.

Only the editor hook from [bd326b8ab](https://github.com/henmedia/layerling/commit/bd326b8ab217ba781125f5bcabc9f6ae66978aa9) was integrated. `LayerlingEditor` calls `clearPaintedMeshCache()` next to group cleanup when `projectChanged` is true, before drawing incoming shapes. This condition also includes initial hydration. Same-project updates preserve reuse. The module-wide array can be cold for another editor sharing the realm. Clearing it never mutates a returned result, strokes, active shapes or history.

### Ownership and upstream scope

- The fork stores up to 16 painted results with a two-million-face target and at least two survivors under face pressure. The entries contain JS arrays, revision and font state and shape snapshots. The helper drops references only. A unit test keeps an active result across two clears, reconstructs it exactly and applies another colour independently.
- Upstream through `f7214e7e0dfec0e9d5c60b2719869e2babff2ace` has a separate `sightBodies` store with owned Three.js geometry and BVHs. It disposes that geometry on eviction and clear. This fork has no such store. Follow-ups `79804b2554`, `bcbe8ebbc5`, `a7110fefe5` and `8b5505740c` cover sight capacity, kernel revisions, weak values and membership checks, picture painting and occluder reuse. None is required by the switch hook. No new cache indexes or picture-paint paths were imported.
- In the fork's `paintMesh.ts`, visibility, inside tests and transfer use local BVHs. The latter two dispose temporary geometry in finally blocks. The lasso visibility helper disposes on normal completion and lacks a finally guard on exceptions. No strong cache of those temporaries was found. Exceptional lasso cleanup was not measured or changed. Viewport geometry is independently owned. `ViewportOverlays.tsx` releases bounds trees on final disposal and defers cached geometry while still drawn. Disposing these objects during a painted cache clear could invalidate a sibling. The renderer listener cleanup and compact sequential faces are unchanged.

## Measurements

[Hosted profiles](https://github.com/radmonius/layerling/actions/runs/52754443801) ran as five independent Ubuntu jobs, alternating AB and BA within pairs. Each arm used a fresh headless Chrome profile and software WebGL. A is `61a19e703185a9eb409fc9c0aa974ce125885264` (validated main plus probes), B is `4f6160a9415eaabf27e969ffd1ed7f9c70c23376`.

Each session repeats the Phase 2D.5.2 brush-heavy measurements and 20-cycle session driver including overlapping viewports. Cycles 2, 7, 12 and 17 add a green fill to a red painted box via editor callbacks, undo and redo, close the tool and invoke a stale callback. The probe checks history index and colours. It builds four 64-step painted spheres through the production cache, queries them warm, switches to an unpainted project in place, then returns and queries the same sphere objects. The spheres stress cache lookup directly and are not mounted in the scene. The inputs deliberately keep stroke identity to expose the cost of losing a possible hit. Timing sums the four mesh calls without hashing. The full geometry, indices and per-face colours are hashed separately.

Payload counts three eight-byte numeric components per vertex and face triple, counting each outer array once. It excludes colour strings, strokes, JS headers and independently owned resources. This is a logical byte estimate. Page heap uses usedJSHeapSize. Chrome process-tree RSS sampled about every 50 ms includes shared pages and GPU processes. Neither metric measures physical GPU memory. Collection is test-only, including before and after the switch. Session peaks are sampled and may miss short-lived allocations.

### Results and trade-off

**Recommend independent review for the switch-only fix.** It removed the stale entries on every tested switch to an unpainted project. The benefit is confined to the interval between switch and unmount. Accepting this fix means accepting a measurable rebuild when switching back with identical in-memory stroke objects. There is no evidence of a whole-session RSS saving.

| Outcome | A | B |
|---|---:|---:|
| Outgoing results after switch, all 20 observations per arm | 6 | 0 |
| Cached faces after switch | 64,536 | 0 |
| Logical vertex and index bytes after switch | 2,323,584 | 0 |
| Median collected page heap after switch | 122.54 MiB | 117.99 MiB |
| Entries after unmount, 100 closes per arm | 0 | 0 |
| Sphere hits per session, cold / warm / return (16 calls each) | 0 / 16 / 16 | 0 / 16 / 0 |
| All painted lookup hits per session | 56/95 (58.9%) | 36/95 (37.9%) |
| Median four-sphere return time | 0.05 ms | 75.70 ms |

The 4.55 MiB difference between collected switch medians includes JS objects and other allocations. The within-pair change ranged from −4.2% to −2.8%. No within-design warm hits were lost in the controlled sphere batch. Most lost hits were deliberately returning to the same four objects. Return costs ranged from 74.75 to 111.55 ms per four spheres in B, enough to cause a visible pause if synchronous on the frame path. The cache invalidation is global within one JS realm, so even a second editor's initial hydration can cause later rebuilds. This is a performance cost, without revoking a live caller's data.

**Identity control.** The lookup requires identical stroke arrays, and incremental reuse requires a shorter matching prefix. On a separate local two-cycle control regenerating equivalent spheres and strokes on return, both arms had four warm hits, zero return hits and identical rebuilt geometry and colours. Return times were 350.1 and 575.3 ms respectively in single unpaired local observations. These establish the miss behaviour only. No conclusion about file reopen speed follows from the timings.

### Individual profiles

Chrome 159. All memory columns are MiB. Before and after are medians of four collected page heap samples on either side of the switch. RSS is the corresponding after-switch process median. Short is collected heap shortly after the cycle 10 fixture close. Final is collected after 60 seconds at cycle 20. Peak columns cover the whole session.

| Arm | Before | After | RSS | Short | Final | Final RSS | Peak heap | Peak RSS |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1A | 123.26 | 123.16 | 1677.62 | 105.29 | 106.00 | 1440.29 | 1020.94 | 3072.83 |
| 1B | 123.25 | 118.73 | 1718.01 | 105.28 | 106.02 | 1485.45 | 1020.08 | 3397.64 |
| 2A | 123.26 | 122.45 | 1740.61 | 105.27 | 106.14 | 1502.54 | 966.85 | 3153.78 |
| 2B | 123.24 | 117.97 | 1689.58 | 105.29 | 106.05 | 1444.20 | 1108.17 | 2987.35 |
| 3A | 123.25 | 123.15 | 1678.09 | 105.32 | 106.01 | 1442.31 | 1020.95 | 3247.25 |
| 3B | 123.26 | 117.98 | 1722.67 | 105.30 | 106.05 | 1484.96 | 941.88 | 3353.16 |
| 4A | 123.25 | 122.43 | 1739.04 | 105.31 | 106.01 | 1488.31 | 953.13 | 3043.59 |
| 4B | 123.24 | 117.99 | 1682.18 | 105.28 | 106.17 | 1444.10 | 871.00 | 2926.34 |
| 5A | 123.25 | 122.54 | 1680.22 | 105.30 | 106.04 | 1439.12 | 1020.06 | 3307.38 |
| 5B | 123.28 | 119.09 | 1723.04 | 105.30 | 106.03 | 1479.97 | 1153.85 | 3353.65 |
| Median A | 123.25 | 122.54 | 1680.22 | 105.30 | 106.01 | 1442.31 | 1020.06 | 3153.78 |
| Median B | 123.25 | 117.99 | 1718.01 | 105.29 | 106.05 | 1479.97 | 1020.08 | 3353.16 |

Times in ms, per-session medians. Cold, warm and return are four-sphere batches. Remaining columns are synchronized frame timings including pixel readback. Switch and revisit time the draw after mounting, excluding the mount delay and the separate sphere batch. Values near zero are timer-limited.

| Arm | Cold | Warm | Return | Move | Undo | Redo | Switch | Revisit |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1A | 122.75 | 0.00 | 0.00 | 61.65 | 1125.70 | 1073.50 | 38.35 | 38.45 |
| 1B | 123.20 | 0.00 | 75.60 | 65.25 | 1142.30 | 1104.30 | 35.60 | 40.30 |
| 2A | 171.85 | 0.10 | 0.05 | 98.70 | 1615.40 | 1491.50 | 42.80 | 44.75 |
| 2B | 156.60 | 0.05 | 88.85 | 96.40 | 1619.70 | 1629.90 | 44.00 | 46.35 |
| 3A | 129.55 | 0.00 | 0.00 | 60.80 | 1126.10 | 1024.80 | 35.50 | 36.10 |
| 3B | 127.05 | 0.00 | 74.75 | 63.85 | 1216.70 | 1144.40 | 35.65 | 37.80 |
| 4A | 208.90 | 0.00 | 0.05 | 138.05 | 2111.10 | 2019.80 | 50.95 | 53.75 |
| 4B | 202.20 | 0.00 | 111.55 | 139.45 | 2156.90 | 2096.20 | 53.20 | 53.90 |
| 5A | 126.90 | 0.00 | 0.10 | 81.30 | 1280.20 | 1183.90 | 37.85 | 41.25 |
| 5B | 129.35 | 0.10 | 75.70 | 71.95 | 1290.70 | 1207.20 | 40.50 | 39.25 |
| Median A | 129.55 | 0.00 | 0.05 | 81.30 | 1280.20 | 1183.90 | 38.35 | 41.25 |
| Median B | 129.35 | 0.00 | 75.70 | 71.95 | 1290.70 | 1207.20 | 40.50 | 40.30 |

The median of paired changes was +1.0% for moves, +2.8% for switch draws, +3.6% for revisit draws, +1.5% for large undo and +3.8% for large redo. Large redo was slower in all five pairs (+2.0% to +11.7%). Those history transitions operate on unpainted shapes after hydration with no switch calls between steps. A causal link to cleanup was not demonstrated. Peak RSS varied from −5.3% to +10.6% (paired median +1.4%). The largest peak heap increase was 14.6%. These observations warrant caution when extrapolating beyond software WebGL.

### Correctness and session limits

- All 200 cycles completed. The ten sessions passed editor fill, undo, redo and cancellation checks. All sphere positions, indices and per-face colour hashes matched, including after reconstruction. All 25 corresponding frame hashes matched within each pair. The filled image matched redo. A stale callback after tool cancellation was tested, not an interruption inside the CAD kernel.
- The existing Phase 2C archive opened twice per session. The last traversal checked all 21 placements and Float64 position and normal hashes on undo, redo indices and restored geometry. Restored images matched opening captures. Collected checkpoints had balanced GL buffers and zero observable renderers. All immediate closes had zero observed renderer disposal callbacks.
- The historical 745.39 MiB collected observation remains unexplained. Two final idle samples were near 871 MiB (2A and 4B) before collection, then near 106 MiB. No comparable post-collection outlier was captured. The earlier switch measurements do not explain that observation.

## Validation and reproduction

100 focused tests passed across 14 files. Application TypeScript and a separate no-emit check including the session driver passed. Both full and production-only npm audits reported zero known vulnerabilities. This covers registry advisories for the unchanged lockfile. The final PR links hosted CI.

Use Node 24, Linux and Chrome. The [benchmark workflow](https://github.com/radmonius/layerling/blob/58ca36fa802c454255aad4f6cf7ca3c384a44be8/.github/workflows/session.yml) pins generation and both arms. In a disposable full checkout, prepare the Phase 2C archive with expected.json using the [fixture commands](phase-2d-5-1-renderer-listener-cleanup.md#reproduction).

```bash
set -e
echo 'a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f  /tmp/layerling-2b1/fixture.lyl' | sha256sum -c -
A=61a19e703185a9eb409fc9c0aa974ce125885264
B=4f6160a9415eaabf27e969ffd1ed7f9c70c23376
git switch --detach "$B"
npm ci --no-audit --no-fund
npm run copy:manifold
npm run copy:occt
npm run typecheck
npm test -- tests/unit/{ag39-A-editor,paintMesh,ag39-C-paintKept,ag40-G-paintKeptMeasures,audit-gp38-08-cache-retention,gp37-b-renderer-listeners,meshForShapeCache,cachedGeometryRelease,importedMeshDisplay,treatedBodyPicking,audit-gp22-07-exportFaceColors,audit-gp19-07-paint-lyl,audit-gp16-03-paint-rebase,audit-gp-06b-tools-paint-tags-async}.test.ts --maxWorkers=2
npm audit --json
npm audit --omit=dev --json
for pair in 1 2 3 4 5; do
  order="A B"
  if (( pair % 2 == 0 )); then order="B A"; fi
  for arm in $order; do
    git switch --detach "${!arm}"
    CHROME_BIN=google-chrome node tests/perf/reopenBrowser.mjs /tmp/layerling-2b1 --paint-switch > "/tmp/paint-$pair-$arm.json"
  done
done
```

For the short pilot append `2` after `--paint-switch`. For the fresh-identity control, in the disposable test driver only, replace the single revisit call `batches.push(await batch());` with `batches.push(await switching!.sphereBatch()());` and repeat that pilot on both arms. The hosted runners set MEM_CONTAINER=1 for isolated CI only.
