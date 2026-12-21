import { importLylProject, type LylRestoredProject } from "@/lib/lylProject";
import { historyStateAt, jumpEditorHistoryState } from "@/lib/editorHistory";
import { buildImportedMeshGeometry } from "@/lib/importedMeshDisplay";
import { packRelievedHistoryMeshesNow } from "@/lib/historyMeshRelief";

const host = globalThis as typeof globalThis & { gc(): void; reopenMark: (stage: string) => void };
const heap = () => (performance as Performance & { memory: { usedJSHeapSize: number } }).memory.usedJSHeapSize;
const pause = () => new Promise(resolve => setTimeout(resolve, 100));
async function digest(bytes: ArrayBuffer) {
  const result = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(result), x => x.toString(16).padStart(2, "0")).join("");
}

export async function measure() {
  const { expected, sha256 } = await (await fetch("/expected.json")).json();
  const bytes = await (await fetch("/fixture.lyl")).arrayBuffer();
  if (await digest(bytes) !== sha256 || expected.length !== 21) throw Error("Unexpected fixture");
  const opens = [];
  let project: LylRestoredProject | undefined;
  for (let n = 0; n < 3; n++) {
    project = undefined;
    const peaks: Record<string, number> = {};
    host.reopenMark = stage => { peaks[stage] = Math.max(peaks[stage] ?? 0, heap()); };
    const timer = setInterval(() => host.reopenMark("timer"), 25);
    const start = performance.now();
    project = await importLylProject(bytes);
    const load = performance.now() - start;
    host.reopenMark("loaded");
    const mesh = project.shapes[0].importedMesh!;
    if (project.history.length !== 21 || project.historyIndex !== 20 || mesh.triangleCount !== 500000) throw Error("Missing state");
    const geometry = buildImportedMeshGeometry(mesh);
    const ready = performance.now() - start;
    if (geometry.getAttribute("position").count !== 1500000) throw Error("Missing display");
    host.reopenMark("display");
    geometry.dispose();
    clearInterval(timer);
    opens.push({ load, ready, peaks, peak: Math.max(...Object.values(peaks)) });
    await pause();
  }
  if (!project) throw Error("Missing design");
  await fetch("/opened");
  packRelievedHistoryMeshesNow();
  await pause();
  host.gc();
  host.gc();
  const retained = heap();
  let entries = project.history, index = project.historyIndex;
  const navigation = [];
  for (const direction of [-1, 1, -1, 1]) {
    const times = [];
    for (let i = 0; i < 20; i++) {
      const start = performance.now();
      const next = jumpEditorHistoryState(entries, index, index + direction);
      entries = next.entries;
      index = next.index;
      const shape = historyStateAt(entries, index)!.shapes[0];
      if (shape.x !== expected[index].x || shape.importedMesh!.positions.length !== 4500000) throw Error("Navigation mismatch");
      times.push(performance.now() - start);
    }
    navigation.push(times);
  }
  for (let i = 0; i < entries.length; i++) {
    const shape = historyStateAt(entries, i)!.shapes[0];
    const mesh = shape.importedMesh!;
    if (shape.x !== expected[i].x || await digest(Float64Array.from(mesh.positions).buffer) !== expected[i].positions ||
        (mesh.normals ? await digest(Float64Array.from(mesh.normals).buffer) : null) !== expected[i].normals) {
      throw Error("Geometry mismatch at " + i);
    }
  }
  return { sha256, opens, retained, navigation, agent: navigator.userAgent };
}
