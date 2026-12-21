# Phase 2C.2 — security assessment

## Decision and scope

No new dependency advisory or change to deployment permissions was identified in the synchronization. Treat that as limited assurance. The material residual concerns are memory pressure from large valid designs and deployment-specific trust boundaries. Keep the draft open for independent review. This is a defensive control and public advisory assessment. It contains no private incident data, attack recipes, credentials or customer designs.

The comparison is the integrated head `8b6f12a72554a0e309be65cd845adb0ad2022d69` versus its upstream parent in the integration history, henmedia/layerling `d09b90bbce0710e204ea6fc20ecc964f753d125f`. The integration has the same tree as `00009cce8`. The comparison for performance is different and uses [merged fork main](phase-2c-3-synchronization-regression.md). No remediation, dependency update or runtime instrumentation was applied.

## npm advisories

npm 11.19.1 queried the public npm registry against each lockfile. All four commands exited 0 and returned audit report v2 with an empty vulnerabilities object. Both package manifests and lockfiles match. Lockfile SHA-256 is `be9c50c6f78e11bf5979ff573203f2a33d39bbbae7ff0bc9202e45fa22dcb544`.

| Scope | Direct declarations | Upstream direct / transitive findings | Integrated direct / transitive findings |
|---|---:|---:|---:|
| Production, omitting dev-only packages | 16 | 0 / 0 | 0 / 0 |
| Development additions, full audit compared to production | 8 | 0 / 0 | 0 / 0 |

The lock contains 219 installed-path records excluding the root, 111 marked dev-only and 108 others. A dev declaration can be reachable from production. The full audit includes shared, optional and peer dependencies. Development results are the additional findings in that audit, not an independent installation. Both scopes had zero informational, low, moderate, high and critical findings. No CVE, GHSA, affected range or fixed version was returned. This covers the npm advisory feed at query time only. It does not attest to bundled native or WASM internals, base images, PHP, Actions or unpublished issues.

Run in each revision with its committed lockfile, without installing dependencies or invoking fix.

```sh
npm audit --package-lock-only --omit=dev --json
npm audit --package-lock-only --include=dev --json
sha256sum package-lock.json
```

## Defensive review

| Area and classification | Observations and limits |
|---|---|
| Project decoding — inherited controls and resource risk | [lylProject.ts](../../apps/web/src/lib/lylProject.ts) inspects the ZIP directory before expansion, checks paths, sizes, selected totals and asset hashes, validates graphs and rejects nonfinite coordinates. Limits include 512 MiB archive, 1 GiB expanded, 64 MiB project JSON, 256 MiB per asset, 4,096 entries, 5,001 states and 30 million numbers per mesh coordinate list. Four workers bound large inflations. A package digest checks consistency, not authorship. These limits are not a browser memory budget. Expanded assets, concurrent integrity checks, history and rendering can overlap. |
| Historical meshes — introduced by fork, no new advisory identified | The reader validates eligible Float64 values before deferring ordinary array creation. Shared and recent meshes retain the existing identity rules. Hashing full fixed buffers avoids a copy, while subviews remain isolated. Decoded caching, removal of expanded file references and pending job cleanup reduce overlap. Memory exhaustion on constrained devices remains a concern even for valid input. |
| Workers and WASM — inherited boundary, fork trace additions | Worker cancellation, rejection cleanup and fallback coexist with optional trace metadata. Transfer ownership and model precision remain unchanged. Workers share the browser resource budget. Cancellation is not a hard bound on synchronous page or kernel work. Native kernel behavior, binary provenance and runtime memory ceilings require further investigation. |
| XSS and SVG — inherited controls | [SVG geometry import](../../apps/web/src/lib/svgImport.ts) limits input to 2 MiB, 10,000 XML elements, 2,000 geometry elements, 50,000 path commands and 200,000 triangles. It checks entity declarations, document types and references. These are geometry parser controls. They do not establish safe HTML rendering for every preview, embedded image, export or third-party renderer. Continue treating imported labels and images as untrusted during display. |
| IndexedDB and recovery — inherited | Project, thumbnail and draft stores rely on the browser origin. Quota retry and supersession checks survive synchronization. Local persistence provides neither independent access control against same-origin code nor guaranteed erasure. Shared machines, storage eviction and optional server storage require deployment review. The README documents separate protection requirements for shared folders. |
| MCP — inherited | The [route](../../apps/web/src/app/api/layerling-mcp/route.ts) defaults to local development, disables the ordinary production bridge and uses role-aware authorization when remote mode is requested. Request bodies are bounded but can still be large. Treat client tools and filesystem export authority as privileged. Verify actual proxy, origin, token and filesystem policies separately. No live client or remote deployment was exercised. |
| Actions and supply chain — inherited | All three workflow files match upstream. PR CI uses pull_request, inherits default token permissions and installs from the lockfile. Release has contents write and Docker has packages write. Action references use version tags. Prefer explicit minimal job permissions, protected release environments and reviewed immutable action pins. All 219 package records use the npm registry and carry integrity fields. One dev-only record declares an install script. Integrity metadata does not attest to publisher intent. Repository settings, secrets and release signatures were not inspected. |
| Network and telemetry — inherited traffic, false positive if classified as telemetry | Expected traffic includes relative font and release-note requests, server-backed operations when enabled and optional loopback SpaceMouse driver discovery and socket use. Worker postMessage transfers are local. The fork adds optional diagnostics and JSON export. Review of the application diff found no new external reporting destination. Dynamic endpoints, third-party behavior and network activity in deployed builds remain unverified. |

## Newer upstream review

The comparison above deliberately freezes the included revision. At review, henmedia main was `08b21ee39a956c6e7126e53d451f733e36b251f1`. Later changes include extra project input validation, timestamp handling and worker fallback cancellation. **Requires further investigation** before rollout with untrusted projects. Review the later protections and corresponding compatibility tests separately. The newer manifest and lockfile diff from the included upstream snapshot changes project version only. No newer commits were pulled into the branch.

## Static analysis and limitations

Semgrep CE 1.190.0 ran 16 local JS/TS structural rules on 1,060 upstream and 1,063 synchronized targets under apps/web/src and scripts. The rules inventory controls and communication boundaries. After replacing the two timed-out component results with retries, each revision had **169 informational matches**, identical by file and rule. These are code references, not 169 vulnerabilities. Examples include 58 fetch, two WebSocket, 41 postMessage, 22 terminate, 18 transaction, eight digest and seven Worker matches. There were no direct sendBeacon matches. The scan found no direct WebAssembly.instantiate call. Loaders and native components remain outside that check.

**Failures and coverage gaps.** The initial settings directory was read-only. A temporary writable HOME allowed the scanner to run. Default timeouts affected LayerlingEditor.tsx and WorkplaneViewport.tsx (four rule timeouts upstream, three on sync). Both files on both revisions completed with a 90-second rule timeout. Semgrep partially parsed svgImport.ts and svgScale.ts in both trees. Neither SVG file changed relative to upstream. TypeScript parsed all four files on each side without syntax diagnostics and a separate call inventory matched, but this does not restore Semgrep semantic coverage. CodeQL and broad vulnerability discovery were outside this defensive comparison. These counts cannot rule out data-flow problems, XSS, dynamic calls, dependency behavior or misuse of existing interfaces. No hostile files, live services, network captures or privileged Actions runs were used. No confirmed new vulnerability is claimed.

To reproduce the local static inventory with an isolated Semgrep installation, run in each checkout. Replace the two component results in the full output with the retry records. Compare counts by relative path and rule ID. Use a writable temporary directory for output.

```bash
out=$(mktemp -d)
export HOME="$out"
python - > "$out/rules.json" <<'PY'
import json
checks={'archive':'inspectZipBeforeExpansion(...)','limits':'checkExpandedTotal(...)','digest':'sha256Hex(...)','cancel':'$X.terminate(...)','worker':'new Worker(...)','wasm':'WebAssembly.instantiate(...)','svg':'$X.parseFromString(...)','storage':'$X.transaction(...)','auth':'authorizeRemoteRequest(...)','origin':'originMatchesRequest(...)','network':'fetch(...)','xhr':'new XMLHttpRequest(...)','beacon':'$X.sendBeacon(...)','socket':'new WebSocket(...)','encoding':'$X.createTextNode(...)','message':'$X.postMessage(...)'}
print(json.dumps({'rules':[{'id':key,'severity':'INFO','message':'Control inventory','languages':['typescript','javascript'],'pattern':p} for key,p in checks.items()]}))
PY
flags=(--metrics=off --disable-version-check --no-git-ignore --config "$out/rules.json" --jobs 2 --max-target-bytes 10000000 --json)
semgrep scan "${flags[@]}" apps/web/src scripts > "$out/full.json"
semgrep scan "${flags[@]}" --timeout 90 apps/web/src/components/{LayerlingEditor,WorkplaneViewport}.tsx > "$out/retry.json"
```

## Regression evidence

TypeScript and 430 tests in 54 files passed on Node 22. This covers MCP, origin handling, SVG, project storage, archives, historical coordinates, autosave, recovery, cancellation and worker errors. The [performance report](phase-2c-3-synchronization-regression.md) records exact geometry checks. Final CI status is tracked on [PR #5](https://github.com/radmonius/layerling/pull/5).

```bash
npm run typecheck
npm test -- tests/unit/{layerlingMcpRemote,sameOrigin,projectShapesDb,reopenGeometry,geometryTransfer,geometryWorker,geometryPacking,historyMeshRelief,projectAssets,editorHistory,historyRestore,memoryDiagnostics,memoryPanel}.test.ts tests/unit/*lyl*.test.ts tests/unit/*utosave*.test.ts tests/unit/*ecovery*.test.ts tests/unit/*vgImport*.test.ts tests/unit/*worker-faults.test.ts --maxWorkers=3
```
