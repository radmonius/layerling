/** Only moderately compressed, medium-sized members may reserve a destination.
 * Four slots bound simultaneous reservations to 160 MiB, even with false directory sizes. */
export function fitsProjectInflateSlot(packed: number, expanded: number) {
  return Number.isSafeInteger(expanded) && expanded >= 524_288 && expanded <= 40 * 1024 * 1024 &&
    packed <= 12 * 1024 * 1024 && expanded <= packed * 8;
}

/** Called in a disposable worker. The compressed member is already an owned copy.
 * Pull one slice at a time with backpressure. Never drain unchecked output into a Blob. */
export async function inflateProjectMember(packed: Uint8Array<ArrayBuffer>, expanded: number, name: string) {
  if (!fitsProjectInflateSlot(packed.byteLength, expanded)) throw new Error("Invalid inflate reservation");
  let at = 0;
  const input = new ReadableStream<Uint8Array<ArrayBuffer>>({
    pull(controller) {
      const end = Math.min(at + 16 * 1024, packed.byteLength);
      controller.enqueue(packed.subarray(at, end));
      at = end;
      if (at === packed.byteLength) controller.close();
    },
  }, { highWaterMark: 0 });
  const output = new Uint8Array(expanded);
  const reader = input.pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  let filled = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > expanded - filled) throw new Error(`'${name}' holds more than its directory says`);
      output.set(value, filled);
      filled += value.byteLength;
    }
    if (filled !== expanded) throw new Error(`'${name}' is damaged`);
    return output;
  } catch (error) {
    await reader.cancel().catch(() => {});
    throw error;
  }
}
