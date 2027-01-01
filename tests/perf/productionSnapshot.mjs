// Offline analysis for Chromium 156 heap snapshots from productionSession.mjs.
// Print counts only. Heap snapshots can contain the entire document.
import { readFileSync } from "node:fs";

// Compare strong reachability with and without the discarded ID property.
// This is a graph estimate and can include multiple maps sharing that key.
if (!process.argv[3]?.startsWith("project-")) throw Error("Pass the discarded synthetic project ID");
const {
  snapshot: { meta },
  nodes,
  edges,
  strings,
} = JSON.parse(readFileSync(process.argv[2], "utf8"));
const nw = meta.node_fields.length,
  ew = meta.edge_fields.length;
const count = nodes.length / nw;
if (
  meta.node_fields.slice(0, 5).join() !== "type,name,id,self_size,edge_count" ||
  meta.edge_fields.join() !== "type,name_or_index,to_node"
)
  throw Error("Unexpected snapshot layout");
const offsets = new Uint32Array(count + 1);
const byId = new Map();
for (let i = 0; i < count; i++) {
  offsets[i + 1] = offsets[i] + nodes[i * nw + 4] * ew;
  byId.set(nodes[i * nw + 2], i);
}

// V8 shows a WeakMap pair from both its key and its table. A value may be
// followed only once BOTH are reachable. Revisit deferred pairs to a fixed point.
function reachable(skip) {
  const live = new Uint8Array(count);
  const queue = [0];
  live[0] = 1;
  const pairs = [];
  function visit(i) {
    if (!live[i]) {
      live[i] = 1;
      queue.push(i);
    }
  }
  let head = 0;
  while (head < queue.length) {
    while (head < queue.length) {
      const i = queue[head++];
      for (let j = offsets[i]; j < offsets[i + 1]; j += ew) {
        const target = edges[j + 2] / nw;
        const type = meta.edge_types[0][edges[j]];
        if (live[target] || type === "weak") continue;
        const name = strings[edges[j + 1]];
        if (skip && type === "property" && name === process.argv[3]) continue;
        if (type === "internal" && name?.includes("part of key")) {
          const match = name.match(/part of key .*?@(\d+)\) -> value .* pair in WeakMap \(table @(\d+)\)/);
          if (!match) throw Error("Unexpected WeakMap format");
          pairs.push([byId.get(+match[1]), byId.get(+match[2]), target]);
        } else visit(target);
      }
    }
    for (const [key, table, value] of pairs) if (live[key] && live[table]) visit(value);
  }
  return live;
}

const full = reachable(false),
  cut = reachable(true);
let objects = 0,
  bytes = 0,
  backing = 0,
  coordinates = 0;
for (let i = 0; i < count; i++) {
  if (!full[i] || cut[i]) continue;
  const size = nodes[i * nw + 3],
    name = strings[nodes[i * nw + 1]];
  objects++;
  bytes += size;
  if (name === "system / JSArrayBufferData") backing += size;
  if (name === "(object elements)" && size === 36000008) coordinates++;
}
console.log({ objects, bytes, backing, coordinates });
