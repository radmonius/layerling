import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it, vi } from "vitest";
import { OcctKernel } from "occt-wasm";
import * as kernel from "@/lib/brepKernel";
import { kernelMetrics } from "@/lib/memorySnapshot";
import { diagnostics } from "@/lib/memoryDiagnostics";

it("reads OCCT capacity and handles only on explicit snapshots, without changing ownership", async () => {
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  const cad = await OcctKernel.init({ wasm });
  const current = vi.spyOn(kernel, "occtKernel").mockReturnValue(cad);
  try {
    diagnostics.sample();
    expect(current).not.toHaveBeenCalled();
    const before = cad.shapeCount;
    const handle = cad.makeBox(1, 2, 3);
    try {
      diagnostics.start(kernelMetrics);
      const { occtCapacityBytes, occtShapeHandles, nativeLiveBytes } = diagnostics.report().current;
      expect(occtCapacityBytes).toBeGreaterThan(0);
      expect(occtCapacityBytes).toBe(cad.getRawModule().HEAPU32.buffer.byteLength);
      expect(occtShapeHandles).toBe(before + 1);
      expect(nativeLiveBytes).toBeNull();
      diagnostics.begin("worker")?.();
      expect(current).toHaveBeenCalledTimes(1);
      expect(cad.getVolume(handle)).toBeCloseTo(6);
    } finally {
      cad.release(handle);
    }
    diagnostics.sample();
    expect(diagnostics.report().current.occtShapeHandles).toBe(before);
  } finally {
    diagnostics.stop();
    diagnostics.reset();
    current.mockRestore();
    cad[Symbol.dispose]();
  }
});
