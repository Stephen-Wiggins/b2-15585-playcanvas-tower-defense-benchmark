import * as pc from 'playcanvas';
import { CONFIG, type GameEngine } from '../core/GameEngine';
import type { EnemyType, ShotVisualEvent, TowerFamily } from '../types';
import { createCustomMeshPack, type CustomMeshPack } from './MeshFactory';
import { createProceduralTexturePack, type ProceduralTexturePack } from './ProceduralTextures';

interface TowerVisual {
  root: pc.Entity;
  turret: pc.Entity;
  barrelGroup: pc.Entity | null;
  lv1Barrels: pc.Entity | null;
  lv2Barrels: pc.Entity | null;
  spinner: pc.Entity | null;
  crown: pc.Entity;
  halo: pc.Entity;
  baseBarrelZ: number;
}

interface EnemyVisual {
  root: pc.Entity;
  chassis: pc.Entity;
  limbLeft?: pc.Entity | null;
  limbRight?: pc.Entity | null;
  armLeft?: pc.Entity | null;
  armRight?: pc.Entity | null;
  turretHead?: pc.Entity | null;
  rotor?: pc.Entity | null;
  shieldShell: pc.Entity | null;
  frostAura: pc.Entity;
  hpWidget: pc.Entity;
  hpFill: pc.Entity;
  hpFillMat: pc.StandardMaterial;
  chilledApplied: boolean;
  hitFlashApplied: boolean;
  baseColor: pc.Color;
  bodyMat: pc.StandardMaterial;
}

interface EphemeralVfx {
  entity: pc.Entity;
  ttl: number;
  maxTtl: number;
  kind: 'laser' | 'frost' | 'splash' | 'muzzle' | 'impact' | 'kill';
  shards?: Array<{ entity: pc.Entity; vx: number; vy: number; vz: number }>;
  ringA?: pc.Entity;
  ringB?: pc.Entity;
  core?: pc.Entity;
}

interface DriftingCloud {
  entity: pc.Entity;
  baseX: number;
  baseY: number;
  baseZ: number;
  speed: number;
  phase: number;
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
  metalness = 0.2,
  gloss = 0.55,
  opacity = 1,
  emissiveIntensity = 1
): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuse = diffuse;
  if (emissive) {
    mat.emissive = emissive;
    mat.emissiveIntensity = emissiveIntensity;
  }
  mat.metalness = metalness;
  mat.gloss = gloss;
  mat.useMetalness = true;
  if (opacity < 1) {
    mat.opacity = opacity;
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
  }
  mat.update();
  return mat;
}

function makeTexturedMat(
  diffuseMap: pc.Texture,
  options: {
    normalMap?: pc.Texture;
    glossMap?: pc.Texture;
    diffuse?: pc.Color;
    emissive?: pc.Color;
    emissiveIntensity?: number;
    metalness?: number;
    gloss?: number;
    bumpiness?: number;
    tilingX?: number;
    tilingY?: number;
    opacity?: number;
  } = {}
): pc.StandardMaterial {
  const mat = new pc.StandardMaterial();
  mat.diffuseMap = diffuseMap;
  if (options.diffuse) {
    mat.diffuse = options.diffuse;
  }
  if (options.normalMap) {
    mat.normalMap = options.normalMap;
    mat.bumpiness = options.bumpiness ?? 1.0;
  }
  if (options.glossMap) mat.glossMap = options.glossMap;
  if (options.emissive) {
    mat.emissive = options.emissive;
    mat.emissiveIntensity = options.emissiveIntensity ?? 1;
  }
  mat.metalness = options.metalness ?? 0.25;
  mat.gloss = options.gloss ?? 0.58;
  mat.useMetalness = true;
  if (options.tilingX !== undefined || options.tilingY !== undefined) {
    const tx = options.tilingX ?? 1;
    const ty = options.tilingY ?? 1;
    mat.diffuseMapTiling = new pc.Vec2(tx, ty);
    if (options.normalMap) mat.normalMapTiling = new pc.Vec2(tx, ty);
    if (options.glossMap) mat.glossMapTiling = new pc.Vec2(tx, ty);
  }
  if (options.opacity !== undefined && options.opacity < 1) {
    mat.opacity = options.opacity;
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
  }
  mat.update();
  return mat;
}

function addMeshEntity(
  parent: pc.Entity,
  name: string,
  mesh: pc.Mesh,
  material: pc.Material,
  options: { castShadows?: boolean; receiveShadows?: boolean } = {}
): pc.Entity {
  const ent = new pc.Entity(name);
  const mi = new pc.MeshInstance(mesh, material);
  ent.addComponent('render', {
    meshInstances: [mi],
    castShadows: options.castShadows ?? false,
    receiveShadows: options.receiveShadows ?? true
  });
  parent.addChild(ent);
  return ent;
}

export class PlayCanvasScene {
  readonly app: pc.Application;
  readonly cameraEntity: pc.Entity;
  private cameraFrame: pc.CameraFrame | null = null;
  private isSoftwareRenderer = false;
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: GameEngine;
  private readonly textures: ProceduralTexturePack;
  private readonly meshes: CustomMeshPack;

  private readonly towerVisuals = new Map<number, TowerVisual>();
  private readonly enemyVisuals = new Map<number, EnemyVisual>();
  private readonly projVisuals = new Map<number, pc.Entity>();
  private readonly pathNodes: pc.Entity[] = [];
  private readonly pathCorners: pc.Entity[] = [];
  private readonly pathPulses: pc.Entity[] = [];
  private readonly previewNodes: pc.Entity[] = [];
  private readonly vfxList: EphemeralVfx[] = [];
  private readonly driftingClouds: DriftingCloud[] = [];

  private ivoryMat!: pc.StandardMaterial;
  private sandstoneMat!: pc.StandardMaterial;
  private grassMat!: pc.StandardMaterial;
  private pineMat!: pc.StandardMaterial;
  private barkMat!: pc.StandardMaterial;
  private brassMat!: pc.StandardMaterial;
  private darkSteelMat!: pc.StandardMaterial;
  private terracottaMat!: pc.StandardMaterial;
  private cobaltMat!: pc.StandardMaterial;
  private amethystMat!: pc.StandardMaterial;
  private crimsonMat!: pc.StandardMaterial;
  private dropShadowMat!: pc.StandardMaterial;
  private cornerLeftMat!: pc.StandardMaterial;
  private cornerRightMat!: pc.StandardMaterial;
  private conduitMat!: pc.StandardMaterial;
  private previewPathMat!: pc.StandardMaterial;
  private laserBeamCoreMat!: pc.StandardMaterial;
  private impactSparkMat!: pc.StandardMaterial;
  private hpBackMat!: pc.StandardMaterial;

  private exitCrystal!: pc.Entity;
  private exitOrb!: pc.Entity;
  private exitRingA!: pc.Entity;
  private exitRingB!: pc.Entity;
  private exitRingC!: pc.Entity;
  private spawnCurtain!: pc.Entity;
  private cornerBanners: pc.Entity[] = [];

  private selectedRangeRing!: pc.Entity;
  private selectedRangeFill!: pc.Entity;
  private selectedBracketGroup!: pc.Entity;
  private lockBeacon!: pc.Entity;
  private lockBeam!: pc.Entity;
  private priorityHighlightTimer = 0;

  private hoverGhost!: pc.Entity;
  private hoverGhostMat!: pc.StandardMaterial;
  private hoverRangeRing!: pc.Entity;
  private hoverRangeFill!: pc.Entity;
  private hoverRangeFillMat!: pc.StandardMaterial;
  private tutorialPulseRing!: pc.Entity;

  private readonly originX: number;
  private readonly originZ: number;
  private readonly cellSize: number;

  private lastPathHash = '';
  private lastPreviewHash = '';
  private currentPathPts: [number, number][] = [];
  private elapsed = 0;

  // Framing showing Spawn Gate, Exit Nexus, floating cliff sidewalls & clouds cleanly inside viewport
  private camYaw = -13;
  private camPitch = 31;
  private camDist = 27.6;
  private camTargetX = 0.0;
  private camTargetZ = 0.15;
  private dragMode: 'none' | 'orbit' | 'pan' = 'none';
  private justDragged = false;
  private dragDistPx = 0;
  private lastMouseX = 0;
  private lastMouseY = 0;

  constructor(canvas: HTMLCanvasElement, engine: GameEngine) {
    this.canvas = canvas;
    this.engine = engine;
    this.cellSize = CONFIG.grid.cellSize;
    this.originX = -(CONFIG.grid.cols * this.cellSize) / 2;
    this.originZ = -(CONFIG.grid.rows * this.cellSize) / 2;

    this.isSoftwareRenderer = PlayCanvasScene.probeSoftwareRenderer();
    this.app = new pc.Application(canvas, {
      graphicsDeviceOptions: {
        antialias: !this.isSoftwareRenderer,
        alpha: false,
        preserveDrawingBuffer: true
      }
    });
    this.app.setCanvasFillMode(pc.FILLMODE_NONE);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.graphicsDevice.maxPixelRatio = this.isSoftwareRenderer ? 0.6 : Math.min(window.devicePixelRatio || 1, 2);
    this.syncSize();

    engine.glBackend = this.app.graphicsDevice.isWebGL2 ? 'playcanvas-webgl2' : 'playcanvas-webgl1';
    this.textures = createProceduralTexturePack(this.app.graphicsDevice);
    this.meshes = createCustomMeshPack(this.app.graphicsDevice);

    this.cameraEntity = new pc.Entity('main-camera');
    this.cameraEntity.addComponent('camera', {
      clearColor: new pc.Color(0.55, 0.8, 0.96),
      fov: 39,
      nearClip: 0.5,
      farClip: 240
    });
    this.app.root.addChild(this.cameraEntity);
    this.applyCameraTransform();

    this.setupEnvironmentAndPostFx();
    this.initSharedMaterials();
    this.setupLighting();
    this.buildBoard();
    this.setupHelpers();
    this.bindCameraControls();

    let lastWallMs = performance.now();
    this.app.on('update', (dt: number) => {
      const nowMs = performance.now();
      const simDt = Math.min(0.25, Math.max(0.001, (nowMs - lastWallMs) / 1000));
      lastWallMs = nowMs;
      this.syncSize();
      this.elapsed += dt;
      this.engine.step(simDt);
      this.engine.frameCount += 1;
      this.syncVisuals(dt);
    });
    this.app.start();
  }

  private static probeSoftwareRenderer(): boolean {
    try {
      const probe = document.createElement('canvas');
      probe.width = 1;
      probe.height = 1;
      const gl = probe.getContext('webgl2') || probe.getContext('webgl');
      if (!gl) return false;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const renderer = ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '') : String(gl.getParameter(gl.RENDERER) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /swiftshader|llvmpipe|softpipe|mesa|software/i.test(renderer);
    } catch {
      return false;
    }
  }

  private setupEnvironmentAndPostFx(): void {
    const cubemapSize = this.isSoftwareRenderer ? 64 : 256;
    const lightSrcSize = this.isSoftwareRenderer ? 32 : 128;
    const atlasSize = this.isSoftwareRenderer ? 128 : 512;
    const reflSamples = this.isSoftwareRenderer ? 32 : 256;
    const ambSamples = this.isSoftwareRenderer ? 64 : 512;
    const skyCubemap = pc.EnvLighting.generateSkyboxCubemap(this.textures.skyEquirect, cubemapSize);
    const lightSrc = pc.EnvLighting.generateLightingSource(skyCubemap, { size: lightSrcSize });
    const envAtlas = pc.EnvLighting.generateAtlas(lightSrc, {
      size: atlasSize,
      numReflectionSamples: reflSamples,
      numAmbientSamples: ambSamples
    });
    this.app.scene.skybox = skyCubemap;
    this.app.scene.envAtlas = envAtlas;
    this.app.scene.skyboxIntensity = 0.88;
    this.app.scene.skyboxMip = 0;

    if (!this.isSoftwareRenderer) {
      try {
        const cf = new pc.CameraFrame(this.app, this.cameraEntity.camera!);
        cf.rendering.toneMapping = pc.TONEMAP_ACES2;
        cf.rendering.sharpness = 0.2;
        cf.bloom.intensity = 0.015;
        cf.bloom.threshold = 1.48;
        cf.bloom.blurLevel = 6;
        cf.vignette.intensity = 0.1;
        cf.ssao.type = pc.SSAOTYPE_NONE;
        cf.enabled = true;
        cf.update();
        this.cameraFrame = cf;
        return;
      } catch {
        // Fallback below
      }
    }
    this.cameraEntity.camera!.toneMapping = pc.TONEMAP_ACES;
    this.app.scene.exposure = 1.1;
  }

  private initSharedMaterials(): void {
    this.ivoryMat = makeTexturedMat(this.textures.masonryDiffuse, {
      normalMap: this.textures.masonryNormal,
      diffuse: new pc.Color(0.95, 0.92, 0.86),
      metalness: 0.06,
      gloss: 0.34,
      bumpiness: 0.95
    });
    this.sandstoneMat = makeTexturedMat(this.textures.rockDiffuse, {
      normalMap: this.textures.rockNormal,
      emissive: new pc.Color(0.01, 0.01, 0.01),
      emissiveIntensity: 1.0,
      metalness: 0.04,
      gloss: 0.22,
      bumpiness: 1.05
    });
    this.grassMat = makeTexturedMat(this.textures.grassDiffuse, {
      normalMap: this.textures.grassNormal,
      metalness: 0.02,
      gloss: 0.24,
      bumpiness: 0.85,
      tilingX: 7,
      tilingY: 5
    });
    this.pineMat = makeTexturedMat(this.textures.pineDiffuse, {
      metalness: 0.03,
      gloss: 0.22
    });
    this.barkMat = makeMat(new pc.Color(0.42, 0.27, 0.16), undefined, 0.05, 0.2);
    this.brassMat = makeMat(new pc.Color(0.9, 0.7, 0.28), undefined, 0.84, 0.82);
    this.darkSteelMat = makeTexturedMat(this.textures.armorDiffuse, {
      diffuse: new pc.Color(0.28, 0.34, 0.44),
      metalness: 0.68,
      gloss: 0.62
    });
    this.terracottaMat = makeTexturedMat(this.textures.armorDiffuse, {
      diffuse: new pc.Color(0.84, 0.34, 0.22),
      emissive: new pc.Color(0.02, 0.01, 0.01),
      emissiveIntensity: 1.0,
      metalness: 0.22,
      gloss: 0.52
    });
    this.cobaltMat = makeTexturedMat(this.textures.armorDiffuse, {
      diffuse: new pc.Color(0.16, 0.46, 0.9),
      metalness: 0.32,
      gloss: 0.66
    });
    this.amethystMat = makeTexturedMat(this.textures.armorDiffuse, {
      diffuse: new pc.Color(0.48, 0.28, 0.84),
      metalness: 0.32,
      gloss: 0.66
    });
    this.crimsonMat = makeTexturedMat(this.textures.armorDiffuse, {
      diffuse: new pc.Color(0.86, 0.16, 0.22),
      metalness: 0.2,
      gloss: 0.5
    });
    this.dropShadowMat = makeMat(new pc.Color(0.04, 0.06, 0.11), undefined, 0.0, 0.08, 0.48);
    this.cornerLeftMat = makeTexturedMat(this.textures.conduitCornerLeftDiffuse, {
      emissive: new pc.Color(0.04, 0.16, 0.24),
      emissiveIntensity: 0.32,
      metalness: 0.08,
      gloss: 0.28,
      opacity: 0.97
    });
    this.cornerRightMat = makeTexturedMat(this.textures.conduitCornerRightDiffuse, {
      emissive: new pc.Color(0.04, 0.16, 0.24),
      emissiveIntensity: 0.32,
      metalness: 0.08,
      gloss: 0.28,
      opacity: 0.97
    });
    this.conduitMat = makeTexturedMat(this.textures.conduitDiffuse, {
      emissive: new pc.Color(0.04, 0.16, 0.24),
      emissiveIntensity: 0.32,
      metalness: 0.08,
      gloss: 0.28,
      opacity: 0.97
    });
    this.previewPathMat = makeTexturedMat(this.textures.conduitDiffuse, {
      emissive: new pc.Color(0.95, 0.62, 0.08),
      emissiveIntensity: 1.0,
      metalness: 0.1,
      gloss: 0.45,
      opacity: 0.9
    });
    this.previewPathMat.diffuse.set(1, 0.78, 0.22);
    this.previewPathMat.update();
    this.laserBeamCoreMat = makeMat(new pc.Color(1, 0.96, 1), new pc.Color(0.96, 0.78, 1), 0.05, 0.95, 0.96, 2.0);
    this.impactSparkMat = makeMat(new pc.Color(1, 0.82, 0.32), new pc.Color(1, 0.65, 0.14), 0.08, 0.9, 0.92, 2.2);
    this.hpBackMat = makeMat(new pc.Color(0.05, 0.08, 0.15), undefined, 0.05, 0.2, 0.98);
  }

  triggerPriorityHighlight(): void {
    this.priorityHighlightTimer = 1.4;
  }

  consumeJustDragged(): boolean {
    if (this.justDragged) {
      this.justDragged = false;
      return true;
    }
    return false;
  }

  resetCamera(): void {
    this.camYaw = -13;
    this.camPitch = 31;
    this.camDist = 27.6;
    this.camTargetX = 0.0;
    this.camTargetZ = 0.15;
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    const w = this.canvas.clientWidth || 1280;
    const h = this.canvas.clientHeight || 800;
    const aspect = w / Math.max(1, h);
    // Widen distance cleanly on narrow/tall viewports so Spawn Gate & Exit Core keep generous side margins
    const aspectZoom = aspect < 1.56 ? Math.min(1.62, 1.58 / Math.max(0.65, aspect)) : 1;
    const dist = this.camDist * aspectZoom;
    const yawRad = (this.camYaw * Math.PI) / 180;
    const pitchRad = (this.camPitch * Math.PI) / 180;
    const y = Math.sin(pitchRad) * dist;
    const horiz = Math.cos(pitchRad) * dist;
    const x = this.camTargetX + Math.sin(yawRad) * horiz;
    const z = this.camTargetZ + Math.cos(yawRad) * horiz;
    this.cameraEntity.setPosition(x, y, z);
    this.cameraEntity.lookAt(this.camTargetX, -0.7, this.camTargetZ);
  }

  private bindCameraControls(): void {
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 2) {
        this.dragMode = 'orbit';
      } else if (e.button === 1 || (e.button === 0 && e.shiftKey)) {
        this.dragMode = 'pan';
      } else {
        return;
      }
      this.dragDistPx = 0;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });
    window.addEventListener('mousemove', (e) => {
      if (this.dragMode === 'none') return;
      const dx = e.clientX - this.lastMouseX;
      const dy = e.clientY - this.lastMouseY;
      this.dragDistPx += Math.hypot(dx, dy);
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;

      if (this.dragMode === 'orbit') {
        this.camYaw = Math.max(-65, Math.min(65, this.camYaw - dx * 0.26));
        this.camPitch = Math.max(22, Math.min(76, this.camPitch + dy * 0.22));
      } else if (this.dragMode === 'pan') {
        const yawRad = (this.camYaw * Math.PI) / 180;
        const scale = this.camDist * 0.0014;
        const rightX = Math.cos(yawRad);
        const rightZ = -Math.sin(yawRad);
        const fwdX = Math.sin(yawRad);
        const fwdZ = Math.cos(yawRad);
        this.camTargetX = Math.max(-7, Math.min(7, this.camTargetX - (dx * rightX + dy * fwdX) * scale));
        this.camTargetZ = Math.max(-5.5, Math.min(5.5, this.camTargetZ - (dx * rightZ + dy * fwdZ) * scale));
      }
      this.applyCameraTransform();
    });
    window.addEventListener('mouseup', (e) => {
      if (this.dragMode !== 'none' && this.dragDistPx > 4) {
        this.justDragged = true;
      } else if (e.button === 2 && this.dragMode === 'orbit' && this.dragDistPx <= 4) {
        this.engine.cancelSelection();
      }
      this.dragMode = 'none';
    });
    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.camDist = Math.max(15, Math.min(36, this.camDist + e.deltaY * 0.015));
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
      if (this.cameraEntity) {
        this.applyCameraTransform();
      }
    }
  }

  private setupLighting(): void {
    this.app.scene.ambientLight = new pc.Color(0.32, 0.44, 0.6);
    this.app.scene.fog.type = pc.FOG_EXP2;
    this.app.scene.fog.color = new pc.Color(0.68, 0.84, 0.96);
    this.app.scene.fog.density = 0.0055;

    const keyLight = new pc.Entity('key-light');
    keyLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(1, 0.95, 0.84),
      intensity: 2.15,
      castShadows: !this.isSoftwareRenderer,
      shadowDistance: 52,
      shadowResolution: this.isSoftwareRenderer ? 512 : 1024,
      shadowBias: 0.08,
      normalOffsetBias: 0.03,
      shadowType: pc.SHADOW_PCF1
    });
    keyLight.setEulerAngles(50, 38, 0);
    this.app.root.addChild(keyLight);

    const rimLight = new pc.Entity('rim-light');
    rimLight.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.48, 0.78, 1),
      intensity: 0.85
    });
    rimLight.setEulerAngles(28, -142, 0);
    this.app.root.addChild(rimLight);
  }

  private setupHelpers(): void {
    const selRingMat = makeMat(new pc.Color(0.15, 0.78, 1), new pc.Color(0.2, 0.85, 1), 0.08, 0.92, 0.92, 1.35);
    this.selectedRangeRing = new pc.Entity('selected-range-ring');
    this.selectedRangeRing.addComponent('render', {
      meshInstances: [new pc.MeshInstance(this.meshes.rangeAnnulus, selRingMat)],
      castShadows: false,
      receiveShadows: false
    });
    this.selectedRangeRing.enabled = false;
    this.app.root.addChild(this.selectedRangeRing);

    const selFillMat = makeMat(new pc.Color(0.14, 0.72, 1), new pc.Color(0.1, 0.55, 0.9), 0.0, 0.2, 0.12, 0.45);
    this.selectedRangeFill = addMeshEntity(this.app.root, 'selected-range-fill', this.meshes.groundDisc, selFillMat);
    this.selectedRangeFill.enabled = false;

    // 4 crisp white corner brackets + dark steel frame around the active selected tower base
    this.selectedBracketGroup = new pc.Entity('selected-brackets');
    const bracketOutlineMat = makeMat(new pc.Color(0.05, 0.09, 0.16), undefined, 0.1, 0.3, 0.94);
    const bracketWhiteMat = makeMat(new pc.Color(1, 1, 1), new pc.Color(0.92, 0.98, 1), 0.05, 0.95, 0.98, 1.4);
    const frameBars: Array<[number, number, number, number]> = [
      [0, -0.96, 1.98, 0.09],
      [0, 0.96, 1.98, 0.09],
      [-0.96, 0, 0.09, 1.98],
      [0.96, 0, 0.09, 1.98]
    ];
    for (const [bx, bz, bw, bd] of frameBars) {
      const f = new pc.Entity('sel-outline');
      f.addComponent('render', { type: 'box', material: bracketOutlineMat, castShadows: false });
      f.setLocalPosition(bx, 0.03, bz);
      f.setLocalScale(bw, 0.04, bd);
      this.selectedBracketGroup.addChild(f);
    }
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const legA = new pc.Entity('sel-bracket-a');
        legA.addComponent('render', { type: 'box', material: bracketWhiteMat, castShadows: false });
        legA.setLocalPosition(sx * 0.78, 0.12, sz * 0.96);
        legA.setLocalScale(0.46, 0.16, 0.14);
        this.selectedBracketGroup.addChild(legA);

        const legB = new pc.Entity('sel-bracket-b');
        legB.addComponent('render', { type: 'box', material: bracketWhiteMat, castShadows: false });
        legB.setLocalPosition(sx * 0.96, 0.12, sz * 0.78);
        legB.setLocalScale(0.14, 0.16, 0.46);
        this.selectedBracketGroup.addChild(legB);
      }
    }
    this.selectedBracketGroup.enabled = false;
    this.app.root.addChild(this.selectedBracketGroup);

    const lockMat = makeMat(new pc.Color(1, 0.8, 0.15), new pc.Color(1, 0.75, 0.1), 0.1, 0.95, 0.92, 1.4);
    this.lockBeacon = addMeshEntity(this.app.root, 'priority-lock-ring', this.meshes.gyroRing, lockMat);
    this.lockBeacon.enabled = false;
    this.lockBeam = new pc.Entity('priority-lock-beam');
    this.lockBeam.addComponent('render', { type: 'box', material: lockMat, castShadows: false });
    this.lockBeam.enabled = false;
    this.app.root.addChild(this.lockBeam);

    this.hoverGhostMat = makeMat(new pc.Color(0.08, 0.8, 0.4), new pc.Color(0.1, 0.75, 0.35), 0.1, 0.8, 0.48, 1.15);
    this.hoverGhost = new pc.Entity('hover-ghost');
    const holoPlinth = addMeshEntity(this.hoverGhost, 'holo-plinth', this.meshes.octPlinth, this.hoverGhostMat);
    holoPlinth.setLocalScale(0.98, 0.85, 0.98);
    const holoHull = addMeshEntity(this.hoverGhost, 'holo-hull', this.meshes.turretGunhouse, this.hoverGhostMat);
    holoHull.setLocalPosition(0, 0.44, 0);
    const holoTop = addMeshEntity(this.hoverGhost, 'holo-top', this.meshes.crystalSpire, this.hoverGhostMat);
    holoTop.setLocalPosition(0, 0.95, 0);
    holoTop.setLocalScale(0.45, 0.55, 0.45);
    this.hoverGhost.enabled = false;
    this.app.root.addChild(this.hoverGhost);

    const hoverRingMat = makeMat(new pc.Color(0.08, 0.82, 0.45), new pc.Color(0.08, 0.82, 0.45), 0.1, 0.9, 0.88, 1.3);
    this.hoverRangeRing = new pc.Entity('hover-range-ring');
    this.hoverRangeRing.addComponent('render', {
      meshInstances: [new pc.MeshInstance(this.meshes.rangeAnnulus, hoverRingMat)],
      castShadows: false,
      receiveShadows: false
    });
    this.hoverRangeRing.enabled = false;
    this.app.root.addChild(this.hoverRangeRing);

    this.hoverRangeFillMat = makeMat(new pc.Color(0.08, 0.78, 0.42), new pc.Color(0.08, 0.65, 0.35), 0.0, 0.2, 0.11, 0.35);
    this.hoverRangeFill = addMeshEntity(this.app.root, 'hover-range-fill', this.meshes.groundDisc, this.hoverRangeFillMat);
    this.hoverRangeFill.enabled = false;

    const tutMat = makeMat(new pc.Color(1, 0.84, 0.2), new pc.Color(1, 0.76, 0.1), 0.1, 0.95, 0.92, 1.4);
    this.tutorialPulseRing = addMeshEntity(this.app.root, 'tutorial-pulse-tile', this.meshes.rangeAnnulus, tutMat);
    this.tutorialPulseRing.setPosition(this.gridToWorld(4, 3, 0.06));
    this.tutorialPulseRing.enabled = false;
  }

  private gridToWorld(gx: number, gz: number, y = 0): pc.Vec3 {
    return new pc.Vec3(this.originX + (gx + 0.5) * this.cellSize, y, this.originZ + (gz + 0.5) * this.cellSize);
  }

  private gridCoordToWorld(x: number, z: number, y = 0): pc.Vec3 {
    return new pc.Vec3(this.originX + x * this.cellSize, y, this.originZ + z * this.cellSize);
  }

  private addPineTree(x: number, y: number, z: number, scale: number): void {
    const tree = new pc.Entity('pine-tree');
    tree.setPosition(x, y, z);
    tree.setLocalScale(scale, scale, scale);
    const trunk = new pc.Entity('trunk');
    trunk.addComponent('render', { type: 'cylinder', material: this.barkMat, castShadows: true });
    trunk.setLocalPosition(0, 0.4, 0);
    trunk.setLocalScale(0.24, 0.85, 0.24);
    tree.addChild(trunk);
    const crown = addMeshEntity(tree, 'crown', this.meshes.pineCrown, this.pineMat, { castShadows: true });
    crown.setLocalPosition(0, 0.68, 0);
    this.app.root.addChild(tree);
  }

  private buildBoard(): void {
    const { cols, rows, spawn, exit, obstacles } = CONFIG.grid;
    const totalW = cols * this.cellSize;
    const totalH = rows * this.cellSize;

    // 1. Visible Tapered Sandstone Sky Island Cliff Base + Lush Emerald Terrace + Warm Stone Mortar Deck
    const underbelly = addMeshEntity(
      this.app.root,
      'island-underbelly',
      this.meshes.islandUnderbelly,
      this.sandstoneMat,
      { castShadows: false, receiveShadows: true }
    );
    underbelly.setPosition(0, -0.58, 0);
    underbelly.setLocalScale(0.84, 1.05, 0.84);

    const meadow = addMeshEntity(this.app.root, 'emerald-meadow', this.meshes.meadowPlateau, this.grassMat, {
      castShadows: false,
      receiveShadows: true
    });
    meadow.setPosition(0, -0.16, -0.2);

    const groutMat = makeMat(new pc.Color(0.54, 0.51, 0.46), undefined, 0.04, 0.24);
    const plazaBase = new pc.Entity('plaza-base');
    plazaBase.addComponent('render', { type: 'box', material: groutMat, castShadows: false, receiveShadows: true });
    plazaBase.setPosition(0, -0.18, 0);
    plazaBase.setLocalScale(totalW + 0.9, 0.28, totalH + 0.9);
    this.app.root.addChild(plazaBase);

    // Sculpted stepped sandstone cliff crags below the front & flank white rims to break up straight horizontal edges
    const frontCliffConfigs: Array<[number, number, number, number, number, number, number, boolean]> = [
      [-11.8, -0.78, 9.75, 1.35, 0.95, 1.15, 18, true],
      [-8.6, -1.02, 10.05, 1.65, 1.18, 1.25, 42, false],
      [-5.2, -0.68, 9.7, 1.45, 0.9, 1.1, 75, true],
      [-1.8, -1.12, 10.15, 1.72, 1.25, 1.32, 110, false],
      [1.7, -0.74, 9.8, 1.4, 0.96, 1.15, 145, true],
      [5.3, -1.08, 10.1, 1.75, 1.22, 1.3, 195, false],
      [8.8, -0.72, 9.72, 1.42, 0.92, 1.12, 235, true],
      [11.9, -0.96, 9.88, 1.48, 1.12, 1.2, 280, false],
      [-10.1, -1.55, 10.35, 1.25, 0.95, 1.05, 32, false],
      [-3.5, -1.62, 10.45, 1.38, 1.02, 1.12, 128, true],
      [3.4, -1.58, 10.4, 1.32, 0.98, 1.08, 214, false],
      [10.2, -1.5, 10.28, 1.22, 0.92, 1.0, 305, true]
    ];
    for (let i = 0; i < frontCliffConfigs.length; i++) {
      const [fx, fy, fz, sx, sy, sz, ry, useA] = frontCliffConfigs[i];
      const crag = addMeshEntity(
        this.app.root,
        `front-cliff-${i}`,
        useA ? this.meshes.cliffRockA : this.meshes.cliffRockB,
        this.sandstoneMat,
        { castShadows: true, receiveShadows: true }
      );
      crag.setPosition(fx, fy, fz);
      crag.setLocalEulerAngles(6, ry, 0);
      crag.setLocalScale(sx, sy, sz);

      // Tapered sinuous hanging botanical cliff vines along lower rock shoulders
      if (i % 2 === 0) {
        const vineA = addMeshEntity(this.app.root, `front-vine-a-${i}`, this.meshes.cliffVine, this.pineMat, {
          castShadows: false
        });
        vineA.setPosition(fx - 0.16, fy + 0.26, fz + sz * 0.62);
        vineA.setLocalScale(1.1, 1.0, 1.1);

        const vineB = addMeshEntity(this.app.root, `front-vine-b-${i}`, this.meshes.cliffVine, this.pineMat, {
          castShadows: false
        });
        vineB.setPosition(fx + 0.22, fy + 0.18, fz + sz * 0.58);
        vineB.setLocalEulerAngles(0, 80, 0);
        vineB.setLocalScale(0.9, 0.76, 0.9);
      }
    }

    // Lush plump shrubbery clumps seated on emerald meadow groves beside pines & boulders
    const shrubCoords: Array<[number, number, number]> = [
      [-11.4, -7.2, 0.85],
      [-0.8, -8.0, 0.9],
      [10.2, -7.4, 0.82],
      [-11.6, 6.4, 0.88],
      [11.4, 6.8, 0.84]
    ];
    for (let si = 0; si < shrubCoords.length; si++) {
      const [shx, shz, shs] = shrubCoords[si];
      const shrub = addMeshEntity(this.app.root, `meadow-shrub-${si}`, this.meshes.bushClump, this.pineMat, {
        castShadows: true
      });
      shrub.setPosition(shx, -0.22, shz);
      shrub.setLocalEulerAngles(0, si * 64, 0);
      shrub.setLocalScale(shs * 0.72, shs * 1.4, shs * 0.72);
    }

    // 2. Clumped Asymmetric Pine Tree & Sandstone Boulder Groups (2-3 clustered with open sunlit gaps)
    const treeClusters: Array<[number, number, number]> = [
      // North-west grove
      [-12.2, -8.2, 1.12],
      [-11.0, -8.4, 0.84],
      [-12.1, -6.8, 0.94],
      // North-center grove
      [-1.4, -8.4, 1.16],
      [-0.2, -8.2, 0.82],
      // North-east grove
      [9.4, -8.3, 1.08],
      [11.2, -8.2, 0.85],
      [12.1, -7.0, 1.0],
      // Front flank accents (kept outside path view)
      [-12.0, 7.6, 0.95],
      [11.7, 7.8, 0.98],
      [12.2, 6.5, 0.78]
    ];
    for (const [tx, tz, sc] of treeClusters) {
      this.addPineTree(tx, -0.22, tz, sc);
    }

    const boulderClusters: Array<[number, number, number, number, number, boolean]> = [
      [-9.8, -8.6, 1.1, 0.68, 1.0, true],
      [1.2, -8.9, 1.35, 0.72, 1.05, false],
      [2.5, -8.6, 0.85, 0.5, 0.8, true],
      [12.4, -4.6, 1.05, 0.65, 1.0, false],
      [-12.2, 5.8, 1.15, 0.62, 0.95, true],
      [10.2, 8.2, 1.1, 0.6, 0.95, false]
    ];
    for (let i = 0; i < boulderClusters.length; i++) {
      const [bx, bz, sx, sy, sz, useA] = boulderClusters[i];
      const boulder = addMeshEntity(
        this.app.root,
        `terrace-rock-${i}`,
        useA ? this.meshes.cliffRockA : this.meshes.cliffRockB,
        this.sandstoneMat,
        { castShadows: true, receiveShadows: true }
      );
      boulder.setPosition(bx, -0.12, bz);
      boulder.setLocalEulerAngles(0, i * 55, 0);
      boulder.setLocalScale(sx, sy, sz);
    }

    // 3. Distant Satellite Sky Islands + Soft Drifting Low-Poly Clouds around/below island rim
    const satIslands: Array<[number, number, number, number]> = [
      [-23, -3.2, -18, 1.0],
      [25, -4.5, -22, 0.95]
    ];
    for (let i = 0; i < satIslands.length; i++) {
      const [ix, iy, iz, isc] = satIslands[i];
      const sat = addMeshEntity(this.app.root, `sat-island-${i}`, this.meshes.cliffRockA, this.sandstoneMat);
      sat.setPosition(ix, iy - 1.5, iz);
      sat.setLocalScale(2.6 * isc, 2.0 * isc, 2.2 * isc);
      const cap = new pc.Entity(`sat-grass-${i}`);
      cap.addComponent('render', { type: 'cylinder', material: this.grassMat });
      cap.setPosition(ix, iy + 0.9 * isc, iz);
      cap.setLocalScale(3.9 * isc, 0.42 * isc, 3.6 * isc);
      this.app.root.addChild(cap);
    }

    const cloudMat = makeMat(new pc.Color(0.99, 0.99, 1), new pc.Color(0.86, 0.92, 0.98), 0.0, 0.25, 0.96, 0.5);
    const cloudConfigs: Array<[number, number, number, number, number]> = [
      [-18, -3.2, -13, 2.2, 0.32],
      [-5, -4.0, -16, 2.5, 0.24],
      [12, -3.2, -15, 2.3, 0.28],
      [-21, -3.8, 3, 2.1, 0.26],
      [18, -4.0, 6, 2.2, 0.2],
      [-9, -4.8, 12.5, 2.4, 0.3],
      [8, -4.6, 13.5, 2.2, 0.25]
    ];
    for (let i = 0; i < cloudConfigs.length; i++) {
      const [cx, cy, cz, sc, sp] = cloudConfigs[i];
      const cloud = addMeshEntity(this.app.root, `cloud-${i}`, this.meshes.cloudCluster, cloudMat, {
        castShadows: false,
        receiveShadows: false
      });
      cloud.setPosition(cx, cy, cz);
      cloud.setLocalScale(sc, sc * 0.85, sc);
      this.driftingClouds.push({ entity: cloud, baseX: cx, baseY: cy, baseZ: cz, speed: sp, phase: i * 1.1 });
    }

    // 4. Vaulted Limestone Causeway Bridge with Crenellated Stone Posts
    const spawnWorld = this.gridToWorld(spawn[0], spawn[1], 0);
    for (let bi = 0; bi < 5; bi++) {
      const span = addMeshEntity(this.app.root, `bridge-span-${bi}`, this.meshes.bridgeSpan, this.sandstoneMat, {
        castShadows: true,
        receiveShadows: true
      });
      span.setPosition(spawnWorld.x - 1.85 - bi * 2.45, -0.02, spawnWorld.z);
    }
    for (const side of [-1.05, 1.05]) {
      const rail = new pc.Entity('bridge-rail');
      rail.addComponent('render', { type: 'box', material: this.ivoryMat, castShadows: true });
      rail.setPosition(spawnWorld.x - 6.8, 0.08, spawnWorld.z + side);
      rail.setLocalScale(12.5, 0.16, 0.2);
      this.app.root.addChild(rail);
      for (let bi = 0; bi < 5; bi++) {
        const post = addMeshEntity(this.app.root, `bridge-post-${bi}`, this.meshes.lanternBollard, this.ivoryMat, {
          castShadows: true
        });
        post.setPosition(spawnWorld.x - 1.85 - bi * 2.45, 0.12, spawnWorld.z + side);
        post.setLocalScale(0.95, 0.9, 0.95);
      }
    }

    // 5. Ashlar Stone Courtyard Parapets with Carved Merlon Battlements & Corner Watchtowers
    const walls: Array<[number, number, number, number, boolean]> = [
      [0, -totalH / 2 - 0.45, totalW + 1.4, 0.52, true],
      [-totalW / 2 - 0.45, 0, 0.52, totalH + 0.9, false],
      [totalW / 2 + 0.45, 0, 0.52, totalH + 0.9, false]
    ];
    for (const [wx, wz, ww, wh, isHorizontal] of walls) {
      const wall = new pc.Entity('bastion-wall');
      wall.addComponent('render', { type: 'box', material: this.ivoryMat, castShadows: true, receiveShadows: true });
      wall.setPosition(wx, 0.08, wz);
      wall.setLocalScale(ww, 0.36, wh);
      this.app.root.addChild(wall);

      const cap = new pc.Entity('wall-cap');
      cap.addComponent('render', { type: 'box', material: this.darkSteelMat, castShadows: true });
      cap.setPosition(wx, 0.27, wz);
      cap.setLocalScale(isHorizontal ? ww * 0.98 : ww * 0.34, 0.045, isHorizontal ? wh * 0.34 : wh * 0.98);
      this.app.root.addChild(cap);

      const spanLen = (isHorizontal ? ww : wh) - 1.4;
      const merlonCount = Math.max(4, Math.floor(spanLen / 1.75));
      for (let mi = 0; mi < merlonCount; mi++) {
        const offset = -spanLen * 0.5 + (spanLen * (mi + 0.5)) / merlonCount;
        const merlon = addMeshEntity(this.app.root, 'wall-merlon', this.meshes.merlonUnit, this.ivoryMat, {
          castShadows: false,
          receiveShadows: true
        });
        merlon.setPosition(isHorizontal ? wx + offset : wx, 0.26, isHorizontal ? wz : wz + offset);
        merlon.setLocalEulerAngles(0, isHorizontal ? 0 : 90, 0);
        merlon.setLocalScale(0.95, 0.95, 0.88);
      }
    }

    // Front rim: clean stepped ashlar stone courtyard curb with recessed brass inlay & buttresses
    const frontCurb = new pc.Entity('front-stone-curb');
    frontCurb.addComponent('render', { type: 'box', material: this.ivoryMat, castShadows: true, receiveShadows: true });
    frontCurb.setPosition(0, 0.02, totalH / 2 + 0.42);
    frontCurb.setLocalScale(totalW + 1.1, 0.28, 0.46);
    this.app.root.addChild(frontCurb);
    const frontTrim = new pc.Entity('front-curb-trim');
    frontTrim.addComponent('render', { type: 'box', material: this.brassMat, castShadows: false });
    frontTrim.setPosition(0, 0.17, totalH / 2 + 0.42);
    frontTrim.setLocalScale(totalW + 0.6, 0.035, 0.12);
    this.app.root.addChild(frontTrim);
    for (let bi = -5; bi <= 5; bi++) {
      const buttress = addMeshEntity(this.app.root, 'front-buttress', this.meshes.merlonUnit, this.darkSteelMat, {
        castShadows: false
      });
      buttress.setPosition(bi * 2.1, -0.02, totalH / 2 + 0.66);
      buttress.setLocalScale(0.42, 0.68, 0.46);
    }

    const corners: Array<[number, number]> = [
      [-totalW / 2 - 0.72, -totalH / 2 - 0.72],
      [totalW / 2 + 0.72, -totalH / 2 - 0.72],
      [-totalW / 2 - 0.72, totalH / 2 + 0.72],
      [totalW / 2 + 0.72, totalH / 2 + 0.72]
    ];
    const bannerMat = makeMat(new pc.Color(0.08, 0.65, 0.95), new pc.Color(0.1, 0.55, 0.9), 0.2, 0.7, 1, 0.85);
    for (let ci = 0; ci < corners.length; ci++) {
      const [cx, cz] = corners[ci];
      const pylon = new pc.Entity('corner-turret');
      pylon.setPosition(cx, -0.1, cz);
      const base = addMeshEntity(pylon, 'corner-base', this.meshes.watchtowerBody, this.ivoryMat, {
        castShadows: true,
        receiveShadows: true
      });
      base.setLocalScale(0.95, 1.0, 0.95);
      const collar = addMeshEntity(pylon, 'corner-collar', this.meshes.octPlinth, this.darkSteelMat, { castShadows: true });
      collar.setLocalPosition(0, 1.04, 0);
      collar.setLocalScale(1.02, 0.24, 1.02);
      // Keep NE corner behind the blue Sapphire Exit Core subtle dark slate/brass so sky backdrop stays clean
      const roof = addMeshEntity(
        pylon,
        'corner-roof',
        this.meshes.watchtowerRoof,
        ci === 1 ? this.darkSteelMat : this.cobaltMat,
        { castShadows: true }
      );
      roof.setLocalPosition(0, 1.24, 0);
      roof.setLocalScale(0.96, 1.0, 0.96);
      if (ci !== 1) {
        const gem = addMeshEntity(pylon, 'corner-gem', this.meshes.crystalSpire, bannerMat);
        gem.setLocalPosition(0, 2.28, 0);
        gem.setLocalScale(0.28, 0.36, 0.28);
        this.cornerBanners.push(gem);
      }
      this.app.root.addChild(pylon);
    }

    // 6. Warm Weathered Stone Courtyard Pavers + Cut-Stone Masonry Bastion Obelisks
    const tileMatA = makeTexturedMat(this.textures.tileDiffuseA, {
      normalMap: this.textures.tileNormal,
      glossMap: this.textures.tileGloss,
      metalness: 0.06,
      gloss: 0.36,
      bumpiness: 0.8
    });
    const tileMatB = makeTexturedMat(this.textures.tileDiffuseB, {
      normalMap: this.textures.tileNormal,
      glossMap: this.textures.tileGloss,
      metalness: 0.06,
      gloss: 0.36,
      bumpiness: 0.8
    });
    const roadTileMat = makeTexturedMat(this.textures.tileDiffuseA, {
      normalMap: this.textures.tileNormal,
      diffuse: new pc.Color(0.32, 0.39, 0.48),
      metalness: 0.16,
      gloss: 0.46,
      bumpiness: 0.95
    });
    const spawnPadMat = makeMat(new pc.Color(0.68, 0.14, 0.18), new pc.Color(0.45, 0.08, 0.1), 0.15, 0.55, 1, 0.55);
    const exitPadMat = makeMat(new pc.Color(0.08, 0.44, 0.84), new pc.Color(0.06, 0.32, 0.72), 0.2, 0.75, 1, 0.75);
    const amberCrystalMat = makeMat(new pc.Color(0.95, 0.68, 0.14), new pc.Color(0.9, 0.55, 0.08), 0.3, 0.9, 1, 1.15);
    const obsSet = new Set(obstacles.map(([ox, oz]) => `${ox},${oz}`));
    const roadSet = new Set(CONFIG.grid.fixedPath.map(([rx, rz]) => `${rx},${rz}`));

    for (let x = 0; x < cols; x++) {
      for (let z = 0; z < rows; z++) {
        const isSpawn = x === spawn[0] && z === spawn[1];
        const isExit = x === exit[0] && z === exit[1];
        const isObs = obsSet.has(`${x},${z}`);
        const isRoad = roadSet.has(`${x},${z}`);
        const tileMat = isSpawn
          ? spawnPadMat
          : isExit
            ? exitPadMat
            : isRoad
              ? roadTileMat
              : (x + z) % 2 === 0
                ? tileMatA
                : tileMatB;
        const tile = addMeshEntity(this.app.root, `tile-${x}-${z}`, this.meshes.beveledTile, tileMat, {
          castShadows: false,
          receiveShadows: true
        });
        tile.setPosition(this.gridToWorld(x, z, isRoad && !isSpawn && !isExit ? -0.035 : 0));

        if (isObs) {
          const bunker = new pc.Entity(`obstacle-${x}-${z}`);
          bunker.setPosition(this.gridToWorld(x, z, 0));

          const shadowPad = addMeshEntity(bunker, 'obs-shadow', this.meshes.groundDisc, this.dropShadowMat);
          shadowPad.setLocalScale(0.92, 1, 0.92);

          const mossBase = addMeshEntity(bunker, 'obs-moss-foot', this.meshes.octPlinth, this.pineMat, {
            castShadows: true,
            receiveShadows: true
          });
          mossBase.setLocalScale(1.06, 0.48, 1.06);

          const body = addMeshEntity(bunker, 'obs-monolith', this.meshes.bunkerMonolith, this.ivoryMat, {
            castShadows: true,
            receiveShadows: true
          });
          body.setLocalPosition(0, 0.14, 0);
          body.setLocalScale(0.98, 1.08, 0.98);

          for (let ri = 0; ri < 4; ri++) {
            const ang = (ri * Math.PI) / 2 + Math.PI / 4;
            const rib = addMeshEntity(bunker, `obs-rib-${ri}`, this.meshes.archButtress, this.darkSteelMat, {
              castShadows: false
            });
            rib.setLocalPosition(Math.cos(ang) * 0.41, 0.14, Math.sin(ang) * 0.41);
            rib.setLocalEulerAngles(0, (-ang * 180) / Math.PI + 90, 0);
            rib.setLocalScale(0.3, 0.56, 0.3);
          }

          const cap = addMeshEntity(bunker, 'obs-cap', this.meshes.octPlinth, this.darkSteelMat, { castShadows: true });
          cap.setLocalPosition(0, 1.06, 0);
          cap.setLocalScale(0.56, 0.34, 0.56);

          const gem = addMeshEntity(bunker, 'obs-gem', this.meshes.crystalSpire, amberCrystalMat);
          gem.setLocalPosition(0, 1.34, 0);
          gem.setLocalScale(0.36, 0.38, 0.36);
          this.app.root.addChild(bunker);
        }
      }
    }

    // 7. Spawn Breach Gatehouse: seated half-cell back at bridge brink so exiting tanks/golems appear completely unoccluded in sunlight
    const spawnGate = new pc.Entity('spawn-gate');
    spawnGate.setPosition(spawnWorld.x - 0.85, spawnWorld.y, spawnWorld.z);
    spawnGate.setLocalEulerAngles(0, -28, 0);
    const gateDarkRecessMat = makeMat(new pc.Color(0.05, 0.03, 0.05), undefined, 0.08, 0.16);
    const curtainMat = makeMat(new pc.Color(0.88, 0.2, 0.24), new pc.Color(0.75, 0.12, 0.18), 0.1, 0.78, 0.34, 0.85);

    for (const side of [-0.78, 0.78]) {
      const buttress = addMeshEntity(spawnGate, 'gate-buttress', this.meshes.archButtress, this.ivoryMat, {
        castShadows: true,
        receiveShadows: true
      });
      buttress.setLocalPosition(0, 0, side);
      buttress.setLocalScale(1.45, 1.02, 1.12);

      // Dark shadowed inner tunnel cheek
      const innerCheek = new pc.Entity('gate-inner-cheek');
      innerCheek.addComponent('render', { type: 'box', material: gateDarkRecessMat, castShadows: false });
      innerCheek.setLocalPosition(-0.08, 0.82, side * 0.7);
      innerCheek.setLocalScale(1.02, 1.56, 0.12);
      spawnGate.addChild(innerCheek);

      // Swallowtail forked crimson war banner + brass crossbar along outer face of pier
      const bannerRod = new pc.Entity('banner-rod');
      bannerRod.addComponent('render', { type: 'cylinder', material: this.brassMat, castShadows: false });
      bannerRod.setLocalPosition(0.46, 1.54, side * 1.15);
      bannerRod.setLocalEulerAngles(0, 90, 90);
      bannerRod.setLocalScale(0.05, 0.46, 0.05);
      spawnGate.addChild(bannerRod);

      const banner = addMeshEntity(spawnGate, 'red-banner', this.meshes.gateBanner, this.crimsonMat, {
        castShadows: true
      });
      banner.setLocalPosition(0.46, 1.06, side * 1.15);
      banner.setLocalEulerAngles(0, 90, 0);
      banner.setLocalScale(0.92, 0.96, 1);
    }

    const archKeystone = addMeshEntity(spawnGate, 'gate-lintel', this.meshes.siegeCasemate, this.darkSteelMat, {
      castShadows: true,
      receiveShadows: true
    });
    archKeystone.setLocalPosition(0, 1.82, 0);
    archKeystone.setLocalScale(1.18, 0.72, 2.08);

    const archCrest = addMeshEntity(spawnGate, 'gate-arch-crest', this.meshes.bunkerMonolith, this.ivoryMat, {
      castShadows: true,
      receiveShadows: true
    });
    archCrest.setLocalPosition(0, 2.18, 0);
    archCrest.setLocalScale(1.02, 0.36, 1.72);

    const archSoffit = new pc.Entity('gate-soffit');
    archSoffit.addComponent('render', { type: 'box', material: gateDarkRecessMat, castShadows: false });
    archSoffit.setLocalPosition(-0.04, 1.52, 0);
    archSoffit.setLocalScale(1.08, 0.12, 1.24);
    spawnGate.addChild(archSoffit);

    const recessBack = new pc.Entity('gate-recess');
    recessBack.addComponent('render', { type: 'box', material: gateDarkRecessMat, castShadows: false });
    recessBack.setLocalPosition(-0.46, 0.85, 0);
    recessBack.setLocalScale(0.1, 1.62, 1.28);
    spawnGate.addChild(recessBack);

    this.spawnCurtain = new pc.Entity('spawn-curtain');
    this.spawnCurtain.addComponent('render', { type: 'box', material: curtainMat, castShadows: false });
    this.spawnCurtain.setLocalPosition(-0.22, 0.86, 0);
    this.spawnCurtain.setLocalScale(0.06, 1.56, 1.2);
    spawnGate.addChild(this.spawnCurtain);
    this.app.root.addChild(spawnGate);

    // 8. Elevated Sapphire Sanctuary Exit Core cradled by 4 Brass Claws
    const exitPos = this.gridToWorld(exit[0], exit[1], 0);
    const sapphireMat = makeMat(new pc.Color(0.05, 0.56, 0.96), new pc.Color(0.08, 0.62, 1), 0.25, 0.95, 1, 1.35);

    const dais = addMeshEntity(this.app.root, 'exit-dais', this.meshes.octPlinth, this.darkSteelMat, {
      castShadows: true,
      receiveShadows: true
    });
    dais.setPosition(exitPos.x, 0, exitPos.z);
    dais.setLocalScale(1.34, 1.15, 1.34);

    const innerTier = addMeshEntity(this.app.root, 'exit-tier', this.meshes.octPlinth, this.darkSteelMat, {
      castShadows: true,
      receiveShadows: true
    });
    innerTier.setPosition(exitPos.x, 0.36, exitPos.z);
    innerTier.setLocalScale(0.96, 0.78, 0.96);

    // 4 Brass Claw Prongs cradling the enlarged glowing crystal
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const claw = addMeshEntity(this.app.root, `nexus-claw-${i}`, this.meshes.cryoFin, this.brassMat, {
        castShadows: true
      });
      claw.setPosition(exitPos.x + Math.cos(a) * 0.6, 0.5, exitPos.z + Math.sin(a) * 0.6);
      claw.setLocalEulerAngles(0, (-a * 180) / Math.PI, -24);
      claw.setLocalScale(1.02, 1.15, 1.02);
    }

    this.exitCrystal = addMeshEntity(this.app.root, 'exit-crystal', this.meshes.crystalSpire, sapphireMat, {
      castShadows: true
    });
    this.exitCrystal.setPosition(exitPos.x, 1.8, exitPos.z);
    this.exitCrystal.setLocalScale(1.22, 1.72, 1.22);

    this.exitOrb = new pc.Entity('exit-orb');
    this.exitOrb.addComponent('render', { type: 'sphere', material: sapphireMat, castShadows: false });
    this.exitOrb.setPosition(exitPos.x, 0.98, exitPos.z);
    this.exitOrb.setLocalScale(0.36, 0.36, 0.36);
    this.app.root.addChild(this.exitOrb);

    const makeGyro = (name: string, r: number, y: number, mat: pc.Material): pc.Entity => {
      const e = addMeshEntity(this.app.root, name, this.meshes.gyroRing, mat, { castShadows: true });
      e.setPosition(exitPos.x, y, exitPos.z);
      e.setLocalScale(r, r, r);
      return e;
    };
    this.exitRingA = makeGyro('exit-ring-a', 1.18, 1.68, this.brassMat);
    this.exitRingB = makeGyro('exit-ring-b', 0.92, 1.84, sapphireMat);
    this.exitRingC = makeGyro('exit-ring-c', 0.7, 1.98, this.brassMat);

    // 10 animated energy tracer beads flowing along active deep-cobalt roadway
    const pulseMat = makeMat(new pc.Color(1, 0.98, 0.92), new pc.Color(0.85, 0.95, 1), 0.1, 0.95, 1, 2.0);
    for (let i = 0; i < 10; i++) {
      const p = new pc.Entity(`path-pulse-${i}`);
      p.addComponent('render', { type: 'sphere', material: pulseMat, castShadows: false });
      p.setLocalScale(0.15, 0.08, 0.15);
      p.enabled = false;
      this.app.root.addChild(p);
      this.pathPulses.push(p);
    }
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
    cam.screenToWorld(sx, sy, 58, far);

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

  getTowerTopScreenPos(gx: number, gz: number): { x: number; y: number } {
    return this.getWorldCoordScreenPos(gx + 0.5, 1.95, gz + 0.5);
  }

  getWorldCoordScreenPos(gx: number, wy: number, gz: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const world = this.gridCoordToWorld(gx, gz, wy);
    const screen = new pc.Vec3();
    this.cameraEntity.camera!.worldToScreen(world, screen);
    return {
      x: Math.round(rect.left + screen.x),
      y: Math.round(rect.top + screen.y)
    };
  }

  private addPrimitive(
    parent: pc.Entity,
    name: string,
    type: 'box' | 'cylinder' | 'sphere',
    pos: [number, number, number],
    scale: [number, number, number],
    material: pc.Material,
    rot: [number, number, number] = [0, 0, 0],
    castShadows = true
  ): pc.Entity {
    const e = new pc.Entity(name);
    e.addComponent('render', { type, material, castShadows, receiveShadows: false });
    e.setLocalPosition(pos[0], pos[1], pos[2]);
    e.setLocalEulerAngles(rot[0], rot[1], rot[2]);
    e.setLocalScale(scale[0], scale[1], scale[2]);
    parent.addChild(e);
    return e;
  }

  private createTowerVisual(id: number, gx: number, gz: number, family: TowerFamily): TowerVisual {
    const spec = CONFIG.towers[family];
    const accent = hexToColor(spec.color);
    const accentMat = makeMat(accent, accent, 0.2, 0.88, 1, 1.25);

    const root = new pc.Entity(`tower-${id}`);
    root.setPosition(this.gridToWorld(gx, gz, 0));
    root.setLocalScale(1.06, 1.06, 1.06);

    // Tight grounded dark contact shadow + metal plinth collar
    const shadow = addMeshEntity(root, 'ground-shadow', this.meshes.groundDisc, this.dropShadowMat);
    shadow.setLocalScale(0.84, 1, 0.84);

    const metalFoot = addMeshEntity(root, 'plinth-metal-ring', this.meshes.octPlinth, this.darkSteelMat, {
      castShadows: true,
      receiveShadows: true
    });
    metalFoot.setLocalScale(1.04, 0.42, 1.04);

    const plinth = addMeshEntity(root, 'plinth-base', this.meshes.octPlinth, this.ivoryMat, {
      castShadows: true,
      receiveShadows: true
    });
    plinth.setLocalPosition(0, 0.08, 0);
    plinth.setLocalScale(0.92, 0.85, 0.92);

    const collar = new pc.Entity('plinth-collar');
    collar.addComponent('render', { type: 'cylinder', material: accentMat, castShadows: false });
    collar.setLocalPosition(0, 0.37, 0);
    collar.setLocalScale(0.92, 0.04, 0.92);
    root.addChild(collar);

    const turret = new pc.Entity('turret');
    turret.setPosition(0, 0.38, 0);
    root.addChild(turret);

    let barrelGroup: pc.Entity | null = null;
    let lv1Barrels: pc.Entity | null = null;
    let lv2Barrels: pc.Entity | null = null;
    let spinner: pc.Entity | null = null;
    let baseBarrelZ = 0.44;

    if (family === 'rapid') {
      // Lv.1 = Sloped Turret Gunhouse + Twin Ribbed Cylindrical Feed Drums + Twin Flared Barrels
      addMeshEntity(turret, 'rapid-gunhouse', this.meshes.turretGunhouse, this.cobaltMat, { castShadows: true });
      for (const sx of [-0.48, 0.48]) {
        const drum = addMeshEntity(turret, 'ammo-drum', this.meshes.ammoDrumCyl, this.brassMat, { castShadows: true });
        drum.setLocalPosition(sx, 0.24, -0.08);
      }
      const optics = addMeshEntity(turret, 'rapid-optics', this.meshes.striderPod, this.darkSteelMat, { castShadows: true });
      optics.setLocalPosition(0, 0.46, -0.06);
      optics.setLocalScale(0.45, 0.42, 0.48);

      barrelGroup = new pc.Entity('rapid-barrels');
      baseBarrelZ = 0.5;
      barrelGroup.setLocalPosition(0, 0.2, baseBarrelZ);
      turret.addChild(barrelGroup);

      spinner = new pc.Entity('gatling-spinner');
      barrelGroup.addChild(spinner);

      lv1Barrels = new pc.Entity('lv1-twin');
      for (const sx of [-0.11, 0.11]) {
        const b = addMeshEntity(lv1Barrels, 'twin-b', this.meshes.flaredBarrel, this.brassMat, { castShadows: true });
        b.setLocalPosition(sx, 0, -0.1);
        b.setLocalEulerAngles(90, 0, 0);
        b.setLocalScale(0.28, 0.68, 0.28);
      }
      spinner.addChild(lv1Barrels);

      lv2Barrels = new pc.Entity('lv2-quad');
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        const b = addMeshEntity(lv2Barrels, `quad-${i}`, this.meshes.flaredBarrel, this.brassMat, { castShadows: true });
        b.setLocalPosition(Math.cos(a) * 0.14, Math.sin(a) * 0.14, -0.12);
        b.setLocalEulerAngles(90, 0, 0);
        b.setLocalScale(0.24, 0.85, 0.24);
      }
      lv2Barrels.enabled = false;
      spinner.addChild(lv2Barrels);
    } else if (family === 'laser') {
      // Lv.1 = Suspended Vertical Prism Crystal cradled by 3 Carved Ivory Focus Pylons + Brass Manifold
      addMeshEntity(turret, 'laser-cradle', this.meshes.octPlinth, this.amethystMat, { castShadows: true });
      const emitterBase = addMeshEntity(turret, 'laser-emitter-core', this.meshes.condenserTank, this.darkSteelMat, {
        castShadows: true
      });
      emitterBase.setLocalPosition(0, 0.16, 0);
      emitterBase.setLocalScale(0.68, 0.42, 0.68);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
        const pylon = addMeshEntity(turret, `prism-pylon-${i}`, this.meshes.cryoFin, this.ivoryMat, {
          castShadows: true
        });
        pylon.setLocalPosition(Math.cos(a) * 0.4, 0.1, Math.sin(a) * 0.4);
        pylon.setLocalEulerAngles(0, (-a * 180) / Math.PI, -16);
      }
      spinner = addMeshEntity(turret, 'prism-crystal', this.meshes.crystalSpire, accentMat, {
        castShadows: true
      });
      spinner.setLocalPosition(0, 0.76, 0.02);
      spinner.setLocalScale(0.56, 0.88, 0.56);

      barrelGroup = new pc.Entity('laser-emitter');
      baseBarrelZ = 0.42;
      barrelGroup.setLocalPosition(0, 0.74, baseBarrelZ);
      const lens = new pc.Entity('emitter-lens');
      lens.addComponent('render', { type: 'sphere', material: this.laserBeamCoreMat });
      lens.setLocalScale(0.14, 0.14, 0.14);
      barrelGroup.addChild(lens);
      turret.addChild(barrelGroup);
    } else if (family === 'frost') {
      // Sculpted Stepped Cryo Condenser Vessel + 4 Swept Curved Cryo Radiator Blades + Ice Crystal Ring
      addMeshEntity(turret, 'cryo-pedestal', this.meshes.octPlinth, this.darkSteelMat, { castShadows: true });
      const vessel = addMeshEntity(turret, 'cryo-vessel', this.meshes.condenserTank, this.cobaltMat, { castShadows: true });
      vessel.setLocalPosition(0, 0.24, 0);
      vessel.setLocalScale(0.86, 0.72, 0.86);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        const fin = addMeshEntity(turret, `cryo-fin-${i}`, this.meshes.cryoFin, this.ivoryMat, { castShadows: true });
        fin.setLocalPosition(Math.cos(a) * 0.34, 0.22, Math.sin(a) * 0.34);
        fin.setLocalEulerAngles(0, (-a * 180) / Math.PI, -22);
        fin.setLocalScale(0.88, 0.85, 0.88);
        const spike = addMeshEntity(turret, `ice-cluster-${i}`, this.meshes.crystalSpire, this.cobaltMat, {
          castShadows: true
        });
        spike.setLocalPosition(Math.cos(a + Math.PI / 4) * 0.36, 0.46, Math.sin(a + Math.PI / 4) * 0.36);
        spike.setLocalEulerAngles(0, (-(a + Math.PI / 4) * 180) / Math.PI, -30);
        spike.setLocalScale(0.36, 0.62, 0.36);
      }
      spinner = new pc.Entity('cryo-condenser');
      const core = addMeshEntity(spinner, 'cryo-core', this.meshes.crystalSpire, accentMat);
      core.setLocalScale(0.55, 0.74, 0.55);
      const iceRing = addMeshEntity(spinner, 'cryo-ring', this.meshes.gyroRing, accentMat);
      iceRing.setLocalScale(0.56, 0.56, 0.56);
      spinner.setLocalPosition(0, 0.88, 0);
      turret.addChild(spinner);
    } else {
      // Heavy Mortar: Sloped Chamfered Blast-Cheek Armor + Heavy Breech + Single/Twin Flared Mortar Tubes
      addMeshEntity(turret, 'mortar-casemate', this.meshes.siegeCasemate, this.terracottaMat, { castShadows: true });
      for (const sx of [-0.52, 0.52]) {
        const shield = addMeshEntity(turret, 'blast-shield', this.meshes.mortarArmorCheek, this.darkSteelMat, {
          castShadows: true
        });
        shield.setLocalPosition(sx, 0.08, 0.02);
        const bolt = new pc.Entity('shield-bolt');
        bolt.addComponent('render', { type: 'cylinder', material: this.brassMat });
        bolt.setLocalPosition(sx * 1.12, 0.28, 0.14);
        bolt.setLocalEulerAngles(0, 0, 90);
        bolt.setLocalScale(0.14, 0.08, 0.14);
        turret.addChild(bolt);
      }
      barrelGroup = new pc.Entity('mortar-tube-group');
      baseBarrelZ = 0.14;
      barrelGroup.setLocalPosition(0, 0.52, baseBarrelZ);
      barrelGroup.setLocalEulerAngles(54, 0, 0);

      lv1Barrels = new pc.Entity('mortar-lv1');
      const tube = addMeshEntity(lv1Barrels, 'mortar-tube', this.meshes.flaredBarrel, this.darkSteelMat, {
        castShadows: true
      });
      tube.setLocalScale(1.12, 1.08, 1.12);
      const band = new pc.Entity('mortar-band');
      band.addComponent('render', { type: 'cylinder', material: this.brassMat });
      band.setLocalPosition(0, 0.72, 0);
      band.setLocalScale(0.48, 0.1, 0.48);
      lv1Barrels.addChild(band);
      barrelGroup.addChild(lv1Barrels);

      lv2Barrels = new pc.Entity('mortar-lv2');
      for (const sx of [-0.22, 0.22]) {
        const t2 = addMeshEntity(lv2Barrels, 'twin-mortar', this.meshes.flaredBarrel, this.darkSteelMat, {
          castShadows: true
        });
        t2.setLocalPosition(sx, 0, 0);
        t2.setLocalScale(0.82, 1.14, 0.82);
        const b2 = new pc.Entity('twin-band');
        b2.addComponent('render', { type: 'cylinder', material: this.brassMat });
        b2.setLocalPosition(sx, 0.76, 0);
        b2.setLocalScale(0.36, 0.1, 0.36);
        lv2Barrels.addChild(b2);
      }
      lv2Barrels.enabled = false;
      barrelGroup.addChild(lv2Barrels);
      turret.addChild(barrelGroup);
    }

    // Lv.2 Wing Armor Pods + Top Focus Ring / Gold Crest (prominent from above!)
    const crown = new pc.Entity('lv2-crown');
    for (const sx of [-1, 1]) {
      const pod = addMeshEntity(
        crown,
        'lv2-wing',
        sx < 0 ? this.meshes.sweptWingLeft : this.meshes.sweptWingRight,
        this.brassMat,
        { castShadows: true }
      );
      pod.setLocalPosition(sx * 0.42, 0.32, -0.1);
      pod.setLocalEulerAngles(0, sx < 0 ? 12 : -12, sx < 0 ? 22 : -22);
      pod.setLocalScale(0.68, 1.2, 0.78);
    }
    const topRing = addMeshEntity(crown, 'lv2-top-ring', this.meshes.gyroRing, this.brassMat);
    topRing.setLocalPosition(0, 0.88, 0);
    topRing.setLocalScale(0.68, 0.68, 0.68);
    crown.enabled = false;
    turret.addChild(crown);

    const halo = addMeshEntity(root, 'lv2-halo', this.meshes.rangeAnnulus, this.brassMat);
    halo.setLocalPosition(0, 0.4, 0);
    halo.setLocalScale(0.88, 1, 0.88);
    halo.enabled = false;

    this.app.root.addChild(root);
    return { root, turret, barrelGroup, lv1Barrels, lv2Barrels, spinner, crown, halo, baseBarrelZ };
  }

  private createEnemyVisual(id: number, type: EnemyType): EnemyVisual {
    const spec = CONFIG.enemies[type];
    const paletteOverrides: Partial<Record<EnemyType, pc.Color>> = {
      armored: new pc.Color(0.28, 0.36, 0.46),
      golem: new pc.Color(0.34, 0.23, 0.25),
      shielded: new pc.Color(0.56, 0.24, 0.86),
      boss: new pc.Color(0.78, 0.11, 0.24)
    };
    const baseColor = paletteOverrides[type] ?? hexToColor(spec.color);
    const bodyMat = makeTexturedMat(type === 'golem' ? this.textures.rockDiffuse : this.textures.armorDiffuse, {
      normalMap: type === 'golem' ? this.textures.rockNormal : undefined,
      diffuse: baseColor,
      emissive: baseColor.clone().mulScalar(0.14),
      emissiveIntensity: 1.0,
      metalness: type === 'golem' ? 0.22 : 0.44,
      gloss: type === 'golem' ? 0.34 : 0.64,
      bumpiness: 0.95
    });
    const engineMat = makeMat(new pc.Color(1, 0.56, 0.14), new pc.Color(1, 0.44, 0.08), 0.1, 0.92, 1, 1.55);
    const magmaMat = makeMat(new pc.Color(1, 0.28, 0.14), new pc.Color(1, 0.34, 0.06), 0.08, 0.95, 1, 1.75);
    const visorMat = makeMat(new pc.Color(0.9, 0.98, 1), new pc.Color(0.25, 0.85, 1), 0.1, 0.95, 1, 1.4);

    const root = new pc.Entity(`enemy-${id}-${type}`);
    const shadow = addMeshEntity(root, 'enemy-shadow', this.meshes.groundDisc, this.dropShadowMat);
    const shadowRadius = type === 'boss' ? 0.95 : type === 'armored' || type === 'golem' ? 0.68 : 0.5;
    shadow.setLocalScale(shadowRadius, 1, shadowRadius);

    const chassis = new pc.Entity('chassis');
    const scaleByType: Record<EnemyType, [number, number, number]> = {
      sprinter: [0.96, 0.86, 1.18],
      scout: [1.04, 1.04, 1.04],
      trooper: [1.14, 1.16, 1.14],
      shielded: [1.12, 1.12, 1.12],
      armored: [1.24, 1.16, 1.28],
      golem: [1.28, 1.32, 1.26],
      boss: [1.38, 1.38, 1.38]
    };
    const [sxChassis, syChassis, szChassis] = scaleByType[type];
    chassis.setLocalScale(sxChassis, syChassis, szChassis);
    root.addChild(chassis);

    let limbLeft: pc.Entity | null = null;
    let limbRight: pc.Entity | null = null;
    let armLeft: pc.Entity | null = null;
    let armRight: pc.Entity | null = null;
    let turretHead: pc.Entity | null = null;
    let rotor: pc.Entity | null = null;
    let shieldShell: pc.Entity | null = null;

    if (type === 'scout') {
      // Articulated Recon Strider Mech: chamfered armored legs, smooth aerodynamic cockpit pod & swept antenna ears
      for (const sx of [-1, 1]) {
        const leg = new pc.Entity(sx < 0 ? 'leg-l' : 'leg-r');
        leg.setLocalPosition(sx * 0.2, 0.36, 0);
        const thigh = addMeshEntity(leg, 'thigh', this.meshes.limbArmor, this.darkSteelMat, { castShadows: true });
        thigh.setLocalPosition(0, -0.09, 0.04);
        thigh.setLocalEulerAngles(-20, 0, 0);
        thigh.setLocalScale(1.05, 0.88, 1.05);
        const shin = addMeshEntity(leg, 'shin', this.meshes.limbArmor, bodyMat, { castShadows: true });
        shin.setLocalPosition(0, -0.23, -0.02);
        shin.setLocalEulerAngles(18, 0, 0);
        shin.setLocalScale(0.88, 0.85, 0.9);
        const foot = addMeshEntity(leg, 'foot', this.meshes.treadSponson, this.darkSteelMat, { castShadows: true });
        foot.setLocalPosition(0, -0.34, 0.03);
        foot.setLocalScale(0.45, 0.35, 0.25);
        chassis.addChild(leg);
        if (sx < 0) limbLeft = leg;
        else limbRight = leg;
      }
      const pod = addMeshEntity(chassis, 'scout-pod', this.meshes.striderPod, bodyMat, { castShadows: true });
      pod.setLocalPosition(0, 0.52, 0.02);
      pod.setLocalScale(1.08, 1.08, 1.08);
      const visor = addMeshEntity(chassis, 'scout-visor', this.meshes.houndHelm, visorMat);
      visor.setLocalPosition(0, 0.55, 0.32);
      visor.setLocalScale(0.9, 0.42, 0.55);
      const pack = addMeshEntity(chassis, 'scout-pack', this.meshes.condenserTank, this.darkSteelMat, { castShadows: true });
      pack.setLocalPosition(0, 0.44, -0.28);
      pack.setLocalScale(0.62, 0.44, 0.52);
      this.addPrimitive(chassis, 'scout-thruster', 'sphere', [0, 0.52, -0.38], [0.14, 0.14, 0.16], engineMat, [0, 0, 0], false);
      for (const sx of [-0.14, 0.14]) {
        const ant = addMeshEntity(chassis, 'scout-ear', this.meshes.cryoFin, this.brassMat);
        ant.setLocalPosition(sx, 0.72, -0.14);
        ant.setLocalScale(0.42, 0.46, 0.42);
      }
    } else if (type === 'sprinter') {
      // Sculpted Low-Slung Cyber-Hound: arched aerodynamic fuselage, wolf-snout helm, fin wings & dual flame tail
      const torso = addMeshEntity(chassis, 'hound-body', this.meshes.houndTorso, bodyMat, { castShadows: true });
      torso.setLocalPosition(0, 0.4, -0.02);
      torso.setLocalEulerAngles(8, 0, 0);
      const spine = addMeshEntity(chassis, 'spine-ridge', this.meshes.cryoFin, this.terracottaMat, { castShadows: true });
      spine.setLocalPosition(0, 0.52, -0.06);
      spine.setLocalEulerAngles(-68, 0, 0);
      spine.setLocalScale(0.8, 0.65, 0.9);
      const head = addMeshEntity(chassis, 'hound-head', this.meshes.houndHelm, this.darkSteelMat, { castShadows: true });
      head.setLocalPosition(0, 0.52, 0.44);
      head.setLocalEulerAngles(14, 0, 0);
      const visor = addMeshEntity(head, 'hound-eye', this.meshes.crystalSpire, magmaMat);
      visor.setLocalPosition(0, 0.02, 0.15);
      visor.setLocalEulerAngles(90, 0, 0);
      visor.setLocalScale(0.22, 0.18, 0.12);
      for (const sx of [-1, 1]) {
        const pair = new pc.Entity(sx < 0 ? 'stride-l' : 'stride-r');
        const fl = addMeshEntity(pair, 'front-leg', this.meshes.limbArmor, this.darkSteelMat, { castShadows: true });
        fl.setLocalPosition(sx * 0.21, 0.22, 0.24);
        fl.setLocalEulerAngles(24, 0, 0);
        fl.setLocalScale(0.85, 1.15, 0.95);
        const bl = addMeshEntity(pair, 'back-leg', this.meshes.limbArmor, bodyMat, { castShadows: true });
        bl.setLocalPosition(sx * 0.21, 0.22, -0.26);
        bl.setLocalEulerAngles(-24, 0, 0);
        bl.setLocalScale(0.85, 1.15, 0.95);
        chassis.addChild(pair);
        if (sx < 0) limbLeft = pair;
        else limbRight = pair;

        const fin = addMeshEntity(chassis, 'hound-fin', this.meshes.cryoFin, this.terracottaMat, { castShadows: true });
        fin.setLocalPosition(sx * 0.18, 0.48, -0.14);
        fin.setLocalEulerAngles(30, sx < 0 ? 18 : -18, sx < 0 ? -36 : 36);
        fin.setLocalScale(0.58, 0.68, 0.72);
      }
      this.addPrimitive(chassis, 'hound-jet', 'sphere', [0, 0.44, -0.48], [0.19, 0.17, 0.4], engineMat, [0, 0, 0], false);
      this.addPrimitive(chassis, 'hound-tail-flame', 'sphere', [0, 0.44, -0.8], [0.11, 0.11, 0.48], magmaMat, [0, 0, 0], false);
    } else if (type === 'trooper') {
      // Sculpted Heavy Vanguard Trooper: chamfered armor legs, crested helm, curved ballistic riot shield + pulse rifle
      for (const sx of [-1, 1]) {
        const leg = new pc.Entity(sx < 0 ? 'boot-l' : 'boot-r');
        leg.setLocalPosition(sx * 0.15, 0.3, 0);
        const thigh = addMeshEntity(leg, 'thigh', this.meshes.limbArmor, this.darkSteelMat, { castShadows: true });
        thigh.setLocalPosition(0, -0.09, 0);
        thigh.setLocalScale(1.25, 0.95, 1.25);
        const greave = addMeshEntity(leg, 'boot', this.meshes.treadSponson, this.darkSteelMat, { castShadows: true });
        greave.setLocalPosition(0, -0.26, 0.03);
        greave.setLocalScale(0.54, 0.45, 0.28);
        chassis.addChild(leg);
        if (sx < 0) limbLeft = leg;
        else limbRight = leg;
      }
      const torso = addMeshEntity(chassis, 'mech-torso', this.meshes.mechTorso, bodyMat, { castShadows: true });
      torso.setLocalPosition(0, 0.32, 0);
      torso.setLocalScale(0.98, 0.96, 0.96);
      const helmet = addMeshEntity(chassis, 'helmet', this.meshes.vanguardHelm, this.darkSteelMat, { castShadows: true });
      helmet.setLocalPosition(0, 0.84, 0.02);
      const visor = addMeshEntity(helmet, 'visor', this.meshes.houndHelm, visorMat);
      visor.setLocalPosition(0, 0.01, 0.13);
      visor.setLocalScale(0.85, 0.4, 0.42);
      const pack = addMeshEntity(chassis, 'backpack', this.meshes.turretGunhouse, this.darkSteelMat, { castShadows: true });
      pack.setLocalPosition(0, 0.48, -0.25);
      pack.setLocalScale(0.62, 0.72, 0.42);

      armLeft = new pc.Entity('shield-arm');
      armLeft.setLocalPosition(0.32, 0.56, 0.26);
      const shield = addMeshEntity(armLeft, 'curved-shield', this.meshes.curvedTowerShield, this.darkSteelMat, {
        castShadows: true
      });
      shield.setLocalEulerAngles(0, -14, 0);
      const shieldEmblem = addMeshEntity(shield, 'shield-emblem', this.meshes.crystalSpire, this.brassMat);
      shieldEmblem.setLocalPosition(0, 0.02, 0.07);
      shieldEmblem.setLocalScale(0.24, 0.28, 0.14);
      chassis.addChild(armLeft);

      armRight = new pc.Entity('gun-arm');
      armRight.setLocalPosition(-0.34, 0.58, 0.12);
      const pauldron = addMeshEntity(armRight, 'pauldron', this.meshes.turretDome, bodyMat, { castShadows: true });
      pauldron.setLocalPosition(0, 0.05, -0.05);
      pauldron.setLocalScale(0.38, 0.42, 0.38);
      const rifle = addMeshEntity(armRight, 'pulse-rifle', this.meshes.pulseRifle, this.darkSteelMat, {
        castShadows: true
      });
      rifle.setLocalPosition(0, 0, 0.22);
      const muzzle = addMeshEntity(rifle, 'rifle-tip', this.meshes.flaredBarrel, this.brassMat);
      muzzle.setLocalPosition(0, 0, 0.42);
      muzzle.setLocalEulerAngles(90, 0, 0);
      muzzle.setLocalScale(0.22, 0.24, 0.22);
      chassis.addChild(armRight);
    } else if (type === 'armored') {
      // Sculpted Heavy Siege Tank: stadium caterpillar belts + 4 roadwheels/side + sloped casemate + curved turret dome
      for (const sx of [-0.43, 0.43]) {
        const track = addMeshEntity(chassis, 'track', this.meshes.caterpillarTrack, this.darkSteelMat, {
          castShadows: true
        });
        track.setLocalPosition(sx, 0.02, 0);
        for (const wz of [-0.34, -0.11, 0.11, 0.34]) {
          this.addPrimitive(chassis, 'roadwheel', 'cylinder', [sx * 1.12, 0.14, wz], [0.18, 0.08, 0.18], this.brassMat, [0, 0, 90]);
        }
      }
      const hull = addMeshEntity(chassis, 'tank-hull', this.meshes.siegeCasemate, bodyMat, { castShadows: true });
      hull.setLocalPosition(0, 0.18, 0);
      hull.setLocalScale(0.86, 0.86, 0.94);
      const dozer = addMeshEntity(chassis, 'tank-dozer', this.meshes.mortarArmorCheek, this.darkSteelMat, {
        castShadows: true
      });
      dozer.setLocalPosition(0, 0.12, 0.56);
      dozer.setLocalEulerAngles(0, 90, 0);
      dozer.setLocalScale(1.1, 0.56, 1.18);
      this.addPrimitive(chassis, 'tank-visor', 'box', [0, 0.38, 0.46], [0.42, 0.06, 0.06], magmaMat, [0, 0, 0], false);

      turretHead = new pc.Entity('tank-turret');
      turretHead.setLocalPosition(0, 0.56, -0.04);
      addMeshEntity(turretHead, 'turret-dome', this.meshes.turretDome, bodyMat, { castShadows: true });
      const cupola = addMeshEntity(turretHead, 'cupola', this.meshes.octPlinth, this.darkSteelMat, { castShadows: true });
      cupola.setLocalPosition(-0.14, 0.32, -0.08);
      cupola.setLocalScale(0.24, 0.32, 0.24);
      const barrel = addMeshEntity(turretHead, 'tank-gun', this.meshes.flaredBarrel, this.brassMat, { castShadows: true });
      barrel.setLocalPosition(0, 0.18, 0.42);
      barrel.setLocalEulerAngles(90, 0, 0);
      barrel.setLocalScale(0.36, 0.8, 0.36);
      chassis.addChild(turretHead);
    } else if (type === 'shielded') {
      // Aerodynamic Teardrop Tri-Rotor Shield Drone with swept wingtip emitters & concentric energy arcs
      const core = addMeshEntity(chassis, 'drone-core', this.meshes.droneBody, bodyMat, { castShadows: true });
      core.setLocalPosition(0, 0.56, 0);
      core.setLocalScale(1.06, 1.06, 1.06);
      this.addPrimitive(chassis, 'drone-nose', 'sphere', [0, 0.58, 0.38], [0.2, 0.16, 0.22], visorMat, [0, 0, 0], false);
      for (const sx of [-1, 1]) {
        const w = addMeshEntity(
          chassis,
          'drone-wing',
          sx < 0 ? this.meshes.sweptWingLeft : this.meshes.sweptWingRight,
          this.darkSteelMat,
          { castShadows: true }
        );
        w.setLocalPosition(sx * 0.28, 0.58, 0.02);
        w.setLocalScale(1.0, 1.2, 0.95);
        const emitter = addMeshEntity(chassis, 'wing-emitter', this.meshes.condenserTank, this.cobaltMat, {
          castShadows: true
        });
        emitter.setLocalPosition(sx * 0.8, 0.54, 0.04);
        emitter.setLocalEulerAngles(90, 0, 0);
        emitter.setLocalScale(0.32, 0.65, 0.32);
        this.addPrimitive(chassis, 'emitter-core', 'sphere', [sx * 0.8, 0.58, 0.22], [0.13, 0.16, 0.16], visorMat, [0, 0, 0], false);
      }

      rotor = new pc.Entity('drone-rotor');
      rotor.setLocalPosition(0, 0.92, 0);
      const shroud = addMeshEntity(rotor, 'rotor-shroud', this.meshes.gyroRing, this.darkSteelMat);
      shroud.setLocalScale(0.56, 0.56, 0.56);
      this.addPrimitive(rotor, 'rotor-hub', 'cylinder', [0, 0, 0], [0.16, 0.12, 0.16], this.brassMat);
      for (let b = 0; b < 3; b++) {
        this.addPrimitive(rotor, `blade-${b}`, 'box', [0, 0.02, 0], [0.09, 0.02, 0.96], this.brassMat, [0, b * 60, 0], false);
      }
      chassis.addChild(rotor);

      shieldShell = new pc.Entity('shield-shell');
      const arcMat = makeMat(new pc.Color(0.22, 0.88, 1), new pc.Color(0.18, 0.76, 1), 0.1, 0.95, 0.88, 1.15);
      addMeshEntity(shieldShell, 'shield-ring-a', this.meshes.gyroRing, arcMat).setLocalScale(0.86, 0.86, 0.86);
      const tiltRing = addMeshEntity(shieldShell, 'shield-ring-b', this.meshes.gyroRing, arcMat);
      tiltRing.setLocalEulerAngles(55, 25, 0);
      tiltRing.setLocalScale(0.78, 0.78, 0.78);
      shieldShell.setLocalPosition(0, 0.56, 0);
      chassis.addChild(shieldShell);
    } else if (type === 'golem') {
      // Sculpted Volcanic Basalt Colossus: jagged multi-facet torso, magma core, horned crown helm & boulder gauntlets
      for (const sx of [-1, 1]) {
        const leg = new pc.Entity(sx < 0 ? 'golem-leg-l' : 'golem-leg-r');
        leg.setLocalPosition(sx * 0.28, 0.42, 0);
        const thigh = addMeshEntity(leg, 'thigh', this.meshes.cliffRockA, bodyMat, { castShadows: true });
        thigh.setLocalPosition(0, -0.14, 0);
        thigh.setLocalScale(0.16, 0.18, 0.18);
        const greave = addMeshEntity(leg, 'greave', this.meshes.octPlinth, this.darkSteelMat, { castShadows: true });
        greave.setLocalPosition(0, -0.4, 0.04);
        greave.setLocalScale(0.22, 0.36, 0.28);
        chassis.addChild(leg);
        if (sx < 0) limbLeft = leg;
        else limbRight = leg;

        const arm = new pc.Entity(sx < 0 ? 'golem-arm-l' : 'golem-arm-r');
        arm.setLocalPosition(sx * 1.0, 0.96, 0.1);
        addMeshEntity(arm, 'pauldron', this.meshes.cliffRockB, bodyMat, { castShadows: true }).setLocalScale(
          0.32,
          0.26,
          0.32
        );
        const shoulderMagma = addMeshEntity(arm, 'shoulder-magma', this.meshes.crystalSpire, magmaMat);
        shoulderMagma.setLocalPosition(sx * 0.14, 0.16, 0);
        shoulderMagma.setLocalEulerAngles(0, 0, sx < 0 ? 48 : -48);
        shoulderMagma.setLocalScale(0.24, 0.38, 0.24);
        const horn = addMeshEntity(arm, 'shoulder-spike', this.meshes.crystalSpire, this.brassMat, { castShadows: true });
        horn.setLocalPosition(sx * 0.1, 0.32, 0.04);
        horn.setLocalEulerAngles(0, 0, sx < 0 ? 28 : -28);
        horn.setLocalScale(0.24, 0.46, 0.24);
        const forearm = addMeshEntity(arm, 'forearm', this.meshes.golemGauntlet, this.darkSteelMat, {
          castShadows: true
        });
        forearm.setLocalPosition(sx * 0.18, -0.1, 0.18);
        forearm.setLocalEulerAngles(-24, 0, sx < 0 ? -12 : 12);
        for (const kn of [-0.08, 0.08]) {
          const knuckle = addMeshEntity(arm, 'lava-knuckle', this.meshes.crystalSpire, magmaMat);
          knuckle.setLocalPosition(sx * 0.22 + kn, -0.58, 0.42);
          knuckle.setLocalEulerAngles(75, 0, 0);
          knuckle.setLocalScale(0.18, 0.28, 0.18);
        }
        chassis.addChild(arm);
        if (sx < 0) armLeft = arm;
        else armRight = arm;
      }

      const chest = addMeshEntity(chassis, 'golem-chest', this.meshes.golemChest, bodyMat, { castShadows: true });
      chest.setLocalPosition(0, 0.36, 0);
      const belt = addMeshEntity(chassis, 'chest-belt', this.meshes.octPlinth, this.darkSteelMat, { castShadows: true });
      belt.setLocalPosition(0, 0.38, 0);
      belt.setLocalScale(0.66, 0.42, 0.58);
      this.addPrimitive(chassis, 'magma-core', 'sphere', [0, 0.78, 0.36], [0.3, 0.3, 0.22], magmaMat, [0, 0, 0], false);
      const backVent = addMeshEntity(chassis, 'golem-back-vent', this.meshes.crystalSpire, magmaMat);
      backVent.setLocalPosition(0, 0.84, -0.34);
      backVent.setLocalEulerAngles(-52, 0, 0);
      backVent.setLocalScale(0.38, 0.54, 0.32);
      const helm = addMeshEntity(chassis, 'dread-helm', this.meshes.vanguardHelm, this.darkSteelMat, {
        castShadows: true
      });
      helm.setLocalPosition(0, 1.14, 0.08);
      helm.setLocalScale(1.38, 1.32, 1.38);
      this.addPrimitive(chassis, 'helm-eyes', 'box', [0, 1.14, 0.28], [0.26, 0.08, 0.06], magmaMat, [0, 0, 0], false);
      for (const sx of [-0.22, 0.22]) {
        const brow = addMeshEntity(chassis, 'helm-horn', this.meshes.cryoFin, this.brassMat);
        brow.setLocalPosition(sx, 1.24, 0.08);
        brow.setLocalEulerAngles(0, 0, sx < 0 ? 30 : -30);
        brow.setLocalScale(0.42, 0.48, 0.42);
      }
    } else {
      // Dreadnought Sky Battlecruiser Boss: spearhead hull, armored forecastle deck, bridge tower, wing nacelles & twin-gun turret
      const ship = addMeshEntity(chassis, 'boss-hull', this.meshes.dreadnoughtHull, bodyMat, { castShadows: true });
      ship.setLocalPosition(0, 0.26, 0);

      const deckArmor = addMeshEntity(chassis, 'boss-deck', this.meshes.siegeCasemate, this.darkSteelMat, {
        castShadows: true
      });
      deckArmor.setLocalPosition(0, 0.46, 0.08);
      deckArmor.setLocalScale(0.76, 0.56, 1.08);

      for (const sx of [-1, 1]) {
        const outrigger = addMeshEntity(
          chassis,
          'boss-wing',
          sx < 0 ? this.meshes.sweptWingLeft : this.meshes.sweptWingRight,
          this.darkSteelMat,
          { castShadows: true }
        );
        outrigger.setLocalPosition(sx * 0.58, 0.48, -0.14);
        outrigger.setLocalScale(1.18, 1.7, 1.35);

        const nacelle = addMeshEntity(chassis, 'boss-nacelle', this.meshes.condenserTank, bodyMat, { castShadows: true });
        nacelle.setLocalPosition(sx * 0.72, 0.46, -0.46);
        nacelle.setLocalEulerAngles(90, 0, 0);
        nacelle.setLocalScale(0.38, 0.78, 0.38);

        this.addPrimitive(chassis, 'boss-jet', 'sphere', [sx * 0.72, 0.46, -0.96], [0.22, 0.2, 0.34], engineMat, [0, 0, 0], false);
      }

      const bridge = addMeshEntity(chassis, 'boss-bridge', this.meshes.bunkerMonolith, this.darkSteelMat, {
        castShadows: true
      });
      bridge.setLocalPosition(0, 0.68, -0.48);
      bridge.setLocalScale(0.58, 0.68, 0.54);
      const bridgeSpire = addMeshEntity(chassis, 'boss-radar', this.meshes.radarSpire, this.brassMat, { castShadows: true });
      bridgeSpire.setLocalPosition(0, 1.24, -0.52);
      bridgeSpire.setLocalScale(0.6, 0.65, 0.6);
      this.addPrimitive(chassis, 'boss-bridge-visor', 'box', [0, 1.02, -0.26], [0.34, 0.08, 0.06], visorMat, [0, 0, 0], false);

      this.addPrimitive(chassis, 'boss-core', 'sphere', [0, 0.48, 0.98], [0.28, 0.24, 0.32], magmaMat, [0, 0, 0], false);

      turretHead = new pc.Entity('boss-twin-turret');
      turretHead.setLocalPosition(0, 0.74, 0.34);
      addMeshEntity(turretHead, 'boss-turret-cap', this.meshes.turretDome, bodyMat, { castShadows: true }).setLocalScale(
        0.72,
        0.62,
        0.78
      );
      for (const sx of [-0.15, 0.15]) {
        const gun = addMeshEntity(turretHead, 'boss-gun', this.meshes.flaredBarrel, this.brassMat, { castShadows: true });
        gun.setLocalPosition(sx, 0.16, 0.42);
        gun.setLocalEulerAngles(90, 0, 0);
        gun.setLocalScale(0.26, 0.72, 0.26);
      }
      chassis.addChild(turretHead);

      shieldShell = addMeshEntity(
        chassis,
        'boss-halo',
        this.meshes.gyroRing,
        makeMat(new pc.Color(0.95, 0.26, 0.2), new pc.Color(0.95, 0.22, 0.15), 0.1, 0.95, 0.9, 1.4)
      );
      shieldShell.setLocalPosition(0, 0.98, -0.1);
      shieldShell.setLocalScale(1.16, 1.16, 1.16);
    }

    // Ground-level radial ice crystals when chilled so enemy hull hues stay pure
    const frostMat = makeMat(new pc.Color(0.28, 0.9, 1), new pc.Color(0.15, 0.78, 1), 0.1, 0.95, 0.88, 1.2);
    const frostAura = new pc.Entity('frost-aura');
    const frostRing = addMeshEntity(frostAura, 'frost-ring', this.meshes.rangeAnnulus, frostMat);
    frostRing.setLocalPosition(0, 0.06, 0);
    frostRing.setLocalScale(spec.radius * 1.25, 1, spec.radius * 1.25);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const spike = addMeshEntity(frostAura, `frost-spike-${i}`, this.meshes.crystalSpire, frostMat);
      spike.setLocalPosition(Math.cos(a) * spec.radius * 0.95, 0.16, Math.sin(a) * spec.radius * 0.95);
      spike.setLocalEulerAngles(0, (-a * 180) / Math.PI, -34);
      spike.setLocalScale(0.26, 0.42, 0.26);
    }
    frostAura.enabled = false;
    root.addChild(frostAura);

    // Crisp compact high-contrast HP bar (sized so marching enemies don't merge bars)
    const barY = type === 'boss' ? 1.88 : type === 'golem' ? 1.48 : 1.2;
    const barW = type === 'boss' ? 0.98 : 0.66;
    const hpWidget = new pc.Entity('hp-widget');
    hpWidget.setPosition(0, barY, 0);

    const hpBack = new pc.Entity('hp-back');
    hpBack.addComponent('render', { type: 'box', material: this.hpBackMat, castShadows: false });
    hpBack.setLocalScale(barW + 0.09, 0.14, 0.04);
    hpWidget.addChild(hpBack);

    const hpFillMat = makeMat(new pc.Color(0.12, 0.84, 0.44), new pc.Color(0.1, 0.68, 0.34), 0.05, 0.8, 1, 1.0);
    const hpFill = new pc.Entity('hp-fill');
    hpFill.addComponent('render', { type: 'box', material: hpFillMat, castShadows: false });
    hpFill.setLocalPosition(0, 0, 0.03);
    hpFill.setLocalScale(barW, 0.09, 0.045);
    hpWidget.addChild(hpFill);

    root.addChild(hpWidget);
    this.app.root.addChild(root);

    return {
      root,
      chassis,
      limbLeft,
      limbRight,
      armLeft,
      armRight,
      turretHead,
      rotor,
      shieldShell,
      frostAura,
      hpWidget,
      hpFill,
      hpFillMat,
      chilledApplied: false,
      hitFlashApplied: false,
      baseColor,
      bodyMat
    };
  }

  private syncPathEntities(
    targets: pc.Entity[],
    pts: [number, number][],
    mat: pc.StandardMaterial,
    y: number,
    width: number,
    corners?: pc.Entity[]
  ): void {
    const cornerIndices = new Set<number>();
    const cornerData: Array<{ pt: [number, number]; rotY: number; isLeft: boolean }> = [];
    for (let i = 1; i < pts.length - 1; i++) {
      const dx1 = pts[i][0] - pts[i - 1][0];
      const dz1 = pts[i][1] - pts[i - 1][1];
      const dx2 = pts[i + 1][0] - pts[i][0];
      const dz2 = pts[i + 1][1] - pts[i][1];
      const cross = dx1 * dz2 - dz1 * dx2;
      if (cross !== 0) {
        cornerIndices.add(i);
        // Local -Z enters corner -> aligns with inDir = (dx1, dz1) via atan2(dx1, dz1)
        const rotY = (Math.atan2(dx1, dz1) * 180) / Math.PI;
        cornerData.push({ pt: pts[i], rotY, isLeft: cross < 0 });
      }
    }

    const needed = Math.max(0, pts.length - 1);
    while (targets.length < needed) {
      const seg = new pc.Entity('path-seg');
      seg.addComponent('render', { type: 'box', material: mat, castShadows: false });
      this.app.root.addChild(seg);
      targets.push(seg);
    }
    for (let i = 0; i < targets.length; i++) {
      const seg = targets[i];
      if (i >= needed) {
        seg.enabled = false;
        continue;
      }
      const [x1, z1] = pts[i];
      const [x2, z2] = pts[i + 1];
      const p1 = this.gridCoordToWorld(x1, z1, y);
      const p2 = this.gridCoordToWorld(x2, z2, y);
      const trimStart = cornerIndices.has(i) ? width * 0.5 : 0;
      const trimEnd = cornerIndices.has(i + 1) ? width * 0.5 : 0;
      const dx = p2.x - p1.x;
      const dz = p2.z - p1.z;
      const rawLen = Math.hypot(dx, dz) || 1;
      const ux = dx / rawLen;
      const uz = dz / rawLen;
      const sx = p1.x + ux * trimStart;
      const sz = p1.z + uz * trimStart;
      const ex = p2.x - ux * trimEnd;
      const ez = p2.z - uz * trimEnd;
      const len = Math.max(0.1, rawLen - trimStart - trimEnd);
      seg.enabled = true;
      seg.setPosition((sx + ex) * 0.5, y, (sz + ez) * 0.5);
      seg.setLocalEulerAngles(0, (Math.atan2(dx, dz) * 180) / Math.PI, 0);
      seg.setLocalScale(width, 0.036, len);
    }

    if (corners) {
      while (corners.length < cornerData.length) {
        const pad = new pc.Entity('path-corner');
        pad.addComponent('render', { type: 'box', material: this.cornerLeftMat, castShadows: false });
        this.app.root.addChild(pad);
        corners.push(pad);
      }
      for (let i = 0; i < corners.length; i++) {
        const pad = corners[i];
        if (i >= cornerData.length) {
          pad.enabled = false;
          continue;
        }
        const cd = cornerData[i];
        pad.enabled = true;
        pad.render!.material = cd.isLeft ? this.cornerLeftMat : this.cornerRightMat;
        pad.setPosition(this.gridCoordToWorld(cd.pt[0], cd.pt[1], y + 0.001));
        pad.setLocalEulerAngles(0, cd.rotY, 0);
        pad.setLocalScale(width, 0.036, width);
      }
    }
  }

  private spawnVfx(ev: ShotVisualEvent): void {
    const color = hexToColor(ev.color);
    const root = new pc.Entity(`vfx-${ev.kind}`);
    const fromPos = this.gridCoordToWorld(ev.fromX, ev.fromZ, 0.94);
    const toPos = this.gridCoordToWorld(ev.toX, ev.toZ, 0.54);

    if (ev.kind === 'laser') {
      const dx = toPos.x - fromPos.x;
      const dy = toPos.y - fromPos.y;
      const dz = toPos.z - fromPos.z;
      const len = Math.hypot(dx, dy, dz);
      root.setPosition((fromPos.x + toPos.x) * 0.5, (fromPos.y + toPos.y) * 0.5, (fromPos.z + toPos.z) * 0.5);
      root.lookAt(toPos);

      // Whisper-thin precision beam so enemy shapes & deep-teal road chevrons stay legible
      const outerMat = makeMat(color, color, 0.1, 0.95, 0.34, 0.85);
      const sheath = new pc.Entity('laser-sheath');
      sheath.addComponent('render', { type: 'box', material: outerMat, castShadows: false });
      sheath.setLocalScale(0.036, 0.036, Math.max(0.1, len));
      root.addChild(sheath);

      const core = new pc.Entity('laser-core');
      core.addComponent('render', { type: 'box', material: this.laserBeamCoreMat, castShadows: false });
      core.setLocalScale(0.014, 0.014, Math.max(0.1, len));
      root.addChild(core);

      const hitFlare = new pc.Entity('laser-flare');
      hitFlare.addComponent('render', { type: 'sphere', material: outerMat, castShadows: false });
      hitFlare.setLocalPosition(0, 0, len * 0.5);
      hitFlare.setLocalScale(0.1, 0.1, 0.1);
      root.addChild(hitFlare);

      this.app.root.addChild(root);
      this.vfxList.push({ entity: root, ttl: 0.13, maxTtl: 0.13, kind: 'laser', ringA: sheath, core });
      return;
    }

    if (ev.kind === 'muzzle') {
      const muzzleMat = makeMat(color, color, 0.1, 0.95, 0.85, 1.2);
      root.setPosition(fromPos);
      const flash = new pc.Entity('muzzle-flash');
      flash.addComponent('render', { type: 'sphere', material: muzzleMat, castShadows: false });
      flash.setLocalScale(0.15, 0.15, 0.15);
      root.addChild(flash);
      this.app.root.addChild(root);
      this.vfxList.push({ entity: root, ttl: 0.08, maxTtl: 0.08, kind: 'muzzle', core: flash });
      return;
    }

    if (ev.kind === 'impact') {
      root.setPosition(toPos.x, 0.52, toPos.z);
      const shards: Array<{ entity: pc.Entity; vx: number; vy: number; vz: number }> = [];
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + this.elapsed * 3.1;
        const spark = new pc.Entity('spark');
        spark.addComponent('render', { type: 'box', material: this.impactSparkMat, castShadows: false });
        spark.setLocalScale(0.07, 0.07, 0.16);
        spark.setLocalEulerAngles(0, (a * 180) / Math.PI, 0);
        root.addChild(spark);
        shards.push({ entity: spark, vx: Math.sin(a) * 3.0, vy: 1.8 + (i % 2) * 1.1, vz: Math.cos(a) * 3.0 });
      }
      this.app.root.addChild(root);
      this.vfxList.push({ entity: root, ttl: 0.14, maxTtl: 0.14, kind: 'impact', shards });
      return;
    }

    if (ev.kind === 'kill') {
      root.setPosition(toPos.x, 0.48, toPos.z);
      const shardMat = makeMat(color, color, 0.3, 0.88, 0.86, 1.15);
      const core = new pc.Entity('kill-flash');
      core.addComponent('render', { type: 'sphere', material: shardMat, castShadows: false });
      core.setLocalScale(0.36, 0.36, 0.36);
      root.addChild(core);
      const shards: Array<{ entity: pc.Entity; vx: number; vy: number; vz: number }> = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.4;
        const frag = new pc.Entity(`frag-${i}`);
        frag.addComponent('render', { type: 'box', material: shardMat, castShadows: false });
        frag.setLocalScale(0.16, 0.12, 0.2);
        root.addChild(frag);
        shards.push({
          entity: frag,
          vx: Math.cos(a) * (2.6 + (i % 2) * 1.4),
          vy: 2.8 + (i % 3) * 1.2,
          vz: Math.sin(a) * (2.6 + (i % 2) * 1.4)
        });
      }
      this.app.root.addChild(root);
      this.vfxList.push({ entity: root, ttl: 0.36, maxTtl: 0.36, kind: 'kill', shards, core });
      return;
    }

    if (ev.kind === 'frost') {
      const center = this.gridCoordToWorld(ev.toX, ev.toZ, 0.1);
      root.setPosition(center);
      const rTarget = Math.max(0.5, (ev.radius ?? 2.3) * this.cellSize * 0.45);
      const waveMatA = makeMat(color, color, 0.1, 0.95, 0.85, 1.6);
      const waveMatB = makeMat(new pc.Color(0.82, 0.98, 1), new pc.Color(0.82, 0.98, 1), 0.1, 0.95, 0.78, 1.8);
      const ringA = addMeshEntity(root, 'frost-wave-a', this.meshes.rangeAnnulus, waveMatA);
      ringA.setLocalScale(rTarget, 1, rTarget);
      const ringB = addMeshEntity(root, 'frost-wave-b', this.meshes.rangeAnnulus, waveMatB);
      ringB.setLocalPosition(0, 0.16, 0);
      ringB.setLocalScale(rTarget * 0.65, 1, rTarget * 0.65);
      this.app.root.addChild(root);
      this.vfxList.push({ entity: root, ttl: 0.3, maxTtl: 0.3, kind: 'frost', ringA, ringB });
      return;
    }

    const center = this.gridCoordToWorld(ev.toX, ev.toZ, 0.16);
    root.setPosition(center);
    const boomMat = makeMat(color, color, 0.15, 0.92, 0.85, 1.8);
    const core = new pc.Entity('splash-fireball');
    core.addComponent('render', { type: 'sphere', material: boomMat, castShadows: false });
    core.setLocalScale(0.62, 0.5, 0.62);
    root.addChild(core);

    const rSplash = Math.max(0.45, (ev.radius ?? 1.7) * this.cellSize * 0.42);
    const shockMat = makeMat(new pc.Color(1, 0.75, 0.28), new pc.Color(1, 0.7, 0.2), 0.1, 0.95, 0.88, 1.8);
    const ringA = addMeshEntity(root, 'splash-shockwave', this.meshes.rangeAnnulus, shockMat);
    ringA.setLocalScale(rSplash, 1, rSplash);

    const shards: Array<{ entity: pc.Entity; vx: number; vy: number; vz: number }> = [];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      const ember = new pc.Entity('ember');
      ember.addComponent('render', { type: 'box', material: this.impactSparkMat, castShadows: false });
      ember.setLocalScale(0.11, 0.11, 0.2);
      root.addChild(ember);
      shards.push({ entity: ember, vx: Math.cos(a) * 3.8, vy: 3.6 + (i % 2), vz: Math.sin(a) * 3.8 });
    }
    this.app.root.addChild(root);
    this.vfxList.push({ entity: root, ttl: 0.34, maxTtl: 0.34, kind: 'splash', ringA, core, shards });
  }

  private clearAllVfx(): void {
    for (const v of this.vfxList) {
      v.entity.destroy();
    }
    this.vfxList.length = 0;
  }

  private syncVisuals(dt: number): void {
    const snap = this.engine.getState();

    const pulseScale = 1 + Math.sin(this.elapsed * 3.4) * 0.06;
    this.exitCrystal.rotate(0, 72 * dt, 0);
    this.exitCrystal.setLocalScale(1.22 * pulseScale, 1.72 * pulseScale, 1.22 * pulseScale);
    this.exitOrb.setPosition(
      this.exitCrystal.getPosition().x,
      0.86 + Math.sin(this.elapsed * 4.2) * 0.08,
      this.exitCrystal.getPosition().z
    );
    this.exitRingA.setLocalEulerAngles(Math.sin(this.elapsed * 1.4) * 24, this.elapsed * 95, 16);
    this.exitRingB.setLocalEulerAngles(-24, -this.elapsed * 135, Math.cos(this.elapsed * 1.7) * 22);
    this.exitRingC.setLocalEulerAngles(40, this.elapsed * 185, -35);

    const curtainPulse = 1 + Math.sin(this.elapsed * 5.2) * 0.05;
    this.spawnCurtain.setLocalScale(0.06, 1.62 * curtainPulse, 1.24);

    for (let i = 0; i < this.cornerBanners.length; i++) {
      this.cornerBanners[i].rotate(0, 48 * dt, 0);
    }

    for (const c of this.driftingClouds) {
      const dx = Math.sin(this.elapsed * c.speed + c.phase) * 1.6;
      const dy = Math.cos(this.elapsed * 0.4 + c.phase) * 0.2;
      c.entity.setPosition(c.baseX + dx, c.baseY + dy, c.baseZ);
    }

    const pathHash = snap.path.map(([x, z]) => `${x},${z}`).join('|');
    if (pathHash !== this.lastPathHash) {
      this.lastPathHash = pathHash;
      this.currentPathPts = snap.path;
      this.syncPathEntities(this.pathNodes, snap.path, this.conduitMat, 0.036, 0.46, this.pathCorners);
    }
    const pts = this.currentPathPts;
    if (pts.length >= 2) {
      const segCount = pts.length - 1;
      for (let i = 0; i < this.pathPulses.length; i++) {
        const pulse = this.pathPulses[i];
        pulse.enabled = true;
        const tNorm = ((this.elapsed * 0.22 * snap.speed) + i / this.pathPulses.length) % 1;
        const fIdx = tNorm * segCount;
        const idx = Math.min(segCount - 1, Math.floor(fIdx));
        const frac = fIdx - idx;
        const x = pts[idx][0] + (pts[idx + 1][0] - pts[idx][0]) * frac;
        const z = pts[idx][1] + (pts[idx + 1][1] - pts[idx][1]) * frac;
        pulse.setPosition(this.gridCoordToWorld(x, z, 0.08));
      }
    } else {
      for (const pulse of this.pathPulses) pulse.enabled = false;
    }

    const showOpeningDemo =
      snap.wave === 0 && snap.towers.length === 0 && snap.buildArmed && !snap.hoverCell && snap.selectedTowerId === null;
    if (this.lastPreviewHash !== '') {
      this.lastPreviewHash = '';
      this.syncPathEntities(this.previewNodes, [], this.previewPathMat, 0.075, 0.18);
    }

    if (this.conduitMat.opacity !== 0.97) {
      this.conduitMat.opacity = 0.97;
      this.conduitMat.emissiveIntensity = 0.32;
      this.conduitMat.update();
      this.cornerLeftMat.opacity = 0.97;
      this.cornerLeftMat.emissiveIntensity = 0.32;
      this.cornerLeftMat.update();
      this.cornerRightMat.opacity = 0.97;
      this.cornerRightMat.emissiveIntensity = 0.32;
      this.cornerRightMat.update();
    }

    const activeGhostCell =
      snap.buildArmed && snap.hoverCell && snap.selectedTowerId === null
        ? snap.hoverCell
        : showOpeningDemo
          ? ([4, 3] as [number, number])
          : null;
    const activeGhostCanBuild = showOpeningDemo ? true : snap.hoverCanBuild;
    if (activeGhostCell) {
      const [hx, hz] = activeGhostCell;
      this.hoverGhost.enabled = true;
      this.hoverGhost.setPosition(this.gridToWorld(hx, hz, 0.02));
      if (activeGhostCanBuild) {
        this.hoverGhostMat.diffuse.set(0.08, 0.8, 0.4);
        this.hoverGhostMat.emissive.set(0.1, 0.75, 0.35);
      } else {
        this.hoverGhostMat.diffuse.set(0.92, 0.22, 0.32);
        this.hoverGhostMat.emissive.set(0.75, 0.12, 0.2);
      }
      this.hoverGhostMat.update();

      const selSpec = CONFIG.towers[snap.selectedFamily].levels[0];
      this.hoverRangeRing.enabled = true;
      this.hoverRangeRing.setPosition(this.gridToWorld(hx, hz, 0.025));
      const rr = selSpec.range * this.cellSize;
      this.hoverRangeRing.setLocalScale(rr, 1, rr);
      this.hoverRangeFill.enabled = true;
      this.hoverRangeFill.setPosition(this.gridToWorld(hx, hz, 0.015));
      this.hoverRangeFill.setLocalScale(rr, 1, rr);
      if (activeGhostCanBuild) {
        this.hoverRangeFillMat.diffuse.set(0.08, 0.78, 0.42);
      } else {
        this.hoverRangeFillMat.diffuse.set(0.92, 0.22, 0.32);
      }
      this.hoverRangeFillMat.update();
    } else {
      this.hoverGhost.enabled = false;
      this.hoverRangeRing.enabled = false;
      this.hoverRangeFill.enabled = false;
    }

    if (snap.wave === 0 && snap.towers.length === 0 && snap.buildArmed) {
      this.tutorialPulseRing.enabled = true;
      const sc = 0.82 + Math.sin(this.elapsed * 5.0) * 0.14;
      this.tutorialPulseRing.setLocalScale(sc, 1, sc);
    } else {
      this.tutorialPulseRing.enabled = false;
    }

    const liveTowerIds = new Set(snap.towers.map((t) => t.id));
    for (const [id, vis] of this.towerVisuals) {
      if (!liveTowerIds.has(id)) {
        vis.root.destroy();
        this.towerVisuals.delete(id);
      }
    }
    for (const t of snap.towers) {
      let vis = this.towerVisuals.get(t.id);
      if (!vis) {
        vis = this.createTowerVisual(t.id, t.gx, t.gz, t.family);
        this.towerVisuals.set(t.id, vis);
      }
      vis.turret.setLocalEulerAngles(0, (t.yaw * 180) / Math.PI, 0);
      if (vis.lv1Barrels) vis.lv1Barrels.enabled = t.level < 2;
      if (vis.lv2Barrels) vis.lv2Barrels.enabled = t.level >= 2;
      if (vis.barrelGroup) {
        if (t.family === 'splash') {
          vis.barrelGroup.setLocalPosition(0, 0.48 - t.recoil * 0.2, vis.baseBarrelZ - t.recoil * 0.2);
        } else if (t.family === 'rapid') {
          vis.barrelGroup.setLocalPosition(0, 0.2, vis.baseBarrelZ - t.recoil * 0.3);
        } else {
          vis.barrelGroup.setLocalPosition(0, 0.72, vis.baseBarrelZ - t.recoil * 0.12);
        }
      }
      if (vis.spinner) {
        if (t.family === 'rapid') {
          vis.spinner.rotateLocal(0, 0, (120 + t.recoil * 920) * dt);
        } else if (t.family === 'laser') {
          vis.spinner.rotateLocal(0, 140 * dt, 0);
        } else {
          vis.spinner.rotate(0, 115 * dt, 0);
        }
      }
      vis.crown.enabled = t.level >= 2;
      vis.halo.enabled = t.level >= 2;
      if (t.level >= 2) {
        vis.halo.rotate(0, 50 * dt, 0);
      }
    }

    if (this.priorityHighlightTimer > 0) {
      this.priorityHighlightTimer = Math.max(0, this.priorityHighlightTimer - dt);
    }

    const selectedTower = snap.towers.find((t) => t.id === snap.selectedTowerId);
    if (selectedTower) {
      const rangeCells = CONFIG.towers[selectedTower.family].levels[selectedTower.level - 1].range;
      const center = this.gridToWorld(selectedTower.gx, selectedTower.gz, 0.03);
      const rr = rangeCells * this.cellSize;
      this.selectedRangeRing.enabled = true;
      this.selectedRangeRing.setPosition(center);
      this.selectedRangeRing.setLocalScale(rr, 1, rr);
      this.selectedRangeFill.enabled = true;
      this.selectedRangeFill.setPosition(this.gridToWorld(selectedTower.gx, selectedTower.gz, 0.015));
      this.selectedRangeFill.setLocalScale(rr, 1, rr);
      this.selectedBracketGroup.enabled = true;
      this.selectedBracketGroup.setPosition(this.gridToWorld(selectedTower.gx, selectedTower.gz, 0));

      const lockedEnemy =
        selectedTower.targetEnemyId != null
          ? snap.enemies.find((en) => en.id === selectedTower.targetEnemyId)
          : null;
      if (lockedEnemy && this.priorityHighlightTimer > 0) {
        const tPos = this.gridToWorld(selectedTower.gx, selectedTower.gz, 0.92);
        const ePos = this.gridCoordToWorld(lockedEnemy.x, lockedEnemy.z, 0.56);
        this.lockBeacon.enabled = true;
        this.lockBeacon.setPosition(ePos.x, 1.05, ePos.z);
        this.lockBeacon.rotate(0, 140 * dt, 0);
        this.lockBeacon.setLocalScale(0.7, 0.7, 0.7);
        this.lockBeam.enabled = true;
        this.lockBeam.setPosition((tPos.x + ePos.x) * 0.5, (tPos.y + ePos.y) * 0.5, (tPos.z + ePos.z) * 0.5);
        this.lockBeam.lookAt(ePos);
        this.lockBeam.setLocalScale(0.05, 0.05, Math.hypot(ePos.x - tPos.x, ePos.y - tPos.y, ePos.z - tPos.z));
      } else {
        this.lockBeacon.enabled = false;
        this.lockBeam.enabled = false;
      }
    } else {
      this.selectedRangeRing.enabled = false;
      this.selectedRangeFill.enabled = false;
      this.selectedBracketGroup.enabled = false;
      this.lockBeacon.enabled = false;
      this.lockBeam.enabled = false;
    }

    const camRot = this.cameraEntity.getRotation();
    const liveEnemyIds = new Set(snap.enemies.map((e) => e.id));
    for (const [id, vis] of this.enemyVisuals) {
      if (!liveEnemyIds.has(id)) {
        vis.root.destroy();
        this.enemyVisuals.delete(id);
      }
    }
    for (let ei = 0; ei < snap.enemies.length; ei++) {
      const e = snap.enemies[ei];
      let vis = this.enemyVisuals.get(e.id);
      if (!vis) {
        vis = this.createEnemyVisual(e.id, e.type);
        this.enemyVisuals.set(e.id, vis);
      }
      const strideRate = e.type === 'sprinter' ? 16 : e.type === 'golem' ? 7 : 11;
      const strideAmp = e.type === 'sprinter' ? 30 : e.type === 'golem' ? 18 : 24;
      const phase = this.elapsed * strideRate + e.id * 1.7;
      const stride = Math.sin(phase) * strideAmp;
      const hoverBob =
        e.type === 'shielded' || e.type === 'boss'
          ? Math.sin(this.elapsed * 5 + e.id) * 0.06
          : Math.abs(Math.sin(phase)) * (e.type === 'golem' ? 0.04 : 0.05);
      const laneSide = e.type === 'boss' ? 0 : ((e.id % 3) - 1) * 0.16;
      const laneDx = Math.cos(e.yaw) * laneSide;
      const laneDz = -Math.sin(e.yaw) * laneSide;
      vis.root.setPosition(this.gridCoordToWorld(e.x + laneDx * 0.5, e.z + laneDz * 0.5, hoverBob));
      vis.chassis.setLocalEulerAngles(0, (e.yaw * 180) / Math.PI, 0);
      if (vis.limbLeft && vis.limbRight) {
        vis.limbLeft.setLocalEulerAngles(stride, 0, 0);
        vis.limbRight.setLocalEulerAngles(-stride, 0, 0);
      }
      if (vis.armLeft && vis.armRight) {
        vis.armLeft.setLocalEulerAngles(-stride * 0.75, 0, 0);
        vis.armRight.setLocalEulerAngles(stride * 0.75, 0, 0);
      }
      if (vis.turretHead) {
        vis.turretHead.setLocalEulerAngles(0, Math.sin(this.elapsed * 2.2 + e.id) * 24, 0);
      }
      if (vis.rotor) {
        vis.rotor.rotate(0, 680 * dt, 0);
      }
      if (vis.shieldShell) {
        vis.shieldShell.rotate(0, 95 * dt, 0);
      }
      vis.frostAura.enabled = e.chilled;
      if (e.chilled) {
        vis.frostAura.rotate(0, -110 * dt, 0);
      }
      // Vertical stagger for densely packed enemies so HP bars stay legible and un-merged
      let closeAhead = 0;
      for (let ej = 0; ej < ei; ej++) {
        const other = snap.enemies[ej];
        if (Math.hypot(other.x - e.x, other.z - e.z) < 0.9) {
          closeAhead += 1;
        }
      }
      const baseBarY = e.type === 'boss' ? 1.88 : e.type === 'golem' ? 1.48 : 1.2;
      const maskBars = typeof window !== 'undefined' && window.location.search.includes('maskBars=1');
      vis.hpWidget.enabled = !maskBars;
      vis.hpWidget.setLocalPosition(0, baseBarY + (closeAhead % 3) * 0.2, 0);
      vis.hpWidget.setRotation(camRot);

      if (e.hitFlash !== vis.hitFlashApplied || e.chilled !== vis.chilledApplied) {
        vis.hitFlashApplied = e.hitFlash;
        vis.chilledApplied = e.chilled;
        if (e.hitFlash) {
          vis.bodyMat.diffuse.set(
            vis.baseColor.r * 0.65 + 0.35,
            vis.baseColor.g * 0.65 + 0.28,
            vis.baseColor.b * 0.65 + 0.18
          );
          vis.bodyMat.emissive.set(0.32, 0.22, 0.1);
          vis.bodyMat.emissiveIntensity = 0.45;
        } else if (e.chilled) {
          // Keep unit armor hue crisp while ground ice spikes signify slow
          vis.bodyMat.diffuse.set(
            vis.baseColor.r * 0.78 + 0.05,
            vis.baseColor.g * 0.78 + 0.18,
            vis.baseColor.b * 0.78 + 0.24
          );
          vis.bodyMat.emissive.set(0.04, 0.18, 0.34);
          vis.bodyMat.emissiveIntensity = 0.45;
        } else {
          vis.bodyMat.diffuse.copy(vis.baseColor);
          vis.bodyMat.emissive.copy(vis.baseColor).mulScalar(0.14);
          vis.bodyMat.emissiveIntensity = 1.0;
        }
        vis.bodyMat.update();
      }

      const ratio = Math.max(0.02, Math.min(1, e.hp / e.maxHp));
      const fullW = e.type === 'boss' ? 0.98 : 0.66;
      vis.hpFill.setLocalScale(fullW * ratio, 0.09, 0.045);
      vis.hpFill.setLocalPosition(-(fullW * (1 - ratio)) * 0.5, 0, 0.03);
      if (ratio < 0.32) {
        vis.hpFillMat.diffuse.set(0.95, 0.22, 0.32);
        vis.hpFillMat.emissive.set(0.75, 0.14, 0.22);
      } else if (ratio < 0.65) {
        vis.hpFillMat.diffuse.set(0.96, 0.68, 0.12);
        vis.hpFillMat.emissive.set(0.65, 0.42, 0.06);
      } else {
        vis.hpFillMat.diffuse.set(0.12, 0.84, 0.44);
        vis.hpFillMat.emissive.set(0.1, 0.68, 0.34);
      }
      vis.hpFillMat.update();
    }

    const activeProjectiles = this.engine.getActiveProjectiles();
    const liveProjIds = new Set(activeProjectiles.map((p) => p.id));
    for (const [id, ent] of this.projVisuals) {
      if (!liveProjIds.has(id)) {
        ent.destroy();
        this.projVisuals.delete(id);
      }
    }
    for (const p of activeProjectiles) {
      let ent = this.projVisuals.get(p.id);
      if (!ent) {
        ent = new pc.Entity(`proj-${p.id}`);
        const c = hexToColor(p.color);
        const mat = makeMat(c, c, 0.15, 0.95, 1, 2.0);
        ent.addComponent('render', { type: 'sphere', material: mat, castShadows: false });
        const s = p.isMortar ? 0.34 : 0.2;
        ent.setLocalScale(s, s, s * (p.isMortar ? 1.25 : 1.7));
        if (p.isMortar) {
          const tail = new pc.Entity('mortar-tail');
          tail.addComponent('render', { type: 'box', material: this.impactSparkMat, castShadows: false });
          tail.setLocalScale(0.35, 0.35, 0.85);
          tail.setLocalPosition(0, 0, -0.45);
          ent.addChild(tail);
        }
        this.app.root.addChild(ent);
        this.projVisuals.set(p.id, ent);
      }
      ent.setPosition(this.gridCoordToWorld(p.x, p.z, 0.48 + p.yOffset));
    }

    const events = this.engine.visualEvents.splice(0, this.engine.visualEvents.length);
    if (snap.phase === 'victory' || snap.phase === 'defeat' || (snap.phase === 'ready' && snap.enemies.length === 0)) {
      this.clearAllVfx();
    } else {
      for (const ev of events) {
        this.spawnVfx(ev);
      }
      for (let i = this.vfxList.length - 1; i >= 0; i--) {
        const v = this.vfxList[i];
        v.ttl -= dt;
        if (v.ttl <= 0) {
          v.entity.destroy();
          this.vfxList.splice(i, 1);
          continue;
        }
        const progress = 1 - v.ttl / v.maxTtl;
        if (v.kind === 'frost') {
          if (v.ringA) {
            const s = (0.35 + progress * 1.15) * 2.2;
            v.ringA.setLocalScale(s, 1, s);
          }
          if (v.ringB) {
            const sB = (0.25 + progress * 1.35) * 1.6;
            v.ringB.setLocalScale(sB, 1, sB);
          }
        } else if (v.kind === 'splash') {
          if (v.ringA) {
            const s = (0.3 + progress * 1.25) * 1.8;
            v.ringA.setLocalScale(s, 1, s);
          }
          if (v.core) {
            const cScale = Math.max(0.1, (1 - progress) * 1.15);
            v.core.setLocalScale(cScale, cScale * 0.8, cScale);
          }
        } else if (v.kind === 'muzzle' && v.core) {
          const s = 0.22 * (1 - progress * 0.65);
          v.core.setLocalScale(s, s, s);
        } else if (v.kind === 'kill' && v.core) {
          const s = 0.46 * (1 - progress * 0.7);
          v.core.setLocalScale(s, s, s);
        }
        if (v.shards) {
          for (const sh of v.shards) {
            const pos = sh.entity.getLocalPosition();
            sh.vy -= 9.5 * dt;
            sh.entity.setLocalPosition(pos.x + sh.vx * dt, Math.max(-0.25, pos.y + sh.vy * dt), pos.z + sh.vz * dt);
            sh.entity.rotate(260 * dt, 180 * dt, 140 * dt);
            const fade = Math.max(0.15, 1 - progress);
            sh.entity.setLocalScale(0.14 * fade, 0.14 * fade, 0.2 * fade);
          }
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

  destroy(): void {
    this.cameraFrame?.destroy();
    for (const m of Object.values(this.meshes) as pc.Mesh[]) {
      m.decRefCount();
    }
    this.app.destroy();
  }
}
