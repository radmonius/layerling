import assert from "node:assert/strict";
// Read keys only. Fetching the records would materialize the archives in the renderer.
export async function storageSample(page) {
  return page.evaluate(async () => {
    const usage = await navigator.storage.estimate();
    const keys = await new Promise((resolve, reject) => {
      const req = indexedDB.open("layerling.projectShapes");
      req.onupgradeneeded = () => req.transaction.abort();
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction("projectShapes");
        const read = tx.objectStore("projectShapes").getAllKeys();
        tx.oncomplete = () => resolve(read.result);
        tx.onabort = () => reject(tx.error);
        db.close();
      };
    });
    return {
      keys,
      count: keys.length,
      indexedDBBytes: usage.usageDetails?.indexedDB ?? null,
      originBytes: usage.usage,
    };
  });
}

// Run outside the timed region. Reading deferred coordinates can hydrate a mesh.
export async function checkStoredHistory(page, expected) {
  const actual = await page.evaluate(async () => {
    const digest = async (a) =>
      Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", Float64Array.from(a).buffer)), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
    const entries = probe.history().entries.current;
    const result = [];
    for (const { shapes } of entries) {
      const { x, importedMesh: m } = shapes[0];
      if (m.triangleCount !== 500000) throw Error("Unexpected triangle count");
      result.push({
        positions: await digest(m.positions),
        normals: m.normals ? await digest(m.normals) : null,
        x,
      });
    }
    return result;
  });
  assert.deepEqual(actual, expected);
}
