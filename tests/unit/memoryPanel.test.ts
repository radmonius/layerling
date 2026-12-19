// @vitest-environment jsdom
import { act, createElement, Profiler } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { MemoryPanel } from "@/components/MemoryPanel";
import { diagnostics } from "@/lib/memoryDiagnostics";

vi.mock("@/components/workplane/ViewportOverlays", () => ({ sharedShapeGeometryCache: new Map() }));
vi.mock("@/lib/geometryWorker", () => ({ geometryWorkerMetrics: () => ({ workerPending: 0 }) }));

afterEach(() => {
  vi.unstubAllGlobals();
  history.replaceState(null, "", "/");
});

it("requires the editor flag, supports stop and reset, and tears down on unmount", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (key: string) => act(() => {
    root.render(createElement(MemoryPanel, { key, entries: { current: [] }, index: { current: 0 }, view: { current: null } }));
  });
  const click = (name: string) => act(() => {
    Array.from(host.querySelectorAll("button")).find(button => button.textContent === name)!.click();
  });
  try {
    render("off");
    expect(host.querySelector("details")).toBeNull();
    history.replaceState(null, "", "/?editor=1&memoryDiagnostics=1");
    render("on");
    expect(diagnostics.active).toBe(false);
    const interval = host.querySelector("input")!;
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(interval, "100");
      interval.dispatchEvent(new Event("input", { bubbles: true }));
    });
    click("Start");
    expect(diagnostics.intervalMs).toBe(250);
    expect(interval.value).toBe("250");
    expect(host.textContent).toContain("workerPending");
    click("Stop");
    expect(diagnostics.active).toBe(false);
    expect(diagnostics.report().samples.length).toBeGreaterThan(0);
    click("Reset");
    expect(diagnostics.report().samples).toHaveLength(0);
    click("Start");
  } finally {
    act(() => root.unmount());
  }
  expect(diagnostics.active).toBe(false);
  expect(diagnostics.report().samples).toHaveLength(0);
});

it("exports a local JSON snapshot and stops on a project switch", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  history.replaceState(null, "", "/?editor=1&memoryDiagnostics=1");
  const host = document.createElement("div");
  const root = createRoot(host);
  const render = (key: string) => act(() => {
    root.render(createElement(MemoryPanel, { key, entries: { current: [] }, index: { current: 0 }, view: { current: null } }));
  });
  const create = vi.fn((_blob: Blob) => "blob:local");
  const revoke = vi.fn();
  const click = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
  try {
    render("a");
    const buttons = host.querySelectorAll("button");
    act(() => buttons[0].click());
    diagnostics.begin("export LYL")?.(123);
    act(() => buttons[3].click());
    expect(click).toHaveBeenCalledOnce();
    expect(revoke).toHaveBeenCalledWith("blob:local");
    const blob = create.mock.calls[0][0];
    expect(blob.type).toBe("application/json");
    const data = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsText(blob);
    });
    expect(JSON.parse(data).current.packageBytes).toBe(123);
    render("b");
    expect(diagnostics.active).toBe(false);
    expect(diagnostics.report().samples).toHaveLength(0);
    expect(host.textContent).not.toContain("export LYL");
  } finally {
    click.mockRestore();
    act(() => root.unmount());
  }
});

it("avoids React commits during worker bursts and collapsed timer ticks", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers();
  history.replaceState(null, "", "/?editor=1&memoryDiagnostics=1");
  const host = document.createElement("div");
  const root = createRoot(host);
  const commits = vi.fn();
  try {
    act(() => root.render(createElement(Profiler, { id: "memory", onRender: commits },
      createElement(MemoryPanel, { entries: { current: [] }, index: { current: 0 }, view: { current: null } }))));
    act(() => host.querySelector("button")!.click());
    commits.mockClear();
    act(() => {
      for (let i = 0; i < 100; i++) diagnostics.begin("worker")?.();
      vi.advanceTimersByTime(2000);
    });
    expect(commits).not.toHaveBeenCalled();
    host.querySelector("details")!.open = true;
    act(() => vi.advanceTimersByTime(1000));
    expect(commits).toHaveBeenCalled();
    commits.mockClear();
    act(() => diagnostics.event("queued"));
    expect(commits).not.toHaveBeenCalled();
  } finally {
    act(() => root.unmount());
    vi.useRealTimers();
  }
});
