// Only numbers and fixed operation names survive a sample. Never store a document or message.
export type Metrics = Record<string, number | null>;
type Sample = { kind: "snapshot" | "event"; costMs: number; atMs: number; operation: string; durationMs: number | null; metrics: Metrics };
export const SAMPLE_LIMIT = 240;
const emptyCounters = () => ({
  workerCreated: 0, workerTerminated: 0, workerCancelled: 0,
  transferredOutBytes: 0, transferredInBytes: 0,
});
export function heapBytes(clock: object = performance) {
  try {
    return (clock as { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize ?? null;
  } catch {
    return null;
  }
}

export function uniqueBufferBytes(views: Iterable<ArrayBufferView>) {
  const seen = new Set<ArrayBufferLike>();
  let bytes = 0;
  for (const { buffer } of views) {
    if (!seen.has(buffer)) bytes += buffer.byteLength;
    seen.add(buffer);
  }
  return bytes;
}

class MemoryDiagnostics {
  private timer?: ReturnType<typeof setInterval>;
  private read?: () => Metrics;
  private quick?: () => Metrics;
  private failures = 0;
  private current: Metrics = {};
  private samples: Sample[] = [];
  private peaks: Metrics = {};
  private counters = emptyCounters();
  private latest: Metrics = { packageBytes: null };
  private generation = 0;
  intervalMs = 1000;

  get session() { return this.generation; }
  get active() { return !!this.read; }

  start(read: () => Metrics, interval = 1000, quick?: () => Metrics) {
    this.stop();
    // A worker could have exited while recording was paused.
    this.latest = { packageBytes: null };
    this.read = read;
    this.quick = quick;
    this.current = {};
    this.intervalMs = Number.isFinite(interval) ? Math.min(60_000, Math.max(250, Math.round(interval))) : 1000;
    this.timer = setInterval(() => this.sample(), this.intervalMs);
    this.sample("start");
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.read = undefined;
    this.quick = undefined;
    this.generation++;
  }

  reset() {
    this.generation++;
    this.samples = [];
    this.current = {};
    this.failures = 0;
    this.peaks = {};
    this.counters = emptyCounters();
    this.latest = { packageBytes: null };
    this.sample("reset");
  }

  count(key: keyof typeof this.counters, delta = 1) {
    if (this.active) this.counters[key] += delta;
  }

  update(values: Metrics) {
    if (!this.active) return;
    Object.assign(this.latest, values);
    this.highWater(values);
  }

  private highWater(values: Metrics) {
    for (const [key, value] of Object.entries(values)) {
      if (value !== null) this.peaks[key] = Math.max(this.peaks[key] ?? 0, value);
    }
  }

  // Operation bursts must not walk the scene or force a React render. Event records
  // omit snapshot-only metrics rather than presenting old estimates as new readings.
  event(operation: string, durationMs: number | null = null) {
    this.capture("event", operation, durationMs);
  }

  sample(operation = "interval", durationMs: number | null = null) {
    this.capture("snapshot", operation, durationMs);
  }

  private capture(kind: Sample["kind"], operation: string, durationMs: number | null) {
    if (!this.read) return;
    const atMs = performance.now();
    try {
      const metrics: Metrics = { jsHeapBytes: heapBytes(), ...this.quick?.() };
      if (kind === "snapshot") Object.assign(metrics, this.read());
      Object.assign(metrics, this.latest, this.counters);
      this.highWater(metrics);
      if (kind === "snapshot") this.current = { ...metrics };
      else Object.assign(this.current, metrics);
      if (this.samples.length >= SAMPLE_LIMIT) this.samples.shift();
      this.samples.push({ kind, atMs, operation, durationMs, metrics, costMs: performance.now() - atMs });
    } catch {
      // Keep the next sample and the application operation independent of probe failures.
      this.failures++;
    }
  }

  begin(operation: string) {
    if (!this.active) return;
    const generation = this.generation;
    this.event(operation + " start");
    const start = performance.now();
    return (bytes?: number) => {
      if (generation !== this.generation) return;
      if (bytes !== undefined) this.update({ packageBytes: bytes });
      this.event(operation, performance.now() - start);
    };
  }

  async measure<T>(operation: string, work: () => Promise<T>, size?: (result: T) => number) {
    const finish = this.begin(operation);
    let bytes: number | undefined;
    try {
      const result = await work();
      bytes = size?.(result);
      return result;
    } finally {
      finish?.(bytes);
    }
  }

  report() {
    return { intervalMs: this.intervalMs, failures: this.failures, current: { ...this.current }, highWater: { ...this.peaks }, samples: this.samples.slice() };
  }
}

export const diagnostics = new MemoryDiagnostics();
