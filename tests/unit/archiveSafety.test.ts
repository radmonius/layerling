import { AsyncInflate, AsyncZipDeflate, strToU8, unzipSync, zipSync } from "fflate";
import { afterEach, expect, it, vi } from "vitest";
import { boundedProjectZip } from "@/lib/boundedProjectZip";
import { importLylProject } from "@/lib/lylProject";
import { archiveWatchdog } from "@/lib/archiveWatchdog";

vi.mock("fflate", async importOriginal => {
  const fflate = await importOriginal<typeof import("fflate")>();
  class SilentInflate {
    static current: SilentInflate;
    terminate = vi.fn();
    push = vi.fn();
    constructor(public ondata: AsyncInflate["ondata"]) { SilentInflate.current = this; }
  }
  return { ...fflate, AsyncInflate: SilentInflate };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("renews on progress even in wake-up grace and clears the last deadline", () => {
  vi.useFakeTimers();
  const expire = vi.fn();
  const timer = archiveWatchdog(expire, 1);
  timer.renew();
  vi.advanceTimersByTime(75_000);
  timer.renew();
  vi.advanceTimersByTime(75_000);
  expect(expire).not.toHaveBeenCalled();
  timer.clear();
  expect(vi.getTimerCount()).toBe(0);
});

it("rejects a silent save, stops sibling workers and ignores late completions", async () => {
  vi.useFakeTimers();
  const workers: AsyncZipDeflate[] = [];
  vi.spyOn(AsyncZipDeflate.prototype, "push").mockImplementation(function(this: AsyncZipDeflate) {
    workers.push(this);
    vi.spyOn(this, "terminate");
  });
  const file = new Uint8Array(200_000);
  const rejected = expect(boundedProjectZip({ a: file, b: file })).rejects.toThrow(/timed out/);
  await vi.advanceTimersByTimeAsync(76_000);
  await rejected;
  expect(workers).toHaveLength(2);
  for (const worker of workers) {
    expect(worker.terminate).toHaveBeenCalled();
    worker.ondata(null, new Uint8Array(), true);
  }
  expect(vi.getTimerCount()).toBe(0);
});

it.each(["timeout", "abort"])("settles a stalled bounded fallback on %s", async reason => {
  const bytes = zipSync({ "project.json": strToU8("{}"), extra: new Uint8Array(600_000).fill(7) });
  const controller = new AbortController();
  vi.useFakeTimers();
  const pending = importLylProject(bytes, { signal: controller.signal });
  const rejection = expect(pending).rejects.toThrow(reason === "abort" ? /abort/i : /timed out/);
  if (reason === "abort") controller.abort();
  await vi.advanceTimersByTimeAsync(80_000);
  await rejection;
  const worker = (AsyncInflate as unknown as { current: AsyncInflate }).current;
  expect(worker.terminate).toHaveBeenCalledOnce();
  worker.ondata(null, new Uint8Array(), true);
  expect(vi.getTimerCount()).toBe(0);
});

it("preserves caller buffers and exact data across compression slices", async () => {
  const input = new Uint8Array(2 * 1024 * 1024 + 7).map((_, i) => i % 217);
  const pushes = vi.spyOn(AsyncZipDeflate.prototype, "push");
  const packed = await boundedProjectZip({ whole: input, lazy: { byteLength: input.length, read: () => input.slice() } });
  expect(pushes).toHaveBeenCalledTimes(6);
  const result = unzipSync(packed);
  expect(input.length).toBe(2 * 1024 * 1024 + 7);
  for (const output of Object.values(result)) expect(Buffer.compare(output, input)).toBe(0);
});

it("cancels between pieces without detaching the source", async () => {
  const controller = new AbortController();
  const input = new Uint8Array(3 * 1024 * 1024);
  const pushes = vi.spyOn(AsyncZipDeflate.prototype, "push");
  const job = boundedProjectZip({ large: input }, 1, undefined, undefined, controller.signal);
  controller.abort();
  await expect(job).rejects.toMatchObject({ name: "AbortError" });
  expect(input.byteLength).toBe(3 * 1024 * 1024);
  expect(pushes).toHaveBeenCalledOnce();
});

it("does not read lazy assets after cancellation", async () => {
  const controller = new AbortController();
  controller.abort();
  const read = vi.fn(() => new Uint8Array(8));
  await expect(boundedProjectZip({ lazy: { byteLength: 8, read } }, 1, undefined, undefined, controller.signal))
    .rejects.toMatchObject({ name: "AbortError" });
  expect(read).not.toHaveBeenCalled();
});

it("rejects a short final reply even if the worker reports success", async () => {
  const bytes = zipSync({ "project.json": strToU8("{}"), extra: new Uint8Array(600_000).fill(7) });
  const result = importLylProject(bytes);
  const worker = (AsyncInflate as unknown as { current: AsyncInflate }).current;
  worker.ondata(null, new Uint8Array(32), true);
  await expect(result).rejects.toThrow(/damaged/);
  expect(worker.terminate).toHaveBeenCalledOnce();
});

it("transfers an owned lazy mesh once and reuses the deflated entry", async () => {
  const input = new Uint8Array(2 * 1024 * 1024 + 1).fill(42);
  const read = vi.fn(() => input.slice());
  const pushes = vi.spyOn(AsyncZipDeflate.prototype, "push");
  const pack = () => boundedProjectZip({ asset: { byteLength: input.length, read } }, 1, undefined, new Set(["asset"]));
  const first = await pack();
  const cached = await pack();
  expect(pushes).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledOnce();
  expect(Buffer.compare(first, cached)).toBe(0);
  expect(Buffer.compare(unzipSync(first).asset, input)).toBe(0);
});
