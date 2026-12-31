import { diagnostics, heapBytes, type Metrics } from "@/lib/memoryDiagnostics";
import * as jobs from "@/lib/geometryWorker";
import type { WorkplaneShape } from "@/types/layerling";

export const block: WorkplaneShape = {
  id: "0", name: "Block", kind: "box", x: 0, z: 0, color: "#3366cc",
  width: 20, depth: 20, height: 20, size: 20, rotation: 0,
};

export async function measure() {
  const rows = [];
  const samples = [];
  let hash: string | undefined;
  const host = globalThis as typeof globalThis & { counts?: Metrics };
  diagnostics.start(jobs.geometryWorkerMetrics);
  await fetch("/memory");
  try {
    for (const loops of [100, 1]) {
      for (let i = 1; i <= loops; i++) {
        const previous = host.counts;
        const start = performance.now();
        const step = await jobs.exportShapesToStepOffThread([block]);
        const mid = performance.now();
        const afterExport = host.counts;
        const result = await jobs.importedShapesFromStepOffThread("block.step", await step.blob.arrayBuffer());
        const end = performance.now();
        const afterImport = host.counts;
        if (result.shapes.length !== 1 || previous === afterExport || afterExport === afterImport ||
            afterImport?.liveHandles == null || afterExport?.liveHandles == null) {
          throw Error("Missing STEP result or worker metrics");
        }
        rows.push({ i, afterExport, afterImport, pageHeap: heapBytes(), exportMs: mid - start, importMs: end - mid });
        const mesh = result.shapes[0].importedMesh;
        if (!mesh?.brepStep || !mesh.positions.length) throw Error("Missing exact STEP source or mesh");
        const bytes = new Float64Array([...mesh.positions, ...(mesh.normals ?? [])]);
        const digest = await crypto.subtle.digest("SHA-256", bytes);
        const current = Array.from(new Uint8Array(digest), n => n.toString(16).padStart(2, "0")).join("");
        hash ??= current;
        if (hash !== current) throw Error("Worker geometry changed");
        if (i === 10 || i === 100) {
          const response = await fetch("/worker-heap");
          if (!response.ok) throw Error(await response.text());
          samples.push({ i, worker: await response.json(), rss: await (await fetch("/memory")).json() });
        }
      }
      if (loops === 1) {
        // After restart, cancel one of three queued exports. Only the other two should deliver.
        const controller = new AbortController();
        let delivered = false;
        void jobs.exportShapesToStepOffThread([block], controller.signal).then(() => { delivered = true; });
        const pending = [12, 24].map(width => jobs.exportShapesToStepOffThread([{ ...block, width }]));
        await Promise.resolve();
        if (jobs.geometryWorkerMetrics().workerPending !== 3) throw Error("Missing queued jobs");
        controller.abort();
        if (jobs.releaseIdleGeometryWorker() || jobs.geometryWorkerMetrics().workerPending !== 2) throw Error("Lost waiter");
        const widths = await Promise.all(pending.map(async step => {
          const bytes = await (await step).blob.arrayBuffer();
          return (await jobs.importedShapesFromStepOffThread("queued.step", bytes)).shapes[0].width;
        }));
        if (delivered || widths[0] !== 12 || widths[1] !== 24) throw Error("Incorrect queued result");
      }
      if (!jobs.releaseIdleGeometryWorker()) throw Error("Expected idle worker");
    }
    diagnostics.sample("released");
    const { current, highWater } = diagnostics.report();
    return { rows, samples, hash, current, highWater };
  } finally {
    diagnostics.stop();
  }
}
