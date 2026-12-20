import { expect, it, vi } from "vitest";
import { packValue, packedTransfer, unpackValue } from "@/lib/geometryTransfer";

it("rejects long shape and ID lists before allocating a candidate buffer", () => {
  const input = Array.from({ length: 10_000 }, (_, id) => ({ id }));
  const ids = input.map(({ id }) => String(id));
  const sizes: number[] = [];
  vi.stubGlobal("Float64Array", new Proxy(Float64Array, {
    construct(target, args) {
      sizes.push(args[0]);
      return Reflect.construct(target, args);
    },
  }));
  try {
    packValue([input, ids, input, new Array(10_000)]);
  } finally {
    vi.unstubAllGlobals();
  }
  expect(sizes).toEqual([]);
});

it("keeps the threshold and reads the first numeric slot only once", () => {
  const get = vi.fn(() => -0);
  const list = Array(256).fill(1);
  Object.defineProperty(list, 0, { get, enumerable: true });
  const packed = packValue([Array(255).fill(0), list, list]);
  expect(get).toHaveBeenCalledTimes(1);
  expect(packed.buffers).toHaveLength(1);
  expect(packed.buffers[0][0]).toBe(-0);
  expect(packed.lists[0]).toBe(list);
});

it("walks rejected lists, preserves holes and still packs nested coordinates once", () => {
  const coords = Array.from({ length: 4096 }, (_, i) => i / 11);
  const mixed: unknown[] = Array(512).fill(1);
  mixed[511] = { coords };
  const sparse = coords.slice();
  delete sparse[100];
  const leading = coords.slice();
  delete leading[0];
  const input = [mixed, mixed, sparse, leading];
  const packed = packValue(input);
  expect(packed.buffers).toHaveLength(1);
  const result = unpackValue(packed.value, packed.buffers) as typeof input;
  expect(result).toStrictEqual(input);
  expect(result[0][511]).toEqual({ coords });
  expect(100 in result[2]).toBe(false);
  expect(0 in result[3]).toBe(false);
});

it("transfers only owned doubles and resolves unchanged replies to the caller's exact list", () => {
  const positions = Array.from({ length: 90_000 }, (_, i) => i / 13 - Math.PI);
  positions.splice(0, 6, -0, NaN, Infinity, -Infinity, Number.MIN_VALUE, Number.MAX_VALUE);
  const file = new Uint8Array([1, 2, 3]).buffer;
  const packed = packValue({ file, positions, copy: positions });
  const transfer = packedTransfer(packed);
  expect(transfer).toHaveLength(1);
  const message = structuredClone({ value: packed.value, buffers: packed.buffers }, { transfer });
  expect(transfer[0].byteLength).toBe(0);
  expect(file.byteLength).toBe(3);
  const received = new Map<unknown[], number>();
  const remote = unpackValue(message.value, message.buffers, [], received) as { positions: number[]; copy: number[] };
  expect(remote.positions).toBe(remote.copy);
  expect(remote.positions).not.toBe(positions);
  expect(remote.positions.length).toBe(positions.length);
  expect(positions.every((v, i) => Object.is(v, remote.positions[i]))).toBe(true);
  const reply = packValue([remote.positions, remote.copy], received);
  expect(packedTransfer(reply)).toEqual([]);
  const restored = unpackValue(reply.value, reply.buffers, packed.lists) as number[][];
  expect(restored[0]).toBe(positions);
  expect(restored[1]).toBe(positions);
});
