import { it, expect } from "vitest";
import { BufferGeometry, BufferAttribute, Mesh, MeshBasicMaterial, Scene, type WebGLRenderer } from "three";
import { historyMemory } from "@/lib/historyMeshRelief";
import { diagnostics, uniqueBufferBytes } from "@/lib/memoryDiagnostics";
import { kernelMetrics, memorySnapshot } from "@/lib/memorySnapshot";
import type { WorkplaneShape } from "@/types/layerling";

function measure(run: () => unknown) {
  for (let i = 0; i < 10; i++) run();
  const times = Array.from({ length: 100 }, () => {
    const start = performance.now();
    run();
    return performance.now() - start;
  }).sort((a, b) => a - b);
  return { medianUs: Math.round((times[49] + times[50]) * 500), p95Us: Math.round(times[94] * 1000) };
}

// Scale independent identities, not triangle payload. Use the Chromium suite for real transfers.
it.runIf(process.env.MEM_SAMPLING === "1")("profiles collector work separately from editing", () => {
  const scene = new Scene();
  const material = new MeshBasicMaterial();
  const renderer = { info: { memory: { geometries: 1000, textures: 0 } } } as WebGLRenderer;
  const views: Float32Array[] = [];
  const entries = Array.from({ length: 1000 }, () => {
    const geometry = new BufferGeometry();
    const array = new Float32Array(9);
    geometry.setAttribute("position", new BufferAttribute(array, 3));
    views.push(array);
    scene.add(new Mesh(geometry, material));
    return { shapes: [{ importedMesh: { positions: Array.from(array) } } as WorkplaneShape] };
  });
  let scans = 0;
  const read = () => {
    scans++;
    return memorySnapshot(entries, 999, { scene, renderer });
  };
  expect(read().geometryObjects).toBe(1000);
  try {
    diagnostics.start(read, 60000);
    const history = measure(() => historyMemory(entries, 999, []));
    const sceneOnly = measure(() => memorySnapshot([], 0, { scene, renderer }));
    const buffers = measure(() => uniqueBufferBytes(views));
    const unloadedKernels = measure(kernelMetrics);
    const full = measure(() => diagnostics.sample());
    scans = 0;
    const boundaryPair = measure(() => diagnostics.begin("export LYL")?.(1024));
    expect(scans).toBe(0);
    console.log(JSON.stringify({ history, sceneOnly, buffers, unloadedKernels, full, boundaryPair, scans }));
  } finally {
    diagnostics.stop();
    diagnostics.reset();
    for (const child of scene.children) (child as Mesh).geometry.dispose();
    material.dispose();
  }
});
