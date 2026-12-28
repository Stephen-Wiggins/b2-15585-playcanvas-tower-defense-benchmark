import './styles.css';
import { CONFIG, GameEngine } from './core/GameEngine';
import { Scene } from './render/PlayCanvasScene';
import { icon, portrait } from './art';
import type { GameStateSnapshot as State, TargetPriority, TowerFamily } from './types';
const el = (id: string) => document.getElementById(id)!;
const html = (id: string, v: string) => {
  if (el(id).innerHTML !== v) el(id).innerHTML = v;
};
const txt = (id: string, v: string | number) => {
  if (el(id).textContent !== String(v)) el(id).textContent = String(v);
};
const click = (id: string, f: () => void) => (el(id).onclick = f);
const disable = (id: string, b: boolean) => ((el(id) as HTMLButtonElement).disabled = b);
const game = new GameEngine();
const canvas = el('field') as HTMLCanvasElement;
const scene = new Scene(canvas, game, el('overlay') as HTMLCanvasElement);
const guide = el('guide') as HTMLDialogElement,
  result = el('result') as HTMLDialogElement;
const names: Record<string, string> = {
  scout: '侦察车',
  sprinter: '疾行者',
  trooper: '突击车',
  armored: '重甲车',
  shielded: '护盾机',
  golem: '攻城体',
  boss: '无畏首领',
};
const notes = {
  rapid: '持续速射，适合清理残血单位',
  frost: '范围减速，与激光或迫击炮搭配',
  laser: '穿甲光束，对冰冻目标增伤 35%',
  splash: '范围爆破，对冰冻目标增伤 35%',
};
const priorities = { first: '先锋', strongest: '最强', lowest_hp: '残血', closest: '最近' };
const metrics = {
  wave: '防守波次',
  lives: '剩余生命',
  kills: '击杀',
  gold: '击杀收入',
  leaked: '漏敌',
  score: '总分',
};
const families = Object.values(CONFIG.towers);
let armed = false;
let oldNotice = '',
  expires = 0,
  helpPaused = false;
document.querySelectorAll<HTMLElement>('[data-icon]').forEach((e) => {
  e.innerHTML = icon(e.dataset.icon!);
  if (e.title) e.setAttribute('aria-label', e.title);
});
html(
  'cards',
  families
    .map(
      (t) =>
        `<button class="tower-card" data-family="${t.id}" id="${t.id}" style="--accent:${t.color}"><kbd>${t.hotkey}</kbd>${portrait(t.id, t.color)}<b>${t.label}</b><span>${icon('coin')}${t.cost}</span></button>`,
    )
    .join(''),
);
html(
  'priorities',
  Object.entries(priorities)
    .map(([k, v]) => `<button class="prio-btn" data-prio="${k}" id="${k}">${v}</button>`)
    .join(''),
);
html(
  'metrics',
  Object.entries(metrics)
    .map(([k, v]) => `<div>${v}<b id="end-${k}"></b></div>`)
    .join(''),
);
type Cell = [number, number];
let pending: Cell | null = null;
let managing = false;
let confirmSale = false;
const popup = el('popup');
const compact = matchMedia('(max-width: 780px)');
function dockMenu() {
  const target = compact.matches ? el('cards').parentElement! : el('stage');
  target.appendChild(popup);
  popup.removeAttribute('style');
}
compact.addEventListener('change', dockMenu);
dockMenu();
const roles = { rapid: '速射', laser: '激光', frost: '减速', splash: '群攻' };
const hintFor = (s: State) => {
  if (s.oreTarget !== null) return '已标记金矿 · 再点取消，清空后获得 35 金';
  if (s.focusId !== null) return '已集火 · 再点同一敌人恢复自动攻击';
  if (armed) return '点击格子建造' + CONFIG.towers[s.selectedFamily].label + '，再点塔卡取消';
  if (!s.wave) {
    if (!s.towers.length) return '点绿色加号，选一座塔守住核心';
    if (s.towers.length === 1) return '再建一座攻击塔，或点金矿标记采集';
    return '准备好了？点击开始第 1 波';
  }
  if (s.phase === 'wave') return '点敌人集火，点金矿采集';
  return '下一波 ' + s.upcomingWavePreview.split(':')[0].replace('W', '') + ' · 点带 ↑ 的塔升级';
};
html(
  'picks',
  families
    .map(
      (f) =>
        `<button id="buy-${f.id}" style="--accent:${f.color}">${portrait(f.id, f.color)}<b>${roles[f.id]}</b><span>${icon('coin')}${f.cost}</span></button>`,
    )
    .join(''),
);
function closePopup() {
  pending = null;
  managing = false;
  scene.picking = false;
  popup.hidden = true;
  confirmSale = false;
  game.setHoverCell(null);
}
function cancel() {
  closePopup();
  armed = false;
  game.selectTower(null);
}
function choose(id: TowerFamily) {
  if (pending) {
    buy(id);
    return;
  }
  const toggle = armed && game.getState().selectedFamily === id;
  cancel();
  if (!toggle) {
    armed = true;
    game.setSelectedFamily(id);
  }
}
function buy(id: TowerFamily) {
  if (!pending) return;
  game.setSelectedFamily(id);
  const p = pending;
  closePopup();
  oldNotice = '';
  game.handleCellClick(...p);
}
function upgrade() {
  if (game.upgradeSelectedTower()) closePopup();
}
function sell() {
  if (!game.getState().selectedTowerId) return;
  if (!confirmSale) {
    confirmSale = true;
    return;
  }
  game.sellSelectedTower();
  cancel();
}
function launch() {
  cancel();
  game.startNextWave();
}
families.forEach((f) => {
  click(f.id, () => choose(f.id));
  click('buy-' + f.id, () => buy(f.id));
  el('buy-' + f.id).onpointerenter = () => {
    if (pending) game.setSelectedFamily(f.id);
  };
});
click('dismiss', cancel);
click('sell', sell);
click('level', upgrade);
click('undo', () => {
  if (game.undoBuild()) cancel();
});
function mapClick(e: PointerEvent) {
  const s = game.getState();
  const p = scene.pickTower(e, s, !!pending || armed) ?? scene.pick(e);
  if (!p) {
    cancel();
    return;
  }
  const [x, z] = p;
  const tower = game.cellHasTower(x, z);
  if (tower) {
    if (managing && s.selectedTowerId === tower.id) {
      cancel();
      return;
    }
    cancel();
    game.handleCellClick(x, z);
    managing = true;
    return;
  }
  if (armed) {
    const r = game.handleCellClick(x, z);
    if (r.ok) {
      armed = false;
      game.setHoverCell(null);
    }
    return;
  }
  if (pending?.join() === p.join()) {
    cancel();
    return;
  }
  if (s.obstacles.some(([a, b]) => a === x && b === z)) {
    cancel();
    game.targetOre(x, z);
    return;
  }
  const r = canvas.getBoundingClientRect();
  const enemies = s.enemies
    .map((unit) => {
      const c = scene.point(unit.x, unit.z, CONFIG.enemies[unit.type].radius * 0.64);
      return { unit, d: Math.hypot(c.x + r.left - e.clientX, c.y + r.top - e.clientY) };
    })
    .sort((a, b) => a.d - b.d);
  const near = enemies[0];
  if (
    near &&
    (near.d < Math.min(29, Math.max(14, canvas.clientWidth * 0.025)) ||
      (Math.floor(near.unit.x) === x && Math.floor(near.unit.z) === z))
  ) {
    cancel();
    game.targetEnemy(near.unit.id);
    return;
  }
  // Validate before opening, and independently recheck at purchase time.
  game.setHoverCell(p);
  if (!game.getState().previewPath) {
    closePopup();
    game.handleCellClick(x, z);
    return;
  }
  cancel();
  pending = p;
  scene.picking = true;
  const recommended: TowerFamily = !s.towers.length
    ? 'frost'
    : s.towers.some((t) => t.family === 'laser')
      ? 'splash'
      : 'laser';
  game.setSelectedFamily(recommended);
  game.setHoverCell(p);
}
function renderPopup(s: State, t: State['towers'][number] | undefined) {
  const at = pending || (managing && t ? [t.gx, t.gz] : null);
  popup.hidden = !at;
  if (!at) return;
  const c = scene.point(at[0] + 0.5, at[1] + 0.5);
  el('picks').hidden = !pending;
  el('manage').hidden = !!pending;
  if (pending) {
    const preview = s.previewPath;
    txt(
      'pop-title',
      preview ? '选一座炮塔  ·  路线 ' + s.pathLength + ' → ' + preview.length + ' 格' : '此格已被占用',
    );
    for (const f of families) {
      disable('buy-' + f.id, f.cost > s.gold || !preview);
      active('buy-' + f.id, s.selectedFamily === f.id);
    }
    const cost = CONFIG.towers[s.selectedFamily].cost;
    txt(
      'pop-tip',
      !preview
        ? '点其他空地重新选择'
        : cost > s.gold
          ? '还差 ' + (cost - s.gold) + ' 金 · 击杀敌人或开采金矿'
          : notes[s.selectedFamily],
    );
  } else if (t) {
    const a = CONFIG.towers[t.family],
      max = t.level === 2;
    txt('pop-title', a.label + '  ·  Lv.' + t.level);
    txt(
      'pop-tip',
      confirmSale
        ? '再次点出售确认 · 返还累计投入的 70%'
        : max
          ? '已满级 · 击杀 ' + t.kills + ' · 伤害 ' + t.totalDamage
          : '攻击 ' +
            a.levels[0].damage +
            ' → ' +
            a.levels[1].damage +
            '　射程 ' +
            a.levels[0].range +
            ' → ' +
            a.levels[1].range,
    );
    txt(
      'level',
      max
        ? '已满级'
        : a.upgradeCost > s.gold
          ? '差 ' + (a.upgradeCost - s.gold) + ' 金'
          : '↑ 升级  ' + a.upgradeCost,
    );
    disable('level', max || a.upgradeCost > s.gold);
    txt('sell', (confirmSale ? '确认出售 +' : '出售 +') + Math.floor(0.7 * t.totalSpent));
  }
  if (compact.matches) return;
  const pw = popup.offsetWidth,
    ph = popup.offsetHeight,
    H = canvas.clientHeight;
  const x = Math.max(6, Math.min(c.x - pw / 2, canvas.clientWidth - pw - 6));
  const gap = canvas.clientWidth < 650 ? 22 : 45;
  const above = c.y > ph + gap + 8;
  popup.style.left = x + 'px';
  popup.style.top = Math.max(5, Math.min(H - ph - 5, above ? c.y - ph - gap : c.y + gap)) + 'px';
  popup.classList.toggle('below', !above);
  popup.style.setProperty('--arrow', Math.min(pw - 15, Math.max(15, c.x - x)) + 'px');
}
Object.keys(priorities).forEach((k) =>
  click(k, () => game.setTowerPriority(game.getState().selectedTowerId!, k as TargetPriority)),
);
for (const n of [1, 2, 4] as const) click('btn-speed-' + n, () => game.setSpeed(n));
click('btn-upgrade-tower', upgrade);
click('btn-sell-tower', sell);
click('btn-wave', launch);
click('pause', () => game.togglePause());
click('btn-autowave', () => game.toggleAutoWave());
click('sound', () => {
  game.audio.setMuted(!game.audio.isMuted());
  game.audio.unlock();
  html('sound', icon(game.audio.isMuted() ? 'muted' : 'sound'));
});
function restart() {
  result.close();
  game.restart();
  cancel();
  scene.resetCamera();
  scene.fx = [];
  oldNotice = '';
}
const resetDialog = el('resetDialog') as HTMLDialogElement;
let resume = false;
click('restart', () => {
  const s = game.getState();
  if (!s.wave && !s.towers.length) {
    restart();
    return;
  }
  el('retry').hidden = !s.canRetryWave;
  txt('retry', s.canRetryWave ? '回到第 ' + s.retryWaveNumber + ' 波开战前' : '');
  txt(
    'reset-copy',
    s.canRetryWave
      ? '重试将恢复开战前的布防、生命和金币。重新开始将清空整局。'
      : '重新开始将清空整局。要保留当前布防，请选择继续游戏。',
  );
  resume = !s.paused;
  if (resume) game.togglePause();
  resetDialog.showModal();
});
resetDialog.onclose = () => {
  if (resume && game.getState().paused) game.togglePause();
};
click('continue', () => resetDialog.close());
click('resetNow', () => {
  resume = false;
  resetDialog.close();
  restart();
});
function retry() {
  if (!game.retryWave()) return;
  resume = false;
  resetDialog.close();
  result.close();
  scene.fx = [];
  cancel();
  oldNotice = '';
}
click('retry', retry);
click('replay', retry);
click('btn-end-restart', restart);
click('help', () => {
  helpPaused = !game.getState().paused;
  if (helpPaused) game.togglePause();
  guide.showModal();
});
guide.onclose = () => {
  if (helpPaused) game.togglePause();
};
click('close-help', () => guide.close());
result.oncancel = (e) => e.preventDefault();
function zoom(n: number) {
  scene.zoom = Math.max(0.72, Math.min(1.55, scene.zoom * n));
  scene.orbit();
  closePopup();
}
click('zoom-in', () => zoom(1.1));
click('zoom-out', () => zoom(1 / 1.1));
click('center', () => scene.resetCamera());
canvas.onwheel = (e) => {
  e.preventDefault();
  zoom(e.deltaY > 0 ? 0.93 : 1.075);
};
canvas.oncontextmenu = (e) => e.preventDefault();
let drag = false,
  moved = 0;
canvas.onpointerdown = (e) => {
  if (e.button === 2) {
    closePopup();
    drag = true;
    moved = 0;
    canvas.setPointerCapture(e.pointerId);
    game.setHoverCell(null);
    return;
  }
  if (e.button !== 0) return;
  oldNotice = '';
  mapClick(e);
};
canvas.onpointermove = (e) => {
  if (drag) {
    moved += Math.abs(e.movementX) + Math.abs(e.movementY);
    scene.angle -= e.movementX * 0.008;
    scene.pitch = Math.max(0.58, Math.min(1.43, scene.pitch + e.movementY * 0.006));
    scene.orbit();
  } else if (!pending && !managing)
    game.setHoverCell(armed || !game.getState().selectedTowerId ? scene.pick(e) : null);
};
canvas.onpointerleave = () => {
  if (!pending) game.setHoverCell(null);
};
canvas.onpointerup = () => {
  if (drag && moved < 4) cancel();
  drag = false;
};
canvas.onpointercancel = () => {
  drag = false;
};
window.onkeydown = (e) => {
  if (resetDialog.open || guide.open || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return;
  const k = e.key.toLowerCase();
  if (k === 'r') {
    if (result.open) restart();
    else el('restart').click();
    return;
  }
  if (result.open) return;
  if (k === ' ') {
    e.preventDefault();
    const s = game.getState();
    if (s.paused || s.phase === 'wave') game.togglePause();
    else launch();
  } else if (k === 'escape') cancel();
  else if (k === 'u') upgrade();
  else if (k === 'x') sell();
  else if (k === 'p') game.togglePause();
  else if (k === 'c') scene.resetCamera();
  else if (k === 'm') el('sound').click();
  else if (k === '?') el('help').click();
  else if (/^[1-4]$/.test(k)) choose(families[+k - 1].id);
};
const active = (id: string, b: boolean) => el(id).classList.toggle('on', b);
function hud(s: State) {
  const playing = s.phase === 'wave',
    done = s.phase === 'victory' || s.phase === 'defeat';
  const w = CONFIG.waves[Math.min(9, playing || done ? s.wave - 1 : s.wave)];
  txt('wave', String(w.wave).padStart(2, '0'));
  txt(
    'phase',
    s.paused
      ? '已暂停'
      : done
        ? '已结束'
        : playing
          ? pending
            ? '慢速布防'
            : '剩余 ' + s.pending + ' 敌'
          : '准备中',
  );
  txt('incoming', w.groups.map((g) => names[g.type] + ' ×' + g.count).join('　'));
  html(
    'track',
    CONFIG.waves
      .map((v) => (v.wave < w.wave ? '<i class="done"></i>' : v === w ? '<i class="now"></i>' : '<i></i>'))
      .join(''),
  );
  txt('life', s.lives);
  txt('gold', s.gold);
  txt('kills', s.kills);
  txt('path', '行军路线　' + s.pathLength + ' 格');
  txt('quantity', '已建 ' + s.towers.length + ' 座');
  const t = s.towers.find((t) => t.id === s.selectedTowerId);
  for (const f of families) {
    active(f.id, !t && armed && s.selectedFamily === f.id);
    el(f.id).classList.toggle('poor', f.cost > s.gold);
  }
  const spec = CONFIG.towers[t?.family || s.selectedFamily];
  const l = spec.levels[(t?.level || 1) - 1];
  el('actions').hidden = !t;
  el('hint').hidden = !!t;
  if (done && (pending || managing)) closePopup();
  renderPopup(s, t);
  el('undo').hidden = s.undoId === null || !!pending || managing || armed;
  txt('tower', t ? spec.label + '　Lv.' + t.level : armed || pending ? spec.label : '战场提示');
  txt(
    'info',
    t ? '击杀 ' + t.kills + '  ·  伤害 ' + t.totalDamage : armed ? '[ ' + spec.hotkey + ' ]' : '1 – 4',
  );
  txt(
    'attr',
    !t && !armed && !pending
      ? '点空地选塔 · 点已建塔升级或出售'
      : `攻击 ${l.damage}　射程 ${l.range}　攻速 ${l.fireRate}/秒`,
  );
  txt('hint', armed || pending ? notes[spec.id] : '点金矿采集 +35 金 · 点敌人集火');
  if (t) {
    for (const k in priorities) active(k, k === t.targetPriority);
    txt(
      'btn-sell-tower',
      (confirmSale ? '确认出售 +' : '出售 +') + Math.floor(t.totalSpent * CONFIG.economy.sellRefundRate),
    );
    txt('btn-upgrade-tower', t.level === 2 ? '已满级' : '升级 −' + spec.upgradeCost);
    disable('btn-upgrade-tower', t.level === 2 || s.gold < spec.upgradeCost);
  }
  for (const n of [1, 2, 4]) active('btn-speed-' + n, n === s.speed);
  active('btn-autowave', s.autoWave);
  active('pause', s.paused);
  if (el('pause').dataset.on !== String(s.paused)) {
    el('pause').dataset.on = String(s.paused);
    html('pause', icon(s.paused ? 'play' : 'pause'));
  }
  disable('btn-wave', playing || s.paused || done);
  txt(
    'btn-wave',
    s.paused ? '已暂停  /  P 继续' : playing ? '第 ' + s.wave + ' 波交战中' : '▶　开始第 ' + w.wave + ' 波',
  );
  if (oldNotice !== s.lastNotice) {
    oldNotice = s.lastNotice;
    expires = performance.now() + 2500;
    txt('notice', s.lastNotice);
    el('notice').classList.toggle('error', s.lastNoticeError);
  }
  if (
    performance.now() > expires ||
    (armed && !s.lastNoticeError) ||
    (!s.wave && !s.towers.length && !s.lastNoticeError)
  ) {
    txt('notice', hintFor(s));
    el('notice').classList.remove('error');
  }
  el('notice').hidden =
    !!pending ||
    managing ||
    done ||
    (playing && performance.now() > expires && !armed && !s.focusId && s.oreTarget === null);
  if (s.paused && !guide.open && !resetDialog.open) {
    txt('notice', '已暂停 · 仍可布防，按 P 或点击 ▶ 继续');
    el('notice').hidden = !!pending || managing;
  }
  if (done && !result.open) {
    el('replay').hidden = !s.canRetryWave;
    txt('replay', s.canRetryWave ? '重试第 ' + s.retryWaveNumber + ' 波' : '');
    txt('end-title', s.phase.toUpperCase());
    const stars = s.lives === 20 ? 3 : s.lives >= 10 ? 2 : s.lives ? 1 : 0;
    txt('stars', '★'.repeat(stars) + '☆'.repeat(3 - stars));
    txt(
      'rank',
      stars === 3
        ? '完美防守'
        : stars === 2
          ? '零漏敌可获得三星'
          : stars === 1
            ? '保住 10 点生命可获得两星'
            : '试试把寒霜和迫击炮放在同一弯道',
    );
    txt('income', '采矿收入  +' + s.oreIncome + ' 金');
    txt('end-wave', s.wave + ' / ' + s.totalWaves);
    txt('end-gold', s.goldEarned);
    for (const k of ['lives', 'kills', 'leaked', 'score'] as const) txt('end-' + k, s[k]);
    result.showModal();
  }
}
Object.defineProperty(window, '__GAME_DEBUG__', {
  value: Object.freeze({
    getState: () => game.getState(),
    getGridCellScreenPos: (x: number, z: number) => scene.cell(x, z),
  }),
});
scene.app.on('update', (dt: number) => {
  scene.armed = armed;
  game.step(pending ? dt * 0.25 : dt);
  const s = game.getState();
  scene.draw(s, dt);
  hud(s);
  game.frameCount++;
});
