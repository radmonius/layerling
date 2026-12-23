import { beforeAll, describe, expect, it, vi } from "vitest";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import type { WorkplaneShape } from "@/types/layerling";

/**
 * Antigravity round 20: a STEP export lets go of everything it made in the kernel - the bodies, the holes, the cuts,
 * the turned copies - when the file is written, instead of leaving them until the page's garbage collector finds the
 * brepjs shapes. Against the real kernel.
 */
vi.mock("@/lib/brepKernel", async () => {
  const brep = await import("brepjs");
  const { OcctKernel } = await import("occt-wasm");
  const wasm = join(dirname(fileURLToPath(import.meta.resolve("occt-wasm"))), "occt-wasm.wasm");
  let ready: Promise<typeof brep> | null = null;
  let raw: Awaited<ReturnType<typeof OcctKernel.init>> | null = null;
  return {
    occtKernel: () => raw,
    dropOcctKernel: () => undefined,
    loadBrepWithOcct: () =>
      (ready ??= (async () => {
        const kernel = await OcctKernel.init({ wasm });
        raw = kernel;
        brep.registerKernel("occt-wasm", brep.OcctWasmAdapter.fromKernel(kernel));
        return brep;
      })()),
  };
});

let exportShapesToStep: typeof import("@/lib/stepExport").exportShapesToStep;
let kernel: NonNullable<ReturnType<typeof import("@/lib/brepKernel").occtKernel>>;

beforeAll(async () => {
  ({ exportShapesToStep } = await import("@/lib/stepExport"));
  const brepKernel = await import("@/lib/brepKernel");
  await brepKernel.loadBrepWithOcct();
  kernel = brepKernel.occtKernel()!;
});

const shape = (overrides: Partial<WorkplaneShape>) => ({ id: Math.random().toString(36).slice(2), name: "Shape", kind: "box", color: "#0098c7", x: 0, z: 0, size: 10, width: 10, depth: 10, height: 10, rotation: 0, ...overrides }) as WorkplaneShape;

describe("STEP export", () => {
  it("leaves nothing of its own in the kernel", async () => {
    const shapes = [
      shape({ name: "Plate", width: 40, depth: 30, height: 4 }),
      shape({ name: "Hole", kind: "cylinder", width: 6, depth: 6, height: 10, hole: true }),
      shape({ name: "Post", kind: "cylinder", x: 30, width: 8, depth: 8, height: 12, rotation: 20 }),
    ];
    const before = kernel.shapeCount;
    const brep = await (await import("@/lib/brepKernel")).loadBrepWithOcct();
    const live = brep.getDisposalStats().liveHandles;
    const first = await exportShapesToStep(shapes);
    expect(first.exportedCount).toBe(2);
    expect(await first.blob.text()).toContain("ISO-10303-21");
    expect(kernel.shapeCount).toBe(before);
    // And the next one still works: nothing it needs was let go of.
    const second = await exportShapesToStep(shapes);
    expect(second.exportedCount).toBe(2);
    expect(brep.getDisposalStats().liveHandles).toBe(live);
    const { importedShapeFromStep } = await import("@/lib/stepImport");
    const part = await importedShapeFromStep("pair.step", await second.blob.arrayBuffer());
    expect(part.importedMesh?.brepStep).toContain("ISO-10303-21");
    expect(brep.getDisposalStats().liveHandles).toBe(live);
    expect(kernel.shapeCount).toBe(before);
  });
});

describe("concurrent page STEP ownership", () => {
  it("keeps a bystander's solid alive across reads, cache reuse and worker fallback", async () => {
    const brep = await (await import("@/lib/brepKernel")).loadBrepWithOcct();
    const { importedShapeFromStep } = await import("@/lib/stepImport");
    const jobs = await import("@/lib/geometryWorker");
    vi.stubGlobal("window", {});
    vi.stubGlobal("Worker", undefined);
    try {
      const before = kernel.shapeCount;
      const live = brep.getDisposalStats().liveHandles;
      const step = await jobs.exportShapesToStepOffThread([shape({})]);
      const bytes = await step.blob.arrayBuffer();
      const first = importedShapeFromStep("block.step", bytes);
      await Promise.resolve();
      const bystander = brep.box(2, 3, 4);
      try {
        const [part, second] = await Promise.all([first, importedShapeFromStep("other.step", bytes)]);
        expect(second.importedMesh!.positions).toEqual(part.importedMesh!.positions);
        const [assembly, cut] = await Promise.all([
          exportShapesToStep([part, { ...part, id: "copy", x: 40 }]),
          exportShapesToStep([shape({}), shape({ kind: "cylinder", width: 3, depth: 3, hole: true })]),
        ]);
        expect(assembly.exportedCount).toBe(2);
        expect(cut.exportedCount).toBe(1);
        const back = await jobs.importedShapesFromStepOffThread("pair.step", await assembly.blob.arrayBuffer());
        expect(back.assembly).toBe(true);
        expect(back.shapes).toHaveLength(2);
        await expect(importedShapeFromStep("bad.step", new ArrayBuffer(12))).rejects.toThrow();
        expect(brep.measureVolume(bystander)).toMatchObject({ ok: true, value: expect.closeTo(24) });
      } finally {
        bystander.delete();
      }
      expect(kernel.shapeCount).toBe(before);
      expect(brep.getDisposalStats().liveHandles).toBe(live);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("releases page shapes when writing fails or a fallback is cancelled during writing", async () => {
    const brep = await (await import("@/lib/brepKernel")).loadBrepWithOcct();
    const jobs = await import("@/lib/geometryWorker");
    vi.stubGlobal("window", {});
    vi.stubGlobal("Worker", undefined);
    try {
      const before = kernel.shapeCount;
      const live = brep.getDisposalStats().liveHandles;
      // Fail inside the adapter so its own document cleanup still runs.
      const adapter = kernel.getRawKernel();
      const write = adapter.xcafGetRootLabels.bind(adapter);
      const spy = vi.spyOn(adapter, "xcafGetRootLabels").mockImplementationOnce(() => { throw Error("write failed"); });
      await expect(exportShapesToStep([shape({})])).rejects.toThrow("write failed");
      expect(kernel.shapeCount).toBe(before);
      const controller = new AbortController();
      spy.mockImplementationOnce((...args) => {
        controller.abort();
        return write(...args);
      });
      // Cancellation intentionally suppresses delivery. Wait on the write instead.
      void jobs.exportShapesToStepOffThread([shape({})], controller.signal);
      await vi.waitFor(() => expect(controller.signal.aborted).toBe(true));
      expect(kernel.shapeCount).toBe(before);
      expect(brep.getDisposalStats().liveHandles).toBe(live);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllGlobals();
    }
  });
});
