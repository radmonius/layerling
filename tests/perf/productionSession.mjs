// Node 24, Playwright supplied by the test host. No application bundle edits.
import { commonProbe, compareSession, watchCapacity } from "./cumulativeSession.mjs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { storageSample, checkStoredHistory } from "./storageSession.mjs";
import { mkdtempSync, readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { processMemory } from "./processMemory.mjs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const [dir, count = "2", mode = "idle"] = process.argv.slice(2);
const cycles = Number(count);
assert(
  [
    "idle",
    "diagnostic",
    "controls",
    "snapshot",
    "retention",
    "extended",
    "saves",
    "history",
    "temporary",
    "persistent",
    "fixed",
    "cumulative",
  ].includes(mode),
);
assert(Number.isInteger(cycles) && cycles > 0);
if (mode === "snapshot")
  assert(process.env.SESSION_SNAPSHOT_DIR, "Use a new private directory outside the checkout");
const base = "http://127.0.0.1:" + Number(process.env.SESSION_PORT || 3188);
const archive = dir + "/fixture.lyl";
const { expected, sha256 } = JSON.parse(readFileSync(dir + "/expected.json"));
assert.equal(createHash("sha256").update(readFileSync(archive)).digest("hex"), sha256);
assert.equal(sha256, "a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f");
assert.equal(expected.length, 21);
const weak = stripTypeScriptTypes(
  readFileSync(new URL("./sessionRetention.ts", import.meta.url), "utf8"),
).replace("export function", "function");
const comparative = mode === "cumulative";
if (comparative) assert(process.env.SESSION_PROFILE_PARENT, "Set a disk-backed profile directory");
const storageMode = ["temporary", "persistent", "fixed"].includes(mode);
const persistent = comparative || (storageMode ? mode !== "temporary" : process.env.SESSION_DISK === "1");
const profile = persistent
  ? mkdtempSync(join(process.env.SESSION_PROFILE_PARENT || tmpdir(), "layerling-"))
  : null;
if (storageMode) assert(cycles % 10 === 0);
const launchOptions = {
  executablePath: process.env.CHROME_BIN || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader", "--enable-precise-memory-info", "--disable-background-networking"],
  chromiumSandbox: process.env.MEM_CONTAINER !== "1",
};
const contextOptions = {
  viewport: { width: 1100, height: 720 },
  locale: "en-US",
  serviceWorkers: "block",
};
const emit = (data) => console.log(JSON.stringify(data));
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
let browser, context, page, cdp, rootPid;
async function launch() {
  if (persistent) {
    context = await chromium.launchPersistentContext(profile, { ...launchOptions, ...contextOptions });
    browser = context.browser();
  } else {
    browser = await chromium.launch(launchOptions);
    context = await browser.newContext(contextOptions);
  }
  const session = await browser.newBrowserCDPSession();
  rootPid = (await session.send("SystemInfo.getProcessInfo")).processInfo.find(
    (p) => p.type === "browser",
  ).id;
  await session.detach();
  await context.addInitScript(
    weak +
      ";(" +
      observe.toString() +
      ")(" +
      comparative +
      ");" +
      (comparative ? "(" + commonProbe.toString() + ")()" : ""),
  );
  // Use a fresh page so init scripts run once, even with session restore.
  const blanks = context.pages();
  page = await context.newPage();
  if (comparative && cycles === 1) page.on("worker", (w) => w.evaluate(watchCapacity).catch(() => {}));
  for (const blank of blanks) {
    assert.equal(blank.url(), "about:blank");
    await blank.close();
  }
  cdp = await context.newCDPSession(page);
  page.on("pageerror", (e) => console.error("page", e.message.slice(0, 180)));
  page.on("crash", () => {
    console.error("Browser crash");
    browser.close();
  });
}
await launch();
function rss() {
  const list = execFileSync("ps", ["-eo", "pid=,ppid=,rss="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((s) => s.trim().split(/\s+/).map(Number));
  const tree = (pid) => list.filter((r) => r[1] === pid).reduce((n, [c, , kb]) => n + kb + tree(c), 0);
  return 1024 * (tree(rootPid) + (list.find((r) => r[0] === rootPid)?.[2] || 0));
}
function observe(comparative) {
  const roots = [],
    versions = [],
    tracked = sessionRetention();
  // Renderer metadata and weak roots only. No DevTools frontend or retained Fibers.
  window.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    inject(r) {
      versions.push([r.version, r.bundleType]);
      return versions.length;
    },
    onCommitFiberRoot(id, root) {
      if (!roots.some((r) => r.deref() === root)) roots.push(new WeakRef(root));
    },
    onCommitFiberUnmount() {},
    onPostCommitFiberRoot() {},
    checkDCE() {},
  };
  function props(key, fiber = false) {
    for (const ref of roots) {
      const queue = [ref.deref()?.current];
      for (let n = 0; n < queue.length; n++) {
        const f = queue[n];
        if (!f) continue;
        if (typeof key === "function" ? key(f) : f.memoizedProps && Object.hasOwn(f.memoizedProps, key))
          return fiber ? f : f.memoizedProps;
        if (f.child) queue.push(f.child);
        if (f.sibling) queue.push(f.sibling);
      }
    }
  }
  window.probe = { events: [], versions, props, tracked, roots: () => roots.filter((r) => r.deref()).length };
  probe.fiber = (key) => props(key, true);
  // Record identifiers and revision numbers, never transaction values.
  const writes = [];
  const put = IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put = function (value, ...args) {
    if (value?.lylPackage && value.id) {
      const item = { id: value.id, revision: value.revision, status: "pending", time: performance.now() };
      writes.push(item);
      for (const name of ["complete", "abort"])
        this.transaction.addEventListener(
          name,
          () => {
            item.status = name;
            item.end = performance.now();
            item.completedAt = Date.now();
          },
          { once: true },
        );
      if (value.id === probe.previous && probe.testWrite) {
        const tx = this.transaction;
        if (probe.testWrite === "abort") {
          tx.abort();
          probe.intercepted = true;
          return;
        }
        const notify = tx.oncomplete;
        tx.oncomplete = function (event) {
          probe.intercepted = true;
          probe.acknowledge = () => {
            delete probe.acknowledge;
            delete probe.testWrite;
            notify.call(tx, event);
          };
        };
      }
    }
    return put.call(this, value, ...args);
  };
  const contexts = { created: 0, lost: 0 };
  const seen = new WeakSet();
  const getContext = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...args) {
    const context = getContext.call(this, type, ...args);
    if (type === "webgl2" && context && !seen.has(context)) {
      seen.add(context);
      contexts.created++;
      this.addEventListener("webglcontextlost", () => contexts.lost++, { once: true });
    }
    return context;
  };
  function ownership() {
    const id = probe.previous;
    if (!id) return { contexts };
    const card = JSON.parse(document.querySelector("[data-codex-projects]").textContent).find(
      (x) => x.id === id,
    );
    const mapRevisions = [];
    // Examine the page component's state and alternate without retaining either.
    for (const ref of roots) {
      const q = [ref.deref()?.current];
      for (let j = 0; j < q.length; j++) {
        const f = q[j];
        if (!f) continue;
        if (f.child) q.push(f.child);
        if (f.sibling) q.push(f.sibling);
        if (f.tag !== 0) continue;
        for (const [kind, node] of [
          ["current", f],
          ["alternate", f.alternate],
        ]) {
          for (let h = node?.memoizedState; h; h = h.next) {
            const entry = h.memoizedState?.[id];
            if (Array.isArray(entry?.history))
              mapRevisions.push([kind, entry.revision, entry.history.length]);
          }
        }
      }
    }
    return { contexts, card, mapRevisions, writes: writes.filter((w) => w.id === id) };
  }
  const workers = new Set(),
    tasks = {},
    gpu = {},
    generations = { started: 0, ended: 0 };
  const original = window.Worker;
  window.Worker = class extends original {
    constructor(...args) {
      super(...args);
      const info = { pending: new Set(), ref: new WeakRef(this) };
      workers.add(info);
      generations.started++;
      const post = this.postMessage.bind(this),
        stop = this.terminate.bind(this);
      this.postMessage = (m, ...rest) => {
        if (m?.task) {
          tasks[m.task] = (tasks[m.task] || 0) + 1;
          if (m.task === "estimate" && window.probe.crash) {
            window.probe.crash = false;
            window.probe.events.push("fault");
            queueMicrotask(() =>
              this.dispatchEvent(new ErrorEvent("error", { message: "test worker error" })),
            );
          }
          if (m.task === "stepExport" && window.probe.delay) {
            window.probe.delay = false;
            info.held = m.requestId;
          }
          if (m.requestId != null) info.pending.add(m.requestId);
        }
        return post(m, ...rest);
      };
      this.addEventListener("message", (event) => {
        const data = event.data;
        if (info.held != null && data.requestId === info.held && data.ok === true) {
          event.stopImmediatePropagation();
          window.probe.events.push("held");
          window.probe.release = () => {
            delete info.held;
            window.probe.events.push("late");
            this.dispatchEvent(new MessageEvent("message", { data }));
            delete window.probe.release;
          };
        }
        if (typeof data?.ok === "boolean") info.pending.delete(data.requestId);
        if (data?.metrics) info.metrics = data.metrics;
      });
      this.terminate = () => {
        if (info.held != null) window.probe.events.push("terminated");
        if (workers.delete(info)) generations.ended++;
        stop();
      };
    }
  };
  for (const type of ["Buffer", "Texture", "Program", "Framebuffer"]) {
    for (const op of ["create", "delete"]) {
      const name = op + type,
        proto = WebGL2RenderingContext.prototype,
        fn = proto[name];
      proto[name] = function (...args) {
        gpu[name] = (gpu[name] || 0) + 1;
        return fn.apply(this, args);
      };
    }
  }
  const before = probe.props;
  // Keep the existing opt-in panel mounted on each new editor for refs to
  // the live history index and renderer. Sample on selected small cycles and in controls.
  const replace = history.replaceState.bind(history);
  history.replaceState = (data, title, url) => {
    if (!comparative && url && String(url).includes("editor=1")) {
      const next = new URL(url, location.href);
      next.searchParams.set("memoryDiagnostics", "1");
      url = next.href;
    }
    return replace(data, title, url);
  };
  probe.history = () => probe.props("entries");
  probe.mark = () => {
    const v = probe.view(),
      s = v.alignReferenceShapes[0],
      m = s.importedMesh;
    tracked.watch("history", probe.history().entries.current);
    if (v.diagnosticView) tracked.watch("view", v.diagnosticView);
    tracked.watch("shape", s);
    tracked.watch("mesh", m);
    tracked.watch("positions", m.positions);
  };
  probe.view = () => before("onUpdateShape");
  probe.bar = () => before("onUndo");
  probe.editor = () => before("initialShapes");
  probe.summary = () => {
    const v = probe.view(),
      editor = probe.editor(),
      state = v?.diagnosticView?.current?.deref();
    const w = [...workers].filter((x) => x.ref.deref());
    return {
      ownership: ownership(),
      roots: probe.roots(),
      project: v?.projectId,
      editor: editor?.projectId,
      shapes: v?.shapes.length,
      views: document.querySelectorAll("canvas").length,
      tracked: tracked.sample(),
      gpu,
      resources: comparative ? probe.renderer()?.info.memory : state?.renderer.info.memory,
      tasks,
      generations,
      workers: w.map((x) => ({ pending: x.pending.size, metrics: x.metrics })),
    };
  };
}
const run = (fn) => page.evaluate(fn);
const wait = (fn) => page.waitForFunction(fn, undefined, { timeout: 480000 });
// Linux cgroup v2. Reserve at least 1/8 of a smaller container.
const limit = Number(readFileSync("/sys/fs/cgroup/memory.max", "utf8"));
const ceiling = Number.isFinite(limit) ? Math.min(28 * 2 ** 30, limit * 0.875) : 28 * 2 ** 30;
let peak = 0;
const timer = setInterval(() => {
  peak = Math.max(peak, rss());
  if (Number(readFileSync("/sys/fs/cgroup/memory.current", "utf8")) > ceiling) {
    console.error("Insufficient headroom");
    browser.close();
  }
}, 500);
try {
  await page.goto(base + (comparative ? "/?editor=1" : "/?editor=1&memoryDiagnostics=1"), {
    waitUntil: "domcontentloaded",
  });
  await wait(() => window.probe.props("onUpdateShape")?.projectId);
  const version = await run(() => probe.versions);
  assert.equal(version[0][1], 0);
  const build = readFileSync(process.env.SESSION_BUILD_ID_FILE || "apps/web/.next/BUILD_ID", "utf8").trim();
  assert((await page.content()).includes(build));
  emit({ build, version, sha256, cycles, mode, chromium: browser.version() });
  const active = () => run(() => probe.view()?.projectId);
  const first = await active();
  const until = async (fn, arg) => {
    const h = await page.waitForFunction(fn, arg, { timeout: comparative ? 120000 : 480000, polling: 120 });
    await h.dispose();
  };
  const ready = async (id) =>
    until(
      (id) =>
        !!probe.view()?.projectId &&
        (!id || probe.view().projectId === id) &&
        (probe.renderer ? !!probe.renderer() : !!probe.view().diagnosticView?.current?.deref()) &&
        !!probe.history()?.index,
      id,
    );
  await ready(first);
  const home = async () => {
    await run(() => probe.bar().onHome());
    await until(() => !!probe.props("onOpenProject") && !probe.view()?.projectId);
  };
  const open = async (id) => {
    await page.evaluate((id) => probe.props("onOpenProject").onOpenProject(id), id);
    await ready(id);
  };
  const add = async (kind, x) => {
    await page.evaluate(
      ({ kind, x }) =>
        probe.view().onAddShape(
          {
            id: kind,
            kind,
            name: kind,
            src: "assets/editor/shape-icons-gray/" + kind + ".png",
            color: "#d41721",
          },
          { x, z: 8 },
        ),
      { kind, x },
    );
    await until((kind) => probe.view().shapes.some((s) => s.kind === kind), kind);
  };
  const change = async (name, index) => {
    const start = Date.now();
    await page.evaluate((name) => probe.bar()[name](), name);
    await until((index) => probe.history().index.current === index, index);
    await run(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
    return Date.now() - start;
  };
  const card = () =>
    run(() => probe.view().alignReferenceShapes.map((s) => [s.kind, s.x, s.paint?.[0]?.color]));
  const check = async (i) => {
    const result = await run(async () => {
      probe.mark();
      const s = probe.view().alignReferenceShapes[0],
        m = s.importedMesh;
      const hash = async (a) =>
        Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", Float64Array.from(a).buffer)), (n) =>
          n.toString(16).padStart(2, "0"),
        ).join("");
      return [
        probe.history().entries.current.length,
        probe.history().index.current,
        m.triangleCount,
        s.x,
        await hash(m.positions),
        m.normals ? await hash(m.normals) : null,
      ];
    });
    const e = expected[i];
    assert.deepEqual(result, [21, i, 500000, e.x, e.positions, e.normals]);
  };
  const metric = async (cycle, stage, start) => {
    const elapsed = Date.now() - start;
    const [heap, dom, state, targets] = await Promise.all([
      cdp.send("Runtime.getHeapUsage"),
      cdp.send("Memory.getDOMCounters"),
      run(() => probe.summary()),
      cdp.send("Target.getTargets"),
    ]);
    emit({
      cycle,
      stage,
      elapsed,
      heap,
      dom,
      ...state,
      workerTargets: targets.targetInfos.filter((t) => t.type === "worker").length,
      processes: processMemory(rootPid),
      storage: storageMode ? await storageSample(page) : undefined,
      rss: rss(),
    });
  };
  const backup = async () => {
    await run(() => probe.bar().onTopPanel("export"));
    await until(() => !!probe.props("onExportLyl"));
    const download = page.waitForEvent("download", { timeout: 90000 });
    await run(() => probe.props("onExportLyl").onExportLyl("painted", "unlimited", "download"));
    const bytes = [];
    for await (const chunk of await (await download).createReadStream()) bytes.push(chunk);
    return Buffer.concat(bytes);
  };
  // Drive the real production callbacks. The recovery file comes from a
  // fresh download and is deliberately distinct from the stored original.
  await add("box", 10);
  await until(() => probe.bar().canPaint);
  const paintStart = Date.now();
  await run(() => probe.bar().onPaint());
  await until(() => !!probe.view().paintPick);
  await run(() =>
    probe.view().onPaintPick({
      shapeId: probe.view().shapes[0].id,
      point: { x: 10, y: 20, z: 8 },
      normal: { x: 0, y: 1, z: 0 },
    }),
  );
  await until(() => probe.view().shapes[0].paint?.length === 1);
  await run(() => probe.bar().onPaint());
  await until(() => !probe.bar().paintActive);
  if (comparative) emit({ paintMs: Date.now() - paintStart });
  await add("ruler", -25);
  await until(() => probe.history().index.current === 3);
  const original = await card();
  const file = await backup();
  await home();
  await page
    .locator("input.hidden-file-input[aria-label]")
    .first()
    .setInputFiles({ name: "painted.lyl", mimeType: "application/octet-stream", buffer: file });
  await ready();
  const second = await active();
  assert.notEqual(first, second);
  assert.deepEqual(await card(), original);
  assert.equal(await run(() => probe.history().entries.current.length), 4);
  await home();
  await open(first);
  assert.deepEqual(await card(), original);
  emit({ first, second, restored: original });
  const diagnose = async () => {
    await run(() => {
      const panel = [...document.querySelectorAll("details")].find((d) =>
        d.querySelector("summary")?.textContent.includes("Memory diagnostics"),
      );
      if (!panel) throw Error("Diagnostics unavailable");
      panel.open = true;
      [...panel.querySelectorAll("button")].find((b) => b.textContent === "Start").click();
    });
    await until(() =>
      [...document.querySelectorAll("details tr")].some((t) => t.textContent.includes("workerPending")),
    );
  };
  const counters = () =>
    run(() =>
      Object.fromEntries(
        [...document.querySelectorAll("details tbody tr")].map((tr) => [
          tr.cells[0].textContent,
          tr.cells[1].textContent,
        ]),
      ),
    );
  const note = async (i) => {
    const v = await counters();
    emit({ i, counters: v });
    await run(() => {
      for (const d of document.querySelectorAll("details[open]"))
        if (d.querySelector("summary")?.textContent.includes("Memory diagnostics")) d.open = false;
    });
  };
  const edit = async (i) => {
    await until(() => probe.view().shapes.length === 2);
    const x = (await card())[0][1] + 1;
    const index = await run(() => probe.history().index.current);
    await run(() => {
      const v = probe.view(),
        s = v.shapes[0];
      v.onSelectShape(s.id);
      v.onUpdateShape(s.id, { x: s.x + 1 });
    });
    await until((x) => probe.view().shapes[0].x === x, x);
    await until((index) => probe.history().index.current > index, index);
    const undo = await change("onUndo", index);
    assert.equal((await card())[0][1], x - 1);
    const redo = await change("onRedo", index + 1);
    const now = await card();
    assert.deepEqual(now, [
      ["box", x, "#ffffff"],
      ["ruler", -25, original[1][2]],
    ]);
    const canvas = page.locator(".editor-stage canvas").first();
    const rect = await canvas.boundingBox();
    await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.mouse.wheel(0, i % 2 ? 80 : -80);
    await pause(450);
    return { undo, redo, x };
  };
  if (comparative) {
    await compareSession({
      page,
      cdp,
      run,
      emit,
      first,
      second,
      card,
      original,
      active,
      edit,
      home,
      open,
      ready,
      until,
      metric,
      change,
      check,
      pause,
      archive,
      expected,
      cycles,
      peak: () => peak,
    });
  } else if (mode === "history") {
    // Save with a nonempty redo stack, then discard the entire page.
    await home();
    await page
      .locator("input.hidden-file-input[multiple]")
      .first()
      .setInputFiles(archive, { timeout: 480000 });
    await ready();
    await until(() => probe.history().index.current === 20);
    const big = await active();
    await check(20);
    await change("onUndo", 19);
    await check(19);
    await run(() => {
      probe.previous = probe.view().projectId;
    });
    await home();
    await open(second);
    await until(
      () =>
        probe.summary().ownership.card?.designShapes === null &&
        probe.summary().ownership.writes.at(-1)?.status === "complete",
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready(second);
    await home();
    await open(big);
    await check(19);
    await change("onRedo", 20);
    await check(20);
    for (let j = 19; j >= 0; j--) {
      await change("onUndo", j);
      await check(j);
    }
    for (let j = 1; j <= 20; j++) {
      await change("onRedo", j);
      await check(j);
    }
    emit({ completed: "history", restoredIndex: 19, states: 21 });
  } else if (mode === "saves") {
    // Outside timed runs, compare the actual stored package on both sides of an abort.
    const storedHash = async () => {
      const data = await page.evaluate(async (id) => {
        const bytes = await new Promise((resolve, reject) => {
          const request = indexedDB.open("layerling.projectShapes");
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
            const read = db.transaction("projectShapes").objectStore("projectShapes").get(id);
            read.onerror = () => reject(read.error);
            read.onsuccess = () => resolve(read.result.lylPackage);
            db.close();
          };
        });
        return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)));
      }, first);
      return Buffer.from(data).toString("hex");
    };
    let lastGood;
    // Hold the completion callback, not the IDB transaction or its data.
    // The application must keep the in-flight queue's copy until notified.
    for (const [fault, x] of [
      ["hold", 16],
      ["abort", 18],
    ]) {
      await page.evaluate(
        ({ fault, x }) => {
          probe.previous = probe.view().projectId;
          probe.testWrite = fault;
          probe.intercepted = false;
          const v = probe.view();
          v.onUpdateShape(v.shapes[0].id, { x });
        },
        { fault, x },
      );
      await page.waitForFunction(() => probe.intercepted, null, { timeout: 30000 });
      await home();
      await open(second);
      await pause(1200);
      await metric(1, fault, Date.now());
      assert.equal(await run(() => probe.summary().ownership.card.designShapes), 2);
      if (fault === "hold") {
        await run(() => probe.acknowledge());
        await page.waitForFunction(() => probe.summary().ownership.card.designShapes === null, null, {
          timeout: 30000,
        });
        await metric(1, "acknowledged", Date.now());
        lastGood = await storedHash();
      } else {
        assert.equal(await storedHash(), lastGood);
      }
      await home();
      await open(first);
      assert.equal((await card())[0][1], x);
      assert.equal(await run(() => probe.history().entries.current.length), fault === "hold" ? 5 : 6);
      await run(() => {
        delete probe.testWrite;
      });
    }
    await run(() => {
      const v = probe.view();
      v.onUpdateShape(v.shapes[0].id, { x: 19 });
    });
    await page.waitForFunction(() => probe.summary().ownership.writes.at(-1)?.status === "complete", null, {
      timeout: 30000,
    });
    await pause(1200);
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready(first);
    assert.deepEqual(await card(), [["box", 19, "#ffffff"], original[1]]);
    assert.equal(await run(() => probe.history().entries.current.length), 7);
    for (const [index, x] of [
      [5, 18],
      [4, 16],
      [5, 18],
      [6, 19],
    ]) {
      await change(index < (await run(() => probe.history().index.current)) ? "onUndo" : "onRedo", index);
      assert.equal((await card())[0][1], x);
    }
    emit({ completed: "saves" });
  } else if (mode === "controls") {
    // Independent disposable profile. Faults do not enter the timed sessions.
    const alt = await context.newPage();
    await alt.goto(base + "/?editor=1&project=" + second + "&memoryDiagnostics=1", {
      waitUntil: "domcontentloaded",
    });
    await alt.waitForFunction(
      () =>
        probe.view()?.shapes.length === 2 &&
        probe.view().diagnosticView?.current?.deref()?.renderer.info.memory.geometries > 0,
      undefined,
      { timeout: 120000 },
    );
    const altCard = () =>
      alt.evaluate(() => probe.view().shapes.map((s) => [s.kind, s.x, s.paint?.[0]?.color]));
    assert.deepEqual(await altCard(), original);
    await metric(0, "twoPages", Date.now());
    await diagnose();
    await run(() => probe.bar().onTopPanel("export"));
    await until(() => !!probe.props("onExportStep"));
    let deliveries = 0;
    page.on("download", () => deliveries++);
    async function step() {
      const dl = page.waitForEvent("download", { timeout: 120000 });
      await run(() => probe.props("onExportStep").onExportStep("control", "download"));
      const bytes = [];
      for await (const chunk of await (await dl).createReadStream()) bytes.push(chunk);
      assert.match(Buffer.concat(bytes).toString(), /ISO-10303-21[\s\S]*END-ISO-10303-21/);
      await until(() => !probe.props("onExportStep")?.stepExporting);
    }
    const panel = async () => {
      if (!(await run(() => !!probe.props("onExportStep"))))
        await run(() => probe.bar().onTopPanel("export"));
      await until(() => !!probe.props("onExportStep"));
    };
    await step();
    await metric(0, "step", Date.now());
    await panel();
    const volumes = await run(async () => {
      const estimate = () => probe.props("onExportStep").onEstimatePrint(probe.view().shapes);
      const before = await estimate();
      probe.crash = true;
      const fallback = await estimate();
      const after = await estimate();
      return [before, fallback, after];
    });
    assert.deepEqual(volumes[0], volumes[1]);
    assert.deepEqual(volumes[0], volumes[2]);
    assert(await run(() => probe.events.includes("fault")));
    await step();
    await metric(0, "recovered", Date.now());
    await pause(1200);
    await note(0);
    await panel();
    await run(() => {
      probe.delay = true;
      probe.props("onExportStep").onExportStep("cancel", "download");
    });
    await until(() => probe.events.includes("held"));
    await home();
    await open(second);
    await until(() => probe.events.includes("terminated"));
    await run(() => probe.release());
    await pause(1300);
    assert.equal(deliveries, 2);
    assert.deepEqual(await altCard(), original);
    await alt.close();
    assert.deepEqual(await card(), original);
    await metric(0, "cancelled", Date.now());
    emit({ events: await run(() => probe.events), volumes, deliveries });
    await run(() => {
      const v = probe.view();
      v.onUpdateShape(v.shapes[0].id, { x: 16 });
    });
    await until(() => probe.view().shapes[0].x === 16);
    await pause(8000);
    await page.reload({ waitUntil: "domcontentloaded" });
    await ready(second);
    await until(() => probe.view().shapes[0]?.x === 16);
    const persisted = await card();
    assert.deepEqual(persisted, [["box", 16, "#ffffff"], original[1]]);
    emit({ persisted, completed: "controls" });
  } else if (mode === "retention") {
    await home();
    const started = Date.now();
    await page
      .locator("input.hidden-file-input[multiple]")
      .first()
      .setInputFiles(archive, { timeout: 480000 });
    await ready();
    await until(() => probe.history().index.current === 20);
    const opened = Date.now() - started;
    await check(20);
    const undo = await change("onUndo", 19);
    await check(19);
    const redo = await change("onRedo", 20);
    await check(20);
    await run(() => {
      probe.previous = probe.view().projectId;
    });
    await home();
    await metric(0, "hidden", Date.now());
    const t = Date.now();
    await open(second);
    const start = Date.now();
    emit({ opened, undo, redo, switchMs: start - t });
    for (const ms of [0, 1800, 10000, 30000, 60000]) {
      await pause(Math.max(0, start + ms - Date.now()));
      await metric(1, String(ms), start);
    }
    const collect = async (stage) => {
      await cdp.send("HeapProfiler.collectGarbage");
      await pause(500);
      await metric(1, stage, start);
    };
    await collect("collected");
    await home();
    await pause(1000);
    await collect("dashboard");
    await open(first);
    await pause(4000);
    await collect("next");
    assert.deepEqual(await card(), original);
    emit({ completed: 1, peak });
  } else if (mode === "snapshot") {
    // Private, separate attribution run. This changes collection timing.
    const { openSync, closeSync, writeFileSync } = await import("node:fs");
    async function capture(name) {
      const fd = openSync(process.env.SESSION_SNAPSHOT_DIR + "/" + name + ".heapsnapshot", "wx", 0o600);
      const receive = ({ chunk }) => writeFileSync(fd, chunk);
      cdp.on("HeapProfiler.addHeapSnapshotChunk", receive);
      try {
        await cdp.send("HeapProfiler.takeHeapSnapshot", { reportProgress: false });
      } finally {
        cdp.off("HeapProfiler.addHeapSnapshotChunk", receive);
        closeSync(fd);
      }
    }
    await home();
    await page
      .locator("input.hidden-file-input[multiple]")
      .first()
      .setInputFiles(archive, { timeout: 480000 });
    await ready();
    await until(() => probe.history().index.current === 20);
    emit({ discarded: await active() });
    await check(20);
    await change("onUndo", 19);
    await check(19);
    await change("onRedo", 20);
    await check(20);
    await home();
    await open(second);
    const switched = Date.now();
    await pause(60000);
    await cdp.send("HeapProfiler.collectGarbage");
    await metric(1, "before", switched);
    await pause(500);
    await capture("before");
    await home();
    await open(first);
    await pause(10000);
    await cdp.send("HeapProfiler.collectGarbage");
    await metric(2, "after", switched);
    await pause(500);
    await capture("after");
  } else {
    const saved = new Map([
      [first, original],
      [second, original],
    ]);
    const largeIds = [];
    if (mode === "fixed") {
      await home();
      await page
        .locator("input.hidden-file-input[multiple]")
        .first()
        .setInputFiles(archive, { timeout: 480000 });
      await ready();
      await until(() => probe.history().index.current === 20);
      await check(20);
      largeIds.push(await active());
      await run(() => {
        probe.previous = probe.view().projectId;
      });
      await home();
      await open(first);
      await until(() => probe.summary().ownership.card?.designShapes === null);
    }
    if (storageMode) {
      await pause(5000);
      await metric(0, "start", Date.now());
    }
    for (let i = 1; i <= cycles; i++) {
      const large = i % 10 === 0,
        before = await active(),
        next = before === first ? second : first;
      const start = Date.now();
      if (large) {
        await home();
        if (mode === "fixed") await open(largeIds[0]);
        else {
          await page
            .locator("input.hidden-file-input[multiple]")
            .first()
            .setInputFiles(archive, { timeout: 480000 });
          await ready();
          if (storageMode) largeIds.push(await active());
        }
        await until(
          () =>
            probe.view().shapes[0]?.importedMesh?.triangleCount === 500000 &&
            probe.history().index.current === 20,
        );
        await run(() => {
          probe.previous = probe.view().projectId;
        });
        const opened = Date.now() - start;
        await check(20);
        const steps = !storageMode && i % 20 === 0 ? 20 : 1,
          undo = [],
          redo = [];
        for (let j = 1; j <= steps; j++) {
          undo.push(await change("onUndo", 20 - j));
          await check(20 - j);
        }
        for (let j = 1; j <= steps; j++) {
          redo.push(await change("onRedo", 20 - steps + j));
          await check(20 - steps + j);
        }
        emit({ i, opened, undo, redo });
      } else {
        assert.deepEqual(await card(), saved.get(before));
        if (i % 5 === 1) await diagnose();
        const timing = await edit(i);
        saved.set(before, await card());
        if (i % 5 === 1) {
          await pause(1100);
          await note(i);
        }
        emit({ i, ...timing });
      }
      const closedId = await active();
      await home();
      assert.equal(await run(() => probe.editor().projectId), closedId);
      await metric(i, "hidden", Date.now());
      const switchStart = Date.now();
      await open(next);
      const end = Date.now();
      await metric(i, "switched", end);
      assert.deepEqual(await card(), saved.get(next));
      emit({ i, switchMs: end - switchStart, large });
      const times = storageMode
        ? large
          ? [1800, 10000, 60000]
          : [1800]
        : cycles < 10 || (mode === "extended" && i % 5 !== 0)
          ? [1800]
          : [1800, 10000, 60000];
      for (const t of times) {
        await pause(Math.max(0, end + t - Date.now()));
        await metric(i, String(t), end);
      }
      if ((storageMode || mode === "diagnostic" || mode === "extended") && i % 5 === 0) {
        if (storageMode && large) await until(() => probe.summary().ownership.card?.designShapes === null);
        await cdp.send("HeapProfiler.collectGarbage");
        await pause(500);
        await metric(i, "collected", end);
      }
    }
    if (storageMode) {
      const current = await active();
      await metric(cycles, "beforeRestart", Date.now());
      const stored = await storageSample(page);
      const ids = [first, second, ...largeIds];
      assert.deepEqual([...stored.keys].sort(), ids.slice().sort());
      if (!persistent) {
        // The next process cannot reopen an ephemeral profile.
        await home();
        for (const id of largeIds) {
          await open(id);
          await check(20);
          await checkStoredHistory(page, expected);
          await home();
        }
        await open(current);
        await pause(5000);
      }
      const prior = rootPid;
      // Chromium can restore the last tab on launch. Avoid an uninstrumented
      // second editor racing the measured load and triggering tab protection.
      await page.goto("about:blank");
      await context.close();
      await browser.close();
      await launch();
      assert.notEqual(rootPid, prior);
      // A bare editor creates a new design. Reopen the same small project on disk.
      const project = persistent ? "&project=" + encodeURIComponent(current) : "";
      await page.goto(base + "/?editor=1&memoryDiagnostics=1" + project, { waitUntil: "domcontentloaded" });
      await ready(persistent ? current : undefined);
      await pause(5000);
      await metric(cycles, "restarted", Date.now());
      const fresh = await storageSample(page);
      assert.equal(await run(() => probe.versions[0][1]), 0);
      if (persistent) {
        assert.deepEqual(fresh.keys, stored.keys);
        await home();
        for (const [id, value] of saved) {
          await open(id);
          assert.deepEqual(await card(), value);
          await home();
        }
        for (const id of largeIds) {
          await open(id);
          await check(20);
          await checkStoredHistory(page, expected);
          await home();
        }
      } else {
        assert(!ids.some((id) => fresh.keys.includes(id)));
      }
      emit({ verified: largeIds.length, persistent, states: 21 });
    }
    emit({ completed: cycles, peak });
  }
} catch (e) {
  console.error(
    await run(() => [
      location.href,
      probe.summary(),
      probe.history()?.index?.current,
      document.body.innerText.slice(-200),
    ]).catch(() => null),
  );
  throw e;
} finally {
  clearInterval(timer);
  await browser.close();
}
