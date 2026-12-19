/** A closed bumpy ball as a triangle soup at Float32 precision, 2 * nu * nv triangles. */
export function ballGrid(triangles: number) {
  const nv = Math.max(4, Math.round(Math.sqrt(triangles / 2)));
  const nu = Math.max(4, Math.round(triangles / 2 / nv));
  const point = (u: number, v: number): [number, number, number] => {
    const a = (u / nu) * Math.PI * 2, b = (v / nv) * Math.PI;
    const r = 40 + 3 * Math.sin(a * 7) * Math.sin(b * 5) + 1.5 * Math.cos(a * 13 + b * 11);
    return [Math.fround(r * Math.sin(b) * Math.cos(a)), Math.fround(r * Math.cos(b) + 45), Math.fround(r * Math.sin(b) * Math.sin(a))];
  };
  return { nu, nv, point, count: nu * nv * 2 };
}

export function ballStl(triangles: number): ArrayBuffer {
  const { nu, nv, point, count } = ballGrid(triangles);
  const buffer = new ArrayBuffer(84 + count * 50);
  const view = new DataView(buffer);
  view.setUint32(80, count, true);
  let at = 84;
  const tri = (a: number[], b: number[], c: number[]) => {
    at += 12;
    for (const p of [a, b, c]) { view.setFloat32(at, p[0], true); view.setFloat32(at + 4, -p[2], true); view.setFloat32(at + 8, p[1], true); at += 12; }
    at += 2;
  };
  for (let v = 0; v < nv; v += 1) for (let u = 0; u < nu; u += 1) {
    const p00 = point(u, v), p10 = point(u + 1, v), p01 = point(u, v + 1), p11 = point(u + 1, v + 1);
    tri(p00, p01, p10); tri(p10, p01, p11);
  }
  return buffer;
}
