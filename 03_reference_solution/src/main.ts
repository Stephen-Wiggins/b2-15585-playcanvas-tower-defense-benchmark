import './styles.css';
import { CONFIG, GameEngine } from './core/GameEngine';
import { PlayCanvasScene } from './render/PlayCanvasScene';
import type { GameStateSnapshot, TargetPriority, TowerFamily } from './types';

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
const statWave = document.getElementById('stat-wave')!;
const statLives = document.getElementById('stat-lives')!;
const statGold = document.getElementById('stat-gold')!;
const statKills = document.getElementById('stat-kills')!;
const statPath = document.getElementById('stat-path')!;
const toastEl = document.getElementById('toast')!;
const inspectorBody = document.getElementById('inspector-body')!;
const endModal = document.getElementById('end-modal')!;
const endTitle = document.getElementById('end-title')!;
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
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
const btnEndRestart = document.getElementById('btn-end-restart') as HTMLButtonElement;
const speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.btn.speed'));
const towerCards = Array.from(document.querySelectorAll<HTMLButtonElement>('.tower-card'));

let lastInspectorKey = '';

function renderHud(): void {
  const s = engine.getState();
  seedBadge.textContent = `seed:${s.seed}`;
  wavePreview.textContent = s.upcomingWavePreview;
  statWave.textContent = `${s.wave} / ${s.totalWaves}`;
  statLives.textContent = `${s.lives} / ${s.maxLives}`;
  statGold.textContent = String(s.gold);
  statKills.textContent = String(s.kills);
  statPath.textContent = String(s.pathLength);

  btnAuto.textContent = `Auto: ${s.autoWave ? 'ON' : 'OFF'}`;
  btnAuto.setAttribute('aria-pressed', String(s.autoWave));
  btnWave.disabled = s.phase === 'wave' || s.phase === 'victory' || s.phase === 'defeat';

  for (const btn of speedButtons) {
    const sp = Number(btn.dataset.speed);
    btn.classList.toggle('active', sp === s.speed);
  }
  for (const card of towerCards) {
    card.classList.toggle('active', card.dataset.family === s.selectedFamily);
  }

  if (s.lastNotice) {
    toastEl.textContent = s.lastNotice;
    toastEl.classList.remove('hidden');
    toastEl.classList.toggle('error', s.lastNoticeError);
  } else {
    toastEl.classList.add('hidden');
  }

  const sel = s.towers.find((t) => t.id === s.selectedTowerId) ?? null;
  const spec = sel ? CONFIG.towers[sel.family] : CONFIG.towers[s.selectedFamily];
  const canAffordUpgrade = sel ? sel.level < 2 && s.gold >= spec.upgradeCost : false;
  const inspectorKey = sel
    ? `${sel.id}:${sel.level}:${sel.targetPriority}:${canAffordUpgrade}`
    : `none:${s.selectedFamily}:${s.hoverCell ? s.hoverCell.join(',') : ''}:${s.hoverCanBuild}`;

  if (inspectorKey !== lastInspectorKey) {
    lastInspectorKey = inspectorKey;
    if (sel) {
      const lvl = spec.levels[sel.level - 1];
      const refund = Math.floor(sel.totalSpent * CONFIG.economy.sellRefundRate);
      const prios: Array<{ id: TargetPriority; label: string }> = [
        { id: 'first', label: '先锋' },
        { id: 'strongest', label: '最强' },
        { id: 'lowest_hp', label: '残血' },
        { id: 'closest', label: '最近' }
      ];
      inspectorBody.innerHTML = `
        <div><strong>#${sel.id} ${spec.label}</strong> (Lv.${sel.level}) · 位置 (${sel.gx},${sel.gz})</div>
        <div>伤害 ${lvl.damage} · 射程 ${lvl.range} · 射速 ${lvl.fireRate}/s</div>
        <div>战绩：击杀 <strong id="ins-kills">${sel.kills}</strong> · 累计伤害 <strong id="ins-dmg">${sel.totalDamage}</strong></div>
        <div>累计投入 ${sel.totalSpent}g · 拆除返还 <strong>${refund}g</strong></div>
        <div class="prio-row">
          ${prios
            .map(
              (p) =>
                `<button class="prio-btn ${sel.targetPriority === p.id ? 'active' : ''}" data-prio="${p.id}">${p.label}</button>`
            )
            .join('')}
        </div>
        <div class="inspector-actions">
          <button id="btn-upgrade-tower" class="btn primary" ${sel.level >= 2 || !canAffordUpgrade ? 'disabled' : ''}>
            ${sel.level >= 2 ? '已满级' : `升级 Lv.2 (${spec.upgradeCost}g)`}
          </button>
          <button id="btn-sell-tower" class="btn danger">拆除 (+${refund}g)</button>
        </div>
      `;
      inspectorBody.querySelectorAll<HTMLButtonElement>('.prio-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          engine.setTowerPriority(sel.id, btn.dataset.prio as TargetPriority);
        });
      });
      document.getElementById('btn-upgrade-tower')?.addEventListener('click', () => {
        engine.upgradeSelectedTower();
      });
      document.getElementById('btn-sell-tower')?.addEventListener('click', () => {
        engine.sellSelectedTower();
      });
    } else {
      const lvl = spec.levels[0];
      const hoverInfo = s.hoverCell
        ? s.previewPath
          ? `悬停 (${s.hoverCell[0]},${s.hoverCell[1]}) · 预演路径 <strong>${s.previewPath.length}</strong> 步`
          : `悬停 (${s.hoverCell[0]},${s.hoverCell[1]}) · <span style="color:#fda4af">不可建造</span>`
        : '悬停网格实时预览 A* 路径改道与射程圈。';
      inspectorBody.innerHTML = `
        <div>当前选择：<strong>${spec.label}</strong> (${spec.cost}g)</div>
        <div>基础伤害 ${lvl.damage} · 射程 ${lvl.range} · 射速 ${lvl.fireRate}/s</div>
        <p class="hint" style="margin-top:6px;">${hoverInfo}</p>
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
    endSubtitle.textContent = s.phase === 'victory' ? '全部 10 波防线坚守成功！' : '基地生命耗尽，防线被突破。';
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
  const cell = scene.screenToCell(ev.clientX, ev.clientY);
  engine.setHoverCell(cell);
});

canvas.addEventListener('mouseleave', () => {
  engine.setHoverCell(null);
});

canvas.addEventListener('click', (ev) => {
  if (ev.button !== 0) return;
  const cell = scene.screenToCell(ev.clientX, ev.clientY);
  if (cell) {
    engine.handleCellClick(cell[0], cell[1]);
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
    engine.setSelectedFamily(card.dataset.family as TowerFamily);
    engine.selectTower(null);
  });
}

btnWave.addEventListener('click', () => {
  engine.startNextWave();
});

btnAuto.addEventListener('click', () => {
  engine.toggleAutoWave();
});

btnCamReset.addEventListener('click', () => {
  scene.resetCamera();
});

btnMute.addEventListener('click', () => {
  const nextMuted = !engine.audio.isMuted();
  engine.audio.setMuted(nextMuted);
  btnMute.textContent = `Audio: ${nextMuted ? 'OFF' : 'ON'}`;
  btnMute.setAttribute('aria-pressed', String(nextMuted));
});

btnRestart.addEventListener('click', () => {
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
  } else if (ev.key.toLowerCase() === 'r') {
    engine.restart();
  }
});

window.__GAME_DEBUG__ = {
  getState: () => engine.getState(),
  getGridCellScreenPos: (gx: number, gz: number) => scene.getGridCellScreenPos(gx, gz)
};

requestAnimationFrame(renderHud);
