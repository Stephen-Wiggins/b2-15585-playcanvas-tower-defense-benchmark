import * as pc from 'playcanvas';
export type Point = [number, number, number];
const pi = Math.PI;
// Facet lighting in vertex colors keeps the static terrain in a single draw call.
export class Geometry {
  pos: number[] = [];
  colors: number[] = [];
  face(points: Point[], hex: string, k = 1) {
    const n = parseInt(hex.slice(1), 16);
    const c = [n >> 16, (n >> 8) & 255, n & 255].map((a) =>
      Math.min(255, Math.round(255 * ((a * k) / 255) ** 1.92)),
    );
    for (let i = 2; i < points.length; i++)
      for (const p of [points[0], points[i - 1], points[i]]) {
        this.pos.push(...p);
        this.colors.push(...c, 255);
      }
  }
  // Polygonal frustum. A four-sided frustum with phase 45° forms a box.
  solid(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    c: string,
    n = 4,
    t = 1,
    a = 0,
    lean = 0,
  ) {
    const r = n === 4 ? Math.SQRT2 / 2 : 0.5,
      lo: Point[] = [],
      hi: Point[] = [];
    for (let i = 0; i < n; i++) {
      const u = ((i + 0.5) * 2 * pi) / n,
        dx = r * w * Math.cos(u),
        dz = r * d * Math.sin(u);
      const X = dx * Math.cos(a) + dz * Math.sin(a),
        Z = dz * Math.cos(a) - dx * Math.sin(a);
      lo.push([x + X, y, z + Z]);
      hi.push([x + t * X + lean, y + h, z + t * Z]);
    }
    this.face(hi, c, 1.09);
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n,
        u = ((i + 1) * 2 * pi) / n - a;
      this.face([lo[i], lo[j], hi[j], hi[i]], c, 0.72 - 0.21 * Math.cos(u) + 0.07 * Math.sin(u));
    }
    if (y > 0) this.face(lo, c, 0.46);
    return this;
  }
  ring(x: number, y: number, z: number, r: number, width: number, c: string, n = 48) {
    const pt = (i: number, R: number): Point => [
      x + R * Math.sin((i * pi * 2) / n),
      y,
      z + R * Math.cos((i * pi * 2) / n),
    ];
    for (let i = 0; i < n; i++)
      this.face([pt(i, r), pt(i + 1, r), pt(i + 1, r - width), pt(i, r - width)], c);
    return this;
  }
  mesh(app: pc.Application, material: pc.Material, name: string) {
    const m = new pc.Mesh(app.graphicsDevice);
    m.setPositions(this.pos);
    m.setColors32(this.colors);
    m.update();
    const e = new pc.Entity(name);
    e.addComponent('render', { meshInstances: [new pc.MeshInstance(m, material)] });
    app.root.addChild(e);
    return e;
  }
}
