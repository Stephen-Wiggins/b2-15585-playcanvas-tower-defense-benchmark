import * as pc from 'playcanvas';

type Vec3Tuple = [number, number, number];
type Vec2Tuple = [number, number];

class MeshBuilder {
  private readonly pos: number[] = [];
  private readonly norm: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];

  addTri(
    a: Vec3Tuple,
    b: Vec3Tuple,
    c: Vec3Tuple,
    uva: Vec2Tuple = [0, 0],
    uvb: Vec2Tuple = [1, 0],
    uvc: Vec2Tuple = [0.5, 1]
  ): void {
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;

    const base = this.pos.length / 3;
    this.pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.uv.push(uva[0], uva[1], uvb[0], uvb[1], uvc[0], uvc[1]);
    this.idx.push(base, base + 1, base + 2);
  }

  /** Expects a -> b -> c -> d in CCW order when viewed from outside. */
  addQuad(a: Vec3Tuple, b: Vec3Tuple, c: Vec3Tuple, d: Vec3Tuple, uvScale = 1): void {
    this.addTri(a, b, c, [0, 0], [uvScale, 0], [uvScale, uvScale]);
    this.addTri(a, c, d, [0, 0], [uvScale, uvScale], [0, uvScale]);
  }

  /** Flat-faceted closed loft between two N-vertex rings around Y (ideal for hard-surface armor, stones, crags). */
  addRingLoft(lower: Vec3Tuple[], upper: Vec3Tuple[], closeBottom = true, closeTop = true, uvY0 = 0, uvY1 = 1): void {
    const n = lower.length;
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n;
      const u0 = i / n;
      const u1 = (i + 1) / n;
      this.addTri(lower[next], lower[i], upper[i], [u1, uvY0], [u0, uvY0], [u0, uvY1]);
      this.addTri(lower[next], upper[i], upper[next], [u1, uvY0], [u0, uvY1], [u1, uvY1]);
    }
    this.capRings(lower, upper, closeBottom, closeTop);
  }

  /** Smoothly vertex-normal-averaged multi-ring loft around Y for machined barrels & curved ducts. */
  addSmoothMultiLoft(rings: Vec3Tuple[][], closeBottom = true, closeTop = true): void {
    if (rings.length < 2) return;
    const ringCount = rings.length;
    const n = rings[0].length;
    const base = this.pos.length / 3;
    const accumNormals = new Float32Array(ringCount * n * 3);

    for (let r = 0; r < ringCount; r++) {
      for (let i = 0; i < n; i++) {
        const p = rings[r][i];
        this.pos.push(p[0], p[1], p[2]);
        this.uv.push(i / n, r / (ringCount - 1));
      }
    }

    const triIndices: number[] = [];
    const accumFace = (i0: number, i1: number, i2: number): void => {
      triIndices.push(i0, i1, i2);
      const ax = this.pos[(base + i0) * 3];
      const ay = this.pos[(base + i0) * 3 + 1];
      const az = this.pos[(base + i0) * 3 + 2];
      const bx = this.pos[(base + i1) * 3];
      const by = this.pos[(base + i1) * 3 + 1];
      const bz = this.pos[(base + i1) * 3 + 2];
      const cx = this.pos[(base + i2) * 3];
      const cy = this.pos[(base + i2) * 3 + 1];
      const cz = this.pos[(base + i2) * 3 + 2];
      const ux = bx - ax;
      const uy = by - ay;
      const uz = bz - az;
      const vx = cx - ax;
      const vy = cy - ay;
      const vz = cz - az;
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      for (const vi of [i0, i1, i2]) {
        accumNormals[vi * 3] += nx;
        accumNormals[vi * 3 + 1] += ny;
        accumNormals[vi * 3 + 2] += nz;
      }
    };

    for (let r = 0; r < ringCount - 1; r++) {
      const rOff = r * n;
      const uOff = (r + 1) * n;
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        const l0 = rOff + next;
        const l1 = rOff + i;
        const u1 = uOff + i;
        const u0 = uOff + next;
        accumFace(l0, l1, u1);
        accumFace(l0, u1, u0);
      }
    }

    for (let v = 0; v < ringCount * n; v++) {
      let nx = accumNormals[v * 3];
      let ny = accumNormals[v * 3 + 1];
      let nz = accumNormals[v * 3 + 2];
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      this.norm.push(nx, ny, nz);
    }
    for (const ti of triIndices) {
      this.idx.push(base + ti);
    }

    this.capRings(rings[0], rings[ringCount - 1], closeBottom, closeTop);
  }

  private capRings(lower: Vec3Tuple[], upper: Vec3Tuple[], closeBottom: boolean, closeTop: boolean): void {
    const n = lower.length;
    if (closeBottom) {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const p of lower) {
        cx += p[0];
        cy += p[1];
        cz += p[2];
      }
      const center: Vec3Tuple = [cx / n, cy / n, cz / n];
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        const a = lower[i];
        const b = lower[next];
        this.addTri(
          center,
          a,
          b,
          [center[0] * 0.35 + 0.5, center[2] * 0.35 + 0.5],
          [a[0] * 0.35 + 0.5, a[2] * 0.35 + 0.5],
          [b[0] * 0.35 + 0.5, b[2] * 0.35 + 0.5]
        );
      }
    }
    if (closeTop) {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const p of upper) {
        cx += p[0];
        cy += p[1];
        cz += p[2];
      }
      const center: Vec3Tuple = [cx / n, cy / n, cz / n];
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n;
        const a = upper[next];
        const b = upper[i];
        this.addTri(
          center,
          a,
          b,
          [center[0] * 0.35 + 0.5, center[2] * 0.35 + 0.5],
          [a[0] * 0.35 + 0.5, a[2] * 0.35 + 0.5],
          [b[0] * 0.35 + 0.5, b[2] * 0.35 + 0.5]
        );
      }
    }
  }

  /** Connects sequential 4-point cross-sections [BL, BR, TR, TL] oriented +Z -> -Z. */
  addLoftChain(sections: Array<[Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]>, capFront = true, capBack = true): void {
    if (sections.length < 2) return;
    if (capFront) {
      const f = sections[0];
      this.addQuad(f[0], f[1], f[2], f[3]);
    }
    for (let s = 0; s < sections.length - 1; s++) {
      const f = sections[s];
      const b = sections[s + 1];
      this.addQuad(f[3], f[2], b[2], b[3]); // top
      this.addQuad(b[0], b[1], f[1], f[0]); // bottom
      this.addQuad(f[1], b[1], b[2], f[2]); // right +X
      this.addQuad(b[0], f[0], f[3], b[3]); // left -X
    }
    if (capBack) {
      const b = sections[sections.length - 1];
      this.addQuad(b[1], b[0], b[3], b[2]);
    }
  }

  addHexahedron(frontQuad: [Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple], backQuad: [Vec3Tuple, Vec3Tuple, Vec3Tuple, Vec3Tuple]): void {
    this.addLoftChain([frontQuad, backQuad], true, true);
  }

  build(device: pc.GraphicsDevice): pc.Mesh {
    const geom = new pc.Geometry();
    geom.positions = new Float32Array(this.pos);
    geom.normals = new Float32Array(this.norm);
    geom.uvs = new Float32Array(this.uv);
    geom.indices = new Uint16Array(this.idx);
    const mesh = pc.Mesh.fromGeometry(device, geom);
    mesh.incRefCount();
    return mesh;
  }
}

function makeCircleRing(sides: number, radius: number, y: number, angleOffset = 0, aspectZ = 1, cx = 0, cz = 0): Vec3Tuple[] {
  const pts: Vec3Tuple[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + angleOffset;
    pts.push([cx + Math.cos(a) * radius, y, cz + Math.sin(a) * radius * aspectZ]);
  }
  return pts;
}

export interface CustomMeshPack {
  beveledTile: pc.Mesh;
  octPlinth: pc.Mesh;
  bunkerMonolith: pc.Mesh;
  archButtress: pc.Mesh;
  turretGunhouse: pc.Mesh;
  siegeCasemate: pc.Mesh;
  treadSponson: pc.Mesh;
  crystalSpire: pc.Mesh;
  sweptWingRight: pc.Mesh;
  sweptWingLeft: pc.Mesh;
  cryoFin: pc.Mesh;
  flaredBarrel: pc.Mesh;
  deltaCraftHull: pc.Mesh;
  mechTorso: pc.Mesh;
  dreadnoughtHull: pc.Mesh;
  cliffRockA: pc.Mesh;
  cliffRockB: pc.Mesh;
  rangeAnnulus: pc.Mesh;
  gyroRing: pc.Mesh;
  radarSpire: pc.Mesh;
  pineCrown: pc.Mesh;
  cloudCluster: pc.Mesh;
  islandUnderbelly: pc.Mesh;
  groundDisc: pc.Mesh;
  meadowPlateau: pc.Mesh;
  bushClump: pc.Mesh;
  cliffVine: pc.Mesh;
  gateBanner: pc.Mesh;
  bridgeSpan: pc.Mesh;
  lanternBollard: pc.Mesh;
  ammoDrumCyl: pc.Mesh;
  condenserTank: pc.Mesh;
  mortarArmorCheek: pc.Mesh;
  striderPod: pc.Mesh;
  limbArmor: pc.Mesh;
  houndTorso: pc.Mesh;
  houndHelm: pc.Mesh;
  vanguardHelm: pc.Mesh;
  curvedTowerShield: pc.Mesh;
  pulseRifle: pc.Mesh;
  caterpillarTrack: pc.Mesh;
  turretDome: pc.Mesh;
  droneBody: pc.Mesh;
  golemChest: pc.Mesh;
  golemGauntlet: pc.Mesh;
  merlonUnit: pc.Mesh;
  watchtowerBody: pc.Mesh;
  watchtowerRoof: pc.Mesh;
}

export function createCustomMeshPack(device: pc.GraphicsDevice): CustomMeshPack {
  // 1. Chamfered/Beveled Courtyard Flagstone Tile
  const beveledTile = (() => {
    const mb = new MeshBuilder();
    const sOut = 0.895;
    const sIn = 0.81;
    const yBot = -0.12;
    const yMid = -0.028;
    const yTop = 0.0;
    const bot: Vec3Tuple[] = [[-sOut, yBot, sOut], [sOut, yBot, sOut], [sOut, yBot, -sOut], [-sOut, yBot, -sOut]];
    const mid: Vec3Tuple[] = [[-sOut, yMid, sOut], [sOut, yMid, sOut], [sOut, yMid, -sOut], [-sOut, yMid, -sOut]];
    const top: Vec3Tuple[] = [[-sIn, yTop, sIn], [sIn, yTop, sIn], [sIn, yTop, -sIn], [-sIn, yTop, -sIn]];
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      mb.addQuad(bot[i], bot[next], mid[next], mid[i]);
      mb.addQuad(mid[i], mid[next], top[next], top[i]);
    }
    mb.addTri(top[0], top[1], top[2], [0, 0], [1, 0], [1, 1]);
    mb.addTri(top[0], top[2], top[3], [0, 0], [1, 1], [0, 1]);
    return mb.build(device);
  })();

  // 2. Stepped 12-sided Chamfered Turret Plinth
  const octPlinth = (() => {
    const mb = new MeshBuilder();
    const off = Math.PI / 12;
    mb.addRingLoft(makeCircleRing(12, 0.82, 0, off), makeCircleRing(12, 0.78, 0.12, off), true, false);
    mb.addRingLoft(makeCircleRing(12, 0.78, 0.12, off), makeCircleRing(12, 0.63, 0.24, off), false, false);
    mb.addRingLoft(makeCircleRing(12, 0.63, 0.24, off), makeCircleRing(12, 0.55, 0.34, off), false, true);
    return mb.build(device);
  })();

  // 3. Architectural Carved Stone Bastion Obelisk (replaces conical striped obstacle)
  const bunkerMonolith = (() => {
    const mb = new MeshBuilder();
    const off = Math.PI / 4;
    // Broad chamfered square stone foot -> recessed shaft -> overhanging battlement cornice -> sloped cap
    mb.addRingLoft(makeCircleRing(4, 0.94, 0.0, off), makeCircleRing(4, 0.86, 0.22, off), true, false, 0, 0.3);
    mb.addRingLoft(makeCircleRing(4, 0.72, 0.22, off), makeCircleRing(4, 0.64, 0.74, off), false, false, 0, 0.7);
    mb.addRingLoft(makeCircleRing(4, 0.78, 0.74, off), makeCircleRing(4, 0.78, 0.9, off), true, false, 0, 0.25);
    mb.addRingLoft(makeCircleRing(4, 0.78, 0.9, off), makeCircleRing(4, 0.48, 1.06, off), false, true, 0, 0.25);
    return mb.build(device);
  })();

  // 4. Carved Vaulted Gatehouse Buttress Pier
  const archButtress = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.3, 0, 0.34], [0.3, 0, 0.34], [0.27, 0.28, 0.31], [-0.27, 0.28, 0.31]],
      [[-0.32, 0, -0.38], [0.32, 0, -0.38], [0.29, 0.28, -0.34], [-0.29, 0.28, -0.34]]
    ]);
    mb.addLoftChain([
      [[-0.22, 0.28, 0.26], [0.22, 0.28, 0.26], [0.16, 1.68, 0.19], [-0.16, 1.68, 0.19]],
      [[-0.26, 0.28, -0.32], [0.26, 0.28, -0.32], [0.18, 1.68, -0.22], [-0.18, 1.68, -0.22]]
    ]);
    mb.addLoftChain([
      [[-0.24, 1.68, 0.25], [0.24, 1.68, 0.25], [0.26, 1.9, 0.27], [-0.26, 1.9, 0.27]],
      [[-0.26, 1.68, -0.28], [0.26, 1.68, -0.28], [0.28, 1.9, -0.3], [-0.28, 1.9, -0.3]]
    ]);
    return mb.build(device);
  })();

  // 5. Sloped Hard-Surface Turret Gunhouse
  const turretGunhouse = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.24, 0.04, 0.5], [0.24, 0.04, 0.5], [0.18, 0.28, 0.36], [-0.18, 0.28, 0.36]],
      [[-0.4, 0, 0.14], [0.4, 0, 0.14], [0.3, 0.38, 0.12], [-0.3, 0.38, 0.12]],
      [[-0.44, 0, -0.36], [0.44, 0, -0.36], [0.34, 0.44, -0.26], [-0.34, 0.44, -0.26]],
      [[-0.32, 0.08, -0.54], [0.32, 0.08, -0.54], [0.24, 0.36, -0.46], [-0.24, 0.36, -0.46]]
    ]);
    return mb.build(device);
  })();

  // 6. Heavy Multi-Tier Siege Casemate Hull
  const siegeCasemate = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.34, 0.04, 0.56], [0.34, 0.04, 0.56], [0.24, 0.26, 0.38], [-0.24, 0.26, 0.38]],
      [[-0.48, 0, 0.16], [0.48, 0, 0.16], [0.38, 0.42, 0.14], [-0.38, 0.42, 0.14]],
      [[-0.5, 0, -0.42], [0.5, 0, -0.42], [0.38, 0.46, -0.34], [-0.38, 0.46, -0.34]],
      [[-0.38, 0.1, -0.58], [0.38, 0.1, -0.58], [0.28, 0.38, -0.52], [-0.28, 0.38, -0.52]]
    ]);
    return mb.build(device);
  })();

  // 7. Tracked Tread Sponson
  const treadSponson = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.12, 0.08, 0.54], [0.12, 0.08, 0.54], [0.11, 0.24, 0.48], [-0.11, 0.24, 0.48]],
      [[-0.15, 0.0, 0.34], [0.15, 0.0, 0.34], [0.13, 0.3, 0.28], [-0.13, 0.3, 0.28]],
      [[-0.15, 0.0, -0.34], [0.15, 0.0, -0.34], [0.13, 0.3, -0.28], [-0.13, 0.3, -0.28]],
      [[-0.12, 0.08, -0.54], [0.12, 0.08, -0.54], [0.11, 0.24, -0.48], [-0.11, 0.24, -0.48]]
    ]);
    return mb.build(device);
  })();

  // 8. Faceted 8-sided Crystal Spire
  const crystalSpire = (() => {
    const mb = new MeshBuilder();
    const mid = makeCircleRing(8, 0.42, 0.1, Math.PI / 8);
    const upper = makeCircleRing(8, 0.28, 0.38, Math.PI / 8);
    const top: Vec3Tuple = [0, 0.78, 0];
    const bot: Vec3Tuple = [0, -0.48, 0];
    mb.addRingLoft(mid, upper, false, false);
    for (let i = 0; i < 8; i++) {
      const next = (i + 1) % 8;
      mb.addTri(top, upper[next], upper[i], [0.5, 1], [1, 0.4], [0, 0.4]);
      mb.addTri(bot, mid[i], mid[next], [0.5, 0], [0, 0.4], [1, 0.4]);
    }
    return mb.build(device);
  })();

  // 9. Swept Wing Blades
  const sweptWingRight = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[0, -0.04, 0.3], [0.34, -0.03, 0.04], [0.34, 0.04, 0.02], [0, 0.06, 0.24]],
      [[0, -0.04, -0.18], [0.38, -0.03, -0.26], [0.38, 0.04, -0.28], [0, 0.06, -0.18]]
    ]);
    mb.addLoftChain([
      [[0.34, -0.03, 0.04], [0.7, -0.01, -0.18], [0.7, 0.025, -0.21], [0.34, 0.04, 0.02]],
      [[0.38, -0.03, -0.26], [0.7, -0.01, -0.4], [0.7, 0.025, -0.42], [0.38, 0.04, -0.28]]
    ]);
    return mb.build(device);
  })();
  const sweptWingLeft = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.34, -0.03, 0.04], [0, -0.04, 0.3], [0, 0.06, 0.24], [-0.34, 0.04, 0.02]],
      [[-0.38, -0.03, -0.26], [0, -0.04, -0.18], [0, 0.06, -0.18], [-0.38, 0.04, -0.28]]
    ]);
    mb.addLoftChain([
      [[-0.7, -0.01, -0.18], [-0.34, -0.03, 0.04], [-0.34, 0.04, 0.02], [-0.7, 0.025, -0.21]],
      [[-0.7, -0.01, -0.4], [-0.38, -0.03, -0.26], [-0.38, 0.04, -0.28], [-0.7, 0.025, -0.42]]
    ]);
    return mb.build(device);
  })();

  // 10. Curved S-Tapered Cryo Radiator Fin
  const cryoFin = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.07, 0, 0.16], [0.07, 0, 0.16], [0.06, 0.32, 0.2], [-0.06, 0.32, 0.2]],
      [[-0.08, 0, -0.14], [0.08, 0, -0.14], [0.07, 0.3, -0.12], [-0.07, 0.3, -0.12]]
    ]);
    mb.addLoftChain([
      [[-0.06, 0.32, 0.2], [0.06, 0.32, 0.2], [0.04, 0.66, 0.12], [-0.04, 0.66, 0.12]],
      [[-0.07, 0.3, -0.12], [0.07, 0.3, -0.12], [0.045, 0.62, -0.18], [-0.045, 0.62, -0.18]]
    ]);
    mb.addLoftChain([
      [[-0.04, 0.66, 0.12], [0.04, 0.66, 0.12], [0.02, 0.94, 0.0], [-0.02, 0.94, 0.0]],
      [[-0.045, 0.62, -0.18], [0.045, 0.62, -0.18], [0.02, 0.88, -0.14], [-0.02, 0.88, -0.14]]
    ]);
    return mb.build(device);
  })();

  // 11. Smooth Machined Stepped & Flared Cannon Barrel along +Y
  const flaredBarrel = (() => {
    const mb = new MeshBuilder();
    mb.addSmoothMultiLoft(
      [
        makeCircleRing(14, 0.21, 0),
        makeCircleRing(14, 0.19, 0.24),
        makeCircleRing(14, 0.15, 0.28),
        makeCircleRing(14, 0.145, 0.64),
        makeCircleRing(14, 0.22, 0.7),
        makeCircleRing(14, 0.22, 0.9),
        makeCircleRing(14, 0.16, 0.9)
      ],
      true,
      true
    );
    return mb.build(device);
  })();

  // 12. Sleek Delta Craft Hull
  const deltaCraftHull = (() => {
    const mb = new MeshBuilder();
    const prow: Vec3Tuple = [0, 0.08, 0.56];
    const spine: Vec3Tuple = [0, 0.24, -0.1];
    const tailCenter: Vec3Tuple = [0, 0.08, -0.46];
    const leftWing: Vec3Tuple = [-0.46, 0.04, -0.36];
    const rightWing: Vec3Tuple = [0.46, 0.04, -0.36];
    const belly: Vec3Tuple = [0, -0.06, -0.12];
    mb.addTri(prow, spine, leftWing);
    mb.addTri(prow, rightWing, spine);
    mb.addTri(spine, tailCenter, leftWing);
    mb.addTri(spine, rightWing, tailCenter);
    mb.addTri(prow, leftWing, belly);
    mb.addTri(prow, belly, rightWing);
    mb.addTri(belly, leftWing, tailCenter);
    mb.addTri(belly, tailCenter, rightWing);
    return mb.build(device);
  })();

  // 13. Sculpted Heavy Trooper Cuirass Torso
  const mechTorso = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.22, 0.0, 0.2], [0.22, 0.0, 0.2], [0.36, 0.36, 0.28], [-0.36, 0.36, 0.28]],
      [[-0.2, 0.0, -0.2], [0.2, 0.0, -0.2], [0.32, 0.38, -0.24], [-0.32, 0.38, -0.24]]
    ]);
    mb.addLoftChain([
      [[-0.3, 0.36, 0.24], [0.3, 0.36, 0.24], [0.22, 0.48, 0.16], [-0.22, 0.48, 0.16]],
      [[-0.28, 0.38, -0.22], [0.28, 0.38, -0.22], [0.22, 0.48, -0.16], [-0.22, 0.48, -0.16]]
    ]);
    return mb.build(device);
  })();

  // 14. Sharp Spearhead Dreadnought Battlecruiser Hull pointing +Z (replaces smooth red saucer!)
  const dreadnoughtHull = (() => {
    const mb = new MeshBuilder();
    // Pointed armored bow -> wide armored mid-sponsons -> stepped stern quarterdeck
    mb.addLoftChain([
      [[-0.1, 0.16, 1.38], [0.1, 0.16, 1.38], [0.06, 0.34, 1.24], [-0.06, 0.34, 1.24]],
      [[-0.46, 0.06, 0.72], [0.46, 0.06, 0.72], [0.36, 0.44, 0.64], [-0.36, 0.44, 0.64]],
      [[-0.86, 0.04, 0.08], [0.86, 0.04, 0.08], [0.72, 0.52, 0.04], [-0.72, 0.52, 0.04]],
      [[-0.78, 0.06, -0.78], [0.78, 0.06, -0.78], [0.64, 0.48, -0.74], [-0.64, 0.48, -0.74]],
      [[-0.5, 0.14, -1.16], [0.5, 0.14, -1.16], [0.42, 0.38, -1.12], [-0.42, 0.38, -1.12]]
    ]);
    return mb.build(device);
  })();

  // 15. Sharp Chiseled Jagged Angular Cliff Crags (flat faceted normals so rocks look chiseled, NOT smooth ovals!)
  const buildJaggedCrag = (seed: number, sides: number) => {
    const mb = new MeshBuilder();
    const ring = (y: number, rx: number, rz: number, twist: number, jitter: number): Vec3Tuple[] => {
      const pts: Vec3Tuple[] = [];
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2 + twist;
        const j = 0.68 + jitter * Math.abs(Math.sin(i * 2.45 + seed * 3.1 + y * 0.9));
        pts.push([Math.cos(a) * rx * j, y, Math.sin(a) * rz * j]);
      }
      return pts;
    };
    const r0 = ring(-1.85, 1.48, 1.26, 0.0, 0.52);
    const r1 = ring(-0.45, 1.28, 1.08, 0.18, 0.48);
    const r2 = ring(0.38, 1.06, 0.92, 0.28, 0.42);
    const r3 = ring(0.95, 0.84, 0.72, 0.4, 0.38);
    const r4 = ring(1.32, 0.48, 0.4, 0.52, 0.3);
    mb.addRingLoft(r0, r1, true, false);
    mb.addRingLoft(r1, r2, false, false);
    mb.addRingLoft(r2, r3, false, false);
    mb.addRingLoft(r3, r4, false, true);
    return mb.build(device);
  };
  const cliffRockA = buildJaggedCrag(1.7, 8);
  const cliffRockB = buildJaggedCrag(4.3, 9);

  // 16. Solid Smooth 3D Torus Gyro Ring
  const gyroRing = (() => {
    const mb = new MeshBuilder();
    const segs = 36;
    const majorR = 1.0;
    const tubeR = 0.048;
    const cs = 8;
    const rings: Vec3Tuple[][] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const profile: Vec3Tuple[] = [];
      for (let j = 0; j < cs; j++) {
        const b = (j / cs) * Math.PI * 2;
        const rr = majorR + Math.cos(b) * tubeR;
        const yy = Math.sin(b) * tubeR;
        profile.push([ca * rr, yy, sa * rr]);
      }
      rings.push(profile);
    }
    for (let i = 0; i < segs; i++) {
      const nextI = (i + 1) % segs;
      for (let j = 0; j < cs; j++) {
        const nextJ = (j + 1) % cs;
        mb.addQuad(rings[nextI][j], rings[i][j], rings[i][nextJ], rings[nextI][nextJ]);
      }
    }
    return mb.build(device);
  })();

  // 17. Continuous Smooth Annular Ring Mesh
  const rangeAnnulus = (() => {
    const mb = new MeshBuilder();
    const segs = 64;
    const rIn = 0.965;
    const rOut = 1.0;
    const y = 0.03;
    for (let i = 0; i < segs; i++) {
      const a0 = (i / segs) * Math.PI * 2;
      const a1 = ((i + 1) / segs) * Math.PI * 2;
      mb.addQuad(
        [Math.cos(a1) * rIn, y, Math.sin(a1) * rIn],
        [Math.cos(a0) * rIn, y, Math.sin(a0) * rIn],
        [Math.cos(a0) * rOut, y, Math.sin(a0) * rOut],
        [Math.cos(a1) * rOut, y, Math.sin(a1) * rOut]
      );
    }
    return mb.build(device);
  })();

  // 18. Tall Skyline Radar Spire
  const radarSpire = (() => {
    const mb = new MeshBuilder();
    mb.addRingLoft(makeCircleRing(6, 0.68, 0, Math.PI / 6), makeCircleRing(6, 0.44, 2.2, Math.PI / 6), true, false);
    mb.addRingLoft(makeCircleRing(6, 0.44, 2.2, Math.PI / 6), makeCircleRing(6, 0.14, 4.8, Math.PI / 6), false, true);
    return mb.build(device);
  })();

  // 19. Fluted Star-Bough Jagged Conifer Pine Crown (real evergreen foliage silhouette!)
  const pineCrown = (() => {
    const mb = new MeshBuilder();
    const makeStarRing = (points: number, rOut: number, rIn: number, y: number, twist: number): Vec3Tuple[] => {
      const pts: Vec3Tuple[] = [];
      const total = points * 2;
      for (let i = 0; i < total; i++) {
        const a = (i / total) * Math.PI * 2 + twist;
        const r = i % 2 === 0 ? rOut : rIn;
        pts.push([Math.cos(a) * r, y, Math.sin(a) * r]);
      }
      return pts;
    };
    const addTier = (y0: number, y1: number, rOut: number, twist: number) => {
      const bot = makeStarRing(7, rOut, rOut * 0.56, y0, twist);
      const top = makeStarRing(7, rOut * 0.14, rOut * 0.08, y1, twist + 0.12);
      mb.addRingLoft(bot, top, true, true);
    };
    addTier(0.0, 0.66, 0.8, 0.0);
    addTier(0.36, 1.04, 0.64, 0.24);
    addTier(0.74, 1.44, 0.47, 0.48);
    addTier(1.12, 1.82, 0.28, 0.72);
    return mb.build(device);
  })();

  // 20. Cloud Cluster
  const cloudCluster = (() => {
    const mb = new MeshBuilder();
    const addPuff = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
      const r0 = makeCircleRing(10, rx * 0.82, cy - ry * 0.48, 0, rz / rx, cx, cz);
      const r1 = makeCircleRing(10, rx, cy, 0.2, rz / rx, cx, cz);
      const r2 = makeCircleRing(10, rx * 0.72, cy + ry * 0.52, 0.35, rz / rx, cx, cz);
      mb.addSmoothMultiLoft([r0, r1, r2], true, true);
    };
    addPuff(0, 0.15, 0, 1.38, 0.88, 1.02);
    addPuff(-1.05, -0.05, 0.2, 0.96, 0.64, 0.84);
    addPuff(1.1, -0.08, -0.15, 0.92, 0.6, 0.8);
    addPuff(0.25, 0.36, -0.35, 0.84, 0.56, 0.76);
    return mb.build(device);
  })();

  // 21. Floating Island Tapered Stratified Underbelly
  const islandUnderbelly = (() => {
    const mb = new MeshBuilder();
    const ring = (y: number, rx: number, rz: number, jitter: number): Vec3Tuple[] => {
      const pts: Vec3Tuple[] = [];
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        const j = 0.85 + jitter * Math.abs(Math.sin(i * 2.5 + y * 0.45));
        pts.push([Math.cos(a) * rx * j, y, Math.sin(a) * rz * j]);
      }
      return pts;
    };
    mb.addRingLoft(ring(-8.4, 2.0, 1.45, 0.35), ring(-5.1, 7.8, 5.5, 0.28), true, false);
    mb.addRingLoft(ring(-5.1, 7.8, 5.5, 0.28), ring(-2.4, 12.6, 9.2, 0.18), false, false);
    mb.addRingLoft(ring(-2.4, 12.6, 9.2, 0.18), ring(-0.9, 15.0, 10.9, 0.1), false, false);
    mb.addRingLoft(ring(-0.9, 15.0, 10.9, 0.1), ring(0.0, 15.8, 11.5, 0.04), false, true);
    return mb.build(device);
  })();

  // 22. Ground Contact Shadow Disc
  const groundDisc = (() => {
    const mb = new MeshBuilder();
    const segs = 24;
    const y = 0.008;
    const ring = makeCircleRing(segs, 1.0, y);
    const center: Vec3Tuple = [0, y, 0];
    for (let i = 0; i < segs; i++) {
      const next = (i + 1) % segs;
      mb.addTri(center, ring[next], ring[i], [0.5, 0.5], [1, 0], [0, 0]);
    }
    return mb.build(device);
  })();

  // 23. Sculpted Chamfered Emerald Meadow Plateau
  const meadowPlateau = (() => {
    const mb = new MeshBuilder();
    const makePoly = (rx: number, rz: number, y: number, chamfer: number): Vec3Tuple[] => [
      [rx - chamfer, y, rz],
      [rx, y, rz - chamfer],
      [rx, y, -rz + chamfer],
      [rx - chamfer, y, -rz],
      [-rx + chamfer, y, -rz],
      [-rx, y, -rz + chamfer],
      [-rx, y, rz - chamfer],
      [-rx + chamfer, y, rz]
    ];
    mb.addRingLoft(makePoly(14.1, 10.65, -0.78, 1.6), makePoly(14.0, 10.55, -0.42, 1.5), true, false);
    mb.addRingLoft(makePoly(14.0, 10.55, -0.42, 1.5), makePoly(13.65, 10.22, -0.24, 1.45), false, true);
    return mb.build(device);
  })();

  // 24. Organic Shrub Clump
  const bushClump = (() => {
    const mb = new MeshBuilder();
    const addLobe = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number) => {
      const r0 = makeCircleRing(8, rx * 0.8, cy, 0, rz / rx, cx, cz);
      const r1 = makeCircleRing(8, rx, cy + ry * 0.35, 0.2, rz / rx, cx, cz);
      const r2 = makeCircleRing(8, rx * 0.58, cy + ry * 0.85, 0.4, rz / rx, cx, cz);
      mb.addRingLoft(r0, r1, true, false);
      mb.addRingLoft(r1, r2, false, true);
    };
    addLobe(0, 0, 0, 0.44, 0.42, 0.42);
    addLobe(-0.28, -0.02, 0.14, 0.3, 0.28, 0.28);
    addLobe(0.28, -0.02, -0.1, 0.32, 0.3, 0.3);
    return mb.build(device);
  })();

  // 25. Hanging Botanical Cliff Vine Tendril
  const cliffVine = (() => {
    const mb = new MeshBuilder();
    mb.addSmoothMultiLoft(
      [
        makeCircleRing(6, 0.025, -0.82, 0, 0.8, 0.08, 0.04),
        makeCircleRing(6, 0.055, -0.52, 0.3, 0.8, -0.04, 0.03),
        makeCircleRing(6, 0.075, -0.22, 0.6, 0.85, 0.03, 0.01),
        makeCircleRing(6, 0.095, 0.0, 0, 0.85, 0, 0)
      ],
      true,
      true
    );
    return mb.build(device);
  })();

  // 26. Swallowtail Forked Crimson War Banner
  const gateBanner = (() => {
    const mb = new MeshBuilder();
    const zF = 0.025;
    const zB = -0.025;
    const tl: Vec3Tuple = [-0.22, 0.48, zF];
    const tr: Vec3Tuple = [0.22, 0.48, zF];
    const mr: Vec3Tuple = [0.2, -0.26, zF];
    const br: Vec3Tuple = [0.16, -0.52, zF];
    const notch: Vec3Tuple = [0, -0.3, zF];
    const bl: Vec3Tuple = [-0.16, -0.52, zF];
    const ml: Vec3Tuple = [-0.2, -0.26, zF];
    mb.addTri(tl, ml, notch);
    mb.addTri(tl, notch, tr);
    mb.addTri(tr, notch, mr);
    mb.addTri(ml, bl, notch);
    mb.addTri(notch, br, mr);

    const btl: Vec3Tuple = [-0.22, 0.48, zB];
    const btr: Vec3Tuple = [0.22, 0.48, zB];
    const bmr: Vec3Tuple = [0.2, -0.26, zB];
    const bbr: Vec3Tuple = [0.16, -0.52, zB];
    const bnotch: Vec3Tuple = [0, -0.3, zB];
    const bbl: Vec3Tuple = [-0.16, -0.52, zB];
    const bml: Vec3Tuple = [-0.2, -0.26, zB];
    mb.addTri(btl, bnotch, bml);
    mb.addTri(btl, btr, bnotch);
    mb.addTri(btr, bmr, bnotch);
    mb.addTri(bml, bnotch, bbl);
    mb.addTri(bnotch, bmr, bbr);
    return mb.build(device);
  })();

  // 27. Vaulted Stone Causeway Bridge Span
  const bridgeSpan = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-1.12, -0.34, 1.15], [1.12, -0.34, 1.15], [1.22, 0.0, 1.15], [-1.22, 0.0, 1.15]],
      [[-1.12, -0.34, -1.15], [1.12, -0.34, -1.15], [1.22, 0.0, -1.15], [-1.22, 0.0, -1.15]]
    ]);
    for (const ax of [-0.65, 0.65]) {
      mb.addLoftChain([
        [[ax - 0.16, -0.78, 0.92], [ax + 0.16, -0.78, 0.92], [ax + 0.24, -0.34, 0.96], [ax - 0.24, -0.34, 0.96]],
        [[ax - 0.16, -0.78, -0.92], [ax + 0.16, -0.78, -0.92], [ax + 0.24, -0.34, -0.96], [ax - 0.24, -0.34, -0.96]]
      ]);
    }
    return mb.build(device);
  })();

  // 28. Faceted Perimeter Guard Bollard
  const lanternBollard = (() => {
    const mb = new MeshBuilder();
    mb.addRingLoft(makeCircleRing(6, 0.18, 0), makeCircleRing(6, 0.14, 0.36), true, false);
    mb.addRingLoft(makeCircleRing(6, 0.14, 0.36), makeCircleRing(6, 0.18, 0.44), false, false);
    mb.addRingLoft(makeCircleRing(6, 0.18, 0.44), makeCircleRing(6, 0.07, 0.56), false, true);
    return mb.build(device);
  })();

  // 29. Chamfered Cylindrical Ammo Drum along X axis
  const ammoDrumCyl = (() => {
    const mb = new MeshBuilder();
    const rx = (x: number, r: number): Vec3Tuple[] => {
      const pts: Vec3Tuple[] = [];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        pts.push([x, Math.cos(a) * r, Math.sin(a) * r]);
      }
      return pts;
    };
    mb.addSmoothMultiLoft([rx(0.16, 0.14), rx(0.13, 0.21), rx(-0.13, 0.21), rx(-0.16, 0.14)], true, true);
    return mb.build(device);
  })();

  // 30. Tiered Smooth Cryo Condenser Vessel
  const condenserTank = (() => {
    const mb = new MeshBuilder();
    mb.addSmoothMultiLoft(
      [
        makeCircleRing(14, 0.28, 0),
        makeCircleRing(14, 0.3, 0.14),
        makeCircleRing(14, 0.23, 0.22),
        makeCircleRing(14, 0.25, 0.48),
        makeCircleRing(14, 0.18, 0.62),
        makeCircleRing(14, 0.06, 0.7)
      ],
      true,
      true
    );
    return mb.build(device);
  })();

  // 31. Sloped Chamfered Mortar Blast-Cheek Shield
  const mortarArmorCheek = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.08, 0, 0.38], [0.08, 0, 0.38], [0.04, 0.38, 0.28], [-0.04, 0.38, 0.28]],
      [[-0.1, 0, -0.34], [0.1, 0, -0.34], [0.05, 0.48, -0.26], [-0.05, 0.48, -0.26]]
    ]);
    return mb.build(device);
  })();

  // 32. Faceted AT-ST Angular Armored Recon Strider Cab (replaces green oval pod!)
  const striderPod = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.18, -0.1, 0.4], [0.18, -0.1, 0.4], [0.15, 0.18, 0.34], [-0.15, 0.18, 0.34]],
      [[-0.27, -0.16, 0.12], [0.27, -0.16, 0.12], [0.24, 0.22, 0.14], [-0.24, 0.22, 0.14]],
      [[-0.25, -0.14, -0.24], [0.25, -0.14, -0.24], [0.22, 0.24, -0.22], [-0.22, 0.24, -0.22]],
      [[-0.16, -0.06, -0.4], [0.16, -0.06, -0.4], [0.14, 0.16, -0.36], [-0.14, 0.16, -0.36]]
    ]);
    return mb.build(device);
  })();

  // 33. Chamfered Armor Limb Plate
  const limbArmor = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.055, -0.14, 0.065], [0.055, -0.14, 0.065], [0.045, 0.14, 0.055], [-0.045, 0.14, 0.055]],
      [[-0.048, -0.14, -0.055], [0.048, -0.14, -0.055], [0.055, 0.14, -0.06], [-0.055, 0.14, -0.06]]
    ]);
    return mb.build(device);
  })();

  // 34. Angular Stealth-Hound Chassis (Sprinter: sharp faceted blade body, NOT yellow banana)
  const houndTorso = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.14, -0.08, 0.44], [0.14, -0.08, 0.44], [0.1, 0.16, 0.38], [-0.1, 0.16, 0.38]],
      [[-0.21, -0.1, 0.16], [0.21, -0.1, 0.16], [0.15, 0.2, 0.14], [-0.15, 0.2, 0.14]],
      [[-0.12, -0.07, -0.12], [0.12, -0.07, -0.12], [0.1, 0.14, -0.12], [-0.1, 0.14, -0.12]],
      [[-0.16, -0.08, -0.4], [0.16, -0.08, -0.4], [0.12, 0.18, -0.38], [-0.12, 0.18, -0.38]],
      [[-0.08, -0.04, -0.56], [0.08, -0.04, -0.56], [0.06, 0.1, -0.54], [-0.06, 0.1, -0.54]]
    ]);
    return mb.build(device);
  })();

  // 35. Angular Predator Wolf-Snout Helm
  const houndHelm = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.06, -0.04, 0.24], [0.06, -0.04, 0.24], [0.05, 0.04, 0.2], [-0.05, 0.04, 0.2]],
      [[-0.12, -0.08, 0.02], [0.12, -0.08, 0.02], [0.11, 0.1, 0.0], [-0.11, 0.1, 0.0]],
      [[-0.11, -0.06, -0.18], [0.11, -0.06, -0.18], [0.14, 0.14, -0.2], [-0.14, 0.14, -0.2]]
    ]);
    return mb.build(device);
  })();

  // 36. Crested Tactical Vanguard Helmet
  const vanguardHelm = (() => {
    const mb = new MeshBuilder();
    mb.addRingLoft(makeCircleRing(8, 0.15, -0.08, Math.PI / 8, 1.08), makeCircleRing(8, 0.16, 0.05, Math.PI / 8, 1.12), true, false);
    mb.addRingLoft(makeCircleRing(8, 0.16, 0.05, Math.PI / 8, 1.12), makeCircleRing(8, 0.11, 0.15, Math.PI / 8, 1.0), false, true);
    return mb.build(device);
  })();

  // 37. Curved Concave Ballistic Tower Shield (5-panel arc wrapping trooper flank!)
  const curvedTowerShield = (() => {
    const mb = new MeshBuilder();
    const arcSegs = 5;
    const rad = 0.26;
    const thick = 0.055;
    const hBot = -0.32;
    const hTop = 0.3;
    const startA = -Math.PI * 0.32;
    const endA = Math.PI * 0.32;
    for (let i = 0; i < arcSegs; i++) {
      const a0 = startA + ((endA - startA) * i) / arcSegs;
      const a1 = startA + ((endA - startA) * (i + 1)) / arcSegs;
      const taper0 = i === 0 ? 0.85 : 1;
      const taper1 = i + 1 === arcSegs ? 0.85 : 1;
      const x0i = Math.sin(a0) * rad;
      const z0i = Math.cos(a0) * rad - rad;
      const x1i = Math.sin(a1) * rad;
      const z1i = Math.cos(a1) * rad - rad;
      const x0o = Math.sin(a0) * (rad + thick);
      const z0o = Math.cos(a0) * (rad + thick) - rad;
      const x1o = Math.sin(a1) * (rad + thick);
      const z1o = Math.cos(a1) * (rad + thick) - rad;

      mb.addQuad([x0o, hBot * taper0, z0o], [x1o, hBot * taper1, z1o], [x1o, hTop * taper1, z1o], [x0o, hTop * taper0, z0o]);
      mb.addQuad([x1i, hBot * taper1, z1i], [x0i, hBot * taper0, z0i], [x0i, hTop * taper0, z0i], [x1i, hTop * taper1, z1i]);
      mb.addQuad([x0o, hTop * taper0, z0o], [x1o, hTop * taper1, z1o], [x1i, hTop * taper1, z1i], [x0i, hTop * taper0, z0i]);
      mb.addQuad([x0i, hBot * taper0, z0i], [x1i, hBot * taper1, z1i], [x1o, hBot * taper1, z1o], [x0o, hBot * taper0, z0o]);
    }
    return mb.build(device);
  })();

  // 38. Sculpted Pulse Carbine Rifle
  const pulseRifle = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.035, -0.04, 0.44], [0.035, -0.04, 0.44], [0.035, 0.04, 0.44], [-0.035, 0.04, 0.44]],
      [[-0.055, -0.07, 0.16], [0.055, -0.07, 0.16], [0.05, 0.08, 0.14], [-0.05, 0.08, 0.14]],
      [[-0.05, -0.06, -0.22], [0.05, -0.06, -0.22], [0.045, 0.07, -0.22], [-0.045, 0.07, -0.22]]
    ]);
    return mb.build(device);
  })();

  // 39. Full Armored Track Belt Housing (Armored tank)
  const caterpillarTrack = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.13, 0.06, 0.56], [0.13, 0.06, 0.56], [0.12, 0.3, 0.44], [-0.12, 0.3, 0.44]],
      [[-0.15, 0.0, 0.28], [0.15, 0.0, 0.28], [0.14, 0.33, 0.24], [-0.14, 0.33, 0.24]],
      [[-0.15, 0.0, -0.28], [0.15, 0.0, -0.28], [0.14, 0.33, -0.24], [-0.14, 0.33, -0.24]],
      [[-0.13, 0.06, -0.56], [0.13, 0.06, -0.56], [0.12, 0.3, -0.44], [-0.12, 0.3, -0.44]]
    ]);
    return mb.build(device);
  })();

  // 40. Chiseled Faceted Heavy Tank Turret with Sloped Cheeks & Rear Bustle (replaces smooth egg cupola!)
  const turretDome = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.24, 0.04, 0.46], [0.24, 0.04, 0.46], [0.18, 0.26, 0.3], [-0.18, 0.26, 0.3]],
      [[-0.42, 0.0, 0.1], [0.42, 0.0, 0.1], [0.34, 0.34, 0.08], [-0.34, 0.34, 0.08]],
      [[-0.42, 0.0, -0.32], [0.42, 0.0, -0.32], [0.34, 0.36, -0.28], [-0.34, 0.36, -0.28]],
      [[-0.3, 0.08, -0.56], [0.3, 0.08, -0.56], [0.24, 0.32, -0.5], [-0.24, 0.32, -0.5]]
    ]);
    return mb.build(device);
  })();

  // 41. Angular V-Wing Stealth Drone Fuselage (Shielded drone)
  const droneBody = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.1, -0.05, 0.48], [0.1, -0.05, 0.48], [0.07, 0.08, 0.42], [-0.07, 0.08, 0.42]],
      [[-0.3, -0.1, 0.12], [0.3, -0.1, 0.12], [0.22, 0.16, 0.1], [-0.22, 0.16, 0.1]],
      [[-0.26, -0.09, -0.22], [0.26, -0.09, -0.22], [0.18, 0.14, -0.2], [-0.18, 0.14, -0.2]],
      [[-0.12, -0.05, -0.46], [0.12, -0.05, -0.46], [0.08, 0.08, -0.42], [-0.08, 0.08, -0.42]]
    ]);
    return mb.build(device);
  })();

  // 42. Jagged Faceted Obsidian Siege Golem Torso (flat rock planes for crisp shading!)
  const golemChest = (() => {
    const mb = new MeshBuilder();
    mb.addRingLoft(
      makeCircleRing(7, 0.34, 0.0, 0.25, 0.92),
      makeCircleRing(7, 0.48, 0.26, 0.1, 0.9),
      true,
      false
    );
    mb.addRingLoft(
      makeCircleRing(7, 0.48, 0.26, 0.1, 0.9),
      makeCircleRing(7, 0.58, 0.64, 0.35, 0.84),
      false,
      false
    );
    mb.addRingLoft(
      makeCircleRing(7, 0.58, 0.64, 0.35, 0.84),
      makeCircleRing(7, 0.4, 0.84, 0.2, 0.82),
      false,
      true
    );
    return mb.build(device);
  })();

  // 43. Angular Basalt Golem Fist & Forearm
  const golemGauntlet = (() => {
    const mb = new MeshBuilder();
    mb.addRingLoft(makeCircleRing(6, 0.22, -0.64, 0.15), makeCircleRing(6, 0.3, -0.44, 0.15), true, false);
    mb.addRingLoft(makeCircleRing(6, 0.3, -0.44, 0.15), makeCircleRing(6, 0.24, -0.14, 0.15), false, false);
    mb.addRingLoft(makeCircleRing(6, 0.24, -0.14, 0.15), makeCircleRing(6, 0.17, 0.14, 0.15), false, true);
    return mb.build(device);
  })();

  // 44. Carved Fortress Merlon Battlement Block
  const merlonUnit = (() => {
    const mb = new MeshBuilder();
    mb.addLoftChain([
      [[-0.44, 0, 0.26], [0.44, 0, 0.26], [0.4, 0.36, 0.22], [-0.4, 0.36, 0.22]],
      [[-0.44, 0, -0.26], [0.44, 0, -0.26], [0.4, 0.36, -0.22], [-0.4, 0.36, -0.22]]
    ]);
    return mb.build(device);
  })();

  // 45. Corner Fortress Watchtower Body (battered ashlar shaft + protruding Machicolation gallery)
  const watchtowerBody = (() => {
    const mb = new MeshBuilder();
    const off = Math.PI / 8;
    mb.addRingLoft(makeCircleRing(8, 0.92, 0.0, off), makeCircleRing(8, 0.78, 1.05, off), true, false, 0, 1);
    mb.addRingLoft(makeCircleRing(8, 0.96, 1.05, off), makeCircleRing(8, 0.98, 1.32, off), true, true, 0, 0.35);
    return mb.build(device);
  })();

  // 46. Stepped Watchtower Spire Roof
  const watchtowerRoof = (() => {
    const mb = new MeshBuilder();
    const off = Math.PI / 8;
    mb.addRingLoft(makeCircleRing(8, 1.02, 0.0, off), makeCircleRing(8, 0.56, 0.45, off), true, false);
    mb.addRingLoft(makeCircleRing(8, 0.56, 0.45, off), makeCircleRing(8, 0.14, 0.95, off), false, true);
    return mb.build(device);
  })();

  return {
    beveledTile,
    octPlinth,
    bunkerMonolith,
    archButtress,
    turretGunhouse,
    siegeCasemate,
    treadSponson,
    crystalSpire,
    sweptWingRight,
    sweptWingLeft,
    cryoFin,
    flaredBarrel,
    deltaCraftHull,
    mechTorso,
    dreadnoughtHull,
    cliffRockA,
    cliffRockB,
    rangeAnnulus,
    gyroRing,
    radarSpire,
    pineCrown,
    cloudCluster,
    islandUnderbelly,
    groundDisc,
    meadowPlateau,
    bushClump,
    cliffVine,
    gateBanner,
    bridgeSpan,
    lanternBollard,
    ammoDrumCyl,
    condenserTank,
    mortarArmorCheek,
    striderPod,
    limbArmor,
    houndTorso,
    houndHelm,
    vanguardHelm,
    curvedTowerShield,
    pulseRifle,
    caterpillarTrack,
    turretDome,
    droneBody,
    golemChest,
    golemGauntlet,
    merlonUnit,
    watchtowerBody,
    watchtowerRoof
  };
}
