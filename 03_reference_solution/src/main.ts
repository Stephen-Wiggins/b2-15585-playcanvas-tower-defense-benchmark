import './styles.css';
import { CONFIG, GameEngine, getEffectiveTowerDamage } from './core/GameEngine';
import { PlayCanvasScene } from './render/PlayCanvasScene';
import type { EnemyType, GameStateSnapshot, TargetPriority, TowerFamily } from './types';

declare global {
  interface Window {
    __GAME_DEBUG__?: {
      getState: () => GameStateSnapshot;
      getGridCellScreenPos: (gx: number, gz: number) => { x: number; y: number };
    };
  }
}

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const engine = new GameEngine();
const scene = new PlayCanvasScene(canvas, engine);

const seedBadge = document.getElementById('seed-badge')!;
const wavePreview = document.getElementById('wave-preview')!;
const statLives = document.getElementById('stat-lives')!;
const statGold = document.getElementById('stat-gold')!;
const statKills = document.getElementById('stat-kills')!;
const statPath = document.getElementById('stat-path')!;
const toastEl = document.getElementById('toast')!;
const selectedTowerTag = document.getElementById('selected-tower-tag')!;
const hoverBadge = document.getElementById('hover-badge')!;
const worldToast = document.getElementById('world-toast')!;
const spawnAnchor = document.getElementById('spawn-anchor')!;
const exitAnchor = document.getElementById('exit-anchor')!;
const bossBanner = document.getElementById('boss-banner')!;
const bossHpFill = document.getElementById('boss-hp-fill')!;
const bossHpText = document.getElementById('boss-hp-text')!;
const goldPopups = document.getElementById('gold-popups')!;
const upgradeBadges = document.getElementById('upgrade-badges')!;
const demoSpotCallout = document.getElementById('demo-spot-callout')!;
const howtoStrip = document.getElementById('howto-strip')!;
const waveReadyCallout = document.getElementById('wave-ready-callout')!;
const enemyDebut = document.getElementById('enemy-debut')!;
const guideModal = document.getElementById('guide-modal')!;
const camHelpPopover = document.getElementById('cam-help-popover')!;
const inspectorBody = document.getElementById('inspector-body')!;
const endModal = document.getElementById('end-modal')!;
const endTitle = document.getElementById('end-title')!;
const endHeadline = document.getElementById('end-headline')!;
const endSubtitle = document.getElementById('end-subtitle')!;
const endWave = document.getElementById('end-wave')!;
const endLives = document.getElementById('end-lives')!;
const endKills = document.getElementById('end-kills')!;
const endGold = document.getElementById('end-gold')!;
const endLeaked = document.getElementById('end-leaked')!;
const endScore = document.getElementById('end-score')!;

const btnWave = document.getElementById('btn-wave') as HTMLButtonElement;
const btnAuto = document.getElementById('btn-autowave') as HTMLButtonElement;
const btnCamReset = document.getElementById('btn-cam-reset') as HTMLButtonElement;
const btnGuide = document.getElementById('btn-guide') as HTMLButtonElement;
const btnCloseGuide = document.getElementById('btn-close-guide') as HTMLButtonElement;
const btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
const btnEndRestart = document.getElementById('btn-end-restart') as HTMLButtonElement;
const btnCancelBuild = document.getElementById('btn-cancel-build') as HTMLButtonElement;
const speedGroupEl = document.querySelector('.speed-group')!;
const speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.btn.speed'));
const towerCards = Array.from(document.querySelectorAll<HTMLButtonElement>('.tower-card'));

let lastInspectorKey = '';
let lastMousePos: { x: number; y: number } | null = null;
let worldToastTimer: number | null = null;
let restartConfirmTimer: number | null = null;
let restartConfirmArmed = false;
let lastTrackedEnemies = new Map<number, { x: number; z: number; reward: number }>();
const seenEnemyTypes = new Set<EnemyType>(['scout']);
let debutTimer: number | null = null;

const ENEMY_COUNTER_TIP: Record<EnemyType, string> = {
  scout: '轻型侦察机兵，速射机炮即可清理',
  sprinter: '高速低伏机犬！建【低温冰塔】减速，配激光/迫击享 +35% 暴击',
  trooper: '持宽盾重装步兵，护盾挡前，棱镜激光穿透更佳',
  armored: '重甲履带战车（25% 护甲），请用棱镜激光或破冰集火',
  shielded: '高机动磁盾无人机，低温减速 + 范围溅射有效',
  golem: '熔核巨锤魔像（30% 护甲 · 390血），冰塔减速后双倍集火',
  boss: '无畏领主战舰（1250 血 · 35% 护甲），全塔集火守住终点！'
};

const ENEMY_AVATAR_SVG: Record<EnemyType, string> = {
  scout: '<svg viewBox="0 0 28 28" width="28" height="28"><circle cx="14" cy="11" r="6" fill="#84cc16"/><rect x="10" y="9" width="8" height="3" fill="#e0f2fe"/><path d="M10 17l-2 7M18 17l2 7" stroke="#334155" stroke-width="2.5"/></svg>',
  sprinter: '<svg viewBox="0 0 28 28" width="28" height="28"><path d="M5 16l9-5 9 4-4 5H8z" fill="#facc15"/><circle cx="6" cy="16" r="2.5" fill="#fb923c"/><path d="M10 20l-2 4M19 20l2 4" stroke="#f97316" stroke-width="2"/></svg>',
  trooper: '<svg viewBox="0 0 28 28" width="28" height="28"><rect x="9" y="5" width="10" height="7" rx="2" fill="#334155"/><rect x="11" y="7" width="6" height="2" fill="#38bdf8"/><rect x="5" y="12" width="10" height="11" rx="2" fill="#475569" stroke="#fbbf24" stroke-width="1.2"/><rect x="16" y="13" width="8" height="3" fill="#fb923c"/></svg>',
  armored: '<svg viewBox="0 0 28 28" width="28" height="28"><rect x="4" y="14" width="20" height="8" rx="2" fill="#334155"/><rect x="9" y="8" width="10" height="6" rx="1" fill="#475569"/><rect x="18" y="10" width="8" height="2.5" fill="#fbbf24"/><circle cx="8" cy="20" r="2" fill="#fbbf24"/><circle cx="14" cy="20" r="2" fill="#fbbf24"/><circle cx="20" cy="20" r="2" fill="#fbbf24"/></svg>',
  shielded: '<svg viewBox="0 0 28 28" width="28" height="28"><ellipse cx="14" cy="14" rx="11" ry="7" fill="none" stroke="#22d3ee" stroke-width="2"/><polygon points="14,7 21,14 14,21 7,14" fill="#9333ea"/><line x1="6" y1="6" x2="22" y2="6" stroke="#fbbf24" stroke-width="2"/></svg>',
  golem: '<svg viewBox="0 0 28 28" width="28" height="28"><rect x="7" y="7" width="14" height="15" rx="2" fill="#334155"/><circle cx="14" cy="14" r="3.2" fill="#ef4444"/><rect x="2" y="10" width="5" height="9" rx="1.5" fill="#f97316"/><rect x="21" y="10" width="5" height="9" rx="1.5" fill="#f97316"/></svg>',
  boss: '<svg viewBox="0 0 28 28" width="28" height="28"><polygon points="14,3 25,13 21,23 7,23 3,13" fill="#be123c"/><circle cx="14" cy="15" r="3" fill="#fbbf24"/><rect x="9" y="6" width="10" height="4" fill="#fbbf24"/></svg>'
};

const ENEMY_ZH: Record<EnemyType, string> = {
  scout: '侦察兵',
  sprinter: '疾跑兵',
  trooper: '突击步兵',
  armored: '重甲狂徒',
  shielded: '护盾无人机',
  golem: '攻城魔像',
  boss: '无畏领主'
};

const FAMILY_DETAIL: Record<TowerFamily, string> = {
  rapid: '双联速射动能压制，专克高速突击单位',
  laser: '聚焦棱镜射线点杀，对冰冻目标额外 +35% 伤害',
  frost: '范围低温脉冲减速并附加 +35% 易伤印记',
  splash: '重炮抛物线范围溅射，对冰冻目标额外 +35% 伤害'
};

function renderHud(): void {
  const s = engine.getState();
  seedBadge.textContent = `seed:${s.seed}`;
  wavePreview.textContent = s.upcomingWavePreview;
  statLives.textContent = `${s.lives} / ${s.maxLives}`;
  statGold.textContent = String(s.gold);
  statKills.textContent = String(s.kills);
  statPath.textContent = String(s.pathLength);

  btnAuto.textContent = `自动: ${s.autoWave ? '开' : '关'}`;
  btnAuto.setAttribute('aria-pressed', String(s.autoWave));
  btnWave.disabled = s.phase === 'wave' || s.phase === 'victory' || s.phase === 'defeat';
  speedGroupEl.classList.toggle('subtle', s.wave <= 1 && s.speed === 1 && !s.autoWave);

  // World-space Spawn & Exit Core anchors so new players read map direction instantly
  const [sx, sz] = CONFIG.grid.spawn;
  const [ex, ez] = CONFIG.grid.exit;
  const spawnScreen = scene.getWorldCoordScreenPos(sx + 0.5, 2.55, sz + 0.5);
  const exitScreen = scene.getWorldCoordScreenPos(ex + 0.68, 3.02, ez + 0.5);
  spawnAnchor.style.left = `${spawnScreen.x}px`;
  spawnAnchor.style.top = `${spawnScreen.y}px`;
  exitAnchor.style.left = `${exitScreen.x}px`;
  exitAnchor.style.top = `${exitScreen.y}px`;
  exitAnchor.textContent = `核心 ♥ ${s.lives}`;

  if (s.wave === 0 && s.towers.length === 0) {
    howtoStrip.classList.remove('hidden');
    if (s.selectedFamily === 'frost') {
      howtoStrip.innerHTML = '<span><b>冰塔联动</b> 低温冰塔减速敌军后，再用 <b>激光/迫击炮</b> 攻击可享 <b>+35%</b> 伤害</span>';
    } else {
      howtoStrip.innerHTML = '<span><b>防守目标</b> 守住右侧核心，撑过 10 波 · 敌军沿固定石道行进，请在道路两侧高台布防</span>';
    }
    waveReadyCallout.classList.add('hidden');
    if (s.buildArmed && !s.hoverCell && s.selectedTowerId === null) {
      const demoPos = scene.getWorldCoordScreenPos(4.5, 1.35, 3.5);
      demoSpotCallout.style.left = `${demoPos.x}px`;
      demoSpotCallout.style.top = `${demoPos.y}px`;
      demoSpotCallout.classList.remove('hidden');
    } else {
      demoSpotCallout.classList.add('hidden');
    }
  } else {
    howtoStrip.classList.add('hidden');
    demoSpotCallout.classList.add('hidden');
    waveReadyCallout.classList.toggle('hidden', !(s.wave === 0 && s.towers.length > 0 && s.phase === 'ready'));
  }

  // Floating green "⬆ 升2级" indicator next to affordable Lv.1 towers (CarrotFantasy-style)
  upgradeBadges.innerHTML = '';
  if (s.phase === 'wave' || s.wave > 0) {
    let shownUpg = 0;
    for (const tw of s.towers) {
      if (shownUpg >= 4) break;
      const tSpec = CONFIG.towers[tw.family];
      if (tw.level < 2 && s.gold >= tSpec.upgradeCost && tw.id !== s.selectedTowerId) {
        const up = scene.getWorldCoordScreenPos(tw.gx + 0.5, 1.45, tw.gz + 0.5);
        const badge = document.createElement('div');
        badge.className = 'upg-ready-chip';
        badge.textContent = '⬆ 升2级';
        badge.style.left = `${up.x}px`;
        badge.style.top = `${up.y}px`;
        upgradeBadges.appendChild(badge);
        shownUpg++;
      }
    }
  }

  // First-appearance non-blocking enemy debut banner with counter hint
  if (s.wave === 0 && seenEnemyTypes.size > 1) {
    seenEnemyTypes.clear();
    seenEnemyTypes.add('scout');
  }
  for (const en of s.enemies) {
    if (!seenEnemyTypes.has(en.type)) {
      seenEnemyTypes.add(en.type);
      enemyDebut.innerHTML = `<span class="debut-avatar">${ENEMY_AVATAR_SVG[en.type]}</span><div><b>新兵种登场 · ${ENEMY_ZH[en.type]}</b><br/>${ENEMY_COUNTER_TIP[en.type]}</div>`;
      enemyDebut.classList.remove('hidden');
      if (debutTimer !== null) window.clearTimeout(debutTimer);
      debutTimer = window.setTimeout(() => enemyDebut.classList.add('hidden'), 3600);
      break;
    }
  }

  // Boss HP banner during Wave 10 Dreadnought encounter
  const activeBoss = s.enemies.find((en) => en.type === 'boss');
  if (activeBoss) {
    bossBanner.classList.remove('hidden');
    bossHpFill.style.width = `${Math.max(0, Math.min(100, (activeBoss.hp / activeBoss.maxHp) * 100))}%`;
    bossHpText.textContent = `${activeBoss.hp} / ${activeBoss.maxHp}`;
  } else {
    bossBanner.classList.add('hidden');
  }

  // Floating gold popups when active enemies are killed
  const curEnemies = new Map<number, { x: number; z: number; reward: number }>();
  for (const en of s.enemies) {
    curEnemies.set(en.id, { x: en.x, z: en.z, reward: CONFIG.enemies[en.type].reward });
  }
  if (s.phase === 'wave') {
    for (const [eid, prev] of lastTrackedEnemies) {
      if (!curEnemies.has(eid) && prev.x < CONFIG.grid.cols - 0.6 && goldPopups.childElementCount < 6) {
        const gp = scene.getWorldCoordScreenPos(prev.x, 1.3, prev.z);
        const pop = document.createElement('div');
        pop.className = 'gold-pop';
        pop.textContent = `+${prev.reward}g`;
        pop.style.left = `${gp.x}px`;
        pop.style.top = `${gp.y}px`;
        goldPopups.appendChild(pop);
        window.setTimeout(() => pop.remove(), 750);
      }
    }
  }
  lastTrackedEnemies = curEnemies;

  for (const btn of speedButtons) {
    const sp = Number(btn.dataset.speed);
    btn.classList.toggle('active', sp === s.speed);
  }
  for (const card of towerCards) {
    const family = card.dataset.family as TowerFamily;
    // Do not highlight a build card while inspecting an existing tower or when build mode is canceled
    card.classList.toggle('active', s.buildArmed && family === s.selectedFamily && s.selectedTowerId === null);
    card.classList.toggle('unaffordable', s.gold < CONFIG.towers[family].cost);
  }
  btnCancelBuild.classList.toggle('hidden', !(s.buildArmed && s.selectedTowerId === null));

  if (s.lastNotice && (s.lastNoticeError || s.wave > 0 || s.towers.length > 0)) {
    toastEl.textContent = s.lastNotice;
    toastEl.classList.remove('hidden');
    toastEl.classList.toggle('error', s.lastNoticeError);
  } else {
    toastEl.classList.add('hidden');
  }

  // Cursor-side hover badge: buildable cost check or locked road/obstacle notice
  const isBlockedHoverCell = (hx: number, hz: number): boolean =>
    CONFIG.grid.fixedPath.some(([rx, rz]) => rx === hx && rz === hz) ||
    CONFIG.grid.obstacles.some(([ox, oz]) => ox === hx && oz === hz) ||
    engine.getState().towers.some((t) => t.gx === hx && t.gz === hz);

  if (s.hoverCell && lastMousePos && s.selectedTowerId === null && s.buildArmed) {
    const [hx, hz] = s.hoverCell;
    const buildSpec = CONFIG.towers[s.selectedFamily];
    hoverBadge.classList.remove('hidden', 'warn', 'bad');
    hoverBadge.style.left = `${Math.min(window.innerWidth - 200, lastMousePos.x + 16)}px`;
    hoverBadge.style.top = `${Math.max(58, lastMousePos.y - 26)}px`;
    if (!isBlockedHoverCell(hx, hz)) {
      if (s.gold < buildSpec.cost) {
        hoverBadge.classList.add('warn');
        hoverBadge.textContent = `还差 ${buildSpec.cost - s.gold} 金币`;
      } else {
        hoverBadge.textContent = `可建造 ${buildSpec.label} (-${buildSpec.cost}g)`;
      }
    } else {
      hoverBadge.classList.add('bad');
      hoverBadge.textContent = '固定道路 / 障碍不可建塔';
    }
  } else {
    hoverBadge.classList.add('hidden');
  }

  const sel = s.towers.find((t) => t.id === s.selectedTowerId) ?? null;
  if (sel) {
    const tagPos = scene.getTowerTopScreenPos(sel.gx, sel.gz);
    selectedTowerTag.textContent = `#${sel.id}`;
    selectedTowerTag.style.left = `${tagPos.x}px`;
    selectedTowerTag.style.top = `${tagPos.y}px`;
    selectedTowerTag.classList.remove('hidden');
  } else {
    selectedTowerTag.classList.add('hidden');
  }
  const spec = sel ? CONFIG.towers[sel.family] : CONFIG.towers[s.selectedFamily];
  const canAffordUpgrade = sel ? sel.level < 2 && s.gold >= spec.upgradeCost : false;
  const inspectorKey = sel
    ? `${sel.id}:${sel.level}:${sel.targetPriority}:${canAffordUpgrade}`
    : `none:${s.buildArmed}:${s.selectedFamily}:${s.hoverCell ? s.hoverCell.join(',') : ''}:${s.hoverCanBuild}:${s.pathLength}`;

  if (inspectorKey !== lastInspectorKey) {
    lastInspectorKey = inspectorKey;
    if (sel) {
      const lvl = spec.levels[sel.level - 1];
      const nextLvl = sel.level < 2 ? spec.levels[1] : null;
      const curDmg = Math.round(getEffectiveTowerDamage(sel.family, sel.level));
      const nextDmg = nextLvl ? Math.round(getEffectiveTowerDamage(sel.family, 2)) : null;
      const refund = Math.floor(sel.totalSpent * CONFIG.economy.sellRefundRate);
      const prios: Array<{ id: TargetPriority; label: string }> = [
        { id: 'first', label: '先锋' },
        { id: 'strongest', label: '最强' },
        { id: 'lowest_hp', label: '残血' },
        { id: 'closest', label: '最近' }
      ];
      inspectorBody.innerHTML = `
        <div class="ins-row">
          <div class="ins-upgrade-pair">
            <div class="ins-meta">
              <div><strong>#${sel.id} ${spec.label}</strong> Lv.${sel.level} · 杀 <strong id="ins-kills">${sel.kills}</strong> · 伤 <strong id="ins-dmg">${sel.totalDamage}</strong></div>
              <div class="ins-sub" id="ins-stats-line">伤害 <strong>${curDmg}${nextDmg !== null ? ` → ${nextDmg}` : ''}</strong> · 射程 <strong>${lvl.range}${nextLvl ? ` → ${nextLvl.range}` : ''}</strong></div>
            </div>
            <div class="prio-row">
              ${prios
                .map(
                  (p) =>
                    `<button class="prio-btn ${sel.targetPriority === p.id ? 'active' : ''}" data-prio="${p.id}">${p.label}</button>`
                )
                .join('')}
            </div>
            <button id="btn-upgrade-tower" class="btn primary ins-upg-btn" ${sel.level >= 2 || !canAffordUpgrade ? 'disabled' : ''}>
              ${sel.level >= 2 ? '已满级' : `升级 (${spec.upgradeCost}g) [U]`}
            </button>
          </div>
          <button id="btn-deselect-tower" class="btn ins-cancel-btn" title="取消选中 [Esc]">取消</button>
          <button id="btn-sell-tower" class="btn danger">拆除 (+${refund}g) [X]</button>
        </div>
      `;
      inspectorBody.querySelectorAll<HTMLButtonElement>('.prio-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ok = engine.setTowerPriority(sel.id, btn.dataset.prio as TargetPriority);
          if (ok) scene.triggerPriorityHighlight();
        });
      });
      const upgEl = document.getElementById('btn-upgrade-tower');
      const statsLine = document.getElementById('ins-stats-line');
      upgEl?.addEventListener('mouseenter', () => statsLine?.classList.add('upg-hover'));
      upgEl?.addEventListener('mouseleave', () => statsLine?.classList.remove('upg-hover'));
      upgEl?.addEventListener('click', () => {
        engine.upgradeSelectedTower();
      });
      document.getElementById('btn-deselect-tower')?.addEventListener('click', () => {
        engine.cancelSelection();
      });
      document.getElementById('btn-sell-tower')?.addEventListener('click', () => {
        engine.sellSelectedTower();
      });
    } else if (!s.buildArmed) {
      inspectorBody.innerHTML = `
        <div class="ins-meta">
          <div><strong>未选中炮塔</strong> · 点击场内炮塔查看属性，或点击下方 [1-4] 炮塔卡进入建造</div>
          <div class="ins-sub">提示：再点一次高亮塔卡、按 [Esc] 或右键单击可随时取消选中</div>
        </div>
      `;
    } else {
      const lvl = spec.levels[0];
      const dmg = Math.round(getEffectiveTowerDamage(s.selectedFamily, 1));
      const hoverInfo = s.hoverCell
        ? !isBlockedHoverCell(s.hoverCell[0], s.hoverCell[1])
          ? `悬停 (${s.hoverCell[0]},${s.hoverCell[1]}) · 可在道路旁空地建塔（固定路线 ${s.pathLength} 格）`
          : `悬停 (${s.hoverCell[0]},${s.hoverCell[1]}) · <span style="color:#fda4af">固定道路 / 障碍格不可建塔</span>`
        : FAMILY_DETAIL[s.selectedFamily];
      inspectorBody.innerHTML = `
        <div class="ins-meta">
          <div><strong>${spec.label}</strong> (${spec.cost}g) · 伤害 ${dmg} · 射程 ${lvl.range} · 射速 ${lvl.fireRate}/s</div>
          <div class="ins-sub">${hoverInfo}</div>
        </div>
      `;
    }
  } else if (sel) {
    const kEl = document.getElementById('ins-kills');
    const dEl = document.getElementById('ins-dmg');
    if (kEl) kEl.textContent = String(sel.kills);
    if (dEl) dEl.textContent = String(sel.totalDamage);
  }

  if (s.phase === 'victory' || s.phase === 'defeat') {
    endModal.classList.remove('hidden');
    endTitle.textContent = s.phase === 'victory' ? 'VICTORY' : 'DEFEAT';
    endHeadline.textContent = s.phase === 'victory' ? '防守成功' : '防线失守';
    if (s.phase === 'victory') {
      endSubtitle.textContent = s.leaked === 0 ? `守住 ${s.totalWaves} 波 · 零漏怪` : `守住 ${s.totalWaves} 波 · 漏怪 ${s.leaked} 只`;
    } else {
      const entries = Object.entries(s.leakedByType).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0));
      const top = entries[0];
      const topTxt = top ? `漏过最多：${ENEMY_ZH[top[0] as EnemyType]} ×${top[1]}` : `漏怪 ${s.leaked} 只`;
      endSubtitle.textContent = `第 ${s.wave} 波失守 · ${topTxt}`;
    }
    endWave.textContent = `${s.wave} / ${s.totalWaves}`;
    endLives.textContent = String(s.lives);
    endKills.textContent = String(s.kills);
    endGold.textContent = String(s.goldEarned);
    endLeaked.textContent = String(s.leaked);
    endScore.textContent = String(s.score);
  } else {
    endModal.classList.add('hidden');
  }

  requestAnimationFrame(renderHud);
}

canvas.addEventListener('mousemove', (ev) => {
  lastMousePos = { x: ev.clientX, y: ev.clientY };
  const cell = scene.screenToCell(ev.clientX, ev.clientY);
  engine.setHoverCell(cell);
});

canvas.addEventListener('mouseleave', () => {
  lastMousePos = null;
  engine.setHoverCell(null);
});

canvas.addEventListener('click', (ev) => {
  if (ev.button !== 0 || scene.consumeJustDragged()) return;
  const cell = scene.screenToCell(ev.clientX, ev.clientY);
  if (cell) {
    const res = engine.handleCellClick(cell[0], cell[1]);
    if (res.action === 'build' && res.ok) {
      const pos = scene.getGridCellScreenPos(cell[0], cell[1]);
      const builtSpec = CONFIG.towers[engine.getState().selectedFamily];
      worldToast.textContent = `+ ${builtSpec.label} (-${builtSpec.cost}g)`;
      worldToast.style.left = `${pos.x}px`;
      worldToast.style.top = `${pos.y}px`;
      worldToast.classList.remove('hidden');
      if (worldToastTimer !== null) window.clearTimeout(worldToastTimer);
      worldToastTimer = window.setTimeout(() => worldToast.classList.add('hidden'), 1200);
    }
  } else if (engine.getState().selectedTowerId !== null) {
    engine.selectTower(null);
  }
});

for (const btn of speedButtons) {
  btn.addEventListener('click', () => {
    const sp = Number(btn.dataset.speed) as 1 | 2 | 4;
    engine.setSpeed(sp);
  });
}

for (const card of towerCards) {
  card.addEventListener('click', () => {
    const family = card.dataset.family as TowerFamily;
    const hadTower = engine.getState().selectedTowerId !== null;
    if (hadTower) engine.selectTower(null);
    engine.setSelectedFamily(family, !hadTower);
  });
}

btnCancelBuild.addEventListener('click', () => {
  engine.cancelSelection();
});

btnWave.addEventListener('click', () => {
  engine.startNextWave();
});

btnAuto.addEventListener('click', () => {
  engine.toggleAutoWave();
});

btnCamReset.addEventListener('click', () => {
  scene.resetCamera();
});

btnHelp.addEventListener('click', () => {
  camHelpPopover.classList.toggle('hidden');
});

btnGuide.addEventListener('click', () => {
  guideModal.classList.toggle('hidden');
});

btnCloseGuide.addEventListener('click', () => {
  guideModal.classList.add('hidden');
});

guideModal.addEventListener('click', (ev) => {
  if (ev.target === guideModal) guideModal.classList.add('hidden');
});

btnMute.addEventListener('click', () => {
  const nextMuted = !engine.audio.isMuted();
  engine.audio.setMuted(nextMuted);
  btnMute.textContent = `音效: ${nextMuted ? '关' : '开'}`;
  btnMute.setAttribute('aria-pressed', String(nextMuted));
});

btnRestart.addEventListener('click', () => {
  const s = engine.getState();
  if ((s.wave > 0 || s.towers.length > 0) && !restartConfirmArmed) {
    restartConfirmArmed = true;
    btnRestart.textContent = '确认重开?';
    if (restartConfirmTimer !== null) window.clearTimeout(restartConfirmTimer);
    restartConfirmTimer = window.setTimeout(() => {
      restartConfirmArmed = false;
      btnRestart.textContent = '重开';
    }, 3000);
    return;
  }
  restartConfirmArmed = false;
  btnRestart.textContent = '重开';
  engine.restart();
});

btnEndRestart.addEventListener('click', () => {
  engine.restart();
});

window.addEventListener('keydown', (ev) => {
  if (ev.key === '1') {
    engine.setSelectedFamily('rapid');
    engine.selectTower(null);
  } else if (ev.key === '2') {
    engine.setSelectedFamily('laser');
    engine.selectTower(null);
  } else if (ev.key === '3') {
    engine.setSelectedFamily('frost');
    engine.selectTower(null);
  } else if (ev.key === '4') {
    engine.setSelectedFamily('splash');
    engine.selectTower(null);
  } else if (ev.code === 'Space') {
    ev.preventDefault();
    engine.startNextWave();
  } else if (ev.key.toLowerCase() === 'u') {
    engine.upgradeSelectedTower();
  } else if (ev.key.toLowerCase() === 'x' || ev.key === 'Backspace') {
    engine.sellSelectedTower();
  } else if (ev.key.toLowerCase() === 'c') {
    scene.resetCamera();
  } else if (ev.key === 'Escape') {
    engine.cancelSelection();
  } else if (ev.key.toLowerCase() === 'r') {
    engine.restart();
  }
});

window.__GAME_DEBUG__ = {
  getState: () => engine.getState(),
  getGridCellScreenPos: (gx: number, gz: number) => scene.getGridCellScreenPos(gx, gz)
};

requestAnimationFrame(renderHud);
