// Test-only. Keep observation records weak on both sides of the listener edge.
import { createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import * as THREE from "three";
import type { WorkplaneShape } from "@/types/layerling";
import { paint, block, collect, digest, heap, pause, tick, watchGl } from "./renderPage";

function observe() {
  const renderers: WeakRef<THREE.WebGLRenderer>[] = [];
  type Target = THREE.EventDispatcher<{dispose: unknown}>;
  type Listener = Parameters<Target["addEventListener"]>[1];
  const edges: { owner:number; kind:string; target:WeakRef<Target>; listener:WeakRef<Listener> }[] = [];
  const seen = new WeakMap<Target,WeakSet<Listener>>();
  let drawing = -1;
  const proto = THREE.EventDispatcher.prototype as unknown as {
    addEventListener(this: Target, type: string, listener: Listener): void;
  };
  const add = proto.addEventListener;
  proto.addEventListener = function(type, listener) {
    add.call(this, type, listener);
    if (drawing < 0 || type !== "dispose") return;
    let set = seen.get(this);
    if (!set) seen.set(this, set = new WeakSet());
    if (set.has(listener)) return;
    set.add(listener);
    const kind = "isMaterial" in this ? "material" : "isTexture" in this ? "texture" :
      "isBufferGeometry" in this ? "geometry" : "other";
    edges.push({owner:drawing, kind, target:new WeakRef(this), listener:new WeakRef(listener)});
  };
  function observeRenderer(renderer:THREE.WebGLRenderer) {
    const id = renderers.push(new WeakRef(renderer))-1;
    const render = renderer.render;
    renderer.render = function(scene,camera) {
      const prev = drawing;
      drawing = id;
      try { render.call(this,scene,camera); } finally { drawing = prev; }
    };
  }
  Object.assign(globalThis,{observeRenderer});
  return () => {
    const counts: Record<string, number> = {material:0,geometry:0,texture:0,other:0};
    const byView = renderers.map(()=>0);
    for (const {owner,kind,target,listener} of edges) {
      const fn = listener.deref();
      if (fn && target.deref()?.hasEventListener("dispose",fn)) {
        counts[kind]++;
        byView[owner]++;
      }
    }
    return { counts, byView, registered:edges.length, alive:renderers.filter(r=>r.deref()).length };
  };
}

export async function measure() {
  const cycles = Number(await (await fetch("/session-size")).text());
  const mode = await (await fetch("/cache-mode")).json();
  const switching = mode === "paint" ? await import("./paintSwitch") : null;
  const batches: object[] = [];
  const caches = mode ? await import("./cacheBench") : null;
  const measurements: Awaited<ReturnType<NonNullable<typeof caches>["exerciseMeasurements"]>>[] = [];
  const listeners = observe();
  const glStats = watchGl();
  const { LayerlingEditor } = await import("@/components/LayerlingEditor");
  const { renderFrame } = await import("@/components/workplane/renderFrame");
  const { normalizePaintStroke } = await import("@/lib/paint");
  const { expected, sha256 } = await (await fetch("/expected.json")).json();
  const rows:object[] = [];
  const frames:Record<string,number[]> = {};
  const pixels:Record<string,string> = {};
  const view = () => [...paint.views][0];
  const edit = (id="a") => paint.editors.get(id)!;
  const shapes:WorkplaneShape[] = [block, {...block,id:"paint",x:-32,paint:[normalizePaintStroke({
    mode:"fill",size:[20,20,20],color:"#ff0000",point:[0,20,0],normal:[0,1,0]})!]},
    {...block,id:"rule",kind:"ruler",width:80,depth:10,height:2,z:35}];
  async function sample(i:number,stage:string,closedAt?:number) {
    const elapsed = closedAt ? performance.now()-closedAt : 0;
    const js = heap();
    const memory = await (await fetch("/memory")).json();
    const stats = view()?.renderer.info.memory;
    const row = {i,stage,cache:caches?.cacheState(),painted:switching?.paintedState(),elapsed,js,...memory,...listeners(),...paint.release(), shared:paint.shared(),
      views:paint.views.size, geometries:stats?.geometries,textures:stats?.textures,
      gl:{...glStats,lost:paint.lost}};
    rows.push(row);
    await fetch("/stage?"+encodeURIComponent([i,stage,js,row.alive,JSON.stringify(row.counts)].join(" ")));
    return row;
  }
  async function mount(id:string, initialShapes:WorkplaneShape[], extra={}) {
    const host = document.createElement("div");
    host.style.cssText="position:fixed;inset:0";
    document.body.appendChild(host);
    const root = createRoot(host);
    async function show(projectId:string, list:WorkplaneShape[], props={}) {
      flushSync(()=>root.render(createElement<NonNullable<Parameters<typeof LayerlingEditor>[0]>>(LayerlingEditor,
        {projectId,initialShapes:list,...props})));
      await pause(700);
      await tick();
      if (!edit(projectId)) throw Error("Missing editor "+projectId);
    }
    await show(id,initialShapes,extra);
    return {show,close(){ root.unmount(); host.remove(); }};
  }
  async function draw(name:string,action:()=>void,capture="") {
    const start=performance.now();
    flushSync(action);
    await tick();
    const v=view();
    renderFrame(v);
    const gl=v.renderer.getContext();
    const w=capture?gl.drawingBufferWidth:1, h=capture?gl.drawingBufferHeight:1;
    const bytes=new Uint8Array(w*h*4);
    gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    (frames[name]??=[]).push(performance.now()-start);
    if (gl.isContextLost() || gl.getError()) throw Error("WebGL "+name);
    if(capture){
      if(new Set(bytes).size<16) throw Error("Blank frame");
      pixels[capture]=await digest(bytes.buffer);
    }
  }
  async function small(i:number) {
    const main=await mount("a",shapes);
    await draw("open",()=>{},i===1?"initial":"");
    if(i%5===1) {
      const second=await mount("b",shapes);
      await tick();
      const both=await sample(i,"both");
      if(both.views!==2 || !both.byView.at(-1)) throw Error("Second view inactive");
      second.close();
      await pause(120);
      await draw("survivor",()=>{},"survivor"+i);
      const one=await sample(i,"survivor");
      if(one.views!==1 || !one.byView.at(-2)) throw Error("Surviving view lost");
    }
    await draw("move",()=>edit().setShapes([{...block,x:8},...shapes.slice(1)]));
    if(edit().shapes[0].x!==8) throw Error("Placement failed");
    if (caches && (i === 1 || i === 2 || i === 6)) {
      // Revisit the first design after several closes to expose reconstruction costs.
      measurements.push(await caches.exerciseMeasurements(i === 2 ? 64 : 0));
      await sample(i, "measured");
    }
    if(i%5===2){
      const batch = switching?.sphereBatch();
      if (switching && batch) {
        await switching.editPaint(draw, i);
        batches.push(await batch(), await batch());
        await collect();
        await sample(i, "painted");
      }
      await main.show("alternate",[{...block,id:"alternate",width:36}]);
      await draw("switch",()=>{},"switch"+i);
      if(edit("alternate").shapes[0]?.id!=="alternate") throw Error("Switch failed");
      if (batch) {
        await collect();
        await sample(i, "switched");
        await main.show("a", shapes);
        await draw("revisit", () => {}, "revisit"+i);
        batches.push(await batch());
        await sample(i, "rebuilt");
      }
    }
    await sample(i,"live");
    main.close();
  }
  const load = async () => {
    const { importLylProject } = await import("@/lib/lylProject");
    const bytes = await (await fetch("/fixture.lyl")).arrayBuffer();
    if (await digest(bytes) !== sha256 || expected.length !== 21) throw Error("Fixture mismatch");
    const project = await importLylProject(bytes);
    if (project.history.length !== 21 || project.historyIndex !== 20) throw Error("History missing");
    return mount("a", project.shapes, { initialHistory:project.history, initialHistoryIndex:20 });
  };
  async function check(i:number) {
    const { historyIndex, shapes } = edit();
    const { x, importedMesh:m } = shapes[0];
    if (historyIndex !== i || x !== expected[i].x || !m || m.triangleCount !== 500000 ||
      await digest(Float64Array.from(m.positions).buffer) !== expected[i].positions ||
      (m.normals ? await digest(Float64Array.from(m.normals).buffer) : null) !== expected[i].normals) {
      throw Error("Wrong history state " + i + " got " + historyIndex);
    }
  }
  async function large(i:number) {
    const main=await load();
    await draw("large",()=>{},"opened"+i);
    await sample(i,"opened");
    await check(20);
    const steps=i===20?20:1;
    for(let n=1;n<=steps;n++){
      await draw("undo",edit().undo);
      await check(20-n);
    }
    for(let n=1;n<=steps;n++){
      await draw("redo",edit().redo);
      if(edit().historyIndex!==20-steps+n) throw Error("Missing redo");
    }
    await check(20);
    await pause(1800);
    await draw("restored",()=>{},"restored"+i);
    await sample(i,"live");
    main.close();
  }
  for(let i=1;i<=cycles;i++){
    if(i%10===0) await large(i);
    else await small(i);
    const end=performance.now();
    const closed=await sample(i,"closed",end);
    if(closed.views || paint.editors.size) throw Error("Unmount failed");
    async function after(ms:number,label:string) {
      await pause(Math.max(0,end+ms-performance.now()));
      await sample(i,label,end);
    }
    if(i===10) {
      await pause(200);
      await collect();
      await sample(i,"shortGC",end);
    }
    await after(1800,"idle");
    if(i%10===0){
      await after(10000,"10s");
      await after(60000,"60s");
    }
    if(i%5===0 || i===cycles){
      await collect();
      await sample(i,"gc",end);
    }
  }
  // Separate positive control after all session measurements. Keep these assets
  // alive across teardown, independent of the application's cache eviction policy.
  const texture = new THREE.DataTexture(new Uint8Array(4).fill(255),1,1);
  texture.needsUpdate = true;
  const material = new THREE.MeshBasicMaterial({map:texture});
  const geometry = new THREE.BoxGeometry();
  const scene = new THREE.Scene();
  scene.add(new THREE.Mesh(geometry,material));
  const camera = new THREE.PerspectiveCamera();
  camera.position.z = 4;
  const first = await mount("a",shapes);
  const second = await mount("b",shapes);
  for(const v of paint.views) v.renderer.render(scene,camera);
  await sample(0,"controlBoth");
  second.close();
  await sample(0,"controlOne");
  view().renderer.render(scene,camera);
  first.close();
  await collect();
  await sample(0,"controlHeld");
  geometry.dispose();
  material.dispose();
  texture.dispose();
  await collect();
  await sample(0,"controlReleased");
  return {rows,frames,pixels,measurements,batches,sha256,agent:navigator.userAgent};
}
