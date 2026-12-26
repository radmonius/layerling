import type { Brep } from "@/lib/brepKernel";

// Adapted from henmedia/layerling gp33-01 (eaeb0bfb0, 3348f0f7d). Only these
// factories return owned handles. Never claim the adapter, input solids or
// raw kernel cache entries. Keep this list in sync with the STEP builders.
const factories = new Set<keyof Brep>([
  "box", "cylinder", "cone", "sphere", "ellipsoid", "translate", "rotate",
  "scale", "mirror", "compound", "applyMatrix", "fromBREP", "cutAll",
  "fuseAll", "clone", "importSTEP", "getSolids", "getShells", "getFaces",
]);

type Handle = { delete(): void; disposed?: boolean };

/** A separate view per STEP operation, including across awaits. The module itself can be frozen. */
export function stepHandleScope(module: Brep) {
  const owned = new Set<Handle>();
  const brep = new Proxy({} as Brep, {
    get(_, key: keyof Brep) {
      const factory = module[key];
      if (!factories.has(key) || typeof factory !== "function") return factory;
      return (...args: unknown[]) => {
        const track = (result: unknown) => {
          // Result<T>, subshape lists and direct factories have distinct return types.
          const value = result && typeof result === "object" && "ok" in result
            ? (result.ok && "value" in result ? result.value : null)
            : result;
          for (const handle of Array.isArray(value) ? value : [value]) {
            if (typeof handle?.delete !== "function" || args.includes(handle)) continue;
            if ((key === "compound" || key === "fuseAll") && Array.isArray(args[0]) && args[0].includes(handle)) continue;
            owned.add(handle);
          }
          return result;
        };
        const result = Reflect.apply(factory, module, args);
        return key === "importSTEP" ? Promise.resolve(result).then(track) : track(result);
      };
    },
  });
  return {
    brep,
    release(dispose: (handle: Handle) => void = handle => handle.delete()) {
      for (const handle of owned) {
        try {
          // An earlier cut or parent disposal can already have released this wrapper.
          if (!handle.disposed) dispose(handle);
        } catch {
          // Finish the remaining handles without masking an operation error.
        }
      }
      owned.clear();
    },
  };
}
