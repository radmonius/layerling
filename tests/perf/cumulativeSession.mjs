import assert from "node:assert/strict";
import { join, dirname } from "node:path";
import { readFileSync, existsSync, writeFileSync } from "node:fs";
import { checkStoredHistory } from "./storageSession.mjs";

// Serialized into each packaged page. Use the same React hooks on all builds.
// Do not retain a fiber, renderer or history between evaluations.
export function commonProbe() {
  const renderers = new Set();
  window.__THREE_DEVTOOLS__ = new EventTarget();
  __THREE_DEVTOOLS__.addEventListener("observe", ({ detail }) => {
    if (detail.isWebGLRenderer) renderers.add(new WeakRef(detail));
  });
  probe.renderer = () => {
    for (const ref of renderers) {
      const r = ref.deref();
      if (!r) renderers.delete(ref);
      else if (r.domElement.isConnected && r.domElement.closest(".editor-stage")) return r;
    }
  };
  probe.history = () => {
    const props = probe.editor();
    if (!props) return;
    let history;
    probe.fiber((f) => {
      if (
        !f.memoizedProps ||
        f.memoizedProps.projectId !== props.projectId ||
        !Object.hasOwn(f.memoizedProps, "initialShapes")
      )
        return false;
      for (let h = f?.memoizedState; h; h = h.next) {
        const a = h.memoizedState,
          i = h.next?.memoizedState;
        if (
          Array.isArray(a) &&
          typeof a[0]?.fingerprint === "string" &&
          Array.isArray(a[0].shapes) &&
          Number.isInteger(i)
        ) {
          history = { entries: { current: a }, index: { current: i } };
          return true;
        }
      }
      return false;
    });
    return history;
  };
}

export async function compareSession(api) {
  const {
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
    peak,
  } = api;
  const stamp = Date.now;
  const sample = (stage) => metric(0, stage, stamp());
  const time = async (name, fn) => {
    const start = stamp();
    const value = await fn();
    emit({ name, ms: stamp() - start });
    return value;
  };
  const panel = async () => {
    if (!(await run(() => !!probe.props("onExportStep")))) await run(() => probe.bar().onTopPanel("export"));
    await until(() => !!probe.props("onExportStep"));
  };
  const download = async (step) => {
    await panel();
    const waiting = page.waitForEvent("download", { timeout: 360000 });
    await page.evaluate(
      (step) =>
        step
          ? probe.props("onExportStep").onExportStep("block", "download")
          : probe.props("onExportLyl").onExportLyl("mesh", "unlimited", "download"),
      step,
    );
    const dl = await waiting;
    assert.equal(await dl.failure(), null);
    assert.match(dl.suggestedFilename(), step ? /\.step$/i : /\.lyl$/i);
    return dl;
  };
  const solid = async () => {
    await panel();
    const measure = () => run(() => probe.props("onExportStep").onEstimatePrint(probe.view().shapes));
    const firstEstimate = await time("measure", measure);
    assert(Math.abs(firstEstimate.volumeMm3 - 8000) < 1e-6);
    const dl = await time("stepExport", () => download(true));
    const data = readFileSync(await dl.path());
    assert.match(data.toString(), /ISO-10303-21[\s\S]*END-ISO-10303-21/);
    const file = process.env.STEP_FIXTURE || join(process.env.SESSION_PROFILE_PARENT, "block.step");
    if (!existsSync(file)) {
      assert.equal(process.env.ARM, "F");
      writeFileSync(file, data, { flag: "wx" });
    }
    await sample("stepExport");
    const index = await run(() => probe.history().index.current);
    await time("stepImport", async () => {
      await page.locator('input.hidden-file-input[multiple][accept*="step" i]').last().setInputFiles(file);
      await until(() => probe.view().alignReferenceShapes.length > 2);
    });
    const imported = await run(() => probe.view().alignReferenceShapes.at(-1));
    assert(imported.importedMesh?.positions?.length);
    for (const dim of ["width", "height", "depth"]) assert(Math.abs(imported[dim] - 20) < 0.01);
    await change("onUndo", index);
    await sample("stepImport");
    if (cycles === 1)
      emit({
        capacityBytes: await Promise.all(
          page.workers().map((w) => w.evaluate(() => self.sampleCapacity?.() ?? null).catch(() => null)),
        ),
      });
    await panel();
    await run(() => {
      probe.crash = true;
    });
    try {
      const fallback = await time("fault", measure);
      const recovery = await time("recovery", measure);
      assert.deepEqual(fallback, firstEstimate);
      assert.deepEqual(recovery, firstEstimate);
      emit({ recovered: await run(() => probe.events.includes("fault")), volume: firstEstimate.volumeMm3 });
    } catch (error) {
      emit({ recovered: false, error: String(error).slice(0, 150) });
    }
    await sample("recovery");
  };
  if (cycles === 1) {
    await solid();
    emit({ completed: 1 });
    return;
  }
  await home();
  const maxima = { js: 0, backing: 0, samples: 0 };
  let pending;
  const timer = setInterval(() => {
    if (pending) return;
    pending = cdp
      .send("Runtime.getHeapUsage")
      .then((h) => {
        maxima.js = Math.max(maxima.js, h.usedSize);
        maxima.backing = Math.max(maxima.backing, h.backingStorageSize);
        maxima.samples++;
      })
      .catch(() => {
        maxima.missed = (maxima.missed || 0) + 1;
      })
      .finally(() => {
        pending = undefined;
      });
  }, 200);
  try {
    await time("cold", async () => {
      await page
        .locator("input.hidden-file-input[multiple]")
        .first()
        .setInputFiles(archive, { timeout: 480000 });
      await ready();
      await until(() => probe.history().index.current === 20);
    });
    const big = await active();
    await run(() => {
      probe.previous = probe.view().projectId;
    });
    await check(20);
    await sample("opened");
    if (cycles === 2) {
      await checkStoredHistory(page, expected);
      await change("onUndo", 19);
      await check(19);
      await change("onRedo", 20);
      await check(20);
    } else {
      const undo = [],
        redo = [];
      for (let i = 19; i >= 0; i--) {
        undo.push(await change("onUndo", i));
        await check(i);
      }
      for (let i = 1; i <= 20; i++) {
        redo.push(await change("onRedo", i));
        await check(i);
      }
      emit({ undo, redo });
    }
    await sample("traversed");
    const dl = await time("projectExport", () => download(false));
    await home();
    await sample("home");
    await time("switch", () => open(first));
    await until(
      () =>
        probe.summary().ownership.writes.at(-1)?.status === "complete" &&
        probe.summary().ownership.card?.designShapes === null,
    );
    await sample("saved");
    for (let i = 1; i <= 2; i++) {
      await home();
      await time("reopen" + i, () => open(big));
      await check(20);
      await checkStoredHistory(page, expected);
      await home();
      await open(second);
    }
    await sample("switched");
    await pause(10000);
    await sample("idle");
    if (cycles === 2) {
      await home();
      const roundtrip = join(dirname(await dl.path()), "roundtrip.lyl");
      await dl.saveAs(roundtrip);
      await page
        .locator("input.hidden-file-input[multiple]")
        .first()
        .setInputFiles(roundtrip, { timeout: 480000 });
      await ready();
      await check(20);
      await checkStoredHistory(page, expected);
      emit({ completed: 2 });
      return;
    }
    const saved = new Map([
      [first, original],
      [second, original],
    ]);
    const edits = [];
    for (let i = 1; i <= cycles; i++) {
      const before = await active(),
        next = before === first ? second : first;
      assert.deepEqual(await card(), saved.get(before));
      const start = stamp();
      const v = await edit(i);
      saved.set(before, await card());
      const edited = stamp();
      await home();
      await open(next);
      assert.deepEqual(await card(), saved.get(next));
      edits.push({ ...v, editMs: edited - start, switchMs: stamp() - edited });
      if (i % 5 === 0) await sample("edit" + i);
    }
    emit({ edits });
    await pause(10000);
    await sample("endIdle");
    emit({ maxima, peak: peak() });
  } finally {
    clearInterval(timer);
    await pending;
  }
  await cdp.send("HeapProfiler.collectGarbage");
  await pause(500);
  await sample("collected");
  // Return to the same edited box on each build for STEP and recovery controls.
  await home();
  await open(first);
  await solid();
  emit({ completed: cycles });
}

// Auxiliary one-box control only. Observe memories exposed at instantiation.
// An empty sample means no memory observed, never evidence of zero capacity.
export function watchCapacity() {
  const memories = new Set();
  const seen = new WeakSet();
  const watch = (memory) => {
    if (memory instanceof WebAssembly.Memory && !seen.has(memory)) {
      seen.add(memory);
      memories.add(new WeakRef(memory));
    }
  };
  for (const key of ["instantiate", "instantiateStreaming"]) {
    const original = WebAssembly[key];
    WebAssembly[key] = function (...args) {
      const result = original.apply(this, args);
      result
        .then((value) => {
          for (const item of Object.values((value.instance || value).exports)) watch(item);
          watch(args[1]?.env?.memory);
        })
        .catch(() => {});
      return result;
    };
  }
  self.sampleCapacity = () => Array.from(memories, (r) => r.deref()?.buffer.byteLength).filter(Boolean);
}
