import { it, expect } from "vitest";
import { spawn, execFileSync } from "node:child_process";
import { appendFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir, platform, arch, availableParallelism } from "node:os";
import { join, resolve } from "node:path";
import { createServer } from "vite";

const runs = Number(process.env.MEM_RUNS ?? 5);
it.runIf(process.env.MEM_BROWSER === "1")("browser memory workloads", async () => {
  const triangles = Number(process.env.MESH_TRIS ?? 200000);
  expect([200000, 500000, 1000000]).toContain(triangles);
  expect(Number.isInteger(runs) && runs > 0).toBe(true);
  const chrome = process.env.CHROME_BIN ?? "chromium";
  const environment = {
    sha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    dirty: Boolean(execFileSync("git", ["status", "--porcelain"]).length),
    containerMode: process.env.MEM_CONTAINER === "1", platform: platform(), arch: arch(), cpus: availableParallelism(), node: process.version,
    browser: execFileSync(chrome, ["--version"], { encoding: "utf8" }).trim(),
  };
  let receive: (body: string) => void;
  const server = await createServer({
    plugins: [{ name: "memory-test", configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.url?.startsWith("/?triangles=")) {
          res.setHeader("Content-Type", "text/html");
          res.end(`<script type="module">import("/tests/perf/memoryBrowser.ts").catch(e =>
            fetch("/result", {method:"POST",body:JSON.stringify({error:String(e)+" "+e.stack})}))</script>`);
        } else if (req.url === "/result" && req.method === "POST") {
          let body = "";
          req.on("data", chunk => body += chunk);
          req.on("end", () => { res.end(); receive(body); });
        } else next();
      });
    } }],
    configFile: false, publicDir: "apps/web/public", resolve: { alias: { "@": resolve("apps/web/src") } },
    logLevel: "error", define: { "process.env": "{}" }, server: { host: "127.0.0.1", port: 0, hmr: false },
    optimizeDeps: { entries: ["tests/perf/memoryBrowser.ts"] },
  });
  try {
    await server.listen();
    for (let run = 1; run <= runs; run++) for (const enabled of run % 2 ? [false, true] : [true, false]) {
      const profile = mkdtempSync(join(tmpdir(), "layerling-test-"));
      const url = server.resolvedUrls!.local[0] + "?triangles=" + triangles + "&enabled=" + enabled;
      const browser = spawn(chrome, ["--headless", "--disable-background-networking", "--enable-precise-memory-info",
        "--window-size=1440,900", "--user-data-dir=" + profile, ...(process.env.MEM_CONTAINER === "1" ? ["--no-sandbox"] : []), url],
        { env: { ...process.env, HOME: profile } });
      let log = "";
      browser.stderr.on("data", data => log = (log + data).slice(-3000));
      const exit = new Promise(resolve => browser.once("exit", resolve));
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const raw = await new Promise<string>((accept, reject) => {
          receive = accept;
          timer = setTimeout(() => reject(new Error("timeout " + log)), 180000);
          browser.once("exit", () => reject(new Error("browser exited " + log)));
        });
        const { result, error } = JSON.parse(raw);
        if (error) throw new Error(error);
        expect(result.enabled).toBe(enabled);
        expect(Object.keys(result.durations)).toHaveLength(result.webgl ? 15 : 14);
        if (enabled) {
          const { highWater, samples } = result.diagnostics;
          expect(result.diagnostics.failures).toBe(0);
          expect(samples.some((sample: { kind: string }) => sample.kind === "event")).toBe(true);
          expect(samples.every((sample: { costMs: number }) => Number.isFinite(sample.costMs) && sample.costMs >= 0)).toBe(true);
          expect(highWater.redoEntries).toBe(10);
          expect(highWater.workerPending).toBe(8);
          expect(highWater.workerCancelled).toBe(4);
          expect(highWater.transferredInBytes).toBeGreaterThan(0);
          expect(highWater.transferredOutBytes).toBeGreaterThan(0);
          expect(highWater.pendingPackingBytesEstimate).toBeGreaterThan(0);
          expect(samples.at(-1).metrics.workerPending).toBe(0);
          if (result.webgl) expect(highWater.triangles).toBe(result.actual);
        }
        expect(result.diagnostics.samples.length > 0).toBe(enabled);
        console.log(run, enabled, result.durations);
        appendFileSync(process.env.MEM_OUT ?? "memory-browser.jsonl", JSON.stringify({ ...environment, run, ...result }) + "\n");
      } finally {
        clearTimeout(timer);
        browser.kill();
        await exit;
        rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
      }
    }
  } finally {
    await server.close();
  }
}, 400000 * runs);
