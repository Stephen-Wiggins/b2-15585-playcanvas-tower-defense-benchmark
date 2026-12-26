import rawConfig from '../config/bastiongrid_pc.json';
import type {
  ActiveEnemy,
  ActiveProjectile,
  EnemyType,
  GameConfig,
  GamePhase,
  GameStateSnapshot,
  PlacedTower,
  ShotVisualEvent,
  TargetPriority,
  TowerFamily
} from '../types';
import { checkPlacementPathSafety, findShortestPath, type GridCell } from './astar';
import { parseSeedFromUrl, SeededRng } from './rng';
import { SynthAudio } from '../audio/SynthAudio';

export const CONFIG = rawConfig as unknown as GameConfig;

interface PendingSpawn {
  type: EnemyType;
  wait: number;
}

export class GameEngine {
  readonly audio = new SynthAudio();
  private seed: number;
  private rng: SeededRng;

  private phase: GamePhase = 'ready';
  private wave = 0;
  private lives = CONFIG.economy.startingLives;
  private gold = CONFIG.economy.startingGold;
  private totalSpent = 0;
  private goldEarned = 0;
  private kills = 0;
  private leaked = 0;
  private speed: 1 | 2 | 4 = 1;
  private autoWave = false;
  private paused = false;

  private selectedFamily: TowerFamily = 'rapid';
  private selectedTowerId: number | null = null;
  private hoverCell: [number, number] | null = null;
  private hoverCanBuild = false;
  private previewPath: GridCell[] | null = null;

  private towers: PlacedTower[] = [];
  private blocked = new Set<string>();
  private mainPath: GridCell[] = [];

  private enemies: ActiveEnemy[] = [];
  private projectiles: ActiveProjectile[] = [];
  private spawnQueue: PendingSpawn[] = [];
  private spawnTimer = 0;
  private autoWaveCooldown = 0;

  private nextTowerId = 1;
  private nextEnemyId = 1;
  private nextProjId = 1;
  private accumulator = 0;

  private lastNotice = '就绪：悬停格子可预览 A* 路径改道与射程，按 [1-4] 选塔建防，[Space] 开启第 1 波。';
  private lastNoticeError = false;

  frameCount = 0;
  glBackend = 'pending';
  sceneEntityCounts = { towers: 0, enemies: 0, projectiles: 0, vfx: 0 };

  readonly visualEvents: ShotVisualEvent[] = [];
  private damageSamples: GameStateSnapshot['damageSamples'] = [];

  constructor(initialSeed = parseSeedFromUrl()) {
    this.seed = initialSeed;
    this.rng = new SeededRng(this.seed);
    this.seedObstacles();
    this.recomputeMainPath();
  }

  private seedObstacles(): void {
    this.blocked.clear();
    for (const [ox, oz] of CONFIG.grid.obstacles) {
      this.blocked.add(`${ox},${oz}`);
    }
  }

  private recomputeMainPath(): void {
    const { cols, rows, spawn, exit } = CONFIG.grid;
    const p = findShortestPath(cols, rows, this.blocked, spawn, exit);
    this.mainPath = p ?? [spawn, exit];
  }

  private setNotice(text: string, isError = false): void {
    this.lastNotice = text;
    this.lastNoticeError = isError;
  }

  setSelectedFamily(family: TowerFamily): void {
    this.selectedFamily = family;
    if (this.hoverCell) {
      this.setHoverCell(this.hoverCell[0], this.hoverCell[1]);
    }
  }

  selectTower(id: number | null): void {
    this.selectedTowerId = id;
  }

  setHoverCell(cell: [number, number] | null): void;
  setHoverCell(gx: number | null, gz?: number | null): void;
  setHoverCell(arg1: [number, number] | number | null, arg2?: number | null): void {
    const cell: [number, number] | null = Array.isArray(arg1)
      ? arg1
      : typeof arg1 === 'number' && typeof arg2 === 'number'
      ? [arg1, arg2]
      : null;

    if (!cell) {
      this.hoverCell = null;
      this.hoverCanBuild = false;
      this.previewPath = null;
      return;
    }

    const [gx, gz] = cell;
    this.hoverCell = [gx, gz];
    const { cols, rows, spawn, exit } = CONFIG.grid;
    const key = `${gx},${gz}`;
    const isEndpoint = (gx === spawn[0] && gz === spawn[1]) || (gx === exit[0] && gz === exit[1]);

    if (isEndpoint || this.blocked.has(key) || this.cellHasTower(gx, gz)) {
      this.hoverCanBuild = false;
      this.previewPath = null;
      return;
    }

    const enemyCells: GridCell[] = this.enemies.map((e) => [Math.floor(e.x), Math.floor(e.z)]);
    const candPath = checkPlacementPathSafety(cols, rows, this.getBlockedSet(), [gx, gz], spawn, exit, enemyCells);
    if (!candPath) {
      this.hoverCanBuild = false;
      this.previewPath = null;
      return;
    }
    this.previewPath = candPath;
    this.hoverCanBuild = this.gold >= CONFIG.towers[this.selectedFamily].cost && !this.isEnded();
  }

  setTowerPriority(towerId: number, priority: TargetPriority): boolean {
    const t = this.towers.find((x) => x.id === towerId);
    if (!t) return false;
    t.targetPriority = priority;
    const labels: Record<TargetPriority, string> = {
      first: '先锋优先',
      strongest: '最高血量',
      lowest_hp: '残血优先',
      closest: '最近距离'
    };
    this.setNotice(`#${t.id} 索敌策略已切换为「${labels[priority]}」`);
    return true;
  }

  setSpeed(speed: 1 | 2 | 4): void {
    this.speed = speed;
    this.setNotice(`推演倍速已切换为 ${speed}x`);
  }

  toggleAutoWave(): void {
    this.autoWave = !this.autoWave;
    this.setNotice(`自动波次：${this.autoWave ? 'ON' : 'OFF'}`);
  }

  togglePause(): void {
    this.paused = !this.paused;
    this.setNotice(this.paused ? '已暂停' : '继续推演');
  }

  private getBlockedSet(): Set<string> {
    return new Set(this.blocked);
  }

  cellHasTower(gx: number, gz: number): PlacedTower | undefined {
    return this.towers.find((t) => t.gx === gx && t.gz === gz);
  }

  handleCellClick(gx: number, gz: number): { action: string; ok: boolean } {
    this.audio.unlock();
    const { cols, rows, spawn, exit } = CONFIG.grid;
    if (gx < 0 || gx >= cols || gz < 0 || gz >= rows) {
      return { action: 'oob', ok: false };
    }

    const existing = this.cellHasTower(gx, gz);
    if (existing) {
      this.selectedTowerId = existing.id;
      const spec = CONFIG.towers[existing.family];
      this.setNotice(`选中 #${existing.id} ${spec.label} (Lv.${existing.level})，可升级、改策略或 70% 折价拆除。`);
      return { action: 'select', ok: true };
    }

    if (this.isEnded()) {
      this.setNotice('对局已结束，请先点击 Restart 重新开始。', true);
      return { action: 'ended', ok: false };
    }

    if (this.blocked.has(`${gx},${gz}`) || (gx === spawn[0] && gz === spawn[1]) || (gx === exit[0] && gz === exit[1])) {
      this.audio.playReject();
      this.setNotice('出入口、基地核心或黑曜石障碍格禁止建造炮塔！', true);
      return { action: 'blocked_tile', ok: false };
    }

    const spec = CONFIG.towers[this.selectedFamily];
    if (this.gold < spec.cost) {
      this.audio.playReject();
      this.setNotice(`金币不足：建造 ${spec.label} 需要 ${spec.cost}g（当前 ${this.gold}g）`, true);
      return { action: 'no_gold', ok: false };
    }

    const enemyCells: GridCell[] = this.enemies.map((e) => [Math.floor(e.x), Math.floor(e.z)]);
    const newMainPath = checkPlacementPathSafety(
      cols,
      rows,
      this.getBlockedSet(),
      [gx, gz],
      spawn,
      exit,
      enemyCells
    );
    if (!newMainPath) {
      this.audio.playReject();
      this.setNotice(`无法在 (${gx},${gz}) 建塔：会完全堵死通行路径！金币未扣除。`, true);
      return { action: 'blocked_path', ok: false };
    }

    this.blocked.add(`${gx},${gz}`);
    this.gold -= spec.cost;
    this.totalSpent += spec.cost;
    const tower: PlacedTower = {
      id: this.nextTowerId++,
      gx,
      gz,
      family: this.selectedFamily,
      level: 1,
      targetPriority: 'first',
      totalSpent: spec.cost,
      totalDamage: 0,
      cooldown: 0,
      yaw: 0,
      recoil: 0,
      kills: 0
    };
    this.towers.push(tower);
    this.selectedTowerId = tower.id;
    this.mainPath = newMainPath;
    this.rerouteActiveEnemies();
    if (this.hoverCell) this.setHoverCell(this.hoverCell);
    this.audio.playBuild();
    this.setNotice(`已建造 ${spec.label} 于 (${gx},${gz})，A* 路径已更新为 ${this.mainPath.length} 步。`);
    return { action: 'build', ok: true };
  }

  upgradeSelectedTower(): boolean {
    if (this.selectedTowerId === null) return false;
    const t = this.towers.find((x) => x.id === this.selectedTowerId);
    if (!t) return false;
    if (t.level >= 2) {
      this.audio.playReject();
      this.setNotice('该炮塔已达最高 2 级。', true);
      return false;
    }
    const spec = CONFIG.towers[t.family];
    if (this.gold < spec.upgradeCost) {
      this.audio.playReject();
      this.setNotice(`金币不足：升级需 ${spec.upgradeCost}g（当前 ${this.gold}g）`, true);
      return false;
    }
    this.gold -= spec.upgradeCost;
    this.totalSpent += spec.upgradeCost;
    t.totalSpent += spec.upgradeCost;
    t.level = 2;
    this.audio.playUpgrade();
    this.setNotice(`${spec.label} #${t.id} 已升阶至 Lv.2！`);
    return true;
  }

  sellSelectedTower(): number {
    if (this.selectedTowerId === null) return 0;
    const idx = this.towers.findIndex((x) => x.id === this.selectedTowerId);
    if (idx < 0) return 0;
    const t = this.towers[idx];
    const refund = Math.floor(t.totalSpent * CONFIG.economy.sellRefundRate);
    this.towers.splice(idx, 1);
    this.blocked.delete(`${t.gx},${t.gz}`);
    this.gold += refund;
    this.selectedTowerId = null;
    this.recomputeMainPath();
    this.rerouteActiveEnemies();
    if (this.hoverCell) this.setHoverCell(this.hoverCell);
    this.audio.playSell();
    this.setNotice(`已拆除 #${t.id}，按 70% 折价返还 ${refund}g，路径已重算。`);
    return refund;
  }

  private rerouteActiveEnemies(): void {
    const { cols, rows, exit } = CONFIG.grid;
    for (const enemy of this.enemies) {
      const cx = Math.max(0, Math.min(cols - 1, Math.floor(enemy.x)));
      const cz = Math.max(0, Math.min(rows - 1, Math.floor(enemy.z)));
      const newPath = findShortestPath(cols, rows, this.blocked, [cx, cz], exit);
      if (newPath && newPath.length > 0) {
        enemy.path = newPath;
        enemy.pathIndex = newPath.length > 1 ? 1 : 0;
      }
    }
  }

  startNextWave(): boolean {
    this.audio.unlock();
    if (this.isEnded() || this.wave >= CONFIG.waves.length) return false;
    if (this.phase === 'wave' && (this.spawnQueue.length > 0 || this.enemies.length > 0)) {
      this.setNotice('当前波次尚未清场，请稍候或开启 Auto-Wave。', true);
      return false;
    }

    this.wave += 1;
    this.phase = 'wave';
    this.spawnQueue = [];
    const waveDef = CONFIG.waves[this.wave - 1];
    for (const g of waveDef.groups) {
      for (let i = 0; i < g.count; i++) {
        this.spawnQueue.push({ type: g.type, wait: g.interval });
      }
    }
    this.spawnTimer = 0.05;
    this.audio.playWaveStart();
    this.setNotice(`第 ${this.wave} / ${CONFIG.waves.length} 波敌军已进场！`);
    return true;
  }

  private clearCombatEntities(): void {
    this.enemies = [];
    this.projectiles = [];
    this.spawnQueue = [];
    this.visualEvents.length = 0;
  }

  private finishTerminalPhase(outcome: 'victory' | 'defeat'): void {
    this.phase = outcome;
    this.clearCombatEntities();
    if (outcome === 'victory') {
      this.audio.playVictory();
      this.setNotice('全部 10 波防线坚守成功，VICTORY！');
    } else {
      this.audio.playDefeat();
      this.setNotice('基地生命归零，防线失守（DEFEAT）！', true);
    }
  }

  restart(): void {
    this.rng = new SeededRng(this.seed);
    this.phase = 'ready';
    this.wave = 0;
    this.lives = CONFIG.economy.startingLives;
    this.gold = CONFIG.economy.startingGold;
    this.totalSpent = 0;
    this.goldEarned = 0;
    this.kills = 0;
    this.leaked = 0;
    this.paused = false;
    this.selectedTowerId = null;
    this.hoverCell = null;
    this.hoverCanBuild = false;
    this.previewPath = null;
    this.towers = [];
    this.seedObstacles();
    this.clearCombatEntities();
    this.spawnTimer = 0;
    this.autoWaveCooldown = 0;
    this.accumulator = 0;
    this.damageSamples = [];
    this.recomputeMainPath();
    this.setNotice('全盘已清零复位（wave=0, lives=20, gold=260）。');
  }

  private isEnded(): boolean {
    return this.phase === 'victory' || this.phase === 'defeat';
  }

  step(realDt: number): void {
    for (const t of this.towers) {
      if (t.recoil > 0) t.recoil = Math.max(0, t.recoil - realDt * 6);
    }
    if (this.paused || this.isEnded()) return;
    const clamped = Math.min(realDt, 0.08);
    const simTime = clamped * this.speed;
    this.accumulator += simTime;

    const fixedStep = 1 / 60;
    while (this.accumulator >= fixedStep) {
      this.fixedTick(fixedStep);
      this.accumulator -= fixedStep;
      if (this.isEnded()) break;
    }
  }

  private fixedTick(dt: number): void {
    if (this.phase !== 'wave') return;

    if (this.spawnQueue.length > 0) {
      this.spawnTimer -= dt;
      while (this.spawnQueue.length > 0 && this.spawnTimer <= 0) {
        const next = this.spawnQueue.shift()!;
        this.spawnEnemy(next.type);
        this.spawnTimer += next.wait;
      }
    }

    this.updateEnemies(dt);
    if (this.isEnded()) return;

    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.cleanupDeadEnemies();

    if (this.spawnQueue.length === 0 && this.enemies.length === 0) {
      if (this.wave >= CONFIG.waves.length) {
        this.finishTerminalPhase('victory');
      } else if (this.autoWave) {
        this.autoWaveCooldown += dt;
        if (this.autoWaveCooldown >= 0.45) {
          this.autoWaveCooldown = 0;
          this.startNextWave();
        }
      } else {
        this.phase = 'ready';
        this.setNotice(`第 ${this.wave} 波击退完成！按 [Space] 开启下一波。`);
      }
    }
  }

  private spawnEnemy(type: EnemyType): void {
    const spec = CONFIG.enemies[type];
    const [sx, sz] = CONFIG.grid.spawn;
    const jitter = (this.rng.next() - 0.5) * 0.06;
    const path = this.mainPath.length > 0 ? this.mainPath.map((c): GridCell => [c[0], c[1]]) : [CONFIG.grid.spawn, CONFIG.grid.exit];
    this.enemies.push({
      id: this.nextEnemyId++,
      type,
      x: sx + 0.5 + jitter,
      z: sz + 0.5 + jitter,
      hp: spec.hp,
      maxHp: spec.hp,
      baseSpeed: spec.speed,
      armor: spec.armor,
      reward: spec.reward,
      livesCost: spec.livesCost,
      radius: spec.radius,
      yaw: Math.PI / 2,
      chillTimer: 0,
      slowFactor: 1,
      path,
      pathIndex: path.length > 1 ? 1 : 0
    });
  }

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.chillTimer > 0) {
        e.chillTimer = Math.max(0, e.chillTimer - dt);
        if (e.chillTimer === 0) e.slowFactor = 1;
      }

      const spd = e.baseSpeed * e.slowFactor;
      let moveBudget = spd * dt;

      while (moveBudget > 0 && e.pathIndex < e.path.length) {
        const targetCell = e.path[e.pathIndex];
        const tx = targetCell[0] + 0.5;
        const tz = targetCell[1] + 0.5;
        const dx = tx - e.x;
        const dz = tz - e.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 1e-4) {
          e.yaw = Math.atan2(dx, dz);
        }
        if (dist <= moveBudget) {
          e.x = tx;
          e.z = tz;
          moveBudget -= dist;
          e.pathIndex += 1;
        } else {
          e.x += (dx / dist) * moveBudget;
          e.z += (dz / dist) * moveBudget;
          moveBudget = 0;
        }
      }

      if (e.pathIndex >= e.path.length) {
        this.lives = Math.max(0, this.lives - e.livesCost);
        this.leaked += 1;
        this.enemies.splice(i, 1);
        if (this.lives <= 0) {
          this.finishTerminalPhase('defeat');
          return;
        }
      }
    }
  }

  private applyDamage(
    enemy: ActiveEnemy,
    rawDamage: number,
    synergyChill: boolean,
    family: TowerFamily,
    towerLevel: number,
    sourceTowerId?: number
  ): void {
    const chilled = enemy.chillTimer > 0;
    const chilledMult = synergyChill && chilled ? CONFIG.economy.chilledSynergyMultiplier : 1;
    const armorMult = 1 - enemy.armor * (synergyChill ? 0.5 : 1);
    const dmg = Math.max(1, rawDamage * chilledMult * armorMult);
    const hpBefore = Number(enemy.hp.toFixed(2));
    enemy.hp -= dmg;

    if (sourceTowerId !== undefined) {
      const tower = this.towers.find((t) => t.id === sourceTowerId);
      if (tower) {
        tower.totalDamage += Math.min(Math.max(0, hpBefore), dmg);
        if (hpBefore > 0 && enemy.hp <= 0) tower.kills += 1;
      }
    }

    const famBucketCount = this.damageSamples.filter(
      (s) => s.family === family && s.towerLevel === towerLevel && s.chilled === chilled && s.enemyType === enemy.type
    ).length;
    if (famBucketCount < 3 && this.damageSamples.length < 80) {
      this.damageSamples.push({
        family,
        towerLevel,
        enemyType: enemy.type,
        chilled,
        damageDealt: Number(dmg.toFixed(2)),
        hpBefore,
        hpAfter: Number(enemy.hp.toFixed(2))
      });
    }
  }

  private scoreTarget(e: ActiveEnemy, tx: number, tz: number, priority: TargetPriority, family: TowerFamily): number {
    const frostBias = e.chillTimer === 0 && family === 'frost' ? 5000 : 0;
    if (priority === 'strongest') return frostBias + e.hp;
    if (priority === 'lowest_hp') return frostBias + (10000 - e.hp);
    if (priority === 'closest') return frostBias + (100 - Math.hypot(e.x - tx, e.z - tz));
    return frostBias + e.pathIndex * 100 - Math.hypot(e.x - (e.path[e.pathIndex]?.[0] ?? e.x), e.z - (e.path[e.pathIndex]?.[1] ?? e.z));
  }

  private updateTowers(dt: number): void {
    for (const t of this.towers) {
      t.cooldown = Math.max(0, t.cooldown - dt);
      const spec = CONFIG.towers[t.family];
      const lvl = spec.levels[t.level - 1];
      const tx = t.gx + 0.5;
      const tz = t.gz + 0.5;

      let best: ActiveEnemy | null = null;
      let bestScore = -Infinity;
      for (const e of this.enemies) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - tx, e.z - tz);
        if (d <= lvl.range) {
          const score = this.scoreTarget(e, tx, tz, t.targetPriority, t.family);
          if (score > bestScore) {
            bestScore = score;
            best = e;
          }
        }
      }

      if (!best) continue;
      t.yaw = Math.atan2(best.x - tx, best.z - tz);
      if (t.cooldown > 0) continue;

      t.cooldown = 1 / lvl.fireRate;
      t.recoil = 1;
      this.audio.playShot(t.family);

      if (t.family === 'laser') {
        this.applyDamage(best, lvl.damage, true, t.family, t.level, t.id);
        this.visualEvents.push({ kind: 'laser', fromX: tx, fromZ: tz, toX: best.x, toZ: best.z, color: spec.color });
      } else if (t.family === 'frost') {
        const aoe = lvl.aoeRadius ?? 1.6;
        for (const e of this.enemies) {
          if (e.hp <= 0) continue;
          if (Math.hypot(e.x - tx, e.z - tz) <= lvl.range + 0.25 && Math.hypot(e.x - best.x, e.z - best.z) <= aoe) {
            e.chillTimer = Math.max(e.chillTimer, lvl.slowDuration ?? 2.6);
            e.slowFactor = Math.min(e.slowFactor, lvl.slowFactor ?? 0.48);
            this.applyDamage(e, lvl.damage, false, t.family, t.level, t.id);
          }
        }
        this.visualEvents.push({ kind: 'frost', fromX: tx, fromZ: tz, toX: best.x, toZ: best.z, radius: aoe, color: spec.color });
      } else {
        const totalDist = Math.max(0.2, Math.hypot(best.x - tx, best.z - tz));
        this.projectiles.push({
          id: this.nextProjId++,
          startX: tx,
          startZ: tz,
          x: tx,
          z: tz,
          yOffset: 0.7,
          targetId: best.id,
          sourceTowerId: t.id,
          damage: lvl.damage,
          speed: lvl.projectileSpeed ?? 15,
          splashRadius: lvl.splashRadius ?? 0,
          synergyChill: spec.synergyChill,
          towerLevel: t.level,
          isMortar: (lvl.splashRadius ?? 0) > 0,
          totalDist,
          traveled: 0,
          color: spec.color
        });
        this.visualEvents.push({ kind: 'muzzle', fromX: tx, fromZ: tz, toX: best.x, toZ: best.z, color: spec.color });
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const target = this.enemies.find((e) => e.id === p.targetId && e.hp > 0);
      if (!target) {
        this.projectiles.splice(i, 1);
        continue;
      }
      const dx = target.x - p.x;
      const dz = target.z - p.z;
      const dist = Math.hypot(dx, dz);
      const step = p.speed * dt;
      if (dist <= step + 0.2) {
        if (p.splashRadius > 0) {
          for (const e of this.enemies) {
            if (e.hp <= 0) continue;
            if (Math.hypot(e.x - target.x, e.z - target.z) <= p.splashRadius) {
              this.applyDamage(e, p.damage, p.synergyChill, 'splash', p.towerLevel, p.sourceTowerId);
            }
          }
          this.visualEvents.push({ kind: 'splash', fromX: target.x, fromZ: target.z, toX: target.x, toZ: target.z, radius: p.splashRadius, color: p.color });
        } else {
          this.applyDamage(target, p.damage, p.synergyChill, 'rapid', p.towerLevel, p.sourceTowerId);
        }
        this.projectiles.splice(i, 1);
      } else {
        p.x += (dx / dist) * step;
        p.z += (dz / dist) * step;
        p.traveled += step;
        if (p.isMortar) {
          const frac = Math.min(1, p.traveled / Math.max(0.5, p.totalDist));
          p.yOffset = 0.7 + Math.sin(frac * Math.PI) * 2.1;
        }
      }
    }
  }

  private cleanupDeadEnemies(): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (e.hp <= 0) {
        this.kills += 1;
        this.gold += e.reward;
        this.goldEarned += e.reward;
        this.enemies.splice(i, 1);
      }
    }
  }

  getActiveProjectiles(): ReadonlyArray<ActiveProjectile> {
    return this.projectiles;
  }

  private formatUpcomingWave(): string {
    const nextIdx = Math.min(CONFIG.waves.length - 1, this.phase === 'wave' ? this.wave - 1 : this.wave);
    const w = CONFIG.waves[nextIdx];
    const desc = w.groups.map((g) => `${g.count}x ${CONFIG.enemies[g.type].name}`).join(' + ');
    return `W${w.wave}: ${desc}`;
  }

  getState(): GameStateSnapshot {
    return {
      seed: this.seed,
      phase: this.phase,
      wave: this.wave,
      totalWaves: CONFIG.waves.length,
      lives: this.lives,
      maxLives: CONFIG.economy.startingLives,
      gold: this.gold,
      totalSpent: this.totalSpent,
      goldEarned: this.goldEarned,
      kills: this.kills,
      leaked: this.leaked,
      score: this.kills * 25 + this.lives * 50 + this.gold,
      speed: this.speed,
      autoWave: this.autoWave,
      paused: this.paused,
      selectedFamily: this.selectedFamily,
      selectedTowerId: this.selectedTowerId,
      hoverCell: this.hoverCell,
      hoverCanBuild: this.hoverCanBuild,
      previewPath: this.previewPath ? this.previewPath.map((c): [number, number] => [c[0], c[1]]) : null,
      obstacles: CONFIG.grid.obstacles.map((c): [number, number] => [c[0], c[1]]),
      upcomingWavePreview: this.formatUpcomingWave(),
      towers: this.towers.map((t) => ({
        id: t.id,
        gx: t.gx,
        gz: t.gz,
        family: t.family,
        level: t.level,
        targetPriority: t.targetPriority,
        totalSpent: t.totalSpent,
        totalDamage: Math.round(t.totalDamage),
        kills: t.kills,
        yaw: Number(t.yaw.toFixed(3)),
        recoil: Number(t.recoil.toFixed(3))
      })),
      enemies: this.enemies.map((e) => ({
        id: e.id,
        type: e.type,
        x: Number(e.x.toFixed(3)),
        z: Number(e.z.toFixed(3)),
        yaw: Number(e.yaw.toFixed(3)),
        hp: Math.ceil(e.hp),
        maxHp: e.maxHp,
        chilled: e.chillTimer > 0,
        path: e.path.map((c): [number, number] => [c[0], c[1]])
      })),
      path: this.mainPath.map((c): [number, number] => [c[0], c[1]]),
      pathLength: this.mainPath.length,
      lastNotice: this.lastNotice,
      lastNoticeError: this.lastNoticeError,
      frameCount: this.frameCount,
      glBackend: this.glBackend,
      projectileCount: this.projectiles.length,
      sceneEntityCounts: { ...this.sceneEntityCounts },
      damageSamples: this.damageSamples
    };
  }
}
