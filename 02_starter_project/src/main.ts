import './styles.css';
import * as pc from 'playcanvas';
import config from './config/bastiongrid_pc.json';

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const app = new pc.Application(canvas, {
  graphicsDeviceOptions: { antialias: true, alpha: false, preserveDrawingBuffer: true }
});
app.setCanvasFillMode(pc.FILLMODE_NONE);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.resizeCanvas(canvas.clientWidth || 1280, canvas.clientHeight || 720);

const camera = new pc.Entity('starter-camera');
camera.addComponent('camera', {
  clearColor: new pc.Color(0.05, 0.07, 0.12),
  fov: 42
});
camera.setPosition(0, 21, 16.5);
camera.lookAt(0, 0, 0.4);
app.root.addChild(camera);

const light = new pc.Entity('light');
light.addComponent('light', { type: 'directional', intensity: 1.2 });
light.setEulerAngles(50, 30, 0);
app.root.addChild(light);

// Render empty starter grid only — A*, towers, upgrades, waves & reset are left as TODO for benchmark solvers.
const { cols, rows, cellSize } = config.grid;
const ox = -(cols * cellSize) / 2;
const oz = -(rows * cellSize) / 2;
for (let x = 0; x < cols; x++) {
  for (let z = 0; z < rows; z++) {
    const tile = new pc.Entity(`starter-tile-${x}-${z}`);
    const mat = new pc.StandardMaterial();
    mat.diffuse = new pc.Color(0.11, 0.15, 0.22);
    mat.update();
    tile.addComponent('render', { type: 'box', material: mat });
    tile.setPosition(ox + (x + 0.5) * cellSize, -0.05, oz + (z + 0.5) * cellSize);
    tile.setLocalScale(cellSize * 0.92, 0.1, cellSize * 0.92);
    app.root.addChild(tile);
  }
}

app.start();

// Starter stub debug hook: intentionally incomplete so verify_e2e.mjs fails on starter project.
(window as unknown as { __GAME_DEBUG__: unknown }).__GAME_DEBUG__ = {
  getState: () => ({
    seed: config.seedDefault,
    phase: 'ready',
    wave: 0,
    totalWaves: config.waves.length,
    lives: config.economy.startingLives,
    maxLives: config.economy.startingLives,
    gold: config.economy.startingGold,
    towers: [],
    enemies: [],
    path: [],
    pathLength: 0,
    speed: 1,
    glBackend: app.graphicsDevice.isWebGL2 ? 'playcanvas-webgl2' : 'playcanvas-webgl1'
  }),
  getGridCellScreenPos: () => ({ x: 100, y: 100 })
};
