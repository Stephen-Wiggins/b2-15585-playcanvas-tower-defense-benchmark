import { Geometry } from './Geometry';
import { SeededRng } from '../core/rng';
import { CONFIG } from '../core/GameEngine';
import type { EnemyType, TowerFamily } from '../types';
const ink = '#253042',
  iron = '#4f6072',
  white = '#e3e6d9',
  gold = '#ffbf31';
export function canyon() {
  const g = new Geometry(),
    rng = new SeededRng(6573),
    rand = () => rng.next();
  const b = g.solid.bind(g);
  b(0, -3, 0, 80, 1, 80, '#b56344');
  // Wind-cut sandstone shelf and two sediment seams
  b(0, -2.1, 0, 15, 0.72, 11.5, '#a55038', 4, 0.98);
  b(0, -1.39, 0, 14.7, 0.23, 11.3, '#f7a452', 4, 1.01);
  b(0, -1.16, 0, 14.85, 0.9, 11.42, '#d26e40', 4, 1.025);
  b(0, -0.27, 0, 15.26, 0.095, 11.74, '#f9ae60');
  function stack(x: number, z: number, r: number, base: number, h: number) {
    const n = 6 + Math.floor(rand() * 3),
      a = rand(),
      d = r * (0.68 + rand() * 0.5);
    let y = base;
    for (const [frac, c] of [
      [0.37, '#ab4934'],
      [0.12, '#e57745'],
      [0.39, '#cd5832'],
      [0.12, '#f89a54'],
    ] as const) {
      b(x, y, z, r, h * frac, d, c, n, 0.95, a, 0.05 * r);
      x += 0.05 * r;
      r *= 0.97;
      y += h * frac;
    }
  }
  function cactus(x: number, z: number, h: number, y = -0.18) {
    const c = rand() > 0.5 ? '#3d9267' : '#659636';
    b(x, y, z, h * 0.21, h, h * 0.21, c, 8, 0.83);
    for (const s of [-1, 1]) {
      const Y = y + (0.39 + s * 0.12) * h;
      b(x + s * h * 0.13, Y, z, h * 0.36, 0.14 * h, 0.14 * h, c);
      b(x + s * h * 0.26, Y + 0.11 * h, z, 0.14 * h, h * (0.17 + rand() * 0.2), 0.14 * h, c, 6, 0.8);
    }
  }
  for (let i = 0; i < 190; i++) {
    const x = rand() * 34 - 17,
      z = rand() * 26 - 13;
    if (Math.abs(x) < 8.3 && Math.abs(z) < 6.65) continue;
    stack(x, z, 1 + rand() * 3.7, -2, rand() * (z > 4 ? 1.65 : 3.7) + 0.15);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 15; i++) {
      const x = i - 7,
        z = s * (5.69 + rand() * 0.6);
      stack(x, z, 1 + rand(), -2, 1.62 + rand() * (s < 0 ? 1.3 : 0.23));
      if (i % 4 === 2) cactus(x, 5.14 * s, 0.48 + rand() * 0.65);
    }
    for (let i = 0; i < 10; i++) {
      const x = s * (7.2 + rand() * 0.55),
        z = i - 4.55;
      stack(x, z, 1 + rand() * 1.2, -2, 1.65 + rand() * 1.35);
      if (i % 3 === 1) cactus(6.65 * s, z, 0.52 + rand() * 0.63);
    }
  }
  for (let i = 0; i < 430; i++) {
    const x = rand() * 15 - 7.5,
      z = rand() * 11.6 - 5.8;
    if (Math.abs(x) < 6.23 && Math.abs(z) < 4.75) continue;
    const r = 0.045 + rand() ** 4 * 0.38;
    b(x, -0.18, z, r, r * 0.57, r * 0.83, rand() > 0.4 ? '#dc793e' : '#ffd47b', 6, 0.64, rand());
    if (rand() < 0.12)
      for (let j = -1; j <= 1; j++)
        b(x + j * 0.05, -0.18, z, 0.1, rand() * 0.23 + 0.15, 0.11, '#a0ad39', 5, 0.05, 0, j * 0.13);
  }
  // Inlaid steel frame and recessed tile seams
  b(0, -0.2, 0, 12.42, 0.16, 9.42, ink);
  b(0, -0.05, 0, 12.1, 0.025, 9.1, '#b88762');
  for (let i = 0; i < 12; i++)
    for (let j = 0; j < 9; j++) {
      const x = i - 5.5,
        z = j - 4;
      const c = ['#e8bd86', '#eac08a', '#e5b681', '#ebc18f'][Math.floor(rand() * 4)];
      b(x, -0.04, z, 0.986, 0.04, 0.986, c, 4, 0.98);
      for (let k = 0; k < 5; k++)
        b(
          x + rand() * 0.8 - 0.4,
          0.001,
          z + rand() * 0.8 - 0.4,
          0.03 + rand() * 0.06,
          0.001,
          0.026,
          rand() > 0.5 ? '#f4ce99' : '#e9b97f',
          5,
        );
      for (const s of [-1, 1]) b(x + 0.408 * s, 0.001, z + 0.408 * s, 0.042, 0.002, 0.042, '#c59669', 6);
    }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 12; i++) b(i - 5.5, -0.04, 4.617 * s, 0.94, 0.1, 0.15, i % 3 === 0 ? gold : iron);
    for (let i = 0; i < 9; i++) b(6.11 * s, -0.04, i - 4, 0.15, 0.1, 0.95, i % 3 === 0 ? gold : iron);
    for (const t of [-1, 1]) {
      b(6.09 * s, -0.12, 4.61 * t, 0.46, 0.28, 0.46, ink, 8);
      b(6.09 * s, 0.161, 4.61 * t, 0.31, 0.052, 0.31, gold, 8);
    }
  }
  for (const s of [-1, 1]) {
    const x = 5.5 * s,
      c = s < 0 ? '#f14126' : '#008fe5';
    b(x, 0.005, 0, 1, 0.14, 1, ink, 8);
    b(x, 0.15, 0, 0.95, 0.085, 0.95, c, 8);
    b(x, 0.24, 0, 0.85, 0.1, 0.85, iron, 8);
    if (s < 0) {
      b(x - 0.18, 0.28, 0, 0.27, 0.91, 0.83, '#9e1027');
      for (const z of [-0.24, 0, 0.24]) b(x - 0.18, 1.303, z, 0.275, 0.042, 0.101, gold, 4, 1, 0.35);
      for (const t of [-1, 1]) {
        b(x, 0.27, 0.41 * t, 0.39, 1.05, 0.204, ink);
        b(x + 0.025, 0.4, 0.41 * t, 0.4, 0.58, 0.222, c);
        b(x + 0.12, 0.43, 0.309 * t, 0.12, 0.73, 0.054, '#ffdd75');
        b(x, 1.32, 0.41 * t, 0.32, 0.1, 0.21, c);
      }
      b(x - 0.04, 1.13, 0, 0.45, 0.16, 0.97, ink);
      b(x - 0.04, 1.29, 0, 0.29, 0.035, 0.58, c);
      for (let i = 0; i < 3; i++) b(x + 0.02, 0.43 + i * 0.22, 0, 0.055, 0.07, 0.52, '#ff6525');
    } else {
      for (let i = 0; i < 4; i++) {
        const a = (i * Math.PI) / 2;
        b(x + 0.37 * Math.cos(a), 0.25, 0.37 * Math.sin(a), 0.18, 0.35, 0.18, white, 6, 0.68);
      }
      g.ring(x, 0.367, 0, 0.42, 0.085, '#4dffff');
    }
  }
  return g;
}

export function tower(f: TowerFamily, l: number) {
  const g = new Geometry(),
    b = g.solid.bind(g),
    c = CONFIG.towers[f].color;
  b(0.105, -0.01, 0.065, 1.04, 0.01, 0.9, '#b47749', 10);
  b(0, 0, 0, 0.89, 0.13, 0.89, ink, 10);
  b(0, 0.13, 0, 0.83, 0.1, 0.83, l === 2 ? gold : c, 10, 0.93);
  b(0, 0.23, 0, 0.78, 0.12, 0.78, white, 10, 0.83);
  b(0, 0.35, 0, 0.61, 0.085, 0.61, iron, 10);
  if (l === 2) {
    g.ring(0, 0.15, 0, 0.51, 0.032, gold, 24);
    for (const z of [-0.3, 0.3]) b(0, 0.3, z, 0.21, 0.18, 0.16, gold);
  }
  if (f === 'frost') {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      b(0.31 * Math.sin(a), 0.36, 0.31 * Math.cos(a), 0.135, 0.36, 0.135, ink, 6, 0.57);
      b(0.31 * Math.sin(a), 0.73, 0.31 * Math.cos(a), 0.102, 0.1, 0.102, c, 6, 0.6);
    }
    b(0, 0.43, 0, 0.09, 0.39, 0.09, c, 6, 5);
    b(0, 0.82, 0, 0.45, 0.43, 0.45, '#52ffed', 6, 0);
    g.ring(0, 0.93, 0, 0.39, 0.031, '#adffed');
  } else if (f === 'laser') {
    b(0, 0.395, 0, 0.52, 0.29, 0.52, ink, 8, 0.72);
    b(0, 0.68, 0, 0.35, 0.26, 0.35, c, 6, 0.93);
    for (const i of [-1, 1]) {
      b(i * 0.224, 0.51, 0, 0.14, 0.51, 0.27, c, 4, 0.67, 0, -i * 0.041);
      b(i * 0.224, 0.53, 0.145, 0.06, 0.32, 0.05, white);
    }
    b(0, 0.93, 0, 0.32, 0.22, 0.32, '#ffb6db', 6, 0);
  } else {
    b(0, 0.425, 0, 0.58, 0.29, 0.48, c, 4, 0.94);
    b(0, 0.72, -0.05, 0.42, 0.052, 0.31, white);
    b(0, 0.773, -0.05, 0.315, 0.024, 0.21, c);
    for (const s of [-1, 1]) {
      b(s * 0.31, 0.45, 0, 0.12, 0.27, 0.43, ink);
      b(s * 0.323, 0.72, 0, 0.105, 0.04, 0.37, c);
    }
    if (f === 'rapid') {
      for (const s of [-1, 1]) {
        b(s * 0.13, 0.51, 0.354, 0.136, 0.13, 0.59, ink);
        b(s * 0.13, 0.497, 0.584, 0.174, 0.16, 0.16, iron);
        b(s * 0.13, 0.54, 0.669, 0.092, 0.074, 0.015, gold);
      }
    } else {
      for (let j = 0; j < 5; j++) b(0, 0.58 + j * 0.09, j * 0.09, 0.36, 0.124, 0.33, j === 3 ? gold : ink, 8);
      b(0, 1.068, 0.36, 0.223, 0.01, 0.24, '#080e1d', 8);
    }
  }
  return g;
}

export function robot(type: EnemyType) {
  const g = new Geometry(),
    b = g.solid.bind(g),
    boss = type === 'boss',
    c = CONFIG.enemies[type].color;
  const wings = type === 'shielded',
    heavy = boss || type === 'armored' || type === 'golem';
  b(0.07, -0.021, 0.09, 1.3, 0.04, 1.16, '#724331', 8);
  b(0, 0.17, 0, 0.82, 0.42, 1, ink, 6, 0.86);
  b(0, 0.58, 0, 0.75, 0.24, 0.8, c, 6, 0.78);
  b(0, 0.81, 0, 0.38, 0.065, 0.47, iron);
  b(0, 0.41, 0.42, 0.5, 0.12, 0.095, '#ff3824');
  for (const s of [-1, 1]) {
    b(0.44 * s, wings ? 0.59 : 0.08, 0, wings ? 0.39 : 0.28, wings ? 0.12 : 0.38, 1.03, heavy ? iron : ink);
    b(0.44 * s, wings ? 0.72 : 0.45, 0, 0.28, 0.14, 0.78, c);
    if (heavy) b(0.32 * s, 0.68, 0.36, 0.16, 0.15, 0.86, ink);
    if (boss) b(0.42 * s, 0.55, -0.34, 0.17, 0.73, 0.17, '#ff7321', 6, 0.5);
  }
  return g;
}

export function mineral() {
  const g = new Geometry(),
    b = g.solid.bind(g),
    x = 0,
    z = 0;
  b(x + 0.155, 0.004, z + 0.038, 1.04, 0.012, 0.87, '#c48c5c', 8);
  b(x + 0.045, 0.016, z, 0.884, 0.006, 0.84, '#995b3a', 8);
  for (const [dx, dz, r, h] of [
    [-0.12, -0.1, 0.68, 0.79],
    [0.19, 0.13, 0.51, 0.48],
    [-0.24, 0.26, 0.29, 0.25],
    [0.28, -0.26, 0.3, 0.36],
  ]) {
    b(x + dx, 0.018, z + dz, r, h * 0.8, r, '#844634', 6, 0.8, 0.5, 0.06);
    b(x + dx + 0.06, h * 0.8, z + dz, r * 0.86, h * 0.22, r * 0.86, '#c16b43', 6, 0.8, 0.5);
  }

  b(0.11, 0.45, 0.06, 0.22, 0.39, 0.22, '#ffac0a', 5, 0.91, 0.3, 0.13);
  b(0.24, 0.84, 0.06, 0.204, 0.125, 0.204, '#fff073', 5, 0, 0.3, 0.04);
  b(-0.23, 0.35, 0.2, 0.18, 0.25, 0.18, '#ffc42b', 5, 0.74, 0.3, -0.105);
  b(-0.335, 0.6, 0.2, 0.14, 0.12, 0.14, '#fff6a1', 5, 0, 0.3, -0.03);
  return g;
}
