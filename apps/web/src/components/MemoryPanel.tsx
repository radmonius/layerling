import { memo, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { diagnostics } from "@/lib/memoryDiagnostics";
import { memorySnapshot } from "@/lib/memorySnapshot";
import { geometryWorkerMetrics } from "@/lib/geometryWorker";
import { sharedShapeGeometryCache, type ThreeState } from "./workplane/ViewportOverlays";
import type { EditorHistoryEntry } from "@/lib/editorHistory";

export const MemoryPanel = memo(function MemoryPanel({ entries, index, view }: {
  entries: RefObject<EditorHistoryEntry[]>; index: RefObject<number>; view: RefObject<WeakRef<ThreeState> | null>;
}) {
  const [requested] = useState(() => typeof location !== "undefined" && new URLSearchParams(location.search).get("memoryDiagnostics") === "1");
  const panel = useRef<HTMLDetailsElement>(null);
  const [interval, setIntervalMs] = useState("1000");
  const [, refresh] = useState(0);
  const redraw = () => refresh(n => n + 1);
  useLayoutEffect(() => {
    if (!requested) return;
    // React can render the new project before cleaning up the previous keyed panel.
    // Read the cleared collector again before the browser paints that first frame.
    refresh(n => n + 1);
    return () => { diagnostics.stop(); diagnostics.reset(); };
  }, [requested]);
  if (!requested) return null;
  const { samples, highWater, current, failures } = diagnostics.report();
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(diagnostics.report())], { type: "application/json" }));
    link.download = "layerling-memory.json";
    try {
      link.click();
    } finally {
      URL.revokeObjectURL(link.href);
    }
  }
  return (
    <details ref={panel} onToggle={() => { if (panel.current?.open) redraw(); }} style={{ position: "fixed", right: 16, bottom: 40, zIndex: 10000, padding: 10,
      background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, maxHeight: "70vh", overflow: "auto", fontSize: 12 }}>
      <summary>Memory diagnostics · {diagnostics.active ? "recording" : "stopped"}</summary>
      <label>Interval (ms) <input type="text" inputMode="numeric" value={interval} disabled={diagnostics.active}
        onChange={e => { if (/^\d*$/.test(e.target.value)) setIntervalMs(e.target.value); }} style={{ width: 80 }} /></label>
      <button type="button" disabled={diagnostics.active} onClick={() => {
        diagnostics.start(() => {
          if (panel.current?.open) redraw();
          return memorySnapshot(entries.current, index.current, view.current?.deref(), sharedShapeGeometryCache.size);
        }, Number(interval || "1000"), geometryWorkerMetrics);
        setIntervalMs(String(diagnostics.intervalMs));
        redraw();
      }}>Start</button>
      <button type="button" onClick={() => { diagnostics.stop(); redraw(); }}>Stop</button>
      <button type="button" onClick={() => { diagnostics.reset(); redraw(); }}>Reset</button>
      <button type="button" onClick={download}>Export JSON</button>
      <p>Last sample {samples.at(-1)?.costMs.toFixed(3) ?? "—"} ms · Failed samples {failures}</p>
      <table><thead><tr><th>Metric</th><th>Current</th><th>High water</th></tr></thead>
        <tbody>{Object.entries(current).map(([key, value]) =>
          <tr key={key}><td>{key}</td><td>{value ?? "N/A"}</td><td>{highWater[key] ?? "N/A"}</td></tr>)}</tbody>
      </table>
      <p>Bytes overlap. WASM capacity includes free space. GPU values are estimates.</p>
      {samples.filter(s => s.durationMs !== null).slice(-8).reverse().map((s, i) =>
        <div key={i}>{s.operation} · {s.durationMs?.toFixed(1)} ms</div>)}
    </details>
  );
});
