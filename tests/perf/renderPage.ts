import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import type { ThreeState } from "@/components/workplane/ViewportOverlays";
import type { WorkplaneShape } from "@/types/layerling";
import "@/app/globals.css";

type Editor = {
  setShapes(shapes: WorkplaneShape[]): void;
  setSelectedIds(ids: string[]): void;
  historyIndex: number;
  shapes: WorkplaneShape[];
  undo(): void;
  redo(): void;
  splitSession: unknown;
  openSplit(mode: "split"): void;
  cancelSplit(): void;
};

const stage = (s: string) => fetch("/stage?" + encodeURIComponent(s));
const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const paint = {
  views: new Set<ThreeState>(), editors: new Map<string,Editor>(), evicted: 0, pruned: 0, lost: 0,
  counts: {} as Record<string,number>,
  count(key: string, yes: boolean) { key += yes ? "Hit" : "Miss"; this.counts[key] = (this.counts[key] ?? 0) + 1; },
} as {
  views: Set<ThreeState>;
  editors: Map<string, Editor>;
  counts: Record<string,number>;
  evicted: number;
  pruned: number;
  lost: number;
  count(key:string, yes:boolean):void;
  cpu():object;
  shared(): number[][];
  painted():number;
  release():{ scenes:number; pending:number };
};
Object.assign(globalThis, { paint });
window.onerror = (e, src, line, col, err) => { void stage(String(e)+err?.stack?.slice(0,300)); };
const block: WorkplaneShape = { id:"block", name:"Block", kind:"box", x:0, z:0, color:"#3366cc", width:20, height:20, depth:20, rotation:0, size:20 };
const host = globalThis as typeof globalThis & { gc(): void };
const heap = () => (performance as any).memory.usedJSHeapSize;
const collect = async () => { await pause(80); host.gc(); await pause(80); host.gc(); await pause(80); };
const tick = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
async function digest(bytes: ArrayBuffer) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), x => x.toString(16).padStart(2,"0")).join("");
}

function watchGl() {
  const totals = { uploads:0, bytes:0, buffers:0, deleted:0, textures:0, deletedTextures:0 };
  const proto = WebGL2RenderingContext.prototype as any;
  for (const key of ["bufferData","createBuffer","deleteBuffer","createTexture","deleteTexture"]) {
    const original = proto[key];
    proto[key] = function(...args: any[]) {
      if (key === "bufferData") {
        totals.uploads++;
        totals.bytes += args[1]?.byteLength ?? args[1] ?? 0;
      } else if (key === "createBuffer") totals.buffers++;
      else if (key === "deleteBuffer") totals.deleted++;
      else if (key === "createTexture") totals.textures++;
      else totals.deletedTextures++;
      return original.apply(this,args);
    };
  }
  return totals;
}

export async function measure() {
  await fetch("/memory");
  const glStats = watchGl();
  const { LayerlingEditor } = await import("@/components/LayerlingEditor");
  const { memorySnapshot } = await import("@/lib/memorySnapshot");
  const { renderFrame } = await import("@/components/workplane/renderFrame");
  const { normalizePaintStroke } = await import("@/lib/paint");
  const { meshForShape, clearUnplacedMeshCache } = await import("@/lib/editorMeshCore");
  const frames: Record<string,number[]> = {};
  const pixels: Record<string,string> = {};
  const rows: object[] = [];
  const view = () => [...paint.views][0];
  const editor = () => paint.editors.get("a")!;
  const snapshot = async (name:string) => {
    const v = view();
    const { rendererGeometries, rendererTextures, geometryAttributeBytesEstimate, triangles } = memorySnapshot([],0,v);
    const row = { name, heap:heap(), rendererGeometries, rendererTextures, geometryAttributeBytesEstimate, triangles,
      ...paint.release(), shared:paint.shared(), ...paint.cpu(), painted:paint.painted(), pruned:paint.pruned, evicted:paint.evicted,
      counts:{...paint.counts}, gl:{...glStats, lost:paint.lost}, ...await (await fetch("/memory")).json() };
    rows.push(row);
    await stage(name);
  };
  const frame = async (name:string, action:()=>void, capture=false) => {
    const start = performance.now();
    flushSync(action);
    await tick();
    const v = view();
    renderFrame(v);
    const gl = v.renderer.getContext();
    const data = new Uint8Array(capture ? gl.drawingBufferWidth*gl.drawingBufferHeight*4 : 4);
    gl.readPixels(0,0,capture ? gl.drawingBufferWidth : 1,capture ? gl.drawingBufferHeight : 1,gl.RGBA,gl.UNSIGNED_BYTE,data);
    if (gl.isContextLost() || gl.getError()) throw Error("GL failure " + name);
    if (capture) {
      if (new Set(data).size < 16) throw Error("Blank " + name);
      pixels[name] = await digest(data.buffer);
    } else (frames[name] ??= []).push(performance.now()-start);
  };
  async function mount(projectId:string, initialShapes:WorkplaneShape[], extra={}) {
    const el = document.body.appendChild(document.createElement("div"));
    el.style.cssText = "position:fixed;inset:0";
    const root = createRoot(el);
    flushSync(() => root.render(createElement<NonNullable<Parameters<typeof LayerlingEditor>[0]>>(LayerlingEditor, { projectId, initialShapes, ...extra })));
    await pause(700);
    await tick();
    return () => { root.unmount(); el.remove(); };
  }
  const painted: WorkplaneShape = { ...block, id:"paint", x:-32, paint:[normalizePaintStroke({mode:"fill", size:[20,20,20], color:"#ff0000", point:[0,20,0],normal:[0,1,0]})!] };
  const shapes: WorkplaneShape[] = [block, painted, {...block, id:"rule", kind:"ruler", width:80, depth:10, height:2, z:35}];
  let close = await mount("a", shapes);
  const backend = (() => {
    const gl = view().renderer.getContext();
    return [gl.getParameter(gl.getExtension("WEBGL_debug_renderer_info")!.UNMASKED_RENDERER_WEBGL),gl.drawingBufferWidth,gl.drawingBufferHeight];
  })();
  await frame("initial",()=>{},true);
  await snapshot("initial");
  let other = await mount("b", shapes);
  await snapshot("both");
  other();
  other = () => {};
  await pause(100);
  await frame("survivor",()=>{},true);
  await snapshot("survivor");
  for (let i=0;i<6;i++) await frame("selection",()=>editor().setSelectedIds(i%2 ? ["block"] : []));
  await frame("preview",()=>editor().openSplit("split"));
  if (!editor().splitSession) throw Error("No split preview");
  await frame("split",()=>{},true);
  await frame("cancel",()=>editor().cancelSplit());
  if (editor().splitSession) throw Error("Preview remained open");
  for (let i=0;i<8;i++) await frame("placement",()=>editor().setShapes([{...block,x:i},...shapes.slice(1)]));
  for (let i=0;i<8;i++) await frame("camera",()=> {
    const v=view();
    v.camera.position.x += 2;
    v.camera.zoom *= 1.01;
    v.camera.updateProjectionMatrix();
    v.controls.update();
  });
  for (let i=0;i<8;i++) {
    await frame("resize",()=>editor().setShapes([{ ...block, width:22+i%4 }, ...shapes.slice(1)]));
  }
  await snapshot("edits");
  clearUnplacedMeshCache();
  await collect();
  await snapshot("clean");
  const cold:number[] = [], warm:number[] = [];
  const meshChecks:string[] = [];
  async function mesh(i:number, hit:boolean) {
    const t = performance.now();
    const data = meshForShape({...block, kind:"sphere", width:20+i, steps:96, x:hit ? 4 : 0});
    (hit ? warm : cold).push(performance.now()-t);
    if (data.faces.length !== 36480) throw Error("Unexpected faces "+data.faces.length);
    if (i === 71) {
      const buffer = new Float64Array(3*(data.vertices.length + data.faces.length));
      let offset = 0;
      for (const list of [data.vertices, data.faces]) {
        for (const triple of list) { buffer.set(triple,offset); offset += 3; }
      }
      meshChecks.push(await digest(buffer.buffer));
    }
  }
  for (let i=0;i<72;i++) {
    await mesh(i,false);
    await mesh(i,true);
    if ((i+1)%24===0) await snapshot("spheres"+(i+1));
  }
  await collect();
  await snapshot("retained");
  clearUnplacedMeshCache();
  await collect();
  await snapshot("cleared");
  close();
  close = () => {};
  await collect();
  await snapshot("closed");
  const { expected, sha256 } = await (await fetch("/expected.json")).json();
  const load = async () => {
    const { importLylProject } = await import("@/lib/lylProject");
    const bytes = await (await fetch("/fixture.lyl")).arrayBuffer();
    if (await digest(bytes) !== sha256 || expected.length !== 21) throw Error("Fixture mismatch");
    const project = await importLylProject(bytes);
    if (project.history.length !== 21 || project.historyIndex !== 20) throw Error("History missing");
    return mount("a", project.shapes, { initialHistory:project.history, initialHistoryIndex:20 });
  };
  close = await load();
  await frame("opened",()=>{},true);
  await snapshot("opened");
  async function check(i:number) {
    const { historyIndex, shapes } = editor();
    const { x, importedMesh:m } = shapes[0];
    if (historyIndex !== i || x !== expected[i].x || !m || m.triangleCount !== 500000 ||
      await digest(Float64Array.from(m.positions).buffer) !== expected[i].positions ||
      (m.normals ? await digest(Float64Array.from(m.normals).buffer) : null) !== expected[i].normals) {
      throw Error("Wrong history state " + i + " got " + historyIndex);
    }
  }
  await check(20);
  for (const dir of [-1,1]) {
    for (let n=1;n<=20;n++) {
      await frame(dir < 0 ? "undo":"redo",dir < 0 ? editor().undo:editor().redo);
      if (n === 2 && dir < 0) {
        await snapshot("beforeSweep");
        await pause(1800);
        await snapshot("afterSweep");
      }
      if (dir < 0) await check(20-n);
      else if (editor().historyIndex !== n) throw Error("Missing redo");
    }
    await snapshot(dir < 0 ? "undo":"redo");
  }
  await check(20);
  await pause(1800);
  await frame("restored",()=>{},true);
  await snapshot("idle");
  close();
  close = () => {};
  await pause(200);
  await snapshot("unmounted");
  await collect();
  await snapshot("collected");
  if (paint.views.size || paint.editors.size || paint.release().scenes || paint.release().pending ||
      paint.shared().some(([size]:number[]) => size)) throw Error("Retained viewport resources");
  return { meshChecks, backend, frames, pixels, rows, cold, warm, sha256 };
}

export { paint, block, collect, digest, heap, pause, tick, watchGl };
