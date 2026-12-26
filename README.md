# BastionGrid 3D — PlayCanvas 2.25 Tower Defense Benchmark (B2)

面向 **PlayCanvas `2.25.0`** 引擎的 3D 塔防工程开发题目与可复现参考实现：在 `12 × 9` 立体网格固定 20 格蜿蜒石板路线两侧构筑协同防线，部署四类炮塔并升级至 Lv.2 抵御 10 波敌军与 Wave 10 Boss。

## 目录结构
- `01_spec/`：`original_prompt.md`（`REQ-01..REQ-05`）、`design_revisions.md`（设计改版记录）、`ai_dev_trace.md`（AI 开发轨迹）
- `02_starter_project/`：PlayCanvas 2.25 干净起始工程骨架 + `bastiongrid_pc.json` + `.nvmrc` + `SETUP_ENV.md`
- `03_reference_solution/`：完整可玩参考成品（TypeScript 5 + Vite 6 + PlayCanvas 2.25.0 + Web Audio 合成音效）
- `04_tests/`：`verify_e2e.mjs`（正反 Playwright 自动化验收与 `req_coverage.json`）及 `provenance_dedup_check.mjs`（许可证/无外链/查重核验）
- `05_agent_playtest/`：`AGENT_PLAYTEST_GUIDE.md`、`agent_rubric.json` 与 `playtest_feedback.md`
- `docs/screenshots/`：无头 Chromium 实机渲染验证截图

## 快速运行与复现验收
```bash
npm ci --prefix 03_reference_solution && npm run --prefix 03_reference_solution typecheck && npm run --prefix 03_reference_solution build
npm ci --prefix 02_starter_project && npm run --prefix 02_starter_project typecheck && npm run --prefix 02_starter_project build
! node 04_tests/verify_e2e.mjs --target 02_starter_project --seed 20261226
node 04_tests/verify_e2e.mjs --target 03_reference_solution --seed 20261226 --strict --report 04_tests/req_coverage.json
node 04_tests/provenance_dedup_check.mjs --strict
```
