// Differential check against a FIFO breadth-first search, independent of A* scoring.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(new URL('../03_reference_solution/package.json', import.meta.url));
const ts = require('typescript');
const code = readFileSync(new URL('../03_reference_solution/src/core/astar.ts', import.meta.url), 'utf8');
const js = ts.transpileModule(code, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ES2022 },
}).outputText;
const { findShortestPath, checkPlacementPathSafety } = await import(
  'data:text/javascript;base64,' + Buffer.from(js).toString('base64')
);
const start = [0, 4],
  finish = [11, 4];
function oracle(blocked) {
  const seen = new Set(['0,4']);
  const q = [[0, 4, 1]];
  for (const [x, z, d] of q) {
    if (x === 11 && z === 4) return d;
    for (const [a, b] of [
      [x, z + 1],
      [x, z - 1],
      [x + 1, z],
      [x - 1, z],
    ]) {
      const k = [a, b].join();
      if (a < 0 || b < 0 || a >= 12 || b >= 9 || blocked.has(k) || seen.has(k)) continue;
      seen.add(k);
      q.push([a, b, d + 1]);
    }
  }
  return 0;
}
let seed = 20261226,
  disconnected = 0;
for (let n = 0; n < 1000; n++) {
  const blocked = new Set();
  for (let i = 0; i < 108; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    if (seed / 2 ** 32 < ((n % 6) + 1) / 12) blocked.add([i % 12, Math.floor(i / 12)].join());
  }
  blocked.delete(start.join());
  blocked.delete(finish.join());
  const path = findShortestPath(12, 9, blocked, start, finish);
  const length = oracle(blocked);
  assert.equal(path?.length || 0, length);
  if (!path) {
    disconnected++;
    continue;
  }
  assert.deepEqual(path[0], start);
  assert.deepEqual(path.at(-1), finish);
  for (const [i, [x, z]] of path.entries()) {
    assert(!blocked.has([x, z].join()));
    if (i) assert.equal(Math.abs(x - path[i - 1][0]) + Math.abs(z - path[i - 1][1]), 1);
  }
}
// Occupying (1,0) leaves the main route free but isolates a live unit at (0,0).
const occupied = new Set(['0,1']);
assert(checkPlacementPathSafety(12, 9, occupied, [1, 0], start, finish, []));
assert.equal(checkPlacementPathSafety(12, 9, occupied, [1, 0], start, finish, [[0, 0]]), null);
assert.deepEqual([...occupied], ['0,1']);
console.log(
  JSON.stringify({
    cases: 1000,
    reachable: 1000 - disconnected,
    disconnected,
    isolated_enemy_rejected: true,
  }),
);
