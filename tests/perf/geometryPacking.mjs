// Run with Node 24 and --expose-gc. Compare the real packers in one process.
// The optional baseline is a copy of geometryTransfer.ts from the base commit.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import * as candidate from "../../apps/web/src/lib/geometryTransfer.ts";

const implementations = { candidate };
if (process.argv[2]) implementations.base = await import(pathToFileURL(resolve(process.argv[2])));
const coordinates = Array.from({ length: 1_800_000 }, (_, i) => i / 7 - 0.25);
const shapes = Array.from({ length: 50_000 }, (_, id) => ({ id, x: id / 7 }));
const fixtures = {
  coordinates,
  shapes,
  ids: shapes.map(({ id }) => String(id)),
  mixed: [...coordinates.slice(0, 49_999), null],
  sparse: new Array(50_000),
};

// A separate untimed probe counts even abandoned constructors. Restore globals
// before doing assertions or logging. Never install these hooks in the editor.
function allocations({ packValue, unpackValue }, input) {
  const doubles = globalThis.Float64Array;
  const maps = globalThis.Map;
  let buffers = 0, bytes = 0, unpackMaps = 0;
  try {
    globalThis.Float64Array = new Proxy(doubles, {
      construct(target, args) {
        const buffer = Reflect.construct(target, args);
        buffers++;
        bytes += buffer.byteLength;
        return buffer;
      },
    });
    const packed = packValue(input);
    globalThis.Map = new Proxy(maps, {
      construct(target, args) {
        unpackMaps++;
        return Reflect.construct(target, args);
      },
    });
    unpackValue(packed.value, packed.buffers);
    return { buffers, bytes, unpackMaps, sent: packed.buffers.length };
  } finally {
    globalThis.Map = maps;
    globalThis.Float64Array = doubles;
  }
}

// Model the extra cost of validating all slots before the existing copy loop.
// Only timed on dense numeric input. A real two-pass implementation would
// also need to account for accessors that change between reads.
function prescan(input) {
  for (let i = 0; i < input.length; i++) if (typeof input[i] !== "number") return null;
  return candidate.packValue(input);
}

for (const [name, input] of Object.entries(fixtures)) {
  const arms = Object.entries(implementations).map(([key, api]) => [key, api.packValue]);
  if (name === "coordinates") arms.push(["prescan", prescan]);
  const iterations = name === "coordinates" || name === "shapes" ? 5 : 20;
  for (const [, pack] of arms) for (let i = 0; i < 5; i++) pack(input);
  for (let round = 0; round < 7; round++) {
    for (const [arm, pack] of round % 2 ? arms.slice().reverse() : arms) {
      globalThis.gc();
      const start = performance.now();
      let output;
      for (let i = 0; i < iterations; i++) output = pack(input);
      const ms = (performance.now() - start) / iterations;
      assert.equal(output.buffers.length, Number(input === coordinates));
      if (input === coordinates) {
        const values = output.buffers[0];
        assert.equal(values.length, coordinates.length);
        assert.ok(values.every((x, i) => Object.is(x, coordinates[i])));
      }
      console.log(JSON.stringify({ name, arm, round, ms }));
    }
  }
}
for (const [name, input] of Object.entries(fixtures)) {
  for (const [arm, api] of Object.entries(implementations)) {
    console.log(JSON.stringify({ name, arm, ...allocations(api, input) }));
  }
}
