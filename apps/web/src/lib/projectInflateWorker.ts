import { archiveWatchdog } from "@/lib/archiveWatchdog";
import { BUILD_ID, buildsDiffer, isBuildMessage, reportWorkerBuild } from "@/lib/buildStamp";
import { fitsProjectInflateSlot } from "@/lib/projectInflate";

let supportsRaw: boolean | undefined;
function canStreamRaw() {
  if (supportsRaw === undefined) {
    try {
      new DecompressionStream("deflate-raw");
      supportsRaw = true;
    } catch {
      supportsRaw = false;
    }
  }
  return supportsRaw;
}

/** Undefined selects the existing bounded decoder before transferring anything.
 * After handoff, a failure must reject the archive and stop its sibling workers. */
export function projectInflateWorker(
  entry: { name: string; packed: Uint8Array; expanded: number },
  complete: (bytes: Uint8Array) => void,
  fail: (error: unknown) => void,
) {
  const { packed, expanded } = entry;
  if (typeof Worker === "undefined" || !fitsProjectInflateSlot(packed.byteLength, expanded) ||
      packed.byteLength !== packed.buffer.byteLength || !(packed.buffer instanceof ArrayBuffer) || !canStreamRaw()) return;
  let worker: Worker;
  try {
    worker = new Worker(new URL("../workers/projectInflate.worker.ts", import.meta.url), { type: "module" });
  } catch {
    return;
  }
  let done = false;
  const terminate = () => {
    if (done) return;
    done = true;
    watchdog.clear();
    worker.terminate();
  };
  const abort = (error: unknown) => {
    if (done) return;
    terminate();
    fail(error);
  };
  const failed = () => abort(new Error("Project decompression worker failed"));
  // Preserve the existing one-minute budget while allowing queued replies
  // through if the initial timer runs late after system sleep.
  const watchdog = archiveWatchdog(failed, expanded, 45_000);
  watchdog.renew();
  worker.onerror = worker.onmessageerror = failed;
  worker.onmessage = ({ data }: MessageEvent<unknown>) => {
    if (done) return;
    if (isBuildMessage(data)) {
      reportWorkerBuild(data);
      if (buildsDiffer(BUILD_ID, data.build)) failed();
      return;
    }
    if (data instanceof Uint8Array && data.byteLength === expanded && data.buffer.byteLength === expanded) {
      terminate();
      complete(data);
    } else if (data && typeof data === "object" && "error" in data && typeof data.error === "string") {
      abort(new Error(data.error));
    } else {
      failed();
    }
  };
  try {
    worker.postMessage(entry, [packed.buffer]);
  } catch (error) {
    terminate();
    throw error;
  }
  return terminate;
}
