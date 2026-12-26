import * as pc from 'playcanvas';
import { CONFIG, type GameEngine } from '../core/GameEngine';
import type { EnemyType, ShotVisualEvent, TowerFamily } from '../types';

interface TowerVisual {
  root: pc.Entity;
  turret: pc.Entity;
  barrelGroup: pc.Entity | null;
  spinner: pc.Entity | null;
  crown: pc.Entity;
  halo: pc.Entity;
}

interface EnemyVisual {
  root: pc.Entity;
  chassis: pc.Entity;
  shieldRing: pc.Entity | null;
  hpBack: pc.Entity;
  hpFill: pc.Entity;
  chilledApplied: boolean;
  baseColor: pc.Color;
  bodyMat: pc.StandardMaterial;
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

function makeMat(
  diffuse: pc.Color,
  emissive?: pc.Color,
  metalness = 0.25,
  gloss = 0.65,
  opacity = 1
): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = diffuse;
  if (emissive) mat.emissive = emissive;
  mat.metalness = metalness;
  mat.gloss = gloss;
  mat.useMetalness = true;
  if (opacity < 1) {
    mat.opacity = opacity;
    mat.blendType = pc.BLEND_NORMAL;
  }
  mat.update();
  return mat;
}

function createRangeRing(name: string, color: pc.Color, segments = 48, thickness = 0.07): pc.Entity {
  const ring = new pc.Entity(name);
  const mat = makeMat(color, color, 0.2, 0.9, 0.68);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const seg = new pc.Entity('seg');
    seg.addComponent('render', { type: 'box', material: mat });
    seg.setLocalPosition(Math.cos(a), 0.03, Math.sin(a));
    seg.setLocalEulerAngles(0, (-a * 180) / Math.PI, 0);
    seg.setLocalScale(thickness, 0.025, (2 * Math.PI) / segments * 0.9);
    ring.addChild(seg);
  }
  return ring;
}

function setRingRadius(ring: pc.Entity, radius: number, thickness = 0.075): void {
  const children = ring.children;
  const n = children.length;
  if (n === 0) return;
  const chord = ((2 * Math.PI * radius) / n) * 0.88;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const seg = children[i] as pc.Entity;
    seg.setLocalPosition(Math.cos(a) * radius, 0.03, Math.sin(a) * radius);
    seg.setLocalScale(thickness, 0.025, chord);
  }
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
  private readonly previewNodes: pc.Entity[] = [];
  private readonly vfxList: EphemeralVfx[] = [];

  private exitCrystal!: pc.Entity;
  private exitRingA!: pc.Entity;
  private exitRingB!: pc.Entity;
  private selectedRangeRing!: pc.Entity;
  private hoverGhost!: pc.Entity;
  private hoverGhostMat!: pc.StandardMaterial;
  private hoverRangeRing!: pc.Entity;

  private readonly originX: number;
  private readonly originZ: number;
  private readonly cellSize: number;

  private lastPathHash = '';
  private lastPreviewHash = '';
  private elapsed = 0;

  // Interactive orbit camera
  private camYaw = 0;
  private camPitch = 52;
  private camDist = 26.8;
  private isDraggingCam = false;
  private lastMouseX = 0;
  private lastMouseY = 0;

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
      clearColor: new pc.Color(0.035, 0.052, 0.092),
      fov: 42,
      nearClip: 0.5,
      farClip: 140
    });
    this.app.root.addChild(this.cameraEntity);
    this.applyCameraTransform();

    this.setupLighting();
    this.buildBoard();
    this.setupHelpers();
    this.bindCameraControls();

    this.app.on('update', (dt: number) => {
      this.syncSize();
      this.elapsed += dt;
      this.engine.step(dt);
      this.engine.frameCount += 1;
      this.syncVisuals(dt);
    });
    this.app.start();
  }

  resetCamera(): void {
    this.camYaw = 0;
    this.camPitch = 52;
    this.camDist = 26.8;
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    const yawRad = (this.camYaw * Math.PI) / 180;
    const pitchRad = (this.camPitch * Math.PI) / 180;
    const y = Math.sin(pitchRad) * this.camDist;
    const horiz = Math.cos(pitchRad) * this.camDist;
    const x = Math.sin(yawRad) * horiz;
    const z = Math.cos(yawRad) * horiz;
    this.cameraEntity.setPosition(x, y, z);
    this.cameraEntity.lookAt(0, 0, 0.35);
  }

  private bindCameraControls(): void {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 2 || e.button === 1) {
        this.isDraggingCam = true;
        this.lastMouseX = e.clientX;
        this.lastMouseY = e.clientY;
      }
    });
    window.addEventListener('mousemove', (e) => {
      if (!this.isDraggingCam) return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
      this.camYaw = Math.max(-45, Math.min(45, this.camYaw - dx * 0.25));
      this.camPitch = Math.max(28, Math.min(76, this.camPitch + dy * 0.2));
      this.applyCameraTransform();
    });
    window.addEventListener('mouseup', () => {
      this.isDraggingCam = false;
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camDist = Math.max(16, Math.min(35, this.camDist + e.deltaY * 0.015));
        this.applyCameraTransform();
      },
      { passive: false }
    );
  }

  syncSize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (w > 0 && h > 0 && (this.canvas.width !== w || this.canvas.height !== h)) {
      this.app.resizeCanvas(w, h);
    }
  }

  private setupLighting(): void {
    this.app.scene.ambientLight = new pc.Color(0.32, 0.38, 0.5);

    const keyLight = new pc.Entity('key-light');
    keyLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1, 0.97, 0.9),
      intensity: 1.45,
      castShadows: true,
      shadowDistance: 45,
      shadowResolution: 2048,
      shadowBias: 0.2
    });
    keyLight.setEulerAngles(54, 34, 0);
    this.app.root.addChild(keyLight);

    const rimLight = new pc.Entity('rim-light');
    rimLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.38, 0.72, 1),
      intensity: 0.65
    });
    rimLight.setEulerAngles(32, -140, 0);
    this.app.root.addChild(rimLight);
  }

  private setupHelpers(): void {
    this.selectedRangeRing = createRangeRing('selected-range-ring', new pc.Color(0.25, 0.85, 1), 32);
    this.selectedRangeRing.enabled = false;
    this.app.root.addChild(this.selectedRangeRing);

    this.hoverGhostMat = makeMat(new pc.Color(0.15, 0.9, 0.45), new pc.Color(0.1, 0.45, 0.2), 0.2, 0.8, 0.55);
    this.hoverGhost = new pc.Entity('hover-ghost');
    this.hoverGhost.addComponent('render', { type: 'box', material: this.hoverGhostMat });
    this.hoverGhost.setLocalScale(this.cellSize * 0.85, 0.22, this.cellSize * 0.85);
    this.hoverGhost.enabled = false;
    this.app.root.addChild(this.hoverGhost);

    this.hoverRangeRing = createRangeRing('hover-range-ring', new pc.Color(0.25, 0.95, 0.6), 28);
    this.hoverRangeRing.enabled = false;
    this.app.root.addChild(this.hoverRangeRing);
  }

  private gridToWorld(gx: number, gz: number, y = 0): pc.Vec3 {
    return new pc.Vec3(this.originX + (gx + 0.5) * this.cellSize, y, this.originZ + (gz + 0.5) * this.cellSize);
  }

  private gridCoordToWorld(x: number, z: number, y = 0): pc.Vec3 {
    return new pc.Vec3(this.originX + x * this.cellSize, y, this.originZ + z * this.cellSize);
  }

  private buildBoard(): void {
    const { cols, rows, spawn, exit, obstacles } = CONFIG.grid;
    const totalW = cols * this.cellSize;
    const totalH = rows * this.cellSize;

    const hullMat = makeMat(new pc.Color(0.055, 0.08, 0.13), undefined, 0.45, 0.55);
    const trimMat = makeMat(new pc.Color(0.16, 0.23, 0.34), new pc.Color(0.02, 0.05, 0.1), 0.55, 0.75);
    const slab = new pc.Entity('board-base');
    slab.addComponent('render', { type: 'box', material: hullMat });
    slab.setPosition(0, -0.4, 0);
    slab.setLocalScale(totalW + 1.4, 0.6, totalH + 1.4);
    this.app.root.addChild(slab);

    // Architectural perimeter bastion girders & corner pylons
    const rails: Array<[number, number, number, number]> = [
      [0, -totalH / 2 - 0.35, totalW + 1.2, 0.4],
      [0, totalH / 2 + 0.35, totalW + 1.2, 0.4],
      [-totalW / 2 - 0.35, 0, 0.4, totalH + 0.8],
      [totalW / 2 + 0.35, 0, 0.4, totalH + 0.8]
    ];
    for (const [rx, rz, rw, rh] of rails) {
      const rail = new pc.Entity('rail');
      rail.addComponent('render', { type: 'box', material: trimMat });
      rail.setPosition(rx, 0.08, rz);
      rail.setLocalScale(rw, 0.28, rh);
      this.app.root.addChild(rail);
    }

    const tileA = makeMat(new pc.Color(0.105, 0.145, 0.22), undefined, 0.2, 0.6);
    const tileB = makeMat(new pc.Color(0.085, 0.118, 0.185), undefined, 0.2, 0.6);
    const obsMat = makeMat(new pc.Color(0.18, 0.21, 0.26), undefined, 0.6, 0.45);
    const obsTrimMat = makeMat(new pc.Color(0.95, 0.6, 0.12), new pc.Color(0.4, 0.22, 0.02), 0.3, 0.8);
    const spawnMat = makeMat(new pc.Color(0.06, 0.78, 0.45), new pc.Color(0.03, 0.38, 0.22), 0.3, 0.85);
    const exitMat = makeMat(new pc.Color(0.14, 0.56, 0.98), new pc.Color(0.08, 0.3, 0.6), 0.4, 0.88);

    const obsSet = new Set(obstacles.map(([ox, oz]) => `${ox},${oz}`));

    for (let x = 0; x < cols; x++) {
      for (let z = 0; z < rows; z++) {
        const isSpawn = x === spawn[0] && z === spawn[1];
        const isExit = x === exit[0] && z === exit[1];
        const isObs = obsSet.has(`${x},${z}`);
        const tile = new pc.Entity(`tile-${x}-${z}`);
        tile.addComponent('render', {
          type: 'box',
          material: isSpawn ? spawnMat : isExit ? exitMat : (x + z) % 2 === 0 ? tileA : tileB
        });
        tile.setPosition(this.gridToWorld(x, z, -0.05));
        tile.setLocalScale(this.cellSize * 0.93, 0.1, this.cellSize * 0.93);
        this.app.root.addChild(tile);

        if (isObs) {
          const rockBase = new pc.Entity(`obstacle-${x}-${z}`);
          rockBase.setPosition(this.gridToWorld(x, z, 0));
          const trim = new pc.Entity('trim');
          trim.addComponent('render', { type: 'box', material: obsTrimMat });
          trim.setPosition(0, 0.08, 0);
          trim.setLocalScale(1.55, 0.12, 1.55);
          rockBase.addChild(trim);
          const spire = new pc.Entity('spire');
          spire.addComponent('render', { type: 'box', material: obsMat });
          spire.setPosition(0, 0.65, 0);
          spire.setLocalEulerAngles(0, 18, 0);
          spire.setLocalScale(1.05, 1.25, 1.05);
          rockBase.addChild(spire);
          this.app.root.addChild(rockBase);
        }
      }
    }

    // Spawn Portal Archway
    const spawnGate = new pc.Entity('spawn-gate');
    spawnGate.setPosition(this.gridToWorld(spawn[0], spawn[1], 0));
    for (const side of [-0.72, 0.72]) {
      const post = new pc.Entity('gate-post');
      post.addComponent('render', { type: 'box', material: spawnMat });
      post.setPosition(0, 0.8, side);
      post.setLocalScale(0.24, 1.6, 0.24);
      spawnGate.addChild(post);
    }
    const lintel = new pc.Entity('gate-lintel');
    lintel.addComponent('render', { type: 'box', material: spawnMat });
    lintel.setPosition(0, 1.65, 0);
    lintel.setLocalScale(0.32, 0.24, 1.72);
    spawnGate.addChild(lintel);
    this.app.root.addChild(spawnGate);

    // Exit Nexus Reactor Core + Twin Spinning Rings
    const exitPos = this.gridToWorld(exit[0], exit[1], 0);
    const dais = new pc.Entity('exit-dais');
    dais.addComponent('render', { type: 'cylinder', material: trimMat });
    dais.setPosition(exitPos.x, 0.12, exitPos.z);
    dais.setLocalScale(1.5, 0.24, 1.5);
    this.app.root.addChild(dais);

    this.exitCrystal = new pc.Entity('exit-crystal');
    this.exitCrystal.addComponent('render', {
      type: 'cone',
      material: makeMat(new pc.Color(0.38, 0.85, 1), new pc.Color(0.18, 0.5, 0.92), 0.5, 0.95)
    });
    this.exitCrystal.setPosition(exitPos.x, 1.15, exitPos.z);
    this.exitCrystal.setLocalScale(0.68, 1.35, 0.68);
    this.app.root.addChild(this.exitCrystal);

    this.exitRingA = createRangeRing('exit-ring-a', new pc.Color(0.25, 0.78, 1), 16);
    this.exitRingA.setPosition(exitPos.x, 1.05, exitPos.z);
    this.exitRingA.setLocalScale(0.75, 1, 0.75);
    this.app.root.addChild(this.exitRingA);

    this.exitRingB = createRangeRing('exit-ring-b', new pc.Color(0.55, 0.9, 1), 16);
    this.exitRingB.setPosition(exitPos.x, 1.25, exitPos.z);
    this.exitRingB.setLocalScale(0.55, 1, 0.55);
    this.app.root.addChild(this.exitRingB);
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
    cam.screenToWorld(sx, sy, 48, far);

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

    const deckMat = makeMat(new pc.Color(0.2, 0.25, 0.34), undefined, 0.55, 0.65);
    const trimDarkMat = makeMat(new pc.Color(0.12, 0.16, 0.22), undefined, 0.5, 0.7);
    const headMat = makeMat(col, new pc.Color(col.r * 0.28, col.g * 0.28, col.b * 0.28), 0.35, 0.85);
    const glowMat = makeMat(col, col, 0.2, 0.95);

    const plinth = new pc.Entity('plinth');
    plinth.addComponent('render', { type: 'box', material: deckMat });
    plinth.setPosition(0, 0.14, 0);
    plinth.setLocalScale(1.48, 0.28, 1.48);
    root.addChild(plinth);

    const collar = new pc.Entity('collar');
    collar.addComponent('render', { type: 'cylinder', material: trimDarkMat });
    collar.setPosition(0, 0.32, 0);
    collar.setLocalScale(1.06, 0.14, 1.06);
    root.addChild(collar);

    const turret = new pc.Entity('turret');
    turret.setPosition(0, 0.56, 0);
    root.addChild(turret);

    let barrelGroup: pc.Entity | null = null;
    let spinner: pc.Entity | null = null;

    if (family === 'rapid') {
      const body = new pc.Entity('body');
      body.addComponent('render', { type: 'box', material: headMat });
      body.setLocalScale(0.78, 0.42, 0.88);
      turret.addChild(body);

      const core = new pc.Entity('core');
      core.addComponent('render', { type: 'box', material: glowMat });
      core.setPosition(0, 0.23, -0.1);
      core.setLocalScale(0.4, 0.08, 0.45);
      turret.addChild(core);

      barrelGroup = new pc.Entity('barrels');
      for (const offset of [-0.16, 0.16]) {
        const barrel = new pc.Entity('barrel');
        barrel.addComponent('render', { type: 'cylinder', material: makeMat(new pc.Color(0.82, 0.88, 0.96), undefined, 0.75, 0.85) });
        barrel.setPosition(offset, 0.04, 0.58);
        barrel.setLocalEulerAngles(90, 0, 0);
        barrel.setLocalScale(0.11, 0.82, 0.11);
        barrelGroup.addChild(barrel);
      }
      turret.addChild(barrelGroup);
    } else if (family === 'laser') {
      const spire = new pc.Entity('spire');
      spire.addComponent('render', { type: 'cone', material: headMat });
      spire.setPosition(0, 0.4, 0);
      spire.setLocalScale(0.62, 1.25, 0.62);
      turret.addChild(spire);

      const emitter = new pc.Entity('emitter');
      emitter.addComponent('render', { type: 'sphere', material: glowMat });
      emitter.setPosition(0, 1.05, 0.08);
      emitter.setLocalScale(0.32, 0.32, 0.32);
      turret.addChild(emitter);

      spinner = new pc.Entity('focus-shards');
      spinner.setPosition(0, 0.85, 0);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        const shard = new pc.Entity('shard');
        shard.addComponent('render', { type: 'box', material: glowMat });
        shard.setLocalPosition(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
        shard.setLocalScale(0.1, 0.36, 0.1);
        spinner.addChild(shard);
      }
      turret.addChild(spinner);
    } else if (family === 'frost') {
      const pylon = new pc.Entity('pylon');
      pylon.addComponent('render', { type: 'cylinder', material: headMat });
      pylon.setPosition(0, 0.32, 0);
      pylon.setLocalScale(0.56, 0.96, 0.56);
      turret.addChild(pylon);

      const orb = new pc.Entity('orb');
      orb.addComponent('render', { type: 'sphere', material: glowMat });
      orb.setPosition(0, 0.94, 0);
      orb.setLocalScale(0.42, 0.42, 0.42);
      turret.addChild(orb);

      spinner = createRangeRing('cryo-ring', col, 14);
      spinner.setPosition(0, 0.55, 0);
      spinner.setLocalScale(0.55, 1, 0.55);
      turret.addChild(spinner);
    } else {
      const carriage = new pc.Entity('carriage');
      carriage.addComponent('render', { type: 'box', material: trimDarkMat });
      carriage.setLocalScale(1.02, 0.36, 0.96);
      turret.addChild(carriage);

      const drum = new pc.Entity('drum');
      drum.addComponent('render', { type: 'cylinder', material: headMat });
      drum.setPosition(0, 0.24, -0.08);
      drum.setLocalScale(0.76, 0.38, 0.76);
      turret.addChild(drum);

      barrelGroup = new pc.Entity('mortar-barrel');
      const tube = new pc.Entity('tube');
      tube.addComponent('render', { type: 'cylinder', material: headMat });
      tube.setPosition(0, 0.48, 0.24);
      tube.setLocalEulerAngles(36, 0, 0);
      tube.setLocalScale(0.36, 0.9, 0.36);
      barrelGroup.addChild(tube);
      turret.addChild(barrelGroup);
    }

    const crown = new pc.Entity('lv2-crown');
    const goldMat = makeMat(new pc.Color(1, 0.84, 0.18), new pc.Color(0.5, 0.36, 0.04), 0.8, 0.95);
    for (const [cx, cz] of [
      [-0.64, -0.64],
      [0.64, -0.64],
      [-0.64, 0.64],
      [0.64, 0.64]
    ]) {
      const fin = new pc.Entity('gold-fin');
      fin.addComponent('render', { type: 'box', material: goldMat });
      fin.setPosition(cx, 0.4, cz);
      fin.setLocalScale(0.16, 0.44, 0.16);
      crown.addChild(fin);
    }
    const basePlate = new pc.Entity('gold-plate');
    basePlate.addComponent('render', { type: 'box', material: goldMat });
    basePlate.setPosition(0, 0.3, 0);
    basePlate.setLocalScale(1.56, 0.07, 1.56);
    crown.addChild(basePlate);
    crown.enabled = false;
    root.addChild(crown);

    const halo = createRangeRing('select-halo', new pc.Color(0.95, 0.98, 1), 20);
    halo.setPosition(0, 0.02, 0);
    halo.setLocalScale(0.92, 1, 0.92);
    halo.enabled = false;
    root.addChild(halo);

    this.app.root.addChild(root);
    return { root, turret, barrelGroup, spinner, crown, halo };
  }

  private createEnemyVisual(id: number, type: EnemyType): EnemyVisual {
    const spec = CONFIG.enemies[type];
    const baseColor = hexToColor(spec.color);
    const bodyMat = makeMat(baseColor, new pc.Color(baseColor.r * 0.2, baseColor.g * 0.2, baseColor.b * 0.2), 0.3, 0.72);
    const darkArmorMat = makeMat(new pc.Color(0.16, 0.2, 0.28), undefined, 0.5, 0.65);

    const root = new pc.Entity(`enemy-${id}`);
    const chassis = new pc.Entity('chassis');
    root.addChild(chassis);
    const s = spec.radius * 2;
    let shieldRing: pc.Entity | null = null;

    if (type === 'scout' || type === 'sprinter') {
      const hull = new pc.Entity('hull');
      hull.addComponent('render', { type: 'cone', material: bodyMat });
      hull.setPosition(0, spec.radius + 0.14, 0);
      hull.setLocalEulerAngles(90, 0, 0);
      hull.setLocalScale(s * 0.85, s * 1.35, s * 0.65);
      chassis.addChild(hull);
    } else if (type === 'armored' || type === 'golem' || type === 'boss') {
      const torso = new pc.Entity('torso');
      torso.addComponent('render', { type: 'box', material: bodyMat });
      torso.setPosition(0, spec.radius + 0.12, 0);
      torso.setLocalScale(s * 1.05, s * 1.08, s * 0.95);
      chassis.addChild(torso);

      const shield = new pc.Entity('front-plate');
      shield.addComponent('render', { type: 'box', material: darkArmorMat });
      shield.setPosition(0, spec.radius + 0.12, spec.radius * 0.62);
      shield.setLocalScale(s * 1.12, s * 0.82, 0.16);
      chassis.addChild(shield);

      if (type === 'boss') {
        for (const sx of [-0.62, 0.62]) {
          const pylon = new pc.Entity('boss-pylon');
          pylon.addComponent('render', { type: 'cylinder', material: makeMat(baseColor, baseColor, 0.3, 0.9) });
          pylon.setPosition(sx, spec.radius + 0.35, -0.15);
          pylon.setLocalScale(0.28, 0.9, 0.28);
          chassis.addChild(pylon);
        }
      }
    } else {
      const orb = new pc.Entity('core');
      orb.addComponent('render', { type: type === 'shielded' ? 'sphere' : 'box', material: bodyMat });
      orb.setPosition(0, spec.radius + 0.14, 0);
      orb.setLocalScale(s, s, s);
      chassis.addChild(orb);

      if (type === 'shielded') {
        shieldRing = createRangeRing('enemy-shield', baseColor, 14);
        shieldRing.setPosition(0, spec.radius + 0.14, 0);
        shieldRing.setLocalScale(s * 0.85, 1, s * 0.85);
        chassis.addChild(shieldRing);
      }
    }

    const hpY = s * 1.15 + 0.5;
    const hpBack = new pc.Entity('hp-back');
    hpBack.addComponent('render', { type: 'box', material: makeMat(new pc.Color(0.22, 0.06, 0.09)) });
    hpBack.setPosition(0, hpY, 0);
    hpBack.setLocalScale(0.92, 0.1, 0.1);
    root.addChild(hpBack);

    const hpFill = new pc.Entity('hp-fill');
    hpFill.addComponent('render', {
      type: 'box',
      material: makeMat(new pc.Color(0.15, 0.94, 0.45), new pc.Color(0.08, 0.45, 0.2))
    });
    hpFill.setPosition(0, hpY + 0.01, 0.01);
    hpFill.setLocalScale(0.88, 0.11, 0.11);
    root.addChild(hpFill);

    this.app.root.addChild(root);
    return { root, chassis, shieldRing, hpBack, hpFill, chilledApplied: false, baseColor, bodyMat };
  }

  private renderPathRibbon(path: [number, number][], targetArr: pc.Entity[], mat: pc.StandardMaterial, y: number, thickness: number): void {
    for (const n of targetArr) n.destroy();
    targetArr.length = 0;

    for (let i = 0; i < path.length - 1; i++) {
      const a = this.gridToWorld(path[i][0], path[i][1], y);
      const b = this.gridToWorld(path[i + 1][0], path[i + 1][1], y);
      const mid = new pc.Vec3().add2(a, b).mulScalar(0.5);
      const dist = a.distance(b);
      const seg = new pc.Entity(`path-seg-${i}`);
      seg.addComponent('render', { type: 'box', material: mat });
      seg.setPosition(mid);
      seg.lookAt(b);
      seg.setLocalScale(thickness, 0.04, dist + thickness * 0.45);
      this.app.root.addChild(seg);
      targetArr.push(seg);
    }
  }

  private syncVisuals(dt: number): void {
    const snap = this.engine.getState();

    this.exitCrystal.rotate(0, 80 * dt, 0);
    this.exitRingA.rotate(0, -55 * dt, 0);
    this.exitRingB.rotate(25 * dt, 90 * dt, 0);

    // Sync active A* conduit path ribbon
    const pathHash = snap.path.map((p) => `${p[0]},${p[1]}`).join(';');
    if (pathHash !== this.lastPathHash) {
      this.lastPathHash = pathHash;
      const conduitMat = makeMat(new pc.Color(0.16, 0.72, 0.98), new pc.Color(0.08, 0.42, 0.72), 0.2, 0.9, 0.85);
      this.renderPathRibbon(snap.path, this.pathNodes, conduitMat, 0.03, 0.24);
    }

    // Sync Hover Build Ghost + Live Reroute Preview
    if (snap.hoverCell && snap.phase !== 'victory' && snap.phase !== 'defeat') {
      const [hx, hz] = snap.hoverCell;
      const pos = this.gridToWorld(hx, hz, 0.14);
      this.hoverGhost.enabled = true;
      this.hoverGhost.setPosition(pos);
      this.hoverGhostMat.diffuse = snap.hoverCanBuild ? new pc.Color(0.12, 0.9, 0.45) : new pc.Color(0.95, 0.22, 0.3);
      this.hoverGhostMat.emissive = snap.hoverCanBuild ? new pc.Color(0.08, 0.45, 0.22) : new pc.Color(0.45, 0.08, 0.12);
      this.hoverGhostMat.update();

      if (snap.hoverCanBuild) {
        const range = CONFIG.towers[snap.selectedFamily].levels[0].range * this.cellSize;
        this.hoverRangeRing.enabled = true;
        this.hoverRangeRing.setPosition(pos.x, 0.05, pos.z);
        setRingRadius(this.hoverRangeRing, range, 0.07);
      } else {
        this.hoverRangeRing.enabled = false;
      }

      const pHash = snap.previewPath ? snap.previewPath.map((p) => `${p[0]},${p[1]}`).join(';') : '';
      if (pHash !== this.lastPreviewHash) {
        this.lastPreviewHash = pHash;
        if (snap.previewPath && pHash !== pathHash) {
          const prevMat = makeMat(new pc.Color(0.2, 0.95, 0.55), new pc.Color(0.1, 0.55, 0.3), 0.1, 0.85, 0.6);
          this.renderPathRibbon(snap.previewPath, this.previewNodes, prevMat, 0.06, 0.14);
        } else {
          for (const n of this.previewNodes) n.destroy();
          this.previewNodes.length = 0;
        }
      }
    } else {
      this.hoverGhost.enabled = false;
      this.hoverRangeRing.enabled = false;
      if (this.previewNodes.length > 0) {
        for (const n of this.previewNodes) n.destroy();
        this.previewNodes.length = 0;
        this.lastPreviewHash = '';
      }
    }

    // Sync Selected Tower Range Ring (hide on terminal victory/defeat modals)
    const selectedTower = snap.towers.find((t) => t.id === snap.selectedTowerId) ?? null;
    if (selectedTower && snap.phase !== 'victory' && snap.phase !== 'defeat') {
      const worldPos = this.gridToWorld(selectedTower.gx, selectedTower.gz, 0.05);
      const r = CONFIG.towers[selectedTower.family].levels[selectedTower.level - 1].range * this.cellSize;
      this.selectedRangeRing.enabled = true;
      this.selectedRangeRing.setPosition(worldPos);
      setRingRadius(this.selectedRangeRing, r, 0.075);
    } else {
      this.selectedRangeRing.enabled = false;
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
      if (vis.barrelGroup) {
        vis.barrelGroup.setLocalPosition(0, 0, -t.recoil * 0.18);
      }
      if (vis.spinner) {
        vis.spinner.rotate(0, (t.family === 'frost' ? -110 : 140) * dt, 0);
      }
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
      vis.chassis.setLocalEulerAngles(0, (e.yaw * 180) / Math.PI, 0);
      if (vis.shieldRing) vis.shieldRing.rotate(0, 140 * dt, 0);

      const ratio = Math.max(0.05, e.hp / e.maxHp);
      vis.hpFill.setLocalScale(0.88 * ratio, 0.11, 0.11);
      vis.hpFill.setLocalPosition(-(0.88 * (1 - ratio)) * 0.5, vis.hpFill.getLocalPosition().y, 0.01);

      if (e.chilled !== vis.chilledApplied) {
        vis.chilledApplied = e.chilled;
        vis.bodyMat.diffuse = e.chilled ? new pc.Color(0.35, 0.88, 1) : vis.baseColor;
        vis.bodyMat.update();
      }
    }
    for (const [id, vis] of this.enemyVisuals.entries()) {
      if (!liveEnemyIds.has(id)) {
        vis.root.destroy();
        this.enemyVisuals.delete(id);
      }
    }

    // Sync projectiles (with parabolic height for Mortar shells)
    const liveProjIds = new Set<number>();
    for (const p of this.engine.getActiveProjectiles()) {
      liveProjIds.add(p.id);
      let vis = this.projVisuals.get(p.id);
      if (!vis) {
        vis = new pc.Entity(`proj-${p.id}`);
        const c = hexToColor(p.color);
        vis.addComponent('render', { type: 'sphere', material: makeMat(c, c, 0.2, 0.95) });
        const sz = p.isMortar ? 0.36 : 0.2;
        vis.setLocalScale(sz, sz, sz);
        this.app.root.addChild(vis);
        this.projVisuals.set(p.id, vis);
      }
      vis.setPosition(this.gridCoordToWorld(p.x, p.z, p.yOffset));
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
    const mat = makeMat(col, col, 0.2, 0.95, 0.85);
    const ent = new pc.Entity('vfx');

    if (ev.kind === 'laser') {
      const a = this.gridCoordToWorld(ev.fromX, ev.fromZ, 1.45);
      const b = this.gridCoordToWorld(ev.toX, ev.toZ, 0.5);
      const mid = new pc.Vec3().add2(a, b).mulScalar(0.5);
      const len = a.distance(b);
      ent.addComponent('render', { type: 'box', material: mat });
      ent.setPosition(mid);
      ent.lookAt(b);
      ent.setLocalScale(0.11, 0.11, len);
      this.app.root.addChild(ent);
      this.vfxList.push({ entity: ent, ttl: 0.15, maxTtl: 0.15, kind: 'laser' });
    } else if (ev.kind === 'frost' || ev.kind === 'splash') {
      const pos = this.gridCoordToWorld(ev.toX, ev.toZ, 0.12);
      const rad = (ev.radius ?? 1.5) * this.cellSize;
      ent.addComponent('render', { type: 'cylinder', material: mat });
      ent.setPosition(pos);
      ent.setLocalScale(rad, 0.08, rad);
      this.app.root.addChild(ent);
      this.vfxList.push({ entity: ent, ttl: 0.24, maxTtl: 0.24, kind: ev.kind });
    }
  }

  destroy(): void {
    this.app.destroy();
  }
}
