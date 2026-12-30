// Test-only workload. The Vite probe returns the current entries synchronously.
// Never save their shapes, strokes or mesh arrays in the result.
import * as THREE from "three";
import type { WorkplaneShape } from "@/types/layerling";
import { collect, heap, paint } from "./renderPage";

type Entry = { shape: WorkplaneShape };
type Probe = typeof paint & {
  reaches(): Entry[];
  unplaced(): Entry[];
  reachEvictions: number;
};

export function cacheState() {
  const probe = paint as Probe;
  const reach = probe.reaches();
  const cpu = probe.unplaced();
  const strokes = new Set([...reach, ...cpu].flatMap(e => e.shape.paint ?? []));
  let bytes = 0;
  for (const stroke of strokes) {
    bytes += 24 * ((stroke.path?.length ?? 0) + (stroke.normals?.length ?? 0));
  }
  return {
    reach: reach.length, cpu: cpu.length, strokes: strokes.size, bytes,
    cpuEvictions: paint.evicted, reachEvictions: probe.reachEvictions ?? 0,
    ...paint.counts,
  };
}

export async function exerciseMeasurements(offset: number) {
  const { measuredShapeExtent } = await import("@/components/workplane/ViewportOverlays");
  const { normalizePaintStroke } = await import("@/lib/paint");
  const axes = [new THREE.Vector3(1,0,0), new THREE.Vector3(0,1,0),
    new THREE.Vector3(0,0,1), new THREE.Vector3()] as const;

  function run() {
    const cold: number[] = [], warm: number[] = [];
    const before = cacheState();
    for (let n = 0; n < 64; n++) {
      const width = 24 + (offset + n) / 10;
      const shape: WorkplaneShape = {
        id: String(n), name: "Cylinder", kind: "cylinder", color: "#3b82f6",
        x: 0, z: 0, elevation: 0, width, depth: width, height: 30, size: width,
        sides: 24, rotation: 33, rotationX: 21, locked: false, hidden: false,
        paint: Array.from({length: 8}, (_, k) => normalizePaintStroke({
          mode: "brush", size: [width,30,width], color: "#ef4444", diameter: 1,
          path: Array.from({length: 400}, (_, j) => [j / 20 - 10, 30, k - 4]),
          normals: Array.from({length: 400}, () => [0,1,0]),
        })!),
      };
      const start = performance.now();
      const original = measuredShapeExtent(shape, ...axes);
      cold.push(performance.now() - start);
      const moved = {...shape, x: 12, paint: undefined};
      for (let step = 0; step < 5; step++) {
        const t = performance.now();
        const extent = measuredShapeExtent({...moved, x: 12 + step}, ...axes);
        warm.push(performance.now() - t);
        if (Math.abs(extent.max.x - original.max.x - 12 - step) > 1e-9 ||
            extent.min.y !== original.min.y || extent.max.z !== original.max.z) {
          throw Error("Measurement changed after movement");
        }
      }
    }
    return {before, after: cacheState(), coldMs: cold.reduce((a,b)=>a+b,0),
      warmMs: warm.reduce((a,b)=>a+b,0), endHeap: heap()};
  }
  await collect();
  const startHeap = heap();
  const result = run();
  await collect();
  return {startHeap, ...result, retainedHeap: heap()};
}
