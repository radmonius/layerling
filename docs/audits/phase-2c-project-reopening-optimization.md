# Phase 2C — project reopening and geometry reconstruction

## Synchronization review before implementation

The fork's main at `d8eef70101fdf44aea6f84de5734edf7081eaf3a` contains merged [PR #3](https://github.com/radmonius/layerling/pull/3). The [Phase 2B.1 investigation](phase-2b-1-memory-regression-investigation.md) identified full-history reconstruction as the relevant workload. The derived-only archive does not use the worker transfer changes in [Phase 2B](phase-2b-allocation-optimization.md). This work retains the [Phase 2A](phase-2a-memory-baseline.md) history workload and [Phase 1](phase-1-memory-audit.md) precision and ownership constraints.

At review henmedia/layerling main was `d0c27446bd0b840ed667dfa21fa08abb7e6e6e83`. The fork had three unique commits and upstream had 348. Upstream added a mesh **encoder** fast path, parallel asset hashing, a current-only empty-path unzip shortcut, SVG regeneration fallbacks, canonical state lists, simpler scene fingerprinting for ordinary shapes, immutable source-byte reuse on save and removal of queued idle packing jobs on editor close. None defers derived mesh decoding. No upstream merge is required for this isolated fork comparison. A future sync should preserve the SVG and history changes and remeasure concurrency because simultaneous large integrity checks can overlap. No upstream feature was backported.
