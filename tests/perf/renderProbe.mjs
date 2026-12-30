// Test-only hooks at actual lookup sites. Never retain meshes or renderer objects here.
export function renderProbe(code, id, caches = false) {
  if (caches && id.endsWith("/workplane/ViewportOverlays.tsx")) {
    code = code.replace("if (!known) {\n    const mesh = measuringMesh(shape);",
      'globalThis.paint.count("reach", !!known); if (!known) {\n    const mesh = measuringMesh(shape);')
      .replace("measuredReaches.shift();", "{ globalThis.paint.reachEvictions = (globalThis.paint.reachEvictions ?? 0) + 1; measuredReaches.shift(); }")
      + "\nglobalThis.paint.reaches = () => measuredReaches;";
  }
  if (caches && id.endsWith("/lib/editorMeshCore.ts")) {
    code += "\nglobalThis.paint.unplaced = () => unplacedMeshCache;";
  }
  const hit = (key, condition) => `globalThis.paint.count("${key}", ${condition});`;
  if (id.endsWith("/workplane/viewportScene.ts")) {
    return code.replace("renderer.localClippingEnabled = true;", "globalThis.observeRenderer?.(renderer); renderer.localClippingEnabled = true;");
  }
  if (id.endsWith("/LayerlingEditor.tsx")) {
    return code.replace("  const goToHistoryState =", `
      useLayoutEffect(() => {
        globalThis.paint.editors.set(projectId, { shapes, setShapes, setSelectedIds, historyIndex, undo, redo, splitSession, openSplit, cancelSplit, togglePaint, paintTool, addPaintStroke });
        return () => { globalThis.paint.editors.delete(projectId); };
      });
      const goToHistoryState =`);
  }
  if (id.endsWith("/WorkplaneViewport.tsx")) {
    return code.replace("threeRef.current = state;", "threeRef.current = state; globalThis.paint.views.add(state); state.renderer.domElement.addEventListener('webglcontextlost', () => globalThis.paint.lost++);")
      .replace("disposeViewportScene(state.scene, state.renderer);", "disposeViewportScene(state.scene, state.renderer); globalThis.paint.views.delete(state);");
  }
  if (id.endsWith("/lib/paintMesh.ts")) {
    return code.replace("  if (index >= 0) {\n    const [entry] = paintedMeshCache", hit("painted", "index >= 0") + "if (index >= 0) {\n    const [entry] = paintedMeshCache") + "\nglobalThis.paint.painted = () => paintedMeshCache.length; globalThis.paint.entries = () => paintedMeshCache;";
  }
  if (id.endsWith("/lib/editorMeshCore.ts")) {
    return code.replace("if (index < 0) return null;\n  const [entry] = unplacedMeshCache", hit("cpu", "index >= 0") + "if (index < 0) return null;\n  const [entry] = unplacedMeshCache")
      .replace("vertexCount -= unplacedMeshCache.shift()", "globalThis.paint.evicted++; vertexCount -= unplacedMeshCache.shift()")
      + `\nglobalThis.paint.cpu = () => ({ entries: unplacedMeshCache.length,
        vertices: unplacedMeshCache.reduce((n,e) => n + e.mesh.vertices.length,0),
        tuples: unplacedMeshCache.reduce((n,e) => n + (Array.isArray(e.mesh.faces) ? e.mesh.faces.length : 0),0) });`;
  }
  if (id.endsWith("/workplane/viewportShapeObjects.ts")) {
    for (const [name, map] of [["geometry","sharedShapeGeometryCache.get(key)"],["material","sharedShapeMaterialCache.get(key)"],["imported","importedGeometryCache.get(mesh)"]]) {
      const anchor = "const cached = " + map + ";";
      if (!code.includes(anchor)) throw Error(anchor);
      code = code.replace(anchor, anchor + hit(name, "!!cached"));
    }
    return code;
  }
  if (id.endsWith("/workplane/ViewportOverlays.tsx")) {
    return code.replaceAll("sharedShapeGeometryCache.delete(key);","globalThis.paint.pruned++; sharedShapeGeometryCache.delete(key);")
      + `\nglobalThis.paint.shared = () => [sharedShapeGeometryCache, sharedShapeMaterialCache].map(m =>
        [m.size, [...m.values()].reduce((n,e)=>n+e.users,0)]);`;
  }
  if (id.endsWith("/lib/cachedGeometryRelease.ts")) {
    return code + "\nglobalThis.paint.release = () => ({ pending: released.size, scenes: scenes.size });";
  }
}
