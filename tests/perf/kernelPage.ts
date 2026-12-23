import { loadBrepWithOcct, occtKernel } from "@/lib/brepKernel";
import { getManifoldRuntime, meshForShape, clearUnplacedMeshCache } from "@/lib/editorMeshCore";
import { diagnostics, uniqueBufferBytes } from "@/lib/memoryDiagnostics";
import { kernelMetrics } from "@/lib/memorySnapshot";
import { exportShapesToStep } from "@/lib/stepExport";
import { importedShapeFromStep } from "@/lib/stepImport";
import * as jobs from "@/lib/geometryWorker";
import { importedShapesFromStepFile } from "@/lib/stepFileImport";
import { importLylProject } from "@/lib/lylProject";
import { historyStateAt, jumpEditorHistoryState } from "@/lib/editorHistory";
import { clearPendingHistoryMeshRelief, historyMemory, packRelievedHistoryMeshesNow } from "@/lib/historyMeshRelief";
import type { WorkplaneShape } from "@/types/layerling";

const host = globalThis as typeof globalThis & { gc(): void; meshCounts(): Record<string, number> };
const box = (x = 0): WorkplaneShape => ({
  id: String(x), name: "Block", kind: "box", x, z: 0, color: "#3366cc",
  width: 20, depth: 20, height: 20, size: 20, rotation: 0,
});
const pause = (ms = 120) => new Promise(resolve => setTimeout(resolve, ms));
const collect = async () => { host.gc(); await pause(); host.gc(); await pause(); };

type EdgeProbe = { handles: number; capacity: number; edges: number; faces: number };
async function edgeSession(record: (stage: string, extra: object) => Promise<void>) {
  const worker = new Worker(new URL("../../apps/web/src/workers/cadModifier.worker.ts", import.meta.url), { type: "module" });
  let requestId = 0;
  function ask(request: object) {
    return new Promise<{ probe: EdgeProbe; ids: number[]; triangles: number }>((resolve, reject) => {
      const id = ++requestId;
      const timer = setTimeout(() => reject(Error("Missing edge reply")), 30000);
      worker.onerror = e => { clearTimeout(timer); reject(Error(e.message)); };
      worker.onmessage = ({ data }) => {
        if (data.requestId === id) {
          if (data.type === "error") { clearTimeout(timer); reject(Error(data.message)); return; }
          ids = data.selectableEdgeIds ?? [];
          triangles = data.triangleCount ?? 0;
        } else if (data.probe === id) {
          clearTimeout(timer);
          resolve({ probe: data, ids, triangles });
        }
      };
      let ids: number[] = [], triangles = 0;
      worker.postMessage({ ...request, requestId: id });
    });
  }
  try {
    for (let pass = 0; pass < 3; pass++) {
      const part = { hole: false, primitive: { kind: "box", width: 20 + pass, height: 20, depth: 20 } };
      const ready = await ask({ type: "prepare", parts: [part], sharpAngle: 30 });
      if (!ready.ids.length) throw Error("No edge");
      await record("prepare", ready.probe);
      for (const kind of ["fillet", "chamfer"]) {
        for (let i = 0; i < 10; i++) {
          const { probe, triangles } = await ask({ type: "preview", kind, edgeIds: ready.ids,
            amount: 0.5 + i / 10, quality: "standard", chamferAngle: 45 });
          if (!triangles) throw Error("Empty edge treatment");
          await record(kind, { ...probe, triangles });
        }
      }
    }
    await record("dispose", (await ask({ type: "dispose" })).probe);
  } finally {
    worker.terminate();
  }
}

export async function measure() {
  const rows: object[] = [];
  const memory = async () => (await fetch("/memory")).json();
  diagnostics.start(() => ({ ...kernelMetrics(), ...jobs.geometryWorkerMetrics() }), 60_000);
  let readStats: () => object = () => ({});
  async function record(stage: string, extra = {}) {
    diagnostics.sample(stage);
    rows.push({ stage, ...diagnostics.report().current, ...host.meshCounts(), ...readStats(), ...extra, ...await memory() });
  }
  await memory();
  await collect();
  await record("empty");
  const runtime = await getManifoldRuntime();
  const brep = await loadBrepWithOcct();
  readStats = brep.getDisposalStats;
  const cad = occtKernel()!;
  await collect();
  await record("loaded");
  for (let i = 1; i <= 100; i++) {
    const mark = cad.checkpoint();
    const before = cad.shapeCount;
    try {
      const a = cad.makeBox(20, 20, 20);
      const b = cad.makeBoxFromCorners({ x: 5, y: 5, z: 5 }, { x: 25, y: 25, z: 25 });
      for (const solid of [cad.fuse(a, b), cad.common(a, b), cad.cut(a, b)]) {
        if (!cad.tessellate(solid).indices.length) throw Error("Empty tessellation");
      }
    } finally {
      const temporary = cad.shapeCount - before;
      cad.releaseSince(mark);
      if (cad.shapeCount !== before) throw Error("Arena mismatch");
      if (i % 20 === 0) await record("booleans", { i, temporary });
    }
  }
  for (const segments of [32, 128, 256, 32]) {
    const handles = new Set<InstanceType<typeof runtime.Manifold>>();
    const own = (m: InstanceType<typeof runtime.Manifold>) => { handles.add(m); return m; };
    let created = 0, deleted = 0, meshBytes = 0;
    for (let i = 0; i < 5; i++) {
      try {
        const a = own(runtime.Manifold.sphere(10, segments));
        const b = own(a.translate([5, 0, 0]));
        for (const result of [own(a.add(b)), own(a.intersect(b)), own(a.subtract(b))]) {
          const mesh = result.getMesh();
          if (!mesh.triVerts.length) throw Error("Empty Manifold mesh");
          meshBytes += mesh.triVerts.byteLength + mesh.vertProperties.byteLength;
        }
      } finally {
        created += handles.size;
        for (const m of handles) { m.delete(); deleted++; }
        handles.clear();
      }
    }
    await collect();
    await record("manifold", { segments, created, deleted, meshBytes });
  }
  await edgeSession(record);
  await collect();
  await record("edge-exit");
  for (let i = 0; i < 20; i++) {
    const step = await exportShapesToStep([box()]);
    if (step.exportedCount !== 1) throw Error("STEP export");
    const afterExport = cad.shapeCount;
    await importedShapeFromStep("block.step", await step.blob.arrayBuffer());
    await record("page-step", { i, afterExport });
  }
  await collect();
  await record("page-gc");
  for (let i = 0; i < 20; i++) {
    const step = await jobs.exportShapesToStepOffThread([box()]);
    if ((await jobs.importedShapesFromStepOffThread("block.step", await step.blob.arrayBuffer())).shapes.length !== 1) throw Error("STEP import");
    await record("worker-step", { i });
  }
  await collect();
  await record("worker-gc");
  for (let i = 1; i <= 10; i++) {
    const step = await jobs.exportShapesToStepOffThread([box()]);
    const result = await importedShapesFromStepFile("assembly.step", await step.blob.arrayBuffer());
    if (result.shapes.length !== 1) throw Error("Missing assembly");
    await record("page-xcaf", { i });
  }
  for (let i = 1; i <= 5; i++) {
    const failed = await jobs.importedShapesFromStepOffThread("invalid.step", new ArrayBuffer(12))
      .then(() => false, () => true);
    if (!failed) throw Error("Expected an invalid STEP error");
  }
  await record("invalid-step");
  const recovered = await jobs.exportShapesToStepOffThread([box()]);
  if (recovered.exportedCount !== 1) throw Error("Worker recovery failed");
  await record("recovery");
  const group = (signal?: AbortSignal) => jobs.buildGroupedShapeOffThread([box(), { ...box(8), kind: "cylinder", sides: 96, hole: true }], 100000, signal);
  for (let i = 0; i < 40; i++) {
    if (!(await group()).group) throw Error("Missing Boolean result");
  }
  await record("groups");
  for (let i = 1; i <= 3; i++) {
    const controller = new AbortController();
    void group(controller.signal);
    // Start with a warm worker. Wait for the pending map so abort exercises the queued request.
    for (let n = 0; n < 20 && !jobs.geometryWorkerMetrics().workerPending; n++) await Promise.resolve();
    if (!jobs.geometryWorkerMetrics().workerPending) throw Error("Cancellation missed queue");
    controller.abort();
    await collect();
    await record("cancel", { i });
    if (!(await group()).group) throw Error("Failed worker restart");
    await record("restart", { i });
  }
  if (!jobs.releaseIdleGeometryWorker()) throw Error("Expected idle worker");
  clearUnplacedMeshCache();
  await collect();
  await record("idle-release");
  for (let i = 1; i <= 72; i++) {
    meshForShape({ ...box(), kind: "sphere", steps: 96, width: 20 + i });
    if (i % 12 === 0) {
      await collect();
      await record("replace", { i });
    }
  }
  clearUnplacedMeshCache();
  await collect();
  await record("cache-cleared");
  const { expected, sha256 } = await (await fetch("/expected.json")).json();
  async function digest(buffer: ArrayBuffer) {
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", buffer)), b => b.toString(16).padStart(2, "0")).join("");
  }
  async function openArchive() {
    const bytes = await (await fetch("/fixture.lyl")).arrayBuffer();
    if (await digest(bytes) !== sha256 || expected.length !== 21) throw Error("Wrong package");
    const project = await importLylProject(bytes);
    let entries = project.history, index = project.historyIndex;
    if (entries.length !== 21 || index !== 20) throw Error("History missing");
    function totals() {
      const buffers: ArrayBufferView[] = [];
      return { ...historyMemory(entries, index, buffers), bufferBytes: uniqueBufferBytes(buffers) };
    }
    await collect();
    await record("opened", totals());
    for (const direction of [-1, 1]) {
      const start = performance.now();
      for (let i = 0; i < 20; i++) {
        ({ entries, index } = jumpEditorHistoryState(entries, index, index + direction));
        const shape = historyStateAt(entries, index)!.shapes[0];
        if (shape.x !== expected[index].x || shape.importedMesh?.triangleCount !== 500000) throw Error("Navigation mismatch");
      }
      await record(direction < 0 ? "undo" : "redo", { ms: performance.now() - start, ...totals() });
    }
    packRelievedHistoryMeshesNow();
    await collect();
    await record("packed", totals());
  }
  for (let i = 0; i < 2; i++) {
    await openArchive();
    clearPendingHistoryMeshRelief();
    clearUnplacedMeshCache();
    await collect();
    await record("closed", { i });
  }
  await pause(1000);
  await collect();
  await record("settled");
  // A disposable end-of-session control. Do not retain the targets or change real STEP cleanup.
  function controls(dispose: boolean) {
    return Array.from({ length: 12 }, () => {
      const solid = brep.box(10, 10, 10);
      if (dispose) solid.delete();
      return new WeakRef(solid);
    });
  }
  const released = controls(true);
  const implicit = controls(false);
  await pause();
  await collect();
  await pause(1000);
  await collect();
  await record("control", {
    releasedAlive: released.filter(ref => ref.deref()).length,
    implicitAlive: implicit.filter(ref => ref.deref()).length,
  });
  diagnostics.stop();
  if (diagnostics.report().failures) throw Error("Failed diagnostics sample");
  return { rows, sha256, agent: navigator.userAgent };
}
