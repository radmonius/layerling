// Applied only by the local profiling server. Do not expose the cache or patch kernel methods in the editor.
import { readFileSync } from "node:fs";

export function kernelProbe(code, id, stepWorker) {
  // The focused worker control compares wrapper counters with the native arena after each operation.
  if (stepWorker) {
    if (id.endsWith("/lib/brepKernel.ts")) {
      return code.replace("rawKernel = kernel;", "globalThis.getCounts = brep.getDisposalStats; rawKernel = kernel;");
    }
    if (id.includes("/workers/geometry.worker.ts")) {
      return code.replace("...kernelMetrics(),", "...kernelMetrics(), ...globalThis.getCounts?.(),");
    }
    if (id.endsWith("/lib/geometryWorker.ts")) {
      return code.replace("const m = response.metrics;", "const m = response.metrics; globalThis.counts = m;");
    }
  }
  if (id.endsWith("/lib/cadModifierRuntime.ts")) {
    const version = readFileSync("node_modules/occt-wasm/package.json", "utf8");
    return code.replace("process.env.NEXT_PUBLIC_OCCT_RUNTIME_VERSION", JSON.stringify(JSON.parse(version).version));
  }
  if (id.endsWith("/lib/editorMeshCore.ts")) {
    return code + `
      globalThis.meshCounts = () => ({
        entries: unplacedMeshCache.length,
        vertices: unplacedMeshCache.reduce((n, entry) => n + entry.mesh.vertices.length, 0),
        faces: unplacedMeshCache.reduce((n, entry) => n + (typeof entry.mesh.faces === "number" ? entry.mesh.faces : entry.mesh.faces.length), 0),
      });`;
  }
  // Read the arena after synchronous cleanup, before the next request.
  if (id.includes("/workers/cadModifier.worker.ts")) {
    const anchor = "self.postMessage(message, { transfer });";
    if (!code.includes(anchor)) throw Error("Missing edge worker reply");
    return code.replace(anchor, `
      kernelPromise?.then(cad => self.postMessage({ probe: message.requestId,
        handles: cad.shapeCount, capacity: cad.getRawModule().HEAPU32.buffer.byteLength,
        edges: edgeHandles.length, faces: faceHandles.length }));
      ` + anchor);
  }
}
