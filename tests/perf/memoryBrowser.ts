import { Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { takePreparedImportedMeshGeometry } from "@/lib/importedMeshDisplay";
import { importedShapeFromStl } from "@/lib/stlImport";
import { ballStl } from "./ballFixture";
import { diagnostics } from "@/lib/memoryDiagnostics";
import { memorySnapshot } from "@/lib/memorySnapshot";
import { importedShapeFromStlOffThread, checkClearanceOffThread, geometryWorkerMetrics } from "@/lib/geometryWorker";
import { editorHistoryEntry, appendEditorHistorySnapshot, jumpEditorHistoryState, historyStateAt, type EditorHistoryState } from "@/lib/editorHistory";
import { packRelievedHistoryMeshesNow } from "@/lib/historyMeshRelief";
import { exportLylProject, importLylProject } from "@/lib/lylProject";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";
import { openProjectShapesDatabase, findNewerRevision, PROJECT_SHAPES_STORE_NAME } from "@/lib/projectShapesDb";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function autosave(lylPackage: Uint8Array, revision: number) {
  const db = await openProjectShapesDatabase(indexedDB, {
    raiseAllowed: () => true, proceed: () => true, failed: () => { throw new Error("DB upgrade failed"); },
  });
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(PROJECT_SHAPES_STORE_NAME, "readwrite");
      const store = tx.objectStore(PROJECT_SHAPES_STORE_NAME);
      findNewerRevision(store, "ball", revision, newer => {
        if (newer) tx.abort();
        else store.put({ id: "ball", revision, lylPackage, updatedAt: Date.now() });
      }, () => tx.abort());
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error ?? new Error("write aborted"));
    });
  } finally {
    db.close();
  }
}

async function reopen(revision: number, expected: number) {
  const db = await openProjectShapesDatabase(indexedDB);
  try {
    const record = await new Promise<{ revision: number; lylPackage: Uint8Array }>((resolve, reject) => {
      const request = db.transaction(PROJECT_SHAPES_STORE_NAME).objectStore(PROJECT_SHAPES_STORE_NAME).get("ball");
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    assert(record.revision === revision, "wrong revision");
    const restored = await importLylProject(record.lylPackage);
    assert(restored.shapes[0].importedMesh?.positions[0] === expected, "coordinate changed");
  } finally {
    db.close();
  }
}

async function run() {
  const query = new URLSearchParams(location.search);
  const triangles = Number(query.get("triangles"));
  const enabled = query.get("enabled") === "true";
  const input = ballStl(triangles);
  const checksum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", input)), b => b.toString(16).padStart(2, "0")).join("");
  let state: EditorHistoryState = { entries: [], index: 0 };
  let view: { scene: Scene; renderer: WebGLRenderer } | undefined;
  const read = () => ({ ...memorySnapshot(state.entries, state.index, view), ...geometryWorkerMetrics() });
  if (enabled) diagnostics.start(() => memorySnapshot(state.entries, state.index, view), 1000, geometryWorkerMetrics);
  const durations: Record<string, number> = {};
  async function time<T>(name: string, task: () => T | Promise<T>) {
    const start = performance.now();
    const result = await task();
    durations[name] = performance.now() - start;
    diagnostics.sample(name, durations[name]);
    return result;
  }
  const imported = await time("import", () => importedShapeFromStlOffThread("ball.stl", input));
  const shape = { ...imported, id: "ball" };
  assert(geometryWorkerMetrics().workerReady, "geometry worker fell back to page");
  const mesh = shape.importedMesh!;
  assert(mesh.triangleCount === new DataView(input).getUint32(80, true), "wrong triangle count");
  state.entries.push(editorHistoryEntry([shape], [], [], undefined, 1));
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("webgl2");
  if (context) {
    await time("firstFrame", () => {
      const geometry = takePreparedImportedMeshGeometry(mesh);
      assert(geometry, "missing prepared display");
      const renderer = new WebGLRenderer({ canvas, context });
      renderer.setSize(1440, 900);
      const scene = new Scene();
      scene.add(new Mesh(geometry, new MeshBasicMaterial()));
      const camera = new PerspectiveCamera(60, 1.6, 1, 500);
      camera.position.z = 180;
      renderer.render(scene, camera);
      assert(renderer.info.render.triangles === mesh.triangleCount, "wrong display count");
      view = { scene, renderer };
    });
  }
  await time("moves", () => {
    for (let i = 1; i <= 10; i++) {
      state = appendEditorHistorySnapshot(state.entries, state.index, editorHistoryEntry([{ ...shape, x: shape.x + i }], [], [], undefined, i + 1));
    }
    assert(state.index === 10, "missing move");
  });
  await time("replacements", () => {
    for (let i = 1; i <= 10; i++) {
      const positions = mesh.positions.slice();
      positions[0] += i * 0.001;
      const importedMesh = { ...mesh, positions, sourceFormat: "json" as const };
      state = appendEditorHistorySnapshot(state.entries, state.index, editorHistoryEntry([{ ...shape, importedMesh }], [], [], undefined, i + 11));
    }
    assert(state.index === 20, "missing edit");
  });
  await time("packing", () => packRelievedHistoryMeshesNow());
  await new Promise(resolve => setTimeout(resolve, 0));
  await time("undoRedo", () => {
    for (const direction of [-1, 1]) for (let i = 0; i < 10; i++) {
      state = jumpEditorHistoryState(state.entries, state.index, state.index + direction);
      if (state.index === 10) diagnostics.sample("undone");
      const value = historyStateAt(state.entries, state.index)!.shapes[0].importedMesh!.positions[0];
      assert(value === mesh.positions[0] + (state.index - 10) * 0.001, "undo mismatch");
    }
  });
  const save = () => exportLylProject({
    projectName: "ball", createdAt: 1, modifiedAt: 2, shapes: state.entries[state.index].shapes,
    history: state.entries, historyIndex: state.index, assets: [], workspace: DEFAULT_WORKPLANE_WORKSPACE,
    snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0, compressionLevel: 1,
  });
  const bytes = (await time("coldExport", save)).byteLength;
  for (let i = 1; i <= 2; i++) assert((await time("warmExport" + i, save)).byteLength === bytes, "size changed");
  for (let i = 1; i <= 2; i++) await time("autosave" + i, async () => autosave(await save(), i));
  if (view) {
    const object = view.scene.children[0] as Mesh;
    object.geometry.dispose();
    (object.material as MeshBasicMaterial).dispose();
    view.renderer.dispose();
    view = undefined;
  }
  state = { entries: [], index: 0 };
  for (let i = 1; i <= 3; i++) await time("reopen" + i, () => reopen(2, mesh.positions[0] + 0.01));
  const small = importedShapeFromStl("small.stl", ballStl(400));
  await time("burst", async () => {
    const controller = new AbortController();
    const jobs = Array.from({ length: 8 }, (_, i) => checkClearanceOffThread([small], {}, i % 2 ? controller.signal : undefined));
    await Promise.resolve();
    assert(geometryWorkerMetrics().workerPending === 8, "burst did not queue");
    controller.abort();
    assert(geometryWorkerMetrics().workerPending === 4, "cancel failed");
    await Promise.all(jobs.filter((_, i) => i % 2 === 0));
    assert(geometryWorkerMetrics().workerPending === 0 && geometryWorkerMetrics().workerReady, "worker failed");
  });
  diagnostics.stop();
  return { jsHeapBytes: diagnostics.report().highWater.jsHeapBytes ?? null, webgl: !!context, viewport: [innerWidth, innerHeight, devicePixelRatio], userAgent: navigator.userAgent, isolated: crossOriginIsolated, triangles, actual: mesh.triangleCount,
    checksum, enabled, durations, bytes, final: read(), diagnostics: diagnostics.report() };
}

run().then(result => ({ result }), error => ({ error: String(error) + "\n" + error?.stack }))
  .then(data => fetch("/result", { method: "POST", body: JSON.stringify(data) }));
