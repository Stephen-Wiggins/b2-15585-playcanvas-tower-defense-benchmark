export type TowerFamily = 'rapid' | 'laser' | 'frost' | 'splash';
export type TargetPriority = 'first' | 'strongest' | 'lowest_hp' | 'closest';
export type EnemyType = 'scout' | 'sprinter' | 'trooper' | 'armored' | 'shielded' | 'golem' | 'boss';
export type GamePhase = 'ready' | 'wave' | 'victory' | 'defeat';

export interface TowerLevelSpec {
  damage: number;
  range: number;
  fireRate: number;
  projectileSpeed?: number;
  slowFactor?: number;
  slowDuration?: number;
  aoeRadius?: number;
  splashRadius?: number;
}

export interface TowerSpec {
  id: TowerFamily;
  name: string;
  label: string;
  hotkey: string;
  cost: number;
  upgradeCost: number;
  levels: TowerLevelSpec[];
  color: string;
  synergyChill: boolean;
}

export interface EnemySpec {
  name: string;
  hp: number;
  speed: number;
  reward: number;
  armor: number;
  livesCost: number;
  radius: number;
  color: string;
}

export interface WaveGroup {
  type: EnemyType;
  count: number;
  interval: number;
}

export interface WaveSpec {
  wave: number;
  groups: WaveGroup[];
}

export interface GameConfig {
  gameId: string;
  title: string;
  seedDefault: number;
  grid: {
    cols: number;
    rows: number;
    cellSize: number;
    spawn: [number, number];
    exit: [number, number];
    obstacles: [number, number][];
  };
  economy: {
    startingGold: number;
    oreHp: number;
    oreReward: number;
    startingLives: number;
    sellRefundRate: number;
    chilledSynergyMultiplier: number;
  };
  towers: Record<TowerFamily, TowerSpec>;
  enemies: Record<EnemyType, EnemySpec>;
  waves: WaveSpec[];
}

export interface PlacedTower {
  id: number;
  gx: number;
  gz: number;
  family: TowerFamily;
  level: 1 | 2;
  targetPriority: TargetPriority;
  totalSpent: number;
  totalDamage: number;
  cooldown: number;
  yaw: number;
  recoil: number;
  kills: number;
}

export interface ActiveEnemy {
  id: number;
  type: EnemyType;
  x: number;
  z: number;
  hp: number;
  maxHp: number;
  baseSpeed: number;
  armor: number;
  reward: number;
  livesCost: number;
  radius: number;
  yaw: number;
  chillTimer: number;
  slowFactor: number;
  path: [number, number][];
  pathIndex: number;
}

export interface ActiveProjectile {
  id: number;
  startX: number;
  startZ: number;
  x: number;
  z: number;
  yOffset: number;
  targetId: number;
  sourceTowerId: number;
  damage: number;
  speed: number;
  splashRadius: number;
  synergyChill: boolean;
  towerLevel: number;
  isMortar: boolean;
  totalDist: number;
  traveled: number;
  color: string;
}

export interface ShotVisualEvent {
  kind: 'laser' | 'frost' | 'splash' | 'muzzle' | 'reward' | 'bonus';
  fromX: number;
  fromZ: number;
  toX: number;
  toZ: number;
  radius?: number;
  color: string;
}

export interface GameStateSnapshot {
  seed: number;
  phase: GamePhase;
  wave: number;
  totalWaves: number;
  lives: number;
  maxLives: number;
  gold: number;
  totalSpent: number;
  goldEarned: number;
  kills: number;
  leaked: number;
  score: number;
  speed: 1 | 2 | 4;
  autoWave: boolean;
  paused: boolean;
  selectedFamily: TowerFamily;
  selectedTowerId: number | null;
  hoverCell: [number, number] | null;
  hoverCanBuild: boolean;
  previewPath: [number, number][] | null;
  obstacles: [number, number][];
  upcomingWavePreview: string;
  ore: { x: number; z: number; hp: number }[];
  oreTarget: number | null;
  focusId: number | null;
  oreIncome: number;
  pending: number;
  undoId: number | null;
  canRetryWave: boolean;
  retryWaveNumber: number | null;
  towers: Array<{
    id: number;
    gx: number;
    gz: number;
    family: TowerFamily;
    level: number;
    targetPriority: TargetPriority;
    totalSpent: number;
    totalDamage: number;
    kills: number;
    yaw: number;
    recoil: number;
  }>;
  enemies: Array<{
    id: number;
    type: EnemyType;
    x: number;
    z: number;
    yaw: number;
    hp: number;
    maxHp: number;
    chilled: boolean;
    path: [number, number][];
  }>;
  path: [number, number][];
  pathLength: number;
  lastNotice: string;
  lastNoticeError: boolean;
  frameCount: number;
  glBackend: string;
  projectileCount: number;
  sceneEntityCounts: {
    towers: number;
    enemies: number;
    projectiles: number;
    vfx: number;
  };
  damageSamples: Array<{
    family: TowerFamily;
    towerLevel: number;
    enemyType: EnemyType;
    chilled: boolean;
    damageDealt: number;
    hpBefore: number;
    hpAfter: number;
  }>;
}
