import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { expect, it } from "vitest";
import { editorHistoryEntry, historyStateAt } from "@/lib/editorHistory";
import { HISTORY_RELIEF_MIN_NUMBERS, historyMemory, isHistoryMeshStandIn, packRelievedHistoryMeshesNow } from "@/lib/historyMeshRelief";
import { exportLylProject, importLylProject, type LylProjectDocumentV1 } from "@/lib/lylProject";
import { sha256Hex } from "@/lib/projectAssets";
import { objectResourceSignature } from "@/lib/resourceSignature";
import { importedShapeFromTriangleSoup } from "@/lib/stlImport";
import { DEFAULT_SNAP_GRID, DEFAULT_WORKPLANE_WORKSPACE } from "@/lib/workplaneSettings";

const defaults = {
  projectName: "Undo", createdAt: 1, modifiedAt: 2, assets: [],
  workspace: DEFAULT_WORKPLANE_WORKSPACE, snapGrid: DEFAULT_SNAP_GRID, placementElevation: 0,
};

async function fixture(sharedWithCurrent: boolean) {
  const index = sharedWithCurrent ? 9 : 8;
  const small = importedShapeFromTriangleSoup("triangle.stl", [0, 0, 0, 4, 3, 0, 0, 4, 2], undefined);
  const values = [-0, Number.MIN_VALUE, Math.PI, 4, 3, 0, 0, 4, 2];
  const positions = Array.from({ length: HISTORY_RELIEF_MIN_NUMBERS }, (_, i) => values[i % 9]);
  const mesh = { ...small.importedMesh!, positions, triangleCount: positions.length / 9, normals: undefined };
  const history = Array.from({ length: index + 1 }, (_, i) =>
    editorHistoryEntry([{ ...small, x: i, importedMesh: i < 2 || i === 9 ? mesh : small.importedMesh }], []));
  const bytes = await exportLylProject({ ...defaults, shapes: history[index].shapes, history, historyIndex: index });
  return { bytes, positions };
}

it("keeps cold shared coordinates binary through hydration and restores exact arrays before and after idle packing", async () => {
  const { bytes } = await fixture(true);
  const current = await importLylProject(bytes);
  expect(current.history[0].shapes[0].importedMesh).toBe(current.shapes[0].importedMesh);
  expect(isHistoryMeshStandIn(current.shapes[0].importedMesh)).toBe(false);
  const { bytes: cold, positions } = await fixture(false);
  for (const pack of [false, true]) {
    const opened = await importLylProject(cold);
    expect(opened.history).toHaveLength(9);
    const mesh = opened.history[0].shapes[0].importedMesh!;
    expect(mesh).toBe(opened.history[1].shapes[0].importedMesh);
    expect(isHistoryMeshStandIn(mesh)).toBe(true);
    const buffers: ArrayBufferView[] = [];
    historyMemory(opened.history, 8, buffers);
    expect(buffers.some(view => view instanceof Float64Array && view.length === positions.length)).toBe(true);
    if (pack) packRelievedHistoryMeshesNow();
    const restored = historyStateAt(opened.history, 0)!.shapes[0].importedMesh!;
    expect(Array.isArray(restored.positions)).toBe(true);
    expect(restored.positions.every((v, i) => Object.is(v, positions[i]))).toBe(true);
    expect(objectResourceSignature(mesh)).toEqual(objectResourceSignature({ ...restored }));
    const saved = await exportLylProject({ ...defaults, ...opened });
    const again = await importLylProject(saved);
    expect(again.history.map(entry => entry.fingerprint)).toEqual(opened.history.map(entry => entry.fingerprint));
    packRelievedHistoryMeshesNow();
  }
}, 30000);

it("validates cold coordinates during import even when their archive hash is correct", async () => {
  const { bytes } = await fixture(false);
  const files = unzipSync(bytes);
  const doc: LylProjectDocumentV1 = JSON.parse(strFromU8(files["project.json"]));
  const asset = doc.assets.find(item => item.kind === "derived-mesh" && item.byteLength > 1_000_000)!;
  const data = files[asset.path];
  new DataView(data.buffer, data.byteOffset).setFloat64(data.byteLength - 8, NaN, true);
  asset.sha256 = await sha256Hex(data);
  files["project.json"] = strToU8(JSON.stringify(doc));
  await expect(importLylProject(zipSync(files))).rejects.toThrow(/invalid coordinate/);
}, 30000);
