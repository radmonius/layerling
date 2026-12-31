// Linux, Node 24. Serve the existing Phase 2B.1 fixture to a fresh headless profile.
import { workerHeapProbe } from "./workerHeap.mjs";
import { createServer } from "vite";
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { once } from "node:events";

const dir = process.argv[2];
const paintSwitch = process.argv[3] === "--paint-switch";
const caches = paintSwitch || process.argv[3] === "--caches";
const sessions = caches || process.argv[3] === "--sessions";
const rendering = sessions || process.argv[3] === "--rendering";
const startupFault = process.argv[3] === "--worker-init-fault";
const workerFault = startupFault || process.argv[3] === "--worker-fault";
const stepWorker = workerFault || process.argv[3] === "--step-worker";
const stepPage = process.argv[3] === "--step-page";
const kernels = rendering || stepPage || stepWorker || process.argv[3] === "--kernels";
const page = workerFault ? "workerFaultPage" : sessions ? "sessionPage" : rendering ? "renderPage" : stepPage ? "stepPage" : stepWorker ? "stepWorkerPage" : kernels ? "kernelPage" : "reopenPage";
const probe = kernels ? (await import("./kernelProbe.mjs")).kernelProbe : null;
const render = rendering ? (await import("./renderProbe.mjs")).renderProbe : null;
let phasePeak = 0, lastRss = 0;
const profile = mkdtempSync(join(tmpdir(), "layerling-reopen-"));
let finish, fail, measuring = false, rss = 0;
const done = new Promise((resolve, reject) => { finish = resolve; fail = reject; });
const server = await createServer({
  ...(rendering ? { oxc: { jsx: { runtime: "automatic" } } } : {}),
  configFile: false, publicDir: kernels ? "apps/web/public" : false, logLevel: "error", define: { "process.env": "{}" },
  resolve: { alias: { "@": resolve("apps/web/src") } },
  server: { host: "127.0.0.1", port: 0, hmr: false },
  optimizeDeps: { entries: [`tests/perf/${page}.ts`] },
  plugins: [{
    name: "reopen-measurement",
    enforce: "pre",
    transform(code, id) {
      // Emulate Next.js build ID substitution for both the page and the decompression worker.
      if (id.endsWith("/lib/buildStamp.ts")) return code.replace("process.env.NEXT_PUBLIC_BUILD_ID", JSON.stringify("benchmark"));
      if (render) return render(code, id, caches) ?? probe(code, id, false);
      if (startupFault && id.endsWith("/lib/geometryWorker.ts")) {
        code = code.replace("const response = event.data;", 'const response = event.data; if (response.message === "setup trap") globalThis.setupFailed = true;');
      }
      if (startupFault && id.endsWith("/lib/editorMeshCore.ts")) {
        code = code.replace("runtime.setup();", 'if (globalThis.failSetup) throw new WebAssembly.RuntimeError("setup trap"); runtime.setup();');
      }
      if (workerFault && id.includes("/workers/geometry.worker.ts")) {
        // After one successful STEP operation, fail before the next task starts.
        const mark = "let result: unknown;";
        if (!code.includes(mark)) throw Error("Missing fault injection site");
        if (startupFault) code = code.replace("const request = event.data;", 'const request = event.data; globalThis.failSetup = request.task === "warm";');
        else code = code.replace(mark, 'if (request.requestId === 2) throw new WebAssembly.RuntimeError("test trap"); ' + mark);
      }
      if (probe) return probe(code, id, stepWorker);
      if (!id.endsWith("/lib/lylProject.ts")) return;
      for (const [stage, anchor] of [
        ["expanded", 'raw = parseJsonBytes(files["project.json"]);'],
        // Both sequential and batched hashing check the asset kind after verifying its digest.
        ["hash", 'if (asset.kind === "source" && !["stl", "obj"'],
        ["decode", "const brepRecord = node.importedMesh.brepStepAssetId"],
        ["history", "const history = document.history.entries.map((entry) => withHistoryPlateChange(editorHistoryEntry("],
      ]) {
        if (!code.includes(anchor)) throw Error("Missing checkpoint " + stage);
        code = code.replace(anchor, 'globalThis.reopenMark("' + stage + '");\n' + anchor);
      }
      return code;
    },
    configureServer(s) {
      s.middlewares.use((req, res, next) => {
        // The staged Manifold glue keeps its current view private. Expose only in this test server.
        if (kernels && req.url?.split("?")[0] === "/manifold.js") {
          const glue = readFileSync("apps/web/public/manifold.js", "utf8");
          const anchor = "HEAPU8=new Uint8Array(b)";
          if (!glue.includes(anchor)) throw Error("Missing Manifold heap view");
          res.setHeader("Content-Type", "text/javascript");
          res.end(glue.replace(anchor, "Module.HEAPU8=" + anchor));
          return;
        }
        if (kernels && req.url?.startsWith("/occt/")) req.url = req.url.split("?")[0];
        if (workerFault && req.url === "/init-fault") { res.end(JSON.stringify(startupFault)); return; }
        if (sessions && req.url === "/cache-mode") { res.end(JSON.stringify(paintSwitch ? "paint" : caches)); return; }
        if (sessions && req.url === "/session-size") { res.end(process.argv[4] ?? "20"); return; }
        if (rendering && req.url?.startsWith("/stage?")) { console.error(decodeURIComponent(req.url)); res.end(); return; }
        if (req.url === "/") {
          res.setHeader("Content-Type", "text/html");
          res.end(`<script type="module">import("/tests/perf/${page}.ts").then(m => m.measure())
            .catch(e => ({error:String(e)+" "+e.stack})).then(data => fetch("/result",{method:"POST",body:JSON.stringify(data)}))</script>`);
        } else if (stepWorker && req.url === "/worker-heap") {
          sampleWorker().then(data => res.end(JSON.stringify(data)), error => {
            res.statusCode = 500;
            res.end(String(error));
          });
        } else if (kernels && req.url === "/memory") {
          measuring = true;
          res.end(JSON.stringify({ phasePeak, lastRss }));
          phasePeak = lastRss;
        } else if (req.url === "/expected.json" || req.url === "/fixture.lyl") {
          res.end(readFileSync(join(dir, req.url.slice(1))));
          if (req.url === "/fixture.lyl") measuring = true;
        } else if (req.url === "/opened") {
          measuring = false;
          res.end();
        } else if (req.url === "/result") {
          let body = "";
          req.on("data", chunk => body += chunk);
          req.on("end", () => { res.end(); finish(body); });
        } else next();
      });
    },
  }],
});
await server.listen();
const browser = spawn(process.env.CHROME_BIN ?? "chromium", ["--headless", ...(rendering ? ["--enable-unsafe-swiftshader","--window-size=900,650"] : []), ...(stepWorker ? ["--remote-debugging-pipe"] : []), "--disable-background-networking",
  "--enable-precise-memory-info", "--js-flags=--expose-gc", "--user-data-dir=" + profile,
  ...(process.env.MEM_CONTAINER === "1" ? ["--no-sandbox"] : []), server.resolvedUrls.local[0]],
  { env: { ...process.env, HOME: profile }, stdio: stepWorker ? ["ignore", "ignore", "pipe", "pipe", "pipe"] : "pipe" });
const sampleWorker = stepWorker ? workerHeapProbe(browser) : null;
let log = "";
browser.stderr.on("data", chunk => { log = (log + chunk).slice(-1500); });
const exit = once(browser, "exit");
browser.once("exit", () => fail(Error(log)));
const timeout = setTimeout(() => fail(Error("Timeout " + log)), sessions ? 1200000 : rendering ? 480000 : 180000);
const timer = setInterval(() => {
  if (!measuring) return;
  const rows = execFileSync("ps", ["-eo", "pid=,ppid=,rss="], { encoding: "utf8" }).trim().split("\n")
    .map(line => line.trim().split(/\s+/).map(Number));
  const sum = pid => rows.filter(row => row[1] === pid).reduce((total, [child,, kb]) => total + kb + sum(child), 0);
  lastRss = (sum(browser.pid) + (rows.find(row => row[0] === browser.pid)?.[2] ?? 0)) * 1024;
  phasePeak = Math.max(phasePeak, lastRss);
  rss = Math.max(rss, lastRss);
}, 50);
try {
  const result = JSON.parse(await done);
  if (result.error || !rss) throw Error(result.error ?? "Missing RSS");
  console.log(JSON.stringify({ sha: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(), rss, ...result }));
} finally {
  clearTimeout(timeout);
  clearInterval(timer);
  browser.kill();
  await exit;
  await server.close();
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 });
}
