// Vite-only probe for cache ownership across an in-place project change.
import type { PaintStroke } from "@/lib/paint";
import type { PaintedMesh } from "@/lib/paintMesh";
import type { WorkplaneShape } from "@/types/layerling";
import { block, digest, paint, tick } from "./renderPage";
import { flushSync } from "react-dom";

type Editor = NonNullable<ReturnType<typeof paint.editors.get>> & {
  togglePaint(): void;
  addPaintStroke(stroke: PaintStroke): Promise<void>;
  paintTool: unknown;
};
const current = () => paint.editors.get("a") as Editor;
const fill: PaintStroke = {
  mode: "fill", size: [20, 20, 20], point: [0, 20, 0],
  normal: [0, 1, 0], color: "#00ff00", angle: 20,
};

export function paintedState() {
  const entries = (paint as typeof paint & { entries(): { painted: PaintedMesh }[] }).entries();
  const arrays = new Set<unknown>();
  let bytes = 0, faces = 0;
  for (const {painted} of entries) {
    for (const list of [painted.vertices, painted.faces]) {
      if (!arrays.has(list)) bytes += list.length * 3 * 8;
      arrays.add(list);
    }
    faces += painted.faces.length;
  }
  return { entries: entries.length, bytes, faces, hits: paint.counts.paintedHit ?? 0,
    misses: paint.counts.paintedMiss ?? 0 };
}

export async function editPaint(draw: (key: string, action: () => void, capture?: string) => Promise<void>, i: number) {
  flushSync(() => current().setSelectedIds(["paint"]));
  await tick();
  flushSync(() => current().togglePaint());
  await tick();
  if (!current().paintTool) throw Error("Paint tool failed to open");
  const before = current().historyIndex;
  await current().addPaintStroke(fill);
  await tick();
  flushSync(() => current().togglePaint());
  await tick();
  const {paintedBodyMesh} = await import("@/lib/paintMesh");
  function check(index: number, color: string) {
    const body = current().shapes.find(s => s.id === "paint")!;
    if (current().historyIndex !== index || !paintedBodyMesh(body)?.colors.includes(color)) {
      throw Error("Paint/history mismatch " + color + " " + current().historyIndex + " expected " + index);
    }
  }
  check(before + 1, "#00ff00");
  await draw("paintFrame", () => {}, "green" + i);
  await draw("paintUndo", current().undo);
  check(before, "#ff0000");
  await draw("paintRedo", current().redo, "redo" + i);
  check(before + 1, "#00ff00");
  // Invoke a callback saved while the tool was open, after cancelling it.
  flushSync(() => current().togglePaint());
  await tick();
  if (!current().paintTool) throw Error("Cannot start cancellation test");
  const stale = current().addPaintStroke;
  flushSync(() => current().togglePaint());
  await tick();
  await stale({...fill, color: "#0000ff"});
  await tick();
  check(before + 1, "#00ff00");
  if (current().paintTool) throw Error("Tool stayed open");
}

// Retain only the input shapes, like history. A new project must not need
// the outgoing painted results to reconstruct exactly the same face colours.
export function sphereBatch() {
  const shapes: WorkplaneShape[] = Array.from({length: 4}, (_, n) => ({
    ...block, kind: "sphere", steps: 64, width: 20 + n, paint: [{...fill, size: [20+n,20,20]}],
  }));
  return async () => {
    const { paintedBodyMesh } = await import("@/lib/paintMesh");
    const hashes: string[] = [];
    const before = paintedState();
    let ms = 0;
    for (const shape of shapes) {
      const start = performance.now();
      const mesh = paintedBodyMesh(shape)!;
      ms += performance.now() - start;
      if (!mesh.colors.includes(fill.color!)) throw Error("Unpainted sphere");
      const values = new Float64Array((mesh.vertices.length + mesh.faces.length) * 3);
      let offset = 0;
      for (const list of [mesh.vertices, mesh.faces]) {
        for (const triple of list) { values.set(triple, offset); offset += 3; }
      }
      hashes.push(await digest(values.buffer), await digest(new TextEncoder().encode(JSON.stringify(mesh.colors)).buffer));
    }
    const after = paintedState();
    return { ms, hashes, hits: after.hits - before.hits, misses: after.misses - before.misses };
  };
}
