import './styles.css';
import { CONFIG, GameEngine } from './core/GameEngine';
import { PlayCanvasScene } from './render/PlayCanvasScene';
import type { GameStateSnapshot, TowerFamily } from './types';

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
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
const btnEndRestart = document.getElementById('btn-end-restart') as HTMLButtonElement;
const speedButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('.btn.speed'));
const towerCards = Array.from(document.querySelectorAll<HTMLButtonElement>('.tower-card'));

let lastInspectorKey = '';

function renderHud(): void {
  const s = engine.getState();
  seedBadge.textContent = `seed: ${s.seed}`;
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
  const inspectorKey = sel ? `${sel.id}:${sel.level}:${s.gold}` : `none:${s.selectedFamily}`;
  if (inspectorKey !== lastInspectorKey) {
    lastInspectorKey = inspectorKey;
    if (sel) {
      const spec = CONFIG.towers[sel.family];
      const lvl = spec.levels[sel.level - 1];
      const refund = Math.floor(sel.totalSpent * CONFIG.economy.sellRefundRate);
      inspectorBody.innerHTML = `
        <div><strong>#${sel.id} ${spec.label}</strong> (Lv.${sel.level}) · 位置 (${sel.gx},${sel.gz})</div>
        <div>伤害 ${lvl.damage} · 射程 ${lvl.range} · 射速 ${lvl.fireRate}/s</div>
        <div>累计投入 ${sel.totalSpent}g · 拆除返还 <strong>${refund}g</strong></div>
        <div class="inspector-actions">
          <button id="btn-upgrade-tower" class="btn primary" ${sel.level >= 2 ? 'disabled' : ''}>
            ${sel.level >= 2 ? '已满级' : `升级 Lv.2 (${spec.upgradeCost}g)`}
          </button>
          <button id="btn-sell-tower" class="btn danger">拆除 (+${refund}g)</button>
        </div>
      `;
      document.getElementById('btn-upgrade-tower')?.addEventListener('click', () => {
        engine.upgradeSelectedTower();
      });
      document.getElementById('btn-sell-tower')?.addEventListener('click', () => {
        engine.sellSelectedTower();
      });
    } else {
      const spec = CONFIG.towers[s.selectedFamily];
      const lvl = spec.levels[0];
      inspectorBody.innerHTML = `
        <div>当前选择：<strong>${spec.label}</strong> (${spec.cost}g)</div>
        <div>基础伤害 ${lvl.damage} · 射程 ${lvl.range} · 射速 ${lvl.fireRate}/s</div>
        <p class="hint" style="margin-top:6px;">点击 3D 网格空地建塔；禁止完全封死从 (0,4) 到 (11,4) 的路径。</p>
      `;
    }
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

canvas.addEventListener('click', (ev) => {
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
  } else if (ev.key.toLowerCase() === 'r') {
    engine.restart();
  }
});

window.__GAME_DEBUG__ = {
  getState: () => engine.getState(),
  getGridCellScreenPos: (gx: number, gz: number) => scene.getGridCellScreenPos(gx, gz)
};

requestAnimationFrame(renderHud);
