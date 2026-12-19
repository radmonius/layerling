// @vitest-environment jsdom
import { act, createElement } from "react";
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
    click("Start");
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
