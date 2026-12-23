import { diagnostics, type Metrics } from "@/lib/memoryDiagnostics";
import * as jobs from "@/lib/geometryWorker";
import type { WorkplaneShape } from "@/types/layerling";

const block: WorkplaneShape = {
  id: "0", name: "Block", kind: "box", x: 0, z: 0, color: "#3366cc",
  width: 20, depth: 20, height: 20, size: 20, rotation: 0,
};

export async function measure() {
  const rows = [];
  const host = globalThis as typeof globalThis & { counts?: Metrics };
  diagnostics.start(jobs.geometryWorkerMetrics);
  await fetch("/memory");
  try {
    for (const loops of [100, 1]) {
      for (let i = 1; i <= loops; i++) {
        const previous = host.counts;
        const step = await jobs.exportShapesToStepOffThread([block]);
        const afterExport = host.counts;
        const result = await jobs.importedShapesFromStepOffThread("block.step", await step.blob.arrayBuffer());
        const afterImport = host.counts;
        if (result.shapes.length !== 1 || previous === afterExport || afterExport === afterImport ||
            afterImport?.liveHandles == null || afterExport?.liveHandles == null) {
          throw Error("Missing STEP result or worker metrics");
        }
        rows.push({ i, afterExport, afterImport });
      }
      if (!jobs.releaseIdleGeometryWorker()) throw Error("Expected idle worker");
    }
    return { rows };
  } finally {
    diagnostics.stop();
  }
}
