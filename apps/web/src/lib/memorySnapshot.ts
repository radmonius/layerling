import type { BufferGeometry, Mesh, Object3D, WebGLRenderer } from "three";
import type { WorkplaneShape } from "@/types/layerling";
import { historyMemory } from "./historyMeshRelief";
import { uniqueBufferBytes } from "./memoryDiagnostics";
import { occtKernel } from "./brepKernel";
import { loadedManifoldRuntime } from "./manifoldHandle";

export function kernelMetrics() {
  try {
    const occt = occtKernel();
    const manifold = loadedManifoldRuntime() as { HEAPU8?: Uint8Array } | null;
    return {
      occtCapacityBytes: occt?.getRawModule().HEAPU32?.buffer.byteLength ?? null,
      occtShapeHandles: occt?.shapeCount ?? null,
      manifoldCapacityBytes: manifold?.HEAPU8?.buffer.byteLength ?? null,
      nativeLiveBytes: null,
    };
  } catch {
    return { occtCapacityBytes: null, occtShapeHandles: null, manifoldCapacityBytes: null, nativeLiveBytes: null };
  }
}

export function memorySnapshot(entries: readonly { shapes: WorkplaneShape[] }[], index: number,
  view?: { scene: Object3D; renderer: WebGLRenderer }, cacheEntries?: number) {
  const views: ArrayBufferView[] = [];
  const history = historyMemory(entries, index, views);
  const geometries = new Set<BufferGeometry>();
  const attributes = new Set<object>();
  let triangles = 0;
  let bytes = 0;
  view?.scene.traverse((object) => {
    const { geometry, isMesh } = object as Mesh;
    if (!geometry || geometries.has(geometry)) return;
    geometries.add(geometry);
    if (isMesh) triangles += Math.floor((geometry.index ?? geometry.attributes.position)?.count / 3) || 0;
    for (const attr of [...Object.values(geometry.attributes), geometry.index]) {
      if (!attr) continue;
      const source = "data" in attr ? attr.data : attr;
      if (attributes.has(source)) continue;
      attributes.add(source);
      views.push(source.array);
      bytes += source.array.byteLength;
    }
  });
  return {
    ...history, ...kernelMetrics(), uniqueBufferBytes: uniqueBufferBytes(views),
    geometryObjects: view ? geometries.size : null, triangles: view ? triangles : null,
    geometryAttributeBytesEstimate: view ? bytes : null, gpuBufferBytesEstimate: view ? bytes : null,
    rendererGeometries: view?.renderer.info.memory.geometries ?? null,
    rendererTextures: view?.renderer.info.memory.textures ?? null, geometryCacheEntries: cacheEntries ?? null,
  };
}
