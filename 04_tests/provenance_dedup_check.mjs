import fs from 'node:fs';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const read = (p) => fs.readFileSync(path.resolve(root, p), 'utf8');
const json = (p) => JSON.parse(read(p));
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const cfg = '/src/config/bastiongrid_pc.json';
const projects = ['02_starter_project', '03_reference_solution'];
const raw = read(projects[1] + cfg);
const hash = sha(raw);
function signature(c) {
  const keys = (k) => Object.keys(k || {}).sort();
  const rules = {
    grid: c.grid,
    arena: keys(c.arena),
    player: keys(c.player),
    towers: keys(c.towers),
    enemies: keys(c.enemies),
    waveGroups: c.waves?.map((w) => w.groups?.map((g) => [g.type, g.count]) || keys(w)),
  };
  return sha(JSON.stringify(rules));
}
function record(p) {
  const text = read(p),
    c = JSON.parse(text);
  return { gameId: c.gameId, sha256: sha(text), signature: signature(c) };
}
// Frozen fingerprints make the same comparison possible on isolated CI workers.
const snapshot = '04_tests/peer_fingerprints.json';
const peers = json(snapshot);
const extra = process.argv.indexOf('--peer');
if (extra !== -1) peers.push(record(path.resolve(process.argv[extra + 1])));
const sig = signature(JSON.parse(raw));
const report = {
  gameId: JSON.parse(raw).gameId,
  config_sha256: hash,
  gameplay_signature: sig,
  starter_config_matches: sha(read(projects[0] + cfg)) === hash,
  gpl_violations: [],
  external_url_violations: [],
  secret_violations: [],
  privacy_flags: [],
  peers,
  sibling_repos_checked: peers.length,
  unique: peers.length > 0 && peers.every((p) => p.sha256 !== hash && p.signature !== sig),
  checked_at: new Date().toISOString(),
};
for (const p of projects) {
  for (const [pkg, meta] of Object.entries(json(p + '/package-lock.json').packages)) {
    if (/\b(?:A|L)?GPL/i.test(meta.license || '')) report.gpl_violations.push([p, pkg]);
  }
}
function check(folder) {
  for (const ent of fs.readdirSync(path.join(root, folder), { withFileTypes: true })) {
    if (['dist', 'node_modules', '.git', 'licenses'].includes(ent.name)) continue;
    const file = path.join(folder, ent.name);
    if (ent.isDirectory()) {
      check(file);
      continue;
    }
    if (
      !/\.(ts|js|mjs|css|html|md|json|yml)$/.test(file) ||
      /package-lock|provenance_report|BastionGrid-06573.html/.test(file)
    )
      continue;
    const s = read(file);
    if (/\.(ts|js|css|html)$/.test(file) && /https?:\/\//i.test(s)) report.external_url_violations.push(file);
    if (/(?:sk-|gh[op]_|ch_live_|github_pat_)[a-z0-9_-]{16,}|BEGIN (?:OPENSSH |RSA )?PRIVATE KEY/i.test(s))
      report.secret_violations.push(file);
    if (/(?:\/Users\/|\/home\/)[\w.-]+\/|[\w.+-]+@[\w.-]+\.[a-z]{2,}/i.test(s))
      report.privacy_flags.push(file);
  }
}
check('');
const out = JSON.stringify(report, null, 2) + '\n';
fs.writeFileSync(path.join(root, '04_tests/provenance_report.json'), out);
console.log(out);
if (
  process.argv.includes('--strict') &&
  (!report.unique ||
    !report.starter_config_matches ||
    report.gpl_violations.length ||
    report.external_url_violations.length ||
    report.secret_violations.length ||
    report.privacy_flags.length)
)
  process.exitCode = 1;
