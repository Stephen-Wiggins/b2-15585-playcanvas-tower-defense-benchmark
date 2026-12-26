import * as pc from 'playcanvas';
import { CONFIG, type GameEngine } from '../core/GameEngine';
import type { ShotVisualEvent, TowerFamily } from '../types';

interface TowerVisual {
  root: pc.Entity;
  turret: pc.Entity;
  crown: pc.Entity;
  halo: pc.Entity;
  level: number;
}

interface EnemyVisual {
  root: pc.Entity;
  body: pc.Entity;
  hpFill: pc.Entity;
  chilledApplied: boolean;
  baseColor: pc.Color;
}

interface EphemeralVfx {
  entity: pc.Entity;
  ttl: number;
  maxTtl: number;
  kind: 'laser' | 'frost' | 'splash';
}

function hexToColor(hex: string): pc.Color {
  const clean = hex.replace('#', '');
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  return new pc.Color(r, g, b);
}

function makeMat(diffuse: pc.Color, emissive?: pc.Color, metalness = 0.25, gloss = 0.6): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = diffuse;
  if (emissive) mat.emissive = emissive;
  mat.metalness = metalness;
  mat.gloss = gloss;
  mat.useMetalness = true;
  mat.update();
  return mat;
}

export class PlayCanvasScene {
  readonly app: pc.Application;
  readonly cameraEntity: pc.Entity;
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: GameEngine;

  private readonly towerVisuals = new Map<number, TowerVisual>();
  private readonly enemyVisuals = new Map<number, EnemyVisual>();
  private readonly projVisuals = new Map<number, pc.Entity>();
  private readonly pathNodes: pc.Entity[] = [];
  private readonly vfxList: EphemeralVfx[] = [];
  private exitCrystal!: pc.Entity;

  private readonly originX: number;
  private readonly originZ: number;
  private readonly cellSize: number;

  private lastPathHash = '';

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.canvas = canvas;
    this.engine = engine;
    this.cellSize = CONFIG.grid.cellSize;
    this.originX = -(CONFIG.grid.cols * this.cellSize) / 2;
    this.originZ = -(CONFIG.grid.rows * this.cellSize) / 2;

    this.app = new pc.Application(canvas, {
      graphicsDeviceOptions: {
        antialias: true,
        alpha: false,
        preserveDrawingBuffer: true
      }
    });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.syncSize();

    engine.glBackend = this.app.graphicsDevice.isWebGL2 ? 'playcanvas-webgl2' : 'playcanvas-webgl1';

    this.cameraEntity = new pc.Entity('main-camera');
    this.cameraEntity.addComponent('camera', {
      clearColor: new pc.Color(0.043, 0.063, 0.106),
      fov: 42,
      nearClip: 0.5,
      farClip: 120
    });
    this.cameraEntity.setPosition(0, 21, 16.5);
    this.cameraEntity.lookAt(0, 0, 0.4);
    this.app.root.addChild(this.cameraEntity);

    this.setupLighting();
    this.buildBoard();

    this.app.on('update', (dt: number) => {
      this.syncSize();
      this.engine.step(dt);
      this.engine.frameCount += 1;
      this.syncVisuals(dt);
    });
    this.app.start();
  }

  syncSize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w > 0 && h > 0 && (this.canvas.width !== w || this.canvas.height !== h)) {
      this.app.resizeCanvas(w, h);
    }
  }

  private setupLighting(): void {
    this.app.scene.ambientLight = new pc.Color(0.32, 0.37, 0.48);

    const keyLight = new pc.Entity('key-light');
    keyLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1, 0.98, 0.92),
      intensity: 1.35
    });
    keyLight.setEulerAngles(52, 32, 0);
    this.app.root.addChild(keyLight);

    const fillLight = new pc.Entity('fill-light');
    fillLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.45, 0.72, 1),
      intensity: 0.55
    });
    fillLight.setEulerAngles(35, -135, 0);
    this.app.root.addChild(fillLight);
  }

  private gridToWorld(gx: number, gz: number, y = 0): pc.Vec3 {
    return new pc.Vec3(
      this.originX + (gx + 0.5) * this.cellSize,
      y,
      this.originZ + (gz + 0.5) * this.cellSize
    );
  }

  private gridCoordToWorld(x: number, z: number, y = 0): pc.Vec3 {
    return new pc.Vec3(this.originX + x * this.cellSize, y, this.originZ + z * this.cellSize);
  }

  private buildBoard(): void {
    const { cols, rows, spawn, exit } = CONFIG.grid;
    const baseMat = makeMat(new pc.Color(0.06, 0.09, 0.14), undefined, 0.1, 0.4);
    const slab = new pc.Entity('board-base');
    slab.addComponent('render', { type: 'box', material: baseMat });
    slab.setPosition(0, -0.35, 0);
    slab.setLocalScale(cols * this.cellSize + 0.8, 0.5, rows * this.cellSize + 0.8);
    this.app.root.addChild(slab);

    const tileA = makeMat(new pc.Color(0.11, 0.15, 0.22), undefined, 0.15, 0.55);
    const tileB = makeMat(new pc.Color(0.09, 0.12, 0.19), undefined, 0.15, 0.55);
    const spawnMat = makeMat(new pc.Color(0.06, 0.75, 0.45), new pc.Color(0.04, 0.35, 0.2), 0.3, 0.8);
    const exitMat = makeMat(new pc.Color(0.14, 0.55, 0.95), new pc.Color(0.08, 0.28, 0.55), 0.4, 0.85);

    for (let x = 0; x < cols; x++) {
      for (let z = 0; z < rows; z++) {
        const isSpawn = x === spawn[0] && z === spawn[1];
        const isExit = x === exit[0] && z === exit[1];
        const tile = new pc.Entity(`tile-${x}-${z}`);
        tile.addComponent('render', {
          type: 'box',
          material: isSpawn ? spawnMat : isExit ? exitMat : (x + z) % 2 === 0 ? tileA : tileB
        });
        tile.setPosition(this.gridToWorld(x, z, -0.05));
        tile.setLocalScale(this.cellSize * 0.94, 0.1, this.cellSize * 0.94);
        this.app.root.addChild(tile);
      }
    }

    this.exitCrystal = new pc.Entity('exit-crystal');
    this.exitCrystal.addComponent('render', {
      type: 'cone',
      material: makeMat(new pc.Color(0.35, 0.82, 1), new pc.Color(0.15, 0.45, 0.85), 0.5, 0.9)
    });
    this.exitCrystal.setPosition(this.gridToWorld(exit[0], exit[1], 1.15));
    this.exitCrystal.setLocalScale(0.7, 1.4, 0.7);
    this.app.root.addChild(this.exitCrystal);
  }

  screenToCell(clientX: number, clientY: number): [number, number] | null {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const cam = this.cameraEntity.camera;
    if (!cam) return null;

    const near = new pc.Vec3();
    const far = new pc.Vec3();
    cam.screenToWorld(sx, sy, cam.nearClip, near);
    cam.screenToWorld(sx, sy, 40, far);

    const dy = far.y - near.y;
    if (Math.abs(dy) < 1e-4) return null;
    const t = -near.y / dy;
    const wx = near.x + (far.x - near.x) * t;
    const wz = near.z + (far.z - near.z) * t;

    const gx = Math.floor((wx - this.originX) / this.cellSize);
    const gz = Math.floor((wz - this.originZ) / this.cellSize);
    if (gx < 0 || gx >= CONFIG.grid.cols || gz < 0 || gz >= CONFIG.grid.rows) return null;
    return [gx, gz];
  }

  getGridCellScreenPos(gx: number, gz: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const world = this.gridToWorld(gx, gz, 0);
    const screen = new pc.Vec3();
    this.cameraEntity.camera!.worldToScreen(world, screen);
    return {
      x: Math.round(rect.left + screen.x),
      y: Math.round(rect.top + screen.y)
    };
  }

  private createTowerVisual(id: number, gx: number, gz: number, family: TowerFamily): TowerVisual {
    const spec = CONFIG.towers[family];
    const col = hexToColor(spec.color);
    const root = new pc.Entity(`tower-${id}`);
    root.setPosition(this.gridToWorld(gx, gz, 0));

    const base = new pc.Entity('base');
    base.addComponent('render', {
      type: 'box',
      material: makeMat(new pc.Color(0.22, 0.27, 0.35), undefined, 0.45, 0.6)
    });
    base.setPosition(0, 0.16, 0);
    base.setLocalScale(1.35, 0.32, 1.35);
    root.addChild(base);

    const turret = new pc.Entity('turret');
    turret.setPosition(0, 0.55, 0);
    root.addChild(turret);

    const headMat = makeMat(col, new pc.Color(col.r * 0.25, col.g * 0.25, col.b * 0.25), 0.35, 0.8);
    if (family === 'rapid') {
      const body = new pc.Entity('body');
      body.addComponent('render', { type: 'cylinder', material: headMat });
      body.setLocalScale(0.75, 0.55, 0.75);
      turret.addChild(body);
      for (const offset of [-0.14, 0.14]) {
        const barrel = new pc.Entity('barrel');
        barrel.addComponent('render', { type: 'box', material: makeMat(new pc.Color(0.75, 0.85, 0.95)) });
        barrel.setPosition(offset, 0.08, 0.55);
        barrel.setLocalScale(0.11, 0.11, 0.85);
        turret.addChild(barrel);
      }
    } else if (family === 'laser') {
      const spire = new pc.Entity('spire');
      spire.addComponent('render', { type: 'cone', material: headMat });
      spire.setPosition(0, 0.35, 0);
      spire.setLocalScale(0.65, 1.15, 0.65);
      turret.addChild(spire);
      const emitter = new pc.Entity('emitter');
      emitter.addComponent('render', { type: 'sphere', material: makeMat(col, col, 0.2, 0.95) });
      emitter.setPosition(0, 0.92, 0.15);
      emitter.setLocalScale(0.32, 0.32, 0.32);
      turret.addChild(emitter);
    } else if (family === 'frost') {
      const pylon = new pc.Entity('pylon');
      pylon.addComponent('render', { type: 'cylinder', material: headMat });
      pylon.setPosition(0, 0.25, 0);
      pylon.setLocalScale(0.58, 0.95, 0.58);
      turret.addChild(pylon);
      const crystal = new pc.Entity('crystal');
      crystal.addComponent('render', { type: 'sphere', material: makeMat(col, col, 0.1, 0.95) });
      crystal.setPosition(0, 0.88, 0);
      crystal.setLocalScale(0.45, 0.45, 0.45);
      turret.addChild(crystal);
    } else {
      const drum = new pc.Entity('drum');
      drum.addComponent('render', { type: 'cylinder', material: headMat });
      drum.setLocalScale(0.95, 0.5, 0.95);
      turret.addChild(drum);
      const mortar = new pc.Entity('mortar');
      mortar.addComponent('render', { type: 'cylinder', material: makeMat(new pc.Color(0.35, 0.38, 0.45)) });
      mortar.setPosition(0, 0.42, 0.28);
      mortar.setEulerAngles(40, 0, 0);
      mortar.setLocalScale(0.36, 0.8, 0.36);
      turret.addChild(mortar);
    }

    const crown = new pc.Entity('lv2-crown');
    crown.addComponent('render', {
      type: 'box',
      material: makeMat(new pc.Color(1, 0.85, 0.2), new pc.Color(0.45, 0.35, 0.05), 0.7, 0.9)
    });
    crown.setPosition(0, 0.35, 0);
    crown.setLocalScale(1.48, 0.08, 1.48);
    crown.enabled = false;
    root.addChild(crown);

    const halo = new pc.Entity('select-halo');
    halo.addComponent('render', {
      type: 'box',
      material: makeMat(new pc.Color(1, 1, 1), new pc.Color(0.4, 0.75, 1), 0.2, 0.9)
    });
    halo.setPosition(0, 0.03, 0);
    halo.setLocalScale(1.75, 0.04, 1.75);
    halo.enabled = false;
    root.addChild(halo);

    this.app.root.addChild(root);
    return { root, turret, crown, halo, level: 1 };
  }

  private createEnemyVisual(id: number, type: keyof typeof CONFIG.enemies): EnemyVisual {
    const spec = CONFIG.enemies[type];
    const baseColor = hexToColor(spec.color);
    const root = new pc.Entity(`enemy-${id}`);

    const body = new pc.Entity('body');
    const shape = type === 'boss' || type === 'armored' || type === 'golem' ? 'box' : type === 'shielded' ? 'cone' : 'sphere';
    body.addComponent('render', {
      type: shape,
      material: makeMat(baseColor, new pc.Color(baseColor.r * 0.15, baseColor.g * 0.15, baseColor.b * 0.15), 0.25, 0.7)
    });
    const s = spec.radius * 2;
    body.setPosition(0, spec.radius + 0.08, 0);
    body.setLocalScale(s, type === 'golem' || type === 'boss' ? s * 1.15 : s, s);
    root.addChild(body);

    const hpBack = new pc.Entity('hp-back');
    hpBack.addComponent('render', { type: 'box', material: makeMat(new pc.Color(0.25, 0.07, 0.1)) });
    hpBack.setPosition(0, s + 0.45, 0);
    hpBack.setLocalScale(0.9, 0.1, 0.1);
    root.addChild(hpBack);

    const hpFill = new pc.Entity('hp-fill');
    hpFill.addComponent('render', {
      type: 'box',
      material: makeMat(new pc.Color(0.15, 0.92, 0.45), new pc.Color(0.08, 0.45, 0.2))
    });
    hpFill.setPosition(0, s + 0.46, 0.01);
    hpFill.setLocalScale(0.88, 0.11, 0.11);
    root.addChild(hpFill);

    this.app.root.addChild(root);
    return { root, body, hpFill, chilledApplied: false, baseColor };
  }

  private syncVisuals(dt: number): void {
    const snap = this.engine.getState();

    this.exitCrystal.rotate(0, 75 * dt, 0);

    // Sync path guide beacons when A* route changes
    const pathHash = snap.path.map((p) => `${p[0]},${p[1]}`).join(';');
    if (pathHash !== this.lastPathHash) {
      this.lastPathHash = pathHash;
      for (const n of this.pathNodes) n.destroy();
      this.pathNodes.length = 0;
      const guideMat = makeMat(new pc.Color(0.18, 0.72, 0.98), new pc.Color(0.08, 0.35, 0.6), 0.2, 0.8);
      for (let i = 1; i < snap.path.length - 1; i++) {
        const [px, pz] = snap.path[i];
        const beacon = new pc.Entity(`path-${i}`);
        beacon.addComponent('render', { type: 'box', material: guideMat });
        beacon.setPosition(this.gridToWorld(px, pz, 0.03));
        beacon.setLocalScale(0.42, 0.05, 0.42);
        this.app.root.addChild(beacon);
        this.pathNodes.push(beacon);
      }
    }

    // Sync towers
    const liveTowerIds = new Set<number>();
    for (const t of snap.towers) {
      liveTowerIds.add(t.id);
      let vis = this.towerVisuals.get(t.id);
      if (!vis) {
        vis = this.createTowerVisual(t.id, t.gx, t.gz, t.family);
        this.towerVisuals.set(t.id, vis);
      }
      vis.crown.enabled = t.level >= 2;
      vis.halo.enabled = snap.selectedTowerId === t.id;
      vis.turret.setLocalEulerAngles(0, (t.yaw * 180) / Math.PI, 0);
    }
    for (const [id, vis] of this.towerVisuals.entries()) {
      if (!liveTowerIds.has(id)) {
        vis.root.destroy();
        this.towerVisuals.delete(id);
      }
    }

    // Sync enemies
    const liveEnemyIds = new Set<number>();
    for (const e of snap.enemies) {
      liveEnemyIds.add(e.id);
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        vis = this.createEnemyVisual(e.id, e.type);
        this.enemyVisuals.set(e.id, vis);
      }
      vis.root.setPosition(this.gridCoordToWorld(e.x, e.z, 0));
      const ratio = Math.max(0.05, e.hp / e.maxHp);
      vis.hpFill.setLocalScale(0.88 * ratio, 0.11, 0.11);
      vis.hpFill.setLocalPosition(-(0.88 * (1 - ratio)) * 0.5, vis.hpFill.getLocalPosition().y, 0.01);

      if (e.chilled !== vis.chilledApplied) {
        vis.chilledApplied = e.chilled;
        const mat = vis.body.render?.material as pc.StandardMaterial | undefined;
        if (mat) {
          mat.diffuse = e.chilled ? new pc.Color(0.35, 0.88, 1) : vis.baseColor;
          mat.update();
        }
      }
    }
    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!liveEnemyIds.has(id)) {
        vis.root.destroy();
        this.enemyVisuals.delete(id);
      }
    }

    // Sync projectiles
    const liveProjIds = new Set<number>();
    for (const p of this.engine.getActiveProjectiles()) {
      liveProjIds.add(p.id);
      let vis = this.projVisuals.get(p.id);
      if (!vis) {
        vis = new pc.Entity(`proj-${p.id}`);
        const c = hexToColor(p.color);
        vis.addComponent('render', { type: 'sphere', material: makeMat(c, c, 0.2, 0.95) });
        const sz = p.splashRadius > 0 ? 0.34 : 0.2;
        vis.setLocalScale(sz, sz, sz);
        this.app.root.addChild(vis);
        this.projVisuals.set(p.id, vis);
      }
      vis.setPosition(this.gridCoordToWorld(p.x, p.z, 0.65));
    }
    for (const [id, vis] of this.projVisuals.entries()) {
      if (!liveProjIds.has(id)) {
        vis.destroy();
        this.projVisuals.delete(id);
      }
    }

    // Consume shot visual events
    while (this.engine.visualEvents.length > 0) {
      const ev = this.engine.visualEvents.shift()!;
      if (ev.kind === 'muzzle') continue;
      this.spawnVfx(ev);
    }

    // Force-clear transient VFX immediately on terminal or reset phases
    if (snap.phase === 'victory' || snap.phase === 'defeat' || (snap.phase === 'ready' && snap.enemies.length === 0)) {
      for (const v of this.vfxList) v.entity.destroy();
      this.vfxList.length = 0;
    } else {
      for (let i = this.vfxList.length - 1; i >= 0; i--) {
        const v = this.vfxList[i];
        v.ttl -= dt;
        if (v.ttl <= 0) {
          v.entity.destroy();
          this.vfxList.splice(i, 1);
        } else if (v.kind === 'splash' || v.kind === 'frost') {
          const s = 1 + (1 - v.ttl / v.maxTtl) * 0.6;
          v.entity.setLocalScale(s, 0.08, s);
        }
      }
    }

    this.engine.sceneEntityCounts = {
      towers: this.towerVisuals.size,
      enemies: this.enemyVisuals.size,
      projectiles: this.projVisuals.size,
      vfx: this.vfxList.length
    };
  }

  private spawnVfx(ev: ShotVisualEvent): void {
    if (ev.kind !== 'laser' && ev.kind !== 'frost' && ev.kind !== 'splash') return;
    const col = hexToColor(ev.color);
    const mat = makeMat(col, col, 0.2, 0.95);
    const ent = new pc.Entity('vfx');

    if (ev.kind === 'laser') {
      const a = this.gridCoordToWorld(ev.fromX, ev.fromZ, 1.15);
      const b = this.gridCoordToWorld(ev.toX, ev.toZ, 0.45);
      const mid = new pc.Vec3().add2(a, b).mulScalar(0.5);
      const len = a.distance(b);
      ent.addComponent('render', { type: 'box', material: mat });
      ent.setPosition(mid);
      ent.lookAt(b);
      ent.setLocalScale(0.09, 0.09, len);
      this.app.root.addChild(ent);
      this.vfxList.push({ entity: ent, ttl: 0.14, maxTtl: 0.14, kind: 'laser' });
    } else if (ev.kind === 'frost' || ev.kind === 'splash') {
      const pos = this.gridCoordToWorld(ev.toX, ev.toZ, 0.12);
      const rad = (ev.radius ?? 1.5) * this.cellSize;
      ent.addComponent('render', { type: 'cylinder', material: mat });
      ent.setPosition(pos);
      ent.setLocalScale(rad, 0.08, rad);
      this.app.root.addChild(ent);
      this.vfxList.push({ entity: ent, ttl: 0.22, maxTtl: 0.22, kind: ev.kind });
    }
  }

  destroy(): void {
    this.app.destroy();
  }
}
