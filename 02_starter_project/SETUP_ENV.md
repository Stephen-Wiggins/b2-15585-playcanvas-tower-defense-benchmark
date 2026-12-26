# BastionGrid 3D — 干净环境安装与运行指南 (`SETUP_ENV.md`)

## 1. 环境前置条件
- **Node.js**: `20 LTS` 或 `22 LTS`（仓内 `.nvmrc` 为 `20`，`engines.node >= 20.0.0`）
- **引擎依赖**: `playcanvas@2.25.0` (MIT)、`vite@6` (MIT)、`typescript@5.8` (Apache-2.0)、`playwright@1.52+` (Apache-2.0) —— 全量锁入 `package-lock.json`，**无需 PlayCanvas 线上账号、零商用引擎桌面客户端、零联网资产**。
- **无头 WebGL 渲染参数**: Chromium 启动参数开启 `--use-gl=angle --use-angle=swiftshader --enable-webgl --ignore-gpu-blocklist`，可在纯 Linux CI / 无独立显卡环境稳定渲染 PlayCanvas WebGL 帧。

## 2. 本地与 CI 标准命令
```bash
# 1) 验证参考成品构建
npm ci --prefix 03_reference_solution
npm run --prefix 03_reference_solution typecheck
npm run --prefix 03_reference_solution build

# 2) 验证起始骨架构建
npm ci --prefix 02_starter_project
npm run --prefix 02_starter_project typecheck
npm run --prefix 02_starter_project build

# 3) 正反自动化 E2E（起始工程预期 FAIL；参考成品必须 5/5 PASS）
! node 04_tests/verify_e2e.mjs --target 02_starter_project --seed 20261226
node 04_tests/verify_e2e.mjs --target 03_reference_solution --seed 20261226 --strict --report 04_tests/req_coverage.json

# 4) 来源许可证、PII 与跨仓查重核验
node 04_tests/provenance_dedup_check.mjs --strict
```
