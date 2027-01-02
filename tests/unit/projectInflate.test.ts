import { deflateSync } from "fflate";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fitsProjectInflateSlot, inflateProjectMember } from "@/lib/projectInflate";
import { projectInflateWorker } from "@/lib/projectInflateWorker";
import { BUILD_ID } from "@/lib/buildStamp";

const size = 1024 * 1024;
const bytes = new Uint8Array(size);
let seed = 13;
for (let i = 0; i < size; i += 4) {
  seed = Math.imul(seed, 1664525) + 1013904223;
  bytes[i] = seed >>> 24;
}
const compressed = deflateSync(bytes).slice();
const name = "mesh.bin";

describe("bounded project member decoding", () => {
  it("requires both absolute limits and a plausible ratio before reserving space", () => {
    expect(fitsProjectInflateSlot(5 * size, 40 * size)).toBe(true);
    expect(fitsProjectInflateSlot(5 * size - 1, 40 * size)).toBe(false);
    expect(fitsProjectInflateSlot(12 * size + 1, 40 * size)).toBe(false);
    expect(fitsProjectInflateSlot(12 * size, 40 * size + 1)).toBe(false);
    expect(fitsProjectInflateSlot(2, 0xffffffff)).toBe(false);
  });

  it("reconstructs the entire multi-slice stream in a single exact-size backing buffer", async () => {
    const output = await inflateProjectMember(compressed, size, name);
    expect(output.buffer.byteLength).toBe(size);
    expect(Buffer.from(output).equals(bytes)).toBe(true);
  });

  it("rejects excess, missing, truncated and invalid data", async () => {
    await expect(inflateProjectMember(compressed, size - 1, name)).rejects.toThrow(/holds more/);
    await expect(inflateProjectMember(compressed, size + 1, name)).rejects.toThrow(/damaged/);
    await expect(inflateProjectMember(compressed.slice(0, -3), size, name)).rejects.toThrow();
    await expect(inflateProjectMember(new Uint8Array(size / 4).fill(255), size, name)).rejects.toThrow();
    await expect(inflateProjectMember(compressed, 0xffffffff, name)).rejects.toThrow(/reservation/);
  });
});

class StubWorker {
  static current: StubWorker;
  terminate = vi.fn();
  postMessage = vi.fn();
  onmessage!: (event: { data: unknown }) => void;
  onerror!: () => void;
  onmessageerror!: () => void;
  constructor() { StubWorker.current = this; }
}

function start(packed = compressed) {
  vi.useFakeTimers();
  vi.stubGlobal("Worker", StubWorker);
  const complete = vi.fn(), fail = vi.fn();
  const stop = projectInflateWorker({ packed, expanded: size, name }, complete, fail);
  return { stop, complete, fail, worker: StubWorker.current };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("project worker ownership and cleanup", () => {
  it("keeps the archive attached, sends only an owned member and accepts one exact reply", () => {
    const archive = new Uint8Array(compressed.length + 1);
    expect(start(archive.subarray(1)).stop).toBeUndefined();
    const { worker, complete, fail } = start();
    expect(worker.postMessage).toHaveBeenCalledWith({ name, packed: compressed, expanded: size }, [compressed.buffer]);
    worker.onmessage({ data: { type: "build", build: BUILD_ID } });
    expect(complete).not.toHaveBeenCalled();
    worker.onmessage({ data: bytes });
    worker.onerror();
    expect(complete.mock.calls[0][0]).toBe(bytes);
    expect(fail).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("ignores late callbacks on sibling cancellation", () => {
    const { stop, worker, complete, fail } = start();
    stop!();
    worker.onmessage({ data: bytes });
    worker.onmessageerror();
    expect(complete).not.toHaveBeenCalled();
    expect(fail).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("accepts a reply in the wake-up grace period and cancels the second timer", () => {
    const { worker, complete, fail } = start();
    vi.advanceTimersByTime(59_999);
    worker.onmessage({ data: bytes });
    vi.advanceTimersByTime(60_000);
    expect(complete).toHaveBeenCalledOnce();
    expect(fail).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["error", "messageerror", "length", "decode", "timeout"])("terminates and rejects once on %s", reason => {
    const { worker, complete, fail } = start();
    if (reason === "error") worker.onerror();
    if (reason === "messageerror") worker.onmessageerror();
    if (reason === "length") worker.onmessage({ data: bytes.subarray(1) });
    if (reason === "decode") worker.onmessage({ data: { error: "bad stream" } });
    if (reason === "timeout") vi.advanceTimersByTime(60_000);
    worker.onmessage({ data: bytes });
    expect(fail).toHaveBeenCalledOnce();
    expect(complete).not.toHaveBeenCalled();
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });
});
