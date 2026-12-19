import { useEffect, useState, type RefObject } from "react";
import { diagnostics } from "@/lib/memoryDiagnostics";
import { memorySnapshot } from "@/lib/memorySnapshot";
import { geometryWorkerMetrics } from "@/lib/geometryWorker";
import { sharedShapeGeometryCache, type ThreeState } from "./workplane/ViewportOverlays";
import type { EditorHistoryEntry } from "@/lib/editorHistory";

export function MemoryPanel({ entries, index, view }: {
  entries: RefObject<EditorHistoryEntry[]>; index: RefObject<number>; view: RefObject<WeakRef<ThreeState> | null>;
}) {
  const [visible, show] = useState(false);
  const [interval, setIntervalMs] = useState(1000);
  const [, refresh] = useState(0);
  const redraw = () => refresh(n => n + 1);
  useEffect(() => {
    if (new URLSearchParams(location.search).get("memoryDiagnostics") !== "1") return;
    show(true);
    return () => { diagnostics.stop(); diagnostics.reset(); };
  }, []);
  if (!visible) return null;
  const { samples, highWater } = diagnostics.report();
  const current = samples.at(-1)?.metrics ?? {};
  function download() {
    const link = document.createElement("a");
    link.href = URL.createObjectURL(new Blob([JSON.stringify(diagnostics.report())], { type: "application/json" }));
    link.download = "layerling-memory.json";
    link.click();
    URL.revokeObjectURL(link.href);
  }
  return (
    <details style={{ position: "fixed", right: 16, bottom: 40, zIndex: 10000, padding: 10,
      background: "var(--panel)", border: "1px solid var(--border)", borderRadius: 8, maxHeight: "70vh", overflow: "auto", fontSize: 12 }}>
      <summary>Memory diagnostics · {diagnostics.active ? "recording" : "stopped"}</summary>
      <label>Interval (ms) <input type="number" min={250} step={250} value={interval} disabled={diagnostics.active}
        onChange={e => setIntervalMs(Number(e.target.value))} style={{ width: 80 }} /></label>
      <button type="button" disabled={diagnostics.active} onClick={() => {
        diagnostics.start(() => {
          redraw();
          return { ...memorySnapshot(entries.current, index.current, view.current?.deref(), sharedShapeGeometryCache.size), ...geometryWorkerMetrics() };
        }, interval);
        redraw();
      }}>Start</button>
      <button type="button" onClick={() => { diagnostics.stop(); redraw(); }}>Stop</button>
      <button type="button" onClick={() => { diagnostics.reset(); redraw(); }}>Reset</button>
      <button type="button" onClick={download}>Export JSON</button>
      <table><thead><tr><th>Metric</th><th>Current</th><th>High water</th></tr></thead>
        <tbody>{Object.entries(current).map(([key, value]) =>
          <tr key={key}><td>{key}</td><td>{value ?? "N/A"}</td><td>{highWater[key] ?? "N/A"}</td></tr>)}</tbody>
      </table>
      <p>Bytes overlap. WASM capacity includes free space. GPU values are estimates.</p>
      {samples.filter(s => s.durationMs !== null).slice(-8).reverse().map((s, i) =>
        <div key={i}>{s.operation} · {s.durationMs?.toFixed(1)} ms</div>)}
    </details>
  );
}
