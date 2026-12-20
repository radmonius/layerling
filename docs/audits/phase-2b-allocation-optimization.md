# Phase 2B — avoiding unnecessary geometry transfer allocations

**Result.** Packing a 50,000-entry shape list, string ID list or array with a leading hole now avoids one 400,000-byte backing store per distinct rejected list per request. A message without packed markers also avoids one unpack cache. Valid coordinate lists still allocate the required doubles. A list beginning with numbers can still allocate before a later rejection. There is no change to the diagnostics framework.

## Revisions and scope

- Base `48a8679235cf60abd5aa5f063e5d13af498d843c` was the tip of radmonius/layerling main and the squash merge of [PR #2](https://github.com/radmonius/layerling/pull/2). Its tree matched the verified diagnostics head `a6e685387e1e092ca1fe2bf4509c9825e00331be`. The [Phase 2A baseline](phase-2a-memory-baseline.md), [Phase 2A.1 validation](phase-2a-1-diagnostics-validation.md) and final PR results describe that instrumentation. Both arms below use it.
- Measured candidate `5f64c0670f4d474ef7b08bfc68113a8880670f44` on `feature/memory-allocation-optimization`. Follow-up documentation does not affect the measurements.
- henmedia/layerling main at review was `f3ad0222a64420aa8759ed10ba3c2cd66ae0fa80`. From common ancestor `bb42e7f316fa4f321e16f5078b33df072ead078c`, the fork had two unique commits and upstream had 77. Upstream changed abort handling during fallback (`cbd503280`), mesh cache encoding (`84a69116a`), paint scans (`07ac68657`) and exact mesh limits. It did not change `geometryTransfer.ts` or the dependency manifests. None of these changes was merged or duplicated. In particular the fork's existing behavior during fallback remains in place.

During validation upstream advanced to `c8c950385df729bcef892cffc833c01d46fc06d7` (83 unique commits). The six intervening commits cover sketch undo/redo key handling, localization, guides and tests. The transfer implementation remained unchanged. The fork base remained the same.

## Source review and decisions

[Phase 1 F3](phase-1-memory-audit.md) is now **partially resolved**. In [geometryWorker.ts](../../apps/web/src/lib/geometryWorker.ts), tasks such as clearance and print checks pass arrays of shapes into `packValue`. The worker uses the same packer for results. Previously [numberList](../../apps/web/src/lib/geometryTransfer.ts) allocated eight bytes per slot as soon as an array reached 256 entries. Even a first shape object caused the whole buffer to be reserved and abandoned. The length threshold alone says nothing about the element type.

1. Read the first slot once after checking the threshold. Reject a non-number before allocation. For a number, write that value to slot zero and validate the rest while copying. This preserves the original read order, IEEE-754 values, holes, nested traversal and the 256-element boundary. A later non-number still falls back to walking the original list. A separate scan would reread accessors and charge every large valid list for an extra traversal.
2. Create the unpack lookup map on the first packed marker. Plain messages and shared-only replies need no cache. The first numeric list still gets cached before subsequent aliases resolve. The sender's identity map, caller-owned arrays, raw file cloning and worker transfer lists remain unchanged.

The receiver still materializes plain JS coordinates and the sender must keep originals usable for fallback. `viewTransfer` already guards partial views and duplicate transfers. The short-lived array copies around `containsText` deserve a separate read-only input review, including sparse inputs and the point at which callers take snapshots. This phase leaves history, file formats, persistence, browser architecture and ownership unchanged.

## Direct allocation and packing measurements

[geometryPacking.mjs](../../tests/perf/geometryPacking.mjs) loads both real implementations in the same Node process. A separate untimed constructor probe counts all Float64Array creations during packing, including discarded arrays, and Map creations during unpack. It restores the constructors in a finally block. Counts below were identical in five fresh processes. Bytes are requested backing-store sizes. OS residency, object headers and Map capacity are not measured by this probe.

| Fixture | Base → candidate Float64Array count | Bytes requested | Unpack maps | Buffers sent |
|---|---:|---:|---:|---:|
| 1,800,000 fractional coordinates | 1 → 1 | 14,400,000 → 14,400,000 | 1 → 1 | 1 |
| 50,000 shape records | 1 → 0 | 400,000 → 0 | 1 → 0 | 0 |
| 50,000 string IDs | 1 → 0 | 400,000 → 0 | 1 → 0 | 0 |
| 49,999 numbers then null | 1 → 1 | 400,000 → 400,000 | 1 → 0 | 0 |
| 50,000 holes | 1 → 0 | 400,000 → 0 | 1 → 0 | 0 |

Five warmups per arm precede seven batches with alternating arm order. Each observation below is one process's median batch time in ms per call. Batches average five calls for coordinates and shapes and twenty for other inputs. GC runs before each batch. The prescan control adds a complete type scan to candidate packing for dense numeric input only. All 1.8 million packed values were checked with Object.is outside timing.

The median of the five valid-list observations was 2.591 ms on main and 2.433 ms on the candidate. The extra scan took 3.446 ms including packing. The candidate was slower in some runs, and the timing ranges overlap. These results support keeping the single-pass copy. They do not establish a consistent speedup. A preliminary unchanged-code run also showed a cost for the extra pass (2.321 vs 3.298 ms).

| Input / implementation | Observations in run order | Median | Min–max |
|---|---|---:|---:|
| coordinates / base | 2.294, 2.591, 2.415, 2.625, 2.932 | 2.591 | 2.294–2.932 |
| coordinates / candidate | 2.523, 2.509, 2.433, 2.407, 2.248 | 2.433 | 2.248–2.523 |
| coordinates / prescan | 3.340, 3.914, 3.474, 3.446, 2.879 | 3.446 | 2.879–3.914 |
| shapes / base | 4.929, 4.603, 4.197, 5.284, 4.495 | 4.603 | 4.197–5.284 |
| shapes / candidate | 6.822, 4.713, 4.451, 4.565, 4.524 | 4.565 | 4.451–6.822 |
| ids / base | 0.626, 0.648, 0.638, 0.690, 0.689 | 0.648 | 0.626–0.690 |
| ids / candidate | 0.610, 0.645, 0.606, 0.600, 0.623 | 0.610 | 0.600–0.645 |
| mixed / base | 1.267, 1.276, 1.202, 1.201, 1.318 | 1.267 | 1.201–1.318 |
| mixed / candidate | 1.343, 1.316, 1.239, 1.262, 1.289 | 1.289 | 1.239–1.343 |
| sparse / base | 0.249, 0.264, 0.250, 0.255, 0.242 | 0.250 | 0.242–0.264 |
| sparse / candidate | 0.227, 0.228, 0.226, 0.234, 0.223 | 0.227 | 0.223–0.234 |

<details>
<summary>All 35 batch means per arm in ms per call</summary>

```csv
fixture,arm,process,round1,round2,round3,round4,round5,round6,round7
coordinates,base,1,4.103,2.229,3.194,2.224,3.042,2.162,2.294
coordinates,base,2,4.608,2.626,4.158,2.398,2.276,2.591,2.364
coordinates,base,3,3.451,2.594,3.516,2.415,2.354,2.350,2.332
coordinates,base,4,3.265,2.731,3.337,2.273,2.538,2.493,2.625
coordinates,base,5,3.393,2.349,3.479,5.046,2.932,2.360,2.243
coordinates,candidate,1,6.986,2.143,2.180,2.145,2.721,2.523,3.203
coordinates,candidate,2,6.381,2.423,2.626,2.509,5.824,2.485,2.366
coordinates,candidate,3,7.269,2.449,2.433,2.351,2.477,2.395,2.298
coordinates,candidate,4,6.303,2.407,2.335,2.355,2.438,2.410,2.360
coordinates,candidate,5,6.432,2.248,2.209,4.663,2.987,2.199,2.224
coordinates,prescan,1,4.496,3.798,3.310,3.340,3.228,3.259,3.558
coordinates,prescan,2,4.832,3.777,3.966,3.857,3.656,3.914,3.995
coordinates,prescan,3,5.167,50.673,3.359,3.400,3.541,3.474,3.457
coordinates,prescan,4,4.907,3.446,3.392,3.315,3.411,3.973,4.138
coordinates,prescan,5,4.607,4.425,2.879,2.895,2.695,2.789,2.865
shapes,base,1,5.119,4.929,7.569,4.342,4.154,5.807,4.476
shapes,base,2,4.987,50.194,7.457,4.603,4.182,4.337,4.219
shapes,base,3,4.614,6.144,4.188,5.021,4.197,4.073,4.132
shapes,base,4,5.284,5.338,4.214,4.357,23.616,8.428,4.382
shapes,base,5,4.472,5.295,4.470,4.495,4.774,4.047,4.532
shapes,candidate,1,13.176,6.822,10.656,4.491,3.961,7.352,4.299
shapes,candidate,2,6.315,11.238,5.451,4.713,4.603,4.676,4.340
shapes,candidate,3,8.380,4.664,4.087,4.494,4.171,4.451,4.245
shapes,candidate,4,6.330,5.381,4.679,4.341,4.519,4.565,4.155
shapes,candidate,5,5.346,6.929,4.661,4.288,4.385,4.014,4.524
ids,base,1,0.596,0.591,0.576,0.968,0.626,0.671,0.635
ids,base,2,0.668,0.648,0.705,0.695,0.625,0.640,0.643
ids,base,3,0.655,0.628,0.638,0.635,0.635,0.711,0.696
ids,base,4,0.709,0.690,0.699,0.678,0.667,0.746,0.680
ids,base,5,0.689,0.676,0.730,0.680,0.702,0.632,0.699
ids,candidate,1,0.864,0.571,0.586,0.601,0.641,0.664,0.610
ids,candidate,2,0.594,0.710,0.661,0.624,0.645,0.661,0.610
ids,candidate,3,0.607,0.606,0.595,0.661,0.593,0.741,0.512
ids,candidate,4,0.594,0.600,0.788,0.606,0.620,0.595,0.597
ids,candidate,5,0.676,0.601,0.623,0.763,0.741,0.593,0.597
mixed,base,1,1.368,1.267,1.227,2.542,1.142,1.276,1.069
mixed,base,2,1.249,1.211,1.293,1.276,1.252,1.319,1.368
mixed,base,3,1.323,1.202,1.180,1.194,1.173,1.328,2.979
mixed,base,4,1.141,1.201,1.290,1.345,1.201,1.341,1.177
mixed,base,5,1.298,1.399,1.318,1.153,1.353,1.614,1.284
mixed,candidate,1,1.490,1.176,1.487,1.343,1.188,1.147,1.538
mixed,candidate,2,1.194,1.200,1.333,1.316,1.363,1.243,1.455
mixed,candidate,3,1.239,1.159,1.195,1.297,1.216,1.263,2.885
mixed,candidate,4,1.202,1.262,1.265,1.215,1.231,1.300,1.299
mixed,candidate,5,1.357,1.153,1.292,1.244,1.289,1.605,1.261
sparse,base,1,0.264,0.266,0.233,0.231,0.249,0.276,0.239
sparse,base,2,0.269,0.280,0.264,0.248,0.252,0.257,0.280
sparse,base,3,0.243,0.236,0.245,0.270,0.250,0.256,0.262
sparse,base,4,0.247,0.249,0.255,0.257,0.252,0.260,0.266
sparse,base,5,0.241,0.242,0.247,0.254,0.238,0.242,0.263
sparse,candidate,1,0.356,0.219,0.208,0.227,0.234,0.232,0.224
sparse,candidate,2,0.249,0.227,0.233,0.228,0.224,0.227,0.234
sparse,candidate,3,0.226,0.219,0.219,0.231,0.220,0.231,0.232
sparse,candidate,4,0.238,0.234,0.234,0.238,0.229,0.241,0.226
sparse,candidate,5,0.225,0.225,0.216,0.215,0.223,0.269,0.217
```
</details>

## End-to-end workloads

Each tier used the existing ball fixture, unchanged lockfile, same host and alternating revision order. The requested 200k fixture rounds to **199,712** triangles, the 500k fixture to **500,000**. Across both revisions a separate structured-clone check compared every one of the 1,797,408 and 4,500,000 coordinates with Object.is. All 512 records resolved to the caller's original array on return. The first leg detached only the packed duplicate. The return leg sent zero buffers.

### Node transfer and import

Five fresh Vitest runs per revision, scenario and size. The transfer scenario includes packing a shape, posting across a Node MessageChannel and reconstructing it. Send includes delivery and scheduling. The separate STL import scenario is a control outside the worker. Peak is process high-water RSS. Retained is the delta in heap used plus ArrayBuffer bytes after two requested GCs, while the result is live. Transfer uses the loaded mesh as its starting point. These are process measurements, not browser heap readings.

Both sizes retain the same channel memory (27.5 and 68.7 MiB) because a single shape with a large valid numeric list still needs its transferred doubles and reconstructed JS array. The channel fixture does not contain a long rejected list. The focused constructor measurements above establish the localized saving.

#### 200k

| Scenario / metric / revision | Observations in run order | Median | Min–max |
|---|---|---:|---:|
| Pack ms / base | 6.8, 7.4, 6.9, 6.9, 7.8 | 6.9 | 6.8–7.8 |
| Pack ms / candidate | 7.4, 11.5, 7.4, 10.4, 7.4 | 7.4 | 7.4–11.5 |
| Send ms / base | 0.5, 0.5, 0.5, 0.6, 0.7 | 0.5 | 0.5–0.7 |
| Send ms / candidate | 0.7, 0.7, 0.5, 0.6, 0.5 | 0.6 | 0.5–0.7 |
| Unpack ms / base | 17.7, 17.4, 16.1, 16.7, 16.6 | 16.7 | 16.1–17.7 |
| Unpack ms / candidate | 27.1, 21.1, 21.3, 16.9, 18.8 | 21.1 | 16.9–27.1 |
| Channel total ms / base | 25.1, 25.3, 23.5, 24.2, 25.0 | 25.0 | 23.5–25.3 |
| Channel total ms / candidate | 35.2, 33.2, 29.2, 27.9, 26.6 | 29.2 | 26.6–35.2 |
| Channel peak RSS MiB / base | 117.8, 118.0, 119.1, 119.1, 123.9 | 119.1 | 117.8–123.9 |
| Channel peak RSS MiB / candidate | 126.1, 118.6, 119.1, 123.3, 118.1 | 119.1 | 118.1–126.1 |
| Channel retained MiB / base | 27.5, 27.5, 27.5, 27.5, 27.5 | 27.5 | 27.5–27.5 |
| Channel retained MiB / candidate | 27.5, 27.5, 27.5, 27.5, 27.5 | 27.5 | 27.5–27.5 |
| STL import ms / base | 42.4, 53.8, 42.9, 45.9, 39.7 | 42.9 | 39.7–53.8 |
| STL import ms / candidate | 41.0, 39.1, 41.7, 38.6, 48.7 | 41.0 | 38.6–48.7 |
| Import peak RSS MiB / base | 102.4, 101.6, 103.0, 102.5, 104.0 | 102.5 | 101.6–104.0 |
| Import peak RSS MiB / candidate | 101.9, 101.5, 102.1, 106.6, 102.2 | 102.1 | 101.5–106.6 |
| Import retained MiB / base | 14.1, 14.1, 14.1, 14.1, 14.1 | 14.1 | 14.1–14.1 |
| Import retained MiB / candidate | 14.1, 14.1, 14.1, 14.1, 14.1 | 14.1 | 14.1–14.1 |

#### 500k

| Scenario / metric / revision | Observations in run order | Median | Min–max |
|---|---|---:|---:|
| Pack ms / base | 24.5, 20.9, 17.0, 16.6, 20.7 | 20.7 | 16.6–24.5 |
| Pack ms / candidate | 363.2, 18.4, 16.0, 16.7, 19.9 | 18.4 | 16.0–363.2 |
| Send ms / base | 0.6, 0.6, 0.6, 0.7, 2.6 | 0.6 | 0.6–2.6 |
| Send ms / candidate | 86.5, 0.7, 0.5, 0.8, 0.8 | 0.8 | 0.5–86.5 |
| Unpack ms / base | 57.4, 54.3, 56.4, 50.8, 48.8 | 54.3 | 48.8–57.4 |
| Unpack ms / candidate | 464.5, 48.1, 41.5, 43.8, 47.9 | 47.9 | 41.5–464.5 |
| Channel total ms / base | 82.5, 75.8, 73.9, 68.0, 72.1 | 73.9 | 68.0–82.5 |
| Channel total ms / candidate | 914.2, 67.1, 58.0, 61.3, 68.5 | 67.1 | 58.0–914.2 |
| Channel peak RSS MiB / base | 216.0, 216.2, 216.1, 216.2, 216.1 | 216.1 | 216.0–216.2 |
| Channel peak RSS MiB / candidate | 216.2, 215.8, 215.9, 215.9, 215.9 | 215.9 | 215.8–216.2 |
| Channel retained MiB / base | 68.7, 68.7, 68.7, 68.7, 68.7 | 68.7 | 68.7–68.7 |
| Channel retained MiB / candidate | 68.7, 68.7, 68.7, 68.7, 68.7 | 68.7 | 68.7–68.7 |
| STL import ms / base | 85.2, 75.9, 83.1, 95.7, 85.1 | 85.1 | 75.9–95.7 |
| STL import ms / candidate | 78.2, 81.7, 83.8, 104.5, 89.9 | 83.8 | 78.2–104.5 |
| Import peak RSS MiB / base | 168.7, 168.8, 169.7, 169.0, 168.9 | 168.9 | 168.7–169.7 |
| Import peak RSS MiB / candidate | 169.0, 169.0, 169.1, 169.4, 168.0 | 169.0 | 168.0–169.4 |
| Import retained MiB / base | 34.7, 34.7, 34.7, 34.7, 34.7 | 34.7 | 34.7–34.7 |
| Import retained MiB / candidate | 34.7, 34.7, 34.7, 34.7, 34.7 | 34.7 | 34.7–34.7 |

### Cold-channel follow-up

The first five runs had higher candidate median channel time at 200k (29.2 vs 25.0 ms), especially unpacking. There was also a 914.2 ms candidate observation at 500k, with pack, send and unpack all elevated. All observations are included. To check repeatability, I ran 20 more pairs per size without interspersed import or browser jobs, alternating which revision ran first.

Median pack time moved from 7.9 to 8.1 ms at 200k and 18.1 to 17.6 ms at 500k. Paired median differences were +0.2 and −0.1 ms. Combined with the warmed numeric benchmark, these results show no consistent material packing regression. Channel timings were less stable. For instance the 500k candidate unpack median rose from 65.3 to 85.2 ms, while the paired median unpack difference was +1.85 ms. Median paired differences in total channel time were +3.7 ms and −6.8 ms. Marginal medians and medians of paired differences answer different questions. No channel speedup or tail latency guarantee follows from these samples.

| Tier / metric / revision | Runs | Median | Min–max |
|---|---|---:|---:|
| 200k / pack ms / base | 20 | 7.9 | 6.9–38.4 |
| 200k / pack ms / candidate | 20 | 8.1 | 7.1–166.3 |
| 200k / send ms / base | 20 | 0.6 | 0.5–2.5 |
| 200k / send ms / candidate | 20 | 0.6 | 0.4–12.8 |
| 200k / unpack ms / base | 20 | 24.2 | 16.6–87.0 |
| 200k / unpack ms / candidate | 20 | 25.2 | 17.2–87.5 |
| 200k / total ms / base | 20 | 35.3 | 24.6–95.4 |
| 200k / total ms / candidate | 20 | 35.0 | 25.2–251.8 |
| 200k / peak MiB / base | 20 | 119.2 | 117.6–129.2 |
| 200k / peak MiB / candidate | 20 | 119.4 | 117.7–124.0 |
| 200k / retained MiB / base | 20 | 27.5 | 27.5–27.5 |
| 200k / retained MiB / candidate | 20 | 27.5 | 27.5–27.5 |
| 500k / pack ms / base | 20 | 18.1 | 15.1–33.8 |
| 500k / pack ms / candidate | 20 | 17.6 | 15.4–79.7 |
| 500k / send ms / base | 20 | 0.6 | 0.4–1.9 |
| 500k / send ms / candidate | 20 | 0.6 | 0.4–1.1 |
| 500k / unpack ms / base | 20 | 65.3 | 41.0–191.1 |
| 500k / unpack ms / candidate | 20 | 85.2 | 40.3–235.0 |
| 500k / total ms / base | 20 | 85.5 | 56.8–215.2 |
| 500k / total ms / candidate | 20 | 101.7 | 58.5–315.4 |
| 500k / peak MiB / base | 20 | 216.2 | 215.4–216.6 |
| 500k / peak MiB / candidate | 20 | 216.2 | 215.7–216.6 |
| 500k / retained MiB / base | 20 | 68.7 | 68.7–68.7 |
| 500k / retained MiB / candidate | 20 | 68.7 | 68.7–68.7 |

<details>
<summary>Individual follow-up channel observations</summary>

```csv
triangles,revision,run,packMs,sendMs,unpackMs,totalMs,peakMiB,retainedMiB
200000,base,1,7.8,0.5,19.4,27.7,119.6,27.5
200000,base,2,7.9,0.5,16.9,25.4,118.9,27.5
200000,base,3,7.3,0.5,18,25.8,118.4,27.5
200000,base,4,9.6,0.5,24,34.1,126.3,27.5
200000,base,5,7.9,0.5,45.2,53.6,119.1,27.5
200000,base,6,10.8,0.9,29.9,41.5,125.6,27.5
200000,base,7,26.5,2.5,17.5,46.5,118.2,27.5
200000,base,8,8.5,0.6,18.2,27.3,119.3,27.5
200000,base,9,6.9,0.6,17.1,24.6,118.3,27.5
200000,base,10,7.7,0.5,28.2,36.5,121.3,27.5
200000,base,11,24.5,0.8,70,95.3,117.6,27.5
200000,base,12,7.3,1.4,86.1,94.9,123.8,27.5
200000,base,13,7.2,0.5,38.6,46.3,123.1,27.5
200000,base,14,7,0.5,24.4,31.9,119.1,27.5
200000,base,15,7.8,0.6,87,95.4,118.3,27.5
200000,base,16,38.4,0.9,51.1,90.4,129,27.5
200000,base,17,7.9,0.7,19,27.7,118.8,27.5
200000,base,18,8.3,0.6,17.3,26.1,120.1,27.5
200000,base,19,14,0.6,41.3,55.9,129.2,27.5
200000,base,20,16.5,0.6,16.6,33.8,118.8,27.5
200000,candidate,1,8.3,0.5,19.8,28.6,119.6,27.5
200000,candidate,2,7.8,0.5,24.6,32.9,117.9,27.5
200000,candidate,3,7.4,0.8,41.9,50.1,123.1,27.5
200000,candidate,4,8.1,0.6,49.3,58,119.9,27.5
200000,candidate,5,8.2,2.5,56.7,67.4,123.7,27.5
200000,candidate,6,7.1,0.5,18.9,26.5,119.2,27.5
200000,candidate,7,166.3,12.8,72.6,251.8,123.7,27.5
200000,candidate,8,8,0.9,25.8,34.6,118.2,27.5
200000,candidate,9,7.8,0.4,17.7,25.9,119.5,27.5
200000,candidate,10,7.4,0.7,27.2,35.3,123.3,27.5
200000,candidate,11,8.6,0.5,26.5,35.6,119.4,27.5
200000,candidate,12,7.7,0.6,17.9,26.2,118.5,27.5
200000,candidate,13,7.6,0.5,58.9,67,124,27.5
200000,candidate,14,26.8,0.6,87.5,114.8,119.4,27.5
200000,candidate,15,9.1,0.7,19.5,29.3,117.7,27.5
200000,candidate,16,7.5,0.5,17.2,25.2,118.2,27.5
200000,candidate,17,7.1,0.5,18.5,26.1,123.9,27.5
200000,candidate,18,22.5,0.8,31.5,54.8,117.7,27.5
200000,candidate,19,8.9,0.5,19.1,28.5,118.3,27.5
200000,candidate,20,17.7,1,21.2,39.9,119.2,27.5
500000,base,1,33.6,0.6,107.2,141.4,216.2,68.7
500000,base,2,15.7,0.4,92.5,108.7,216.2,68.7
500000,base,3,16.2,0.5,81.2,97.9,216.2,68.7
500000,base,4,16.7,0.6,70.2,87.5,215.5,68.7
500000,base,5,33.8,1,164,198.7,216.4,68.7
500000,base,6,22.2,1.9,191.1,215.2,216.4,68.7
500000,base,7,17.3,1,44.8,63.1,215.9,68.7
500000,base,8,24,0.6,58.9,83.5,216.4,68.7
500000,base,9,15.7,0.5,103.3,119.6,215.9,68.7
500000,base,10,17.7,0.6,55.5,73.7,216,68.7
500000,base,11,15.1,0.7,41,56.8,216.4,68.7
500000,base,12,18.1,0.6,60.4,79.2,216.1,68.7
500000,base,13,15.2,0.5,44.5,60.2,215.4,68.7
500000,base,14,23.7,0.6,181.3,205.6,216.6,68.7
500000,base,15,19.5,0.7,146.1,166.3,215.6,68.7
500000,base,16,23.1,0.6,53.9,77.7,216,68.7
500000,base,17,18.1,0.5,56.4,75,216.4,68.7
500000,base,18,24.4,0.6,50.2,75.1,216,68.7
500000,base,19,28.9,0.7,178.4,208.1,216.2,68.7
500000,base,20,17.3,0.6,43.3,61.2,216.3,68.7
500000,candidate,1,18.1,0.7,114.3,133,216.2,68.7
500000,candidate,2,15.9,0.5,51.1,67.6,216.6,68.7
500000,candidate,3,18.4,0.9,177.4,196.7,215.7,68.7
500000,candidate,4,16.5,0.5,81.7,98.7,216.2,68.7
500000,candidate,5,15.4,0.5,73.1,89.1,216.1,68.7
500000,candidate,6,15.6,0.6,88.6,104.7,216,68.7
500000,candidate,7,23.6,0.6,137.5,161.7,216.4,68.7
500000,candidate,8,18.3,0.5,42.4,61.2,216.2,68.7
500000,candidate,9,33.5,1.1,40.3,74.8,216,68.7
500000,candidate,10,17.7,0.4,126,144.2,216.3,68.7
500000,candidate,11,17.5,0.7,136.9,155.1,216.1,68.7
500000,candidate,12,17.5,0.6,40.9,58.9,216.3,68.7
500000,candidate,13,18.5,0.6,68.6,87.7,216.2,68.7
500000,candidate,14,16.4,0.6,41.5,58.5,216.2,68.7
500000,candidate,15,17.3,0.5,126.8,144.5,216,68.7
500000,candidate,16,27.5,0.6,114.7,142.8,215.7,68.7
500000,candidate,17,16.1,0.7,53,69.8,215.8,68.7
500000,candidate,18,79.7,0.7,235,315.4,216.2,68.7
500000,candidate,19,16.2,0.7,93,109.8,216.3,68.7
500000,candidate,20,23,0.6,59.7,83.3,215.8,68.7
```
</details>

### Chromium, worker and project behavior

Five pairs per revision at 200k, three at 500k. Each pair used a new profile per arm, recording off then on. Browser import includes startup, worker dispatch and page reconstruction. The enabled worker STL timer starts after packing and ends at settlement before page unpack. It includes worker computation. The Node send measurement above isolates delivery more closely. Total sums the 15 timed operations. Heap is the largest sampled page JS heap value with recording on. It excludes worker heap and physical GPU memory.

All 32 sessions passed the WebGL2 and workload checks. Within each tier the input SHA-256 matched (prefixes `6d10804b14f0` and `98af3521b2ed`). Cold and warm project sizes were 34,314,157 and 84,079,707 bytes respectively. Each run exercised ten moves, ten replacements, undo/redo, autosaves, three IndexedDB reopens and four cancellations out of eight requests. Enabled diagnostics recorded zero failures. The harness checks triangle counts and a reopened coordinate. Equal package lengths alone cannot establish geometry equality.

#### 200k

| Recording / metric / revision | Observations in run order | Median | Min–max |
|---|---|---:|---:|
| off / import ms / base | 1440.8, 855.3, 699.5, 1046.5, 710.6 | 855.3 | 699.5–1440.8 |
| off / import ms / candidate | 802.2, 1036.6, 813.9, 922.1, 649.1 | 813.9 | 649.1–1036.6 |
| off / total ms / base | 13386.9, 10586.4, 10287.2, 10383.3, 10911.0 | 10586.4 | 10287.2–13386.9 |
| off / total ms / candidate | 10915.2, 11037.0, 10209.4, 11562.6, 10467.6 | 10915.2 | 10209.4–11562.6 |
| on / import ms / base | 608.0, 652.8, 710.5, 683.7, 673.4 | 673.4 | 608.0–710.5 |
| on / import ms / candidate | 629.0, 678.1, 693.1, 667.4, 1400.2 | 678.1 | 629.0–1400.2 |
| on / total ms / base | 10059.6, 11213.8, 9832.4, 9813.2, 9306.2 | 9832.4 | 9306.2–11213.8 |
| on / total ms / candidate | 9698.2, 9672.6, 10768.6, 9854.8, 12014.1 | 9854.8 | 9672.6–12014.1 |
| on / worker stl ms / base | 159.8, 160.3, 169.1, 171.6, 152.0 | 160.3 | 152.0–171.6 |
| on / worker stl ms / candidate | 146.5, 171.9, 155.5, 171.6, 178.6 | 171.6 | 146.5–178.6 |
| on / heap MiB / base | 989.6, 1014.4, 1021.6, 690.8, 779.7 | 989.6 | 690.8–1021.6 |
| on / heap MiB / candidate | 1021.4, 1021.9, 1074.1, 814.3, 779.7 | 1021.4 | 779.7–1074.1 |

#### 500k

| Recording / metric / revision | Observations in run order | Median | Min–max |
|---|---|---:|---:|
| off / import ms / base | 1016.3, 987.1, 1021.9 | 1016.3 | 987.1–1021.9 |
| off / import ms / candidate | 815.7, 1429.5, 911.7 | 911.7 | 815.7–1429.5 |
| off / total ms / base | 23218.6, 22480.4, 21582.5 | 22480.4 | 21582.5–23218.6 |
| off / total ms / candidate | 22167.0, 23605.0, 23603.1 | 23603.1 | 22167.0–23605.0 |
| on / import ms / base | 1419.2, 808.9, 800.7 | 808.9 | 800.7–1419.2 |
| on / import ms / candidate | 775.3, 1211.8, 878.9 | 878.9 | 775.3–1211.8 |
| on / total ms / base | 22223.6, 22592.0, 21882.8 | 22223.6 | 21882.8–22592.0 |
| on / total ms / candidate | 21929.6, 21230.8, 22665.9 | 21929.6 | 21230.8–22665.9 |
| on / worker stl ms / base | 367.0, 316.0, 313.6 | 316.0 | 313.6–367.0 |
| on / worker stl ms / candidate | 318.4, 653.8, 363.7 | 363.7 | 318.4–653.8 |
| on / heap MiB / base | 1574.5, 1597.2, 1724.3 | 1597.2 | 1574.5–1724.3 |
| on / heap MiB / candidate | 2548.4, 2548.4, 2548.4 | 2548.4 | 2548.4–2548.4 |

#### Same-path 500k control

In the initial series, candidate page heap high-water readings clustered near 2,548 MiB versus a base median of 1,597 MiB. I repeated three off/on pairs per revision in a single detached checkout, reversing the initial order. All twelve additional sessions passed the same checks, bringing the total to 44. No benchmark observations were discarded.

| Recording / metric / revision | Observations in run order | Median | Min–max |
|---|---|---:|---:|
| off / import ms / base | 1614.1, 874.7, 1551.1 | 1551.1 | 874.7–1614.1 |
| off / import ms / candidate | 1215.2, 1354.4, 1349.2 | 1349.2 | 1215.2–1354.4 |
| off / total ms / base | 23857.9, 22848.3, 23511.9 | 23511.9 | 22848.3–23857.9 |
| off / total ms / candidate | 26531.4, 24301.7, 22331.9 | 24301.7 | 22331.9–26531.4 |
| on / import ms / base | 806.3, 1214.4, 876.1 | 876.1 | 806.3–1214.4 |
| on / import ms / candidate | 876.1, 1459.6, 1279.2 | 1279.2 | 876.1–1459.6 |
| on / total ms / base | 22281.2, 23040.8, 22282.4 | 22282.4 | 22281.2–23040.8 |
| on / total ms / candidate | 23955.4, 23453.0, 20849.2 | 23453.0 | 20849.2–23955.4 |
| on / worker stl ms / base | 350.6, 745.7, 369.5 | 369.5 | 350.6–745.7 |
| on / worker stl ms / candidate | 337.7, 994.5, 766.7 | 766.7 | 337.7–994.5 |
| on / heap MiB / base | 1639.1, 2548.4, 1882.6 | 1882.6 | 1639.1–2548.4 |
| on / heap MiB / candidate | 1759.6, 2549.8, 2548.4 | 2548.4 | 1759.6–2549.8 |

The high peak also occurred on main. Across both 500k series, five of six enabled candidate sessions and one of six enabled base sessions exceeded 2,500 MiB. The same-path samples immediately after import were 220–221 MiB on both revisions and 799–804 MiB after undo/redo. The excursions occurred later during project reopening. The control also had higher candidate median worker STL times with recording on. This small sample cannot separate a code effect from runtime and collection variability. **The browser peak difference remains unresolved.** There is no demonstrated reduction in total application RSS or browser peak heap. Review this separately from the counted savings on rejected arrays.

## Validation and limits

| Local check | Outcome |
|---|---|
| Application TypeScript | Passed |
| Targeted unit tests | 158 passed across ten files |
| Applicable E2E tests | 22 passed across five files |
| Production build and generated-file check | Passed with no tracked generated changes |
| Static export | Passed including six worker runtimes |
| Full unit suite | 13,650 passed across 1,830 files, one skip |

[New tests](../../tests/unit/geometryPacking.test.ts) guard the allocation, boundary length and first-slot read count. They cover nested mixed lists, holes, reference sharing, detached transfer buffers, raw input availability, signed zero, NaN, infinities and extreme doubles. Existing tests cover worker cancellation and fallback, exact direct-versus-transferred mesh operations, legacy and current projects, history restoration, undo and redo. The source change is confined to the transfer helper. There are no new dependencies, schema changes or external telemetry.

No executed checks failed. Linux skipped the Windows-only colon filename case in `mcpExportFile.test.ts`. Only the listed E2E selection ran. The browser fixture exercises the real worker and a small WebGL2 scene, without manual editor interaction, React paint or automatic save scheduling. No cross-browser, physical GPU, allocator-level WASM or long-session retention study was performed. The optional 1M run was omitted given the 500k heap excursions. The 500k successes do not establish a safe maximum project size.

## Recommended Phase 2C scope

1. Isolate project reopen with and without retained history, using identical saves, GC traces and post-collection snapshots. Distinguish overlapping decompression and deserialization buffers from reachable document state.
2. Profile the receiver's JS coordinate reconstruction and the time spent copying valid lists. Characterize the prevalence of long numeric-prefix mixed lists and redundant shape-array spreads before optimizing either.
3. Review file cloning and ownership separately with crash, cancellation and retry tests. Reconcile upstream fallback changes first. Preserve caller access to input bytes until a replacement contract is proven.

## Reproduction

Use a clean Linux checkout of the PR with Node 24.22.3, Chromium 156.0.8078.79, npm, Git and Bash. This environment provided four CPU cores by quota, 32 GiB memory and a shared dependency install from the unchanged lockfile. Run the Node and browser workloads sequentially. The browser harness serves a loopback fixture in disposable headless profiles. `MEM_CONTAINER=1` disables the Chromium sandbox for this isolated container only. Omit it on a normal host.

```bash
set -eu
base=48a8679235cf60abd5aa5f063e5d13af498d843c
candidate=5f64c0670f4d474ef7b08bfc68113a8880670f44
out=$(mktemp -d)
echo "$out"
git clone -q --local --no-checkout . "$out/candidate"
git -C "$out/candidate" checkout -q --detach "$candidate"
git clone -q --local --no-checkout . "$out/base"
git -C "$out/base" checkout -q --detach "$base"
cd "$out/candidate"
npm ci --no-audit --no-fund
ln -s "$PWD/node_modules" "$out/base/node_modules"
echo /node_modules >> "$out/base/.git/info/exclude"
for run in {1..5}; do
  node --expose-gc tests/perf/geometryPacking.mjs \
    "$out/base/apps/web/src/lib/geometryTransfer.ts" > "$out/micro-$run.jsonl"
done
for size in 200000 500000; do
  for run in {1..5}; do
    order="base candidate"
    if ((run % 2 == 0)); then order="candidate base"; fi
    for arm in $order; do
      cd "$out/$arm"
      for sc in transfer import; do
        MESH_SCN=$sc MESH_TRIS=$size MESH_OUT="$out/node-$arm-$size.jsonl" \
          NODE_OPTIONS=--expose-gc npm run perf -- tests/perf/mesh-memory.perf.ts --pool forks
      done
      if [[ $size == 500000 && $run -gt 3 ]]; then continue; fi
      MEM_CONTAINER=1 MEM_BROWSER=1 MEM_RUNS=1 MESH_TRIS=$size \
        MEM_OUT="$out/$arm-$size.jsonl" npm run perf -- tests/perf/memoryBrowser.perf.ts
    done
  done
done
```

The first 200k browser pair on each revision was run ahead of the Node series. The command above groups it with the first Node comparison. Each browser pair ran off then on in fresh processes. The microbenchmark consumes the base module directly and reports JSON lines to stdout.

The isolated cold-channel follow-up used the same two directories with no browser or import jobs between runs.

```bash
for size in 200000 500000; do
  for run in {1..20}; do
    order="candidate base"
    if ((run % 2 == 0)); then order="base candidate"; fi
    for arm in $order; do
      cd "$out/$arm"
      MESH_SCN=transfer MESH_TRIS=$size MESH_OUT="$out/repeat-$size-$arm.jsonl" \
        NODE_OPTIONS=--expose-gc npm run perf -- tests/perf/mesh-memory.perf.ts --pool forks
    done
  done
done
```

For the 500k checkout-path control, use the same isolated clone for both revisions and the same dependency install. This runs after the other checks.

```bash
cd "$out/base"
for arm in candidate base base candidate candidate base; do
  git checkout -q --detach "${!arm}"
  MEM_CONTAINER=1 MEM_BROWSER=1 MEM_RUNS=1 MESH_TRIS=500000 \
    MEM_OUT="$out/cross-$arm.jsonl" npm run perf -- tests/perf/memoryBrowser.perf.ts
done
```

### Full coordinate and ownership check

Run in both checkouts after the benchmark. The following uses the same generated ball positions as the Node transfer scenario, shared across 512 records.

```bash
for arm in base candidate; do
  cd "$out/$arm"
  node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { ballGrid } from "./tests/perf/ballFixture.ts";
import { packValue, packedTransfer, unpackValue } from "./apps/web/src/lib/geometryTransfer.ts";
for (const size of [200000, 500000]) {
  const {nu, nv, count, point} = ballGrid(size);
  const positions = new Array(count * 9);
  let i = 0;
  for (let v = 0; v < nv; v++) for (let u = 0; u < nu; u++) {
    const a = point(u,v), b = point(u,v+1), c = point(u+1,v), d = point(u+1,v+1);
    for (const p of [a,b,c,c,b,d]) for (const x of p) positions[i++] = x;
  }
  assert.equal(i, count * 9);
  const input = Array.from({length: 512}, (_, id) => ({id, positions}));
  const p = packValue(input);
  assert.equal(p.buffers.length, 1);
  const msg = structuredClone({value:p.value, buffers:p.buffers}, {transfer:packedTransfer(p)});
  assert.equal(p.buffers[0].byteLength, 0);
  const refs = new Map();
  const remote = unpackValue(msg.value, msg.buffers, [], refs);
  assert.equal(remote[0].positions.length, i);
  assert.ok(positions.every((x,j) => Object.is(x, remote[0].positions[j])));
  const answer = packValue(remote, refs);
  assert.equal(answer.buffers.length, 0);
  const result = unpackValue(answer.value, [], p.lists);
  assert.equal(result.length, 512);
  assert.ok(result.every(item => item.positions === positions));
  console.log(count, i);
}
JS
done
```

### Regression commands

Run in the candidate checkout with the CI Node version (22.24.0 here). PHP 8.4 was on PATH for storage tests.

```bash
export CI=true NEXT_TELEMETRY_DISABLED=1
npm run typecheck
npm test -- tests/unit/{geometryPacking,geometryViewTransfer,geometryWorker,audit-gp16-05-geometry-worker-faults,editorHistory,historyMeshRelief,historyRestore,lylProject,lylProjectLegacy,lylProjectCurrentStateOnly}.test.ts --maxWorkers=3
npm run test:e2e -- tests/e2e/{geometryWorkerTransfer,memoryKernel,historyViewGoTo,historyViewObjectSteps,historyViewPickSteps}.e2e.ts --maxWorkers=2
LAYERLING_TYPES_CHECKED=1 LAYERLING_BUILD_CPUS=3 npm run build
git diff --exit-code
LAYERLING_TYPES_CHECKED=1 LAYERLING_BUILD_CPUS=3 npm run export
npm test -- --maxWorkers=4
git diff --check 48a8679235cf60abd5aa5f063e5d13af498d843c...HEAD
```
