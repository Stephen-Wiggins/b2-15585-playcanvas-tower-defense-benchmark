import * as pc from 'playcanvas';
import { CONFIG, GameEngine } from '../core/GameEngine';
import type { GameStateSnapshot as State, ShotVisualEvent } from '../types';
import { Geometry } from './Geometry';
import { canyon, tower, robot, mineral } from './Models';

type Fx = ShotVisualEvent & { life: number };
export class Scene {
  app: pc.Application;
  camera: pc.Entity;
  mat = new pc.StandardMaterial();
  units = new Map<string, pc.Entity>();
  route?: pc.Entity;
  pathKey = '';
  crystal: pc.Entity;
  fx: Fx[] = [];
  ctx: CanvasRenderingContext2D;
  angle = -0.125;
  pitch = 0.94;
  zoom = 1;
  time = 0;
  armed = false;
  picking = false;
  constructor(
    public canvas: HTMLCanvasElement,
    public game: GameEngine,
    overlay: HTMLCanvasElement,
  ) {
    const probe = document.createElement('canvas');
    const pgl = probe.getContext('webgl2') || probe.getContext('webgl');
    const dbg = pgl?.getExtension('WEBGL_debug_renderer_info');
    const sw = /swiftshader|llvmpipe/i.test(dbg ? String(pgl?.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '');
    this.app = new pc.Application(canvas, { graphicsDeviceOptions: { antialias: !sw, alpha: false } });
    this.ctx = overlay.getContext('2d')!;
    const app = this.app;
    this.camera = new pc.Entity('Orbit');
    app.graphicsDevice.maxPixelRatio = sw ? 0.65 : Math.min(window.devicePixelRatio, 2);
    app.setCanvasFillMode(pc.FILLMODE_NONE);
    app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.camera.addComponent('camera', {
      fov: 24,
      nearClip: 0.2,
      farClip: 130,
      clearColor: new pc.Color(0.94, 0.73, 0.54),
    });
    app.root.addChild(this.camera);
    this.mat.useLighting = false;
    this.mat.emissiveVertexColor = true;
    this.mat.emissive = new pc.Color(1, 1, 1);
    this.mat.cull = pc.CULLFACE_NONE;
    this.mat.update();
    canyon().mesh(app, this.mat, 'Mesa');
    this.crystal = new Geometry()
      .solid(0, 0, 0, 0.12, 0.37, 0.12, '#00a8ff', 6, 5)
      .solid(0, 0.37, 0, 0.6, 0.5, 0.6, '#49edff', 6, 0)
      .ring(0, 0.36, 0, 0.45, 0.036, '#fff6b2')
      .mesh(app, this.mat, 'Core');
    const resize = () => {
      const { width: w, height: h } = canvas.parentElement!.getBoundingClientRect();
      app.resizeCanvas(w, h);
      overlay.width = canvas.width;
      overlay.height = canvas.height;
      this.ctx.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      this.orbit();
    };
    new ResizeObserver(resize).observe(canvas.parentElement!);
    resize();
    game.glBackend = app.graphicsDevice.isWebGL2 ? 'PlayCanvas WebGL2' : 'PlayCanvas';
    app.start();
  }
  orbit() {
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight;
    const a = this.angle,
      p = this.pitch;
    const w = 12.65 * Math.abs(Math.cos(a)) + 9.55 * Math.abs(Math.sin(a));
    const h = 9.55 * Math.abs(Math.cos(a)) + 12.65 * Math.abs(Math.sin(a));
    const d = Math.max((w * 1.14) / aspect, h * Math.sin(p) * 1.17) / 0.425 / this.zoom;
    this.camera.setPosition(
      d * Math.cos(p) * Math.sin(a),
      d * Math.sin(p),
      d * Math.cos(p) * Math.cos(a) + 0.22,
    );
    this.camera.lookAt(0, 0, 0.22);
  }
  resetCamera() {
    this.angle = -0.125;
    this.pitch = 0.94;
    this.zoom = 1;
    this.orbit();
  }
  point(x: number, z: number, y = 0) {
    return this.camera.camera!.worldToScreen(new pc.Vec3(x - 6, y, z - 4.5));
  }
  cell(x: number, z: number) {
    const p = this.point(x + 0.5, z + 0.5),
      r = this.canvas.getBoundingClientRect();
    return { x: p.x + r.left, y: p.y + r.top };
  }
  // Project the visible tower shaft independently of the ground hit. A narrow
  // center zone keeps the adjoining cell accessible even behind a tall crystal.
  pickTower(e: PointerEvent, s: State, hideBadges: boolean): [number, number] | null {
    if (!s.towers.length) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top;
    const dist = (p: pc.Vec3) => Math.hypot(p.x - x, p.y - y);
    const ground = this.pick(e);
    if (ground) {
      const center = this.point(ground[0] + 0.5, ground[1] + 0.5);
      const near = this.point(ground[0] + 0.5, ground[1] + 1.5);
      const pitch = Math.hypot(center.x - near.x, center.y - near.y);
      if (dist(center) < Math.max(4, pitch * 0.12)) return null;
    }
    const heights = { rapid: 0.8, laser: 1.15, frost: 1.25, splash: 1.08 };
    let best = Infinity,
      hit: [number, number] | null = null;
    for (const t of s.towers) {
      const X = t.gx + 0.5,
        Z = t.gz + 0.5;
      if (
        !hideBadges &&
        s.phase === 'ready' &&
        t.level === 1 &&
        s.selectedTowerId !== t.id &&
        s.gold >= CONFIG.towers[t.family].upgradeCost &&
        dist(this.point(X + 0.25, Z, 0.92)) <= (rect.width < 650 ? 8 : 11)
      )
        return [t.gx, t.gz];
      const base = this.point(X, Z, 0.28);
      const top = this.point(X, Z, 0.026 + heights[t.family] * (1 - 0.1 * t.recoil));
      const dx = top.x - base.x,
        dy = top.y - base.y;
      const along = Math.max(
        0,
        Math.min(1, ((x - base.x) * dx + (y - base.y) * dy) / (dx * dx + dy * dy || 1)),
      );
      const axis = this.point(X, Z, 0.28 + along * (0.026 + heights[t.family] * (1 - 0.1 * t.recoil) - 0.28));
      const right = this.point(X + 1, Z, 0.28),
        front = this.point(X, Z + 1, 0.28);
      const unit = Math.max(
        Math.hypot(right.x - base.x, right.y - base.y),
        Math.hypot(front.x - base.x, front.y - base.y),
      );
      const radius = Math.max(4, unit * (0.34 - 0.18 * along));
      const d = dist(axis) / radius;
      if (d <= 1 && d < best) {
        best = d;
        hit = [t.gx, t.gz];
      }
    }
    return hit;
  }
  pick(e: PointerEvent): [number, number] | null {
    const r = this.canvas.getBoundingClientRect();
    const a = this.camera.getPosition(),
      b = this.camera.camera!.screenToWorld(e.clientX - r.left, e.clientY - r.top, 1);
    const slope = a.y / (a.y - b.y);
    const p = b.sub(a).mulScalar(slope).add(a);
    const x = Math.floor(p.x + 6),
      z = Math.floor(p.z + 4.5);
    return x >= 0 && x < 12 && z >= 0 && z < 9 ? [x, z] : null;
  }
  draw(s: State, dt: number) {
    if (!s.paused) this.time += dt;
    this.crystal.setPosition(5.5, 0.48 + 0.055 * Math.sin(3 * this.time), 0);
    this.crystal.setEulerAngles(0, this.time * 49, 0);
    const key = s.path.join(';');
    if (key !== this.pathKey) {
      this.pathKey = key;
      this.route?.destroy();
      const road = new Geometry();
      for (const [i, [x, z]] of s.path.entries()) {
        if (!i || i === s.path.length - 1) continue;
        road.solid(x - 5.5, 0.004, z - 4, 0.965, 0.012, 0.965, '#9a5740');
        road.solid(x - 5.5, 0.017, z - 4, 0.865, 0.005, 0.865, '#ba704c');
      }
      this.route = road.mesh(this.app, this.mat, 'A-star');
    }
    const live = new Set<string>();
    const get = (id: string, build: () => Geometry) => {
      live.add(id);
      if (!this.units.has(id)) this.units.set(id, build().mesh(this.app, this.mat, id));
      return this.units.get(id)!;
    };
    for (const [x, z] of s.obstacles) get('ore/' + x + '/' + z, mineral).setPosition(x - 5.5, 0, z - 4);
    for (const t of s.towers) {
      const m = get('tower/' + t.id + '/' + t.level + '/' + t.family, () => tower(t.family, t.level));
      m.setPosition(t.gx - 5.5, 0.026, t.gz - 4);
      m.setEulerAngles(0, ((t.yaw || -0.7) * 180) / Math.PI, 0);
      m.setLocalScale(1, 1 - t.recoil * 0.1, 1);
    }
    for (const e of s.enemies) {
      const m = get('enemy/' + e.id, () => robot(e.type));
      const r = CONFIG.enemies[e.type].radius * 1.72;
      m.setPosition(e.x - 6, 0.03 + Math.sin(this.time * 10 + e.id) * 0.016, e.z - 4.5);
      m.setLocalScale(r, r, r);
      m.setEulerAngles(0, (e.yaw * 180) / Math.PI, 0);
    }
    for (const p of this.game.getActiveProjectiles()) {
      const m = get('bullet/' + p.id, () =>
        new Geometry().solid(0, 0, 0, 0.12, 0.12, 0.12, p.isMortar ? '#ff7e14' : '#fcf992', 7),
      );
      m.setPosition(p.x - 6, p.yOffset, p.z - 4.5);
      const k = p.isMortar ? 1.6 : 1;
      m.setLocalScale(k, k, k);
    }
    for (const [id, m] of this.units)
      if (!live.has(id)) {
        m.destroy();
        this.units.delete(id);
      }
    if (s.phase !== 'wave') this.fx = [];
    else {
      if (!s.paused) this.fx = this.fx.filter((f) => (f.life -= dt) > 0);
      for (const e of this.game.visualEvents)
        this.fx.push({
          ...e,
          life: e.kind === 'muzzle' ? 0.09 : e.kind === 'reward' || e.kind === 'bonus' ? 0.54 : 0.24,
        });
    }
    this.game.visualEvents.length = 0;
    const count = (prefix: string) => [...this.units.keys()].filter((k) => k.startsWith(prefix)).length;
    this.game.sceneEntityCounts = {
      towers: count('tower'),
      enemies: count('enemy'),
      projectiles: count('bullet'),
      vfx: this.fx.length,
    };
    this.drawHUD(s);
  }
  drawHUD(s: State) {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.clientWidth, this.canvas.clientHeight);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const pt = this.point.bind(this);
    const line = (points: pc.Vec3[], color: string, width: number, fill = '') => {
      ctx.beginPath();
      points.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
      if (fill) {
        ctx.fillStyle = fill;
        ctx.fill();
      }
    };
    const ring = (x: number, z: number, r: number, c: string, w: number, fill = '') => {
      line(
        Array.from({ length: 65 }, (_, i) =>
          pt(x + r * Math.cos((i * Math.PI) / 32), z + r * Math.sin((i * Math.PI) / 32), 0.04),
        ),
        c,
        w,
        fill,
      );
    };
    const label = (p: pc.Vec3, t: string, c: string) => {
      ctx.font = 'bold 11px system-ui';
      ctx.textAlign = 'center';
      const w = ctx.measureText(t).width + 18;
      ctx.fillStyle = c;
      ctx.beginPath();
      ctx.roundRect(p.x - w / 2, p.y - 13, w, 21, 5);
      ctx.fill();
      ctx.fillStyle = 'white';
      ctx.fillText(t, p.x, p.y + 2);
    };
    const hover =
      s.hoverCell && !s.towers.some((t) => t.gx === s.hoverCell![0] && t.gz === s.hoverCell![1])
        ? s.hoverCell
        : null;
    const preview = hover && (this.armed || this.picking) && s.previewPath;
    const small = this.canvas.clientWidth < 650;
    const pip = (p: pc.Vec3, text: string, c: string, r: number) => {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = c;
      ctx.fill();
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = '#fff8ce';
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.font = '900 ' + Math.round(r * 1.5) + 'px system-ui';
      ctx.fillText(text, p.x, p.y + r * 0.51);
    };
    s.ore.forEach((o, i) => {
      if (!o.hp) return;
      const p = pt(o.x + 0.5, o.z + 0.5, 1.13);
      if (i === s.oreTarget) {
        ring(o.x + 0.5, o.z + 0.5, 0.58, '#fff68f', 3, '#ffc62233');
        label(p, '采矿  ' + o.hp + ' / ' + CONFIG.economy.oreHp, '#704519');
      } else if (o.hp < CONFIG.economy.oreHp) {
        ctx.fillStyle = '#473722';
        ctx.fillRect(p.x - 13, p.y, 26, 5);
        ctx.fillStyle = '#ffdc48';
        ctx.fillRect(p.x - 12, p.y + 1, (24 * o.hp) / CONFIG.economy.oreHp, 3);
      }
    });
    if (!this.picking && !this.armed)
      for (const t of s.towers) {
        if (
          t.level === 1 &&
          CONFIG.towers[t.family].upgradeCost <= s.gold &&
          s.phase === 'ready' &&
          t.id !== s.selectedTowerId
        )
          pip(pt(t.gx + 0.75, t.gz + 0.5, 0.92), '↑', '#13865e', small ? 6 : 9);
      }
    const path = preview || s.path;
    const trace = path.map(([x, z]) => pt(x + 0.5, z + 0.5, 0.04));
    if (preview) {
      ctx.setLineDash([6, 5]);
      line(trace, '#006856', 2.6);
      ctx.setLineDash([]);
    }
    for (let i = 1; i < trace.length - 1; i++) {
      const p = trace[i],
        q = trace[i + 1],
        a = Math.atan2(q.y - p.y, q.x - p.x);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(a);
      const r = Math.min(11, Math.hypot(q.x - p.x, q.y - p.y) * 0.155);
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r);
      ctx.lineTo(r * 0.52, 0);
      ctx.lineTo(-r * 0.55, r);
      ctx.strokeStyle = preview
        ? '#00765e'
        : Math.floor(this.time * 4) % trace.length === i
          ? 'white'
          : '#ffcf78';
      ctx.lineWidth = r * 0.51;
      ctx.stroke();
      ctx.restore();
    }
    if (!this.armed && !this.picking && !s.wave && !s.towers.length) {
      const p = pt(5.5, 4.5, 0.16);
      pip(p, '+', '#087b61', (small ? 10 : 16) + Math.sin(this.time * 4) * 1.5);
      if (!small) label(pt(5.5, 4.5, 1.2), '推荐建塔 ↓', '#087b61');
    }
    const t = s.towers.find((t) => t.id === s.selectedTowerId);
    if ((hover && (this.armed || this.picking)) || t) {
      const [i, j] = hover || [t!.gx, t!.gz],
        x = i + 0.5,
        z = j + 0.5;
      const c = hover ? (s.hoverCanBuild ? '#00765e' : '#df3028') : '#056295';
      if (!hover || s.hoverCanBuild) {
        const lv = hover ? 0 : t!.level - 1;
        const r = CONFIG.towers[hover ? s.selectedFamily : t!.family].levels[lv].range;
        ctx.setLineDash([7, 5]);
        ring(x, z, r, c, 1.6, c + '13');
        ctx.setLineDash([]);
      }
      line(
        [
          [i, j],
          [i + 1, j],
          [i + 1, j + 1],
          [i, j + 1],
          [i, j],
        ].map(([u, v]) => pt(u, v, 0.045)),
        c,
        3,
        hover ? c + '34' : '',
      );
      if (hover && !this.picking)
        label(
          pt(x, z, 0.95),
          preview ? '路线 ' + preview.length + ' 格 · −' + CONFIG.towers[s.selectedFamily].cost : '无法部署',
          c,
        );
    }
    for (const e of s.enemies) {
      const p = pt(e.x, e.z, CONFIG.enemies[e.type].radius * 1.6 + 0.17),
        w = e.type === 'boss' ? 48 : 23;
      ctx.fillStyle = '#232738';
      ctx.fillRect(p.x - w / 2 - 1, p.y - 1, w + 2, 5);
      ctx.fillStyle = e.chilled ? '#51fff8' : '#95ef46';
      ctx.fillRect(p.x - w / 2, p.y, (w * e.hp) / e.maxHp, 3);
      if (e.id === s.focusId) {
        ring(e.x, e.z, CONFIG.enemies[e.type].radius + 0.14, '#ffe93b', 3);
        label(pt(e.x, e.z, 1.7), '集火', '#b42618');
      }
      if (e.chilled) ring(e.x, e.z, CONFIG.enemies[e.type].radius, '#30f7ff', 2, '#3de1ff33');
    }
    for (const f of this.fx) {
      const a = pt(f.fromX, f.fromZ, 0.82),
        b = pt(f.toX, f.toZ, 0.28);
      ctx.globalAlpha = Math.min(1, f.life * 11);
      if (f.kind === 'laser' || f.kind === 'frost') {
        line([a, b], f.color, 6);
        line([a, b], 'white', 2);
      }
      if (f.radius && f.kind !== 'reward')
        ring(f.toX, f.toZ, f.radius * (1 - f.life * 3), f.color, 3, f.color + '30');
      if (f.kind === 'bonus' || f.kind === 'reward') {
        ctx.font = 'bold 13px system-ui';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#342323';
        ctx.fillStyle = f.color;
        const str = f.kind === 'bonus' ? '+35%' : '+' + f.radius;
        const y = b.y - 18 - 48 * (0.54 - f.life);
        ctx.strokeText(str, b.x, y);
        ctx.fillText(str, b.x, y);
      }
      if (f.kind === 'muzzle') {
        ctx.fillStyle = '#ffdf77';
        ctx.beginPath();
        ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    label(pt(0.5, 4.5, 1.93), '入侵口', '#a12a1e');
    label(pt(11.5, 4.5, 1.93), '核心 ' + s.lives, '#075782');
  }
}
