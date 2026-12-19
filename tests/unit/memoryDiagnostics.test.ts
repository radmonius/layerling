import { afterEach, expect, it, vi } from "vitest";
import { BufferGeometry, BufferAttribute, Mesh, Scene, type WebGLRenderer } from "three";
import { unzipSync } from "fflate";
import { diagnostics, heapBytes, SAMPLE_LIMIT, uniqueBufferBytes } from "@/lib/memoryDiagnostics";
import { memorySnapshot } from "@/lib/memorySnapshot";
import { editorHistoryEntry } from "@/lib/editorHistory";
import { exportLylProject, importLylProject } from "@/lib/lylProject";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";
import { importedShapeFromStl } from "@/lib/stlImport";
import { ballStl } from "../perf/ballFixture";

afterEach(() => {
  diagnostics.stop();
  diagnostics.reset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("defaults to off and tolerates browsers without heap statistics", () => {
  expect(diagnostics.active).toBe(false);
  diagnostics.sample();
  expect(diagnostics.report().samples).toEqual([]);
  expect(heapBytes({})).toBeNull();
});

it("counts full backing stores once across overlapping views", () => {
  const bytes = new Uint8Array(32);
  expect(uniqueBufferBytes([bytes.subarray(0, 2), new DataView(bytes.buffer), new Uint16Array(3)])).toBe(38);
});

it("shares geometry and history storage without counting each instance", () => {
  const shape = importedShapeFromStl("test.stl", ballStl(100));
  const scene = new Scene();
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(9), 3));
  scene.add(new Mesh(geometry), new Mesh(geometry));
  const renderer = { info: { memory: { geometries: 1, textures: 0 } } } as WebGLRenderer;
  const result = memorySnapshot([{ shapes: [shape] }, { shapes: [{ ...shape, x: 1 }] }], 0, { scene, renderer });
  expect(result).toMatchObject({ triangles: 1, geometryObjects: 1, uniqueBufferBytes: 36, gpuBufferBytesEstimate: 36,
    undoEntries: 0, redoEntries: 1, historyMeshBytesEstimate: shape.importedMesh!.positions.length * 8 });
});

it("evicts old samples while preserving high water, clears timers and ignores late completions", () => {
  vi.useFakeTimers();
  const read = vi.fn(() => ({ metric: 1 }));
  diagnostics.start(read, 250);
  const done = diagnostics.begin("test");
  diagnostics.update({ pending: 22 });
  diagnostics.update({ pending: 0 });
  vi.advanceTimersByTime(250 * SAMPLE_LIMIT);
  expect(diagnostics.report().samples).toHaveLength(SAMPLE_LIMIT);
  expect(diagnostics.report().highWater.pending).toBe(22);
  diagnostics.stop();
  expect(vi.getTimerCount()).toBe(0);
  diagnostics.reset();
  diagnostics.start(read);
  done?.(42);
  expect(diagnostics.report().samples).toHaveLength(1);
  expect(diagnostics.report().highWater.packageBytes).toBeUndefined();
});

it("records locally without using network APIs", () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  vi.stubGlobal("navigator", { sendBeacon: send });
  vi.stubGlobal("XMLHttpRequest", send);
  diagnostics.start(() => ({}));
  diagnostics.begin("test")?.(100);
  expect(JSON.stringify(diagnostics.report())).toContain("packageBytes");
  expect(send).not.toHaveBeenCalled();
});

it("preserves coordinates and every serialized archive member", async () => {
  const shape = importedShapeFromStl("test.stl", ballStl(100));
  const positions = shape.importedMesh!.positions.slice();
  const history = [editorHistoryEntry([shape], [])];
  const save = () => exportLylProject({ projectId: "test", projectName: "test", createdAt: 1, modifiedAt: 2,
    shapes: [shape], history, historyIndex: 0, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE,
    snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0 });
  const before = await save();
  diagnostics.start(() => memorySnapshot(history, 0));
  const after = await save();
  expect(unzipSync(after)).toEqual(unzipSync(before));
  expect((await importLylProject(after)).shapes[0].importedMesh!.positions).toEqual(positions);
  expect(shape.importedMesh!.positions).toEqual(positions);
  expect(diagnostics.report().highWater.packageBytes).toBe(after.length);
});

it("does not traverse on boundaries or after stop, even during a burst", () => {
  vi.useFakeTimers();
  const scan = vi.fn(() => ({ triangles: 123 }));
  diagnostics.start(scan, 500, () => ({ workerPending: 4 }));
  for (let i = 0; i < 300; i++) diagnostics.begin("worker")?.();
  expect(scan).toHaveBeenCalledTimes(1);
  const report = diagnostics.report();
  expect(report.samples).toHaveLength(SAMPLE_LIMIT);
  expect(report.samples.at(-1)?.metrics).not.toHaveProperty("triangles");
  expect(report.current).toMatchObject({ triangles: 123, workerPending: 4 });
  expect(report.samples.every(s => s.kind === "event" && s.costMs >= 0)).toBe(true);
  vi.advanceTimersByTime(500);
  diagnostics.stop();
  diagnostics.sample();
  diagnostics.event("late");
  vi.advanceTimersByTime(10000);
  expect(scan).toHaveBeenCalledTimes(2);
  expect(vi.getTimerCount()).toBe(0);
});

it("recovers from missing or throwing probes without swallowing application errors", async () => {
  expect(heapBytes({ get memory() { throw new Error("blocked"); } })).toBeNull();
  const read = vi.fn(() => ({ shapes: 2 })).mockImplementationOnce(() => { throw new Error("probe"); });
  diagnostics.start(read);
  expect(diagnostics.report().failures).toBe(1);
  diagnostics.sample();
  expect(diagnostics.report().current.shapes).toBe(2);
  const error = new Error("operation");
  await expect(diagnostics.measure("test", async () => { throw error; })).rejects.toBe(error);
  diagnostics.reset();
  expect(diagnostics.report().failures).toBe(0);
});

it("replaces the previous timer and ignores completions from earlier sessions", () => {
  vi.useFakeTimers();
  const first = vi.fn(() => ({}));
  diagnostics.start(first);
  const finish = diagnostics.begin("first");
  diagnostics.start(() => ({ shapes: 7 }), 1);
  expect(vi.getTimerCount()).toBe(1);
  vi.advanceTimersByTime(250);
  finish?.(999);
  expect(diagnostics.report().current).toMatchObject({ shapes: 7, packageBytes: null });
  expect(first).toHaveBeenCalledTimes(1);
});
