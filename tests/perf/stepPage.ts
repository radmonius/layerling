import { loadBrepWithOcct, occtKernel } from "@/lib/brepKernel";
import { heapBytes } from "@/lib/memoryDiagnostics";
import { kernelMetrics } from "@/lib/memorySnapshot";
import { exportShapesToStep } from "@/lib/stepExport";
import { importedShapeFromStep } from "@/lib/stepImport";
import { importedShapesFromStepFile } from "@/lib/stepFileImport";
import type { WorkplaneShape } from "@/types/layerling";

const block: WorkplaneShape = {
  id: "0", name: "Block", kind: "box", x: 0, z: 0, color: "#3366cc",
  width: 20, depth: 20, height: 20, size: 20, rotation: 0,
};

async function digest(shape: WorkplaneShape) {
  const mesh = shape.importedMesh;
  if (!mesh?.brepStep || !mesh.positions.length) throw Error("Missing STEP geometry");
  const bytes = new Float64Array([...mesh.positions, ...(mesh.normals ?? [])]);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}

export async function measure() {
  const brep = await loadBrepWithOcct();
  const cad = occtKernel()!;
  const snapshot = () => ({ ...kernelMetrics(), ...brep.getDisposalStats(), heap: heapBytes() });
  const memory = async () => (await fetch("/memory")).json();
  const start = snapshot();
  const rows = [];
  let hash;
  await memory();
  for (let i = 1; i <= 100; i++) {
    const t = performance.now();
    const step = await exportShapesToStep([block]);
    const afterExport = cad.shapeCount;
    const mid = performance.now();
    const back = await importedShapeFromStep("block.step", await step.blob.arrayBuffer());
    const end = performance.now();
    rows.push({ i, afterExport, ...snapshot(), exportMs: mid - t, importMs: end - mid });
    const current = await digest(back);
    hash ??= current;
    if (step.exportedCount !== 1 || current !== hash) throw Error("Inconsistent STEP round trip");
  }
  const timed = await memory();
  for (let i = 0; i < 2; i++) {
    (globalThis as typeof globalThis & { gc(): void }).gc();
    await new Promise(resolve => setTimeout(resolve, 120));
  }
  const retained = { ...snapshot(), ...await memory() };

  // Keep assembly validation outside the measured loop and RSS window.
  const assembly = await exportShapesToStep([block, { ...block, id: "1", name: "Pin",
    kind: "cylinder", width: 10, depth: 10, height: 30, x: 40, color: "#ff0000" }]);
  const raw = cad.importStep(await assembly.blob.text());
  const topology = (() => {
    try {
      if (!cad.isValid(raw) || cad.subShapeCount(raw, "solid") !== 2) throw Error("Invalid assembly");
      return { faces: cad.subShapeCount(raw, "face"), volume: cad.getVolume(raw), bounds: cad.getBoundingBox(raw, true) };
    } finally {
      cad.release(raw);
    }
  })();
  const result = await importedShapesFromStepFile("parts.step", await assembly.blob.arrayBuffer());
  if (!result.assembly || result.shapes.length !== 2) throw Error("Missing XCAF parts");
  const parts = await Promise.all(result.shapes.map(async shape => ({
    name: shape.name, width: shape.width, height: shape.height, depth: shape.depth, hash: await digest(shape),
  })));
  return { start, rows, timed, retained, hash, topology, parts, final: snapshot() };
}
