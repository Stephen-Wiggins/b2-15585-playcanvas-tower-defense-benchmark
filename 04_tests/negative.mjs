import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
const r = spawnSync(
  process.execPath,
  [
    fileURLToPath(new URL('./verify_e2e.mjs', import.meta.url)),
    '--target',
    '02_starter_project',
    '--seed',
    '20261226',
  ],
  { encoding: 'utf8' },
);
console.log(r.stdout + r.stderr);
assert.equal(r.status, 1);
assert.match(r.stderr, /EXPECTED_STARTER_FAILURE: REQ-01 pathLength=0, expected 12/);
console.log('Negative control verified');
