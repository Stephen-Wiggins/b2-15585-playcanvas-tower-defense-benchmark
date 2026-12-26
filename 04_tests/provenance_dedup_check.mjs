import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const strict = process.argv.includes('--strict');

function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function walkFiles(dir, out = []) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'dist') continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walkFiles(full, out);
    else out.push(full);
  }
  return out;
}

const refCfg = path.join(ROOT, '03_reference_solution/src/config/bastiongrid_pc.json');
const starterCfg = path.join(ROOT, '02_starter_project/src/config/bastiongrid_pc.json');
const refHash = sha256File(refCfg);
const starterHash = sha256File(starterCfg);
if (refHash !== starterHash) {
  throw new Error(`Config SHA-256 mismatch: reference=${refHash}, starter=${starterHash}`);
}

const lock = JSON.parse(fs.readFileSync(path.join(ROOT, '03_reference_solution/package-lock.json'), 'utf8'));
const gplPkgs = [];
for (const [pkg, meta] of Object.entries(lock.packages || {})) {
  const lic = String(meta.license || '');
  if (/\bGPL\b/i.test(lic) && !/LGPL|MIT|Apache/i.test(lic)) {
    gplPkgs.push({ pkg, lic });
  }
}

const files = walkFiles(ROOT);
const urlViolations = [];
const secretViolations = [];
const textExts = new Set(['.ts', '.js', '.mjs', '.json', '.md', '.html', '.css']);

for (const f of files) {
  if (!textExts.has(path.extname(f))) continue;
  const rel = path.relative(ROOT, f);
  if (rel === '04_tests/provenance_report.json' || rel === '04_tests/req_coverage.json') continue;
  const content = fs.readFileSync(f, 'utf8');
  // Allow SPDX standard license reference URLs only in LICENSE / package-lock.json
  if (rel !== 'LICENSE' && !rel.endsWith('package-lock.json')) {
    const urls = content.match(/https?:\/\/[^\s)"'`]+/g) || [];
    for (const u of urls) {
      if (!u.startsWith('http://127.0.0.1:') && !u.startsWith('https://github.com/Stephen-Wiggins/')) {
        urlViolations.push({ file: rel, url: u });
      }
    }
  }
  if (/sk-[A-Za-z0-9]{20,}|gho_[A-Za-z0-9]{20,}|ch_live_[A-Za-z0-9]{16,}/i.test(content)) {
    secretViolations.push(rel);
  }
}

// Cross-repo uniqueness check against sibling clawhunt repositories if present on disk
const parentDir = path.dirname(ROOT);
const siblingMainHashes = [];
for (const ent of fs.readdirSync(parentDir, { withFileTypes: true })) {
  if (!ent.isDirectory() || !ent.name.startsWith('clawhunt-') || path.join(parentDir, ent.name) === ROOT) continue;
  const siblingCfg = path.join(parentDir, ent.name, '03_reference_solution/src/config/bastiongrid_pc.json');
  if (fs.existsSync(siblingCfg)) {
    siblingMainHashes.push({ repo: ent.name, hash: sha256File(siblingCfg) });
  }
}

const unique = !siblingMainHashes.some((s) => s.hash === refHash);
const report = {
  gameId: 'bastiongrid-3d',
  config_sha256: refHash,
  starter_config_matches: refHash === starterHash,
  gpl_violations: gplPkgs,
  external_url_violations: urlViolations,
  secret_violations: secretViolations,
  sibling_repos_checked: fs.readdirSync(parentDir).filter((n) => n.startsWith('clawhunt-')).length,
  unique,
  checked_at: new Date().toISOString()
};

fs.writeFileSync(path.join(ROOT, '04_tests/provenance_report.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));

if (strict && (!report.starter_config_matches || gplPkgs.length > 0 || urlViolations.length > 0 || secretViolations.length > 0 || !unique)) {
  process.exit(1);
}
