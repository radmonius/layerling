/// <reference lib="webworker" />

import { buildMessage } from "@/lib/buildStamp";
import { inflateProjectMember } from "@/lib/projectInflate";

self.postMessage(buildMessage());
self.onmessage = async ({ data }: MessageEvent<{ packed: Uint8Array<ArrayBuffer>; expanded: number; name: string }>) => {
  try {
    const output = await inflateProjectMember(data.packed, data.expanded, data.name);
    self.postMessage(output, [output.buffer]);
  } catch (error) {
    self.postMessage({ error: error instanceof Error ? error.message : "Invalid compressed member" });
  }
};
