// Only the test server injects a trap. Both revisions receive the same operation sequence.
import * as jobs from "@/lib/geometryWorker";
import { diagnostics } from "@/lib/memoryDiagnostics";
import { block } from "./stepWorkerPage";

export async function measure() {
  const sample = (stage: string) => {
    diagnostics.sample(stage);
    return diagnostics.report().current;
  };
  diagnostics.start(jobs.geometryWorkerMetrics);
  await fetch("/memory");
  try {
    if (await (await fetch("/init-fault")).json()) {
      jobs.warmGeometryWorker();
      // The public warm-up API intentionally swallows errors. Wait for the
      // test server's worker reply, then check the next meaningful operation.
      const deadline = performance.now() + 45000;
      while (!(globalThis as typeof globalThis & { setupFailed?: boolean }).setupFailed) {
        if (performance.now() > deadline) throw Error("Missing setup trap");
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      const fault = sample("init fault");
      const exported = await jobs.exportShapesToStepOffThread([block]);
      if (!exported.blob.size) throw Error("Empty STEP");
      const recovered = sample("recovered");
      if (!jobs.releaseIdleGeometryWorker()) throw Error("Worker still busy");
      return { fault, recovered, released: sample("released") };
    }
    const original = await jobs.exportShapesToStepOffThread([block]);
    const loaded = sample("loaded");
    const error = await jobs.exportShapesToStepOffThread([block]).then(
      () => "", (e: Error) => e.message,
    );
    if (error !== "test trap") throw Error("Fault probe did not run: " + error);
    const fault = sample("fault");
    const result = await jobs.importedShapesFromStepOffThread("block.step", await original.blob.arrayBuffer());
    const mesh = result.shapes[0]?.importedMesh;
    if (result.shapes.length !== 1 || !mesh?.brepStep || !mesh.positions.length) throw Error("Missing STEP geometry");
    const bytes = new Float64Array([...mesh.positions, ...(mesh.normals ?? [])]);
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      n => n.toString(16).padStart(2, "0")).join("");
    const recovered = sample("recovered");
    const response = await fetch("/worker-heap");
    if (!response.ok) throw Error(await response.text());
    const worker = await response.json();
    if (!jobs.releaseIdleGeometryWorker()) throw Error("Worker still busy");
    return { loaded, fault, recovered, worker, hash, released: sample("released") };
  } finally {
    diagnostics.stop();
  }
}
