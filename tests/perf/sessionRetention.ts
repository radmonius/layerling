// Keep only weak identities. Reading a WeakRef pins the target until the end
// of this job, so sample after collection and yield before collecting again.
export function sessionRetention() {
  const groups = new Map<string, Set<WeakRef<object>>>();
  const seen = new WeakSet<object>();
  function watch(kind: string, value: object) {
    if (seen.has(value)) return;
    seen.add(value);
    let refs = groups.get(kind);
    if (!refs) groups.set(kind, refs = new Set());
    refs.add(new WeakRef(value));
  }
  function sample() {
    const result: Record<string, number> = {};
    for (const [kind, refs] of groups) {
      for (const ref of refs) if (!ref.deref()) refs.delete(ref);
      result[kind] = refs.size;
    }
    return result;
  }
  return { watch, sample };
}
