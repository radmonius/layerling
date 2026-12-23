import { expect, it, vi } from "vitest";
import type { Brep } from "@/lib/brepKernel";
import { stepHandleScope } from "@/lib/stepHandleScope";

it("tracks only owned results on a frozen module, even with aliases and cleanup exceptions", async () => {
  const borrowed = { delete: vi.fn() };
  const broken = { delete: vi.fn(() => { throw Error("cleanup"); }) };
  const owned = { delete: vi.fn() };
  const released = { delete: vi.fn(), disposed: true };
  const module = Object.freeze({
    box: () => broken,
    translate: () => borrowed,
    fuseAll: () => ({ ok: true, value: borrowed }),
    importSTEP: async () => ({ ok: true, value: owned }),
    getSolids: () => [owned, released],
    getKernel: () => borrowed,
  }) as unknown as Brep;
  const scope = stepHandleScope(module);
  const input = borrowed as unknown as ReturnType<Brep["box"]>;
  scope.brep.box(1, 1, 1);
  scope.brep.translate(input, [0, 0, 0]);
  scope.brep.fuseAll([input, input]);
  await scope.brep.importSTEP(new Blob());
  scope.brep.getSolids(input);
  scope.brep.getKernel();
  scope.release();
  scope.release();
  expect(borrowed.delete).not.toHaveBeenCalled();
  expect(released.delete).not.toHaveBeenCalled();
  expect(broken.delete).toHaveBeenCalledTimes(1);
  expect(owned.delete).toHaveBeenCalledTimes(1);
});
