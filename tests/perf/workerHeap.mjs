// Chromium's debugging pipe is private to this test process. performance.memory
// on the page cannot tell us how much of the worker isolate is still reachable.
export function workerHeapProbe(browser) {
  let id = 0, buffer = "";
  let sessionId;
  const pending = new Map();
  browser.stdio[4].setEncoding("utf8").on("data", chunk => {
    buffer += chunk;
    const packets = buffer.split("\0");
    buffer = packets.pop();
    for (const packet of packets) {
      const message = JSON.parse(packet);
      if (message.method === "Target.attachedToTarget" && message.params.targetInfo.type === "worker") {
        sessionId = message.params.sessionId;
      }
      const waiter = pending.get(message.id);
      if (!waiter) continue;
      pending.delete(message.id);
      if (message.error) waiter.reject(Error(message.error.message));
      else waiter.resolve(message.result);
    }
  });
  function send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      pending.set(++id, { resolve, reject });
      browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
  }
  return async () => {
    if (!sessionId) {
      const { targetInfos } = await send("Target.getTargets");
      const page = targetInfos.find(t => t.type === "page" && t.url.startsWith("http://127.0.0.1:"));
      const attached = await send("Target.attachToTarget", { targetId: page.targetId, flatten: true });
      await send("Target.setAutoAttach", {
        autoAttach: true, waitForDebuggerOnStart: false, flatten: true,
      }, attached.sessionId);
      if (!sessionId) throw Error("Expected geometry worker");
    }
    const heap = () => send("Runtime.getHeapUsage", {}, sessionId);
    const before = await heap();
    await send("HeapProfiler.collectGarbage", {}, sessionId);
    const after = await heap();
    const counts = await send("Runtime.evaluate", { expression: "globalThis.getCounts()", returnByValue: true }, sessionId);
    return { before, after, live: counts.result.value.liveHandles };
  };
}
