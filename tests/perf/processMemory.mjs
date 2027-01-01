// Linux process attribution for a single Chromium tree. No browser flags or
// runtime dependencies are needed. RSS includes shared pages in each process.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
export function processMemory(root) {
  const rows = execFileSync("ps", ["-eo", "pid=,ppid=,rss="], { encoding: "utf8" })
    .trim()
    .split("\n")
    .map((x) => x.trim().split(/\s+/).map(Number));
  const result = {};
  function visit(pid, kb) {
    try {
      const dir = "/proc/" + pid + "/";
      const type = readFileSync(dir + "cmdline", "utf8").match(/--type=([^\0\s]+)/)?.[1];
      const role =
        pid === root
          ? "browser"
          : type === "gpu-process"
            ? "gpu"
            : ["utility", "renderer", "zygote"].includes(type)
              ? type
              : "other";
      const group = (result[role] ??= { count: 0, rss: 0, private: 0, shared: 0, pss: 0, unavailable: 0 });
      group.count++;
      group.rss += kb * 1024;
      try {
        const data = readFileSync(dir + "smaps_rollup", "utf8");
        const size = (label) => 1024 * Number(data.match(new RegExp("^" + label + ":\\s+(\\d+)", "m"))?.[1]);
        group.private += size("Private_Clean") + size("Private_Dirty");
        group.shared += size("Shared_Clean") + size("Shared_Dirty");
        group.pss += size("Pss");
      } catch {
        group.unavailable++;
      }
    } catch {
      /* exited during sampling */
    }
    for (const [child, parent, rss] of rows) if (parent === pid) visit(child, rss);
  }
  visit(root, rows.find((r) => r[0] === root)?.[2] ?? 0);
  return result;
}
