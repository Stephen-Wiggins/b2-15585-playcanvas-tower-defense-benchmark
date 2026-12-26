# 来源追溯、版权合规与 AI 训练评测授权声明（`PROVENANCE_AND_LICENSE.md`）

## 1. 许可证矩阵（全仓 MIT + CC0-1.0，零 GPL / 零商业受限资产）
| 路径范围 | 内容说明 | 来源属性 | 许可证 |
| :--- | :--- | :--- | :--- |
| `03_reference_solution/src/**/*.ts`, `index.html`, `styles.css` | BastionGrid 3D PlayCanvas 源码与 UI | 100% 本项目原创手写 | `MIT` |
| `02_starter_project/src/**/*.ts`, `index.html`, `styles.css` | 起始工程骨架 | 100% 本项目原创手写 | `MIT` |
| `03_reference_solution/src/config/bastiongrid_pc.json` & `02_starter_project/...` | 塔防数值、波次、格子拓扑配置 JSON | 100% 本项目原创设计 | `CC0-1.0` |
| `01_spec/*`, `05_agent_playtest/*`, `SETUP_ENV.md`, `docs/screenshots/*` | 需求文档、设计改版、AI 轨迹、试玩 Rubric 与验收截图 | 100% 本项目原创撰写与实机渲染导出 | `CC0-1.0` |
| `04_tests/*.mjs`, `.github/workflows/ci.yml` | Playwright 正反验收脚本、合规查重脚手架与 CI 配置 | 100% 本项目原创脚本 | `MIT` |
| 运行依赖 `playcanvas@2.25.0`, `vite@6`, `typescript@5.8`, `playwright@1.52+` | npm 公共开源包（锁定于 `package-lock.json`） | 上游开源社区（MIT / Apache-2.0） | `MIT` / `Apache-2.0` |

## 2. 程序化材质与合成音频零外链声明
- 全游戏所有 3D 地块、炮塔底座、炮管、晶体、敌方网格、血条及弹道光效均通过 PlayCanvas `2.25.0` 原生基础几何（`box`, `cylinder`, `cone`, `sphere`）与代码化 `StandardMaterial` 构建，**未导入任何外部 `.glb/.fbx/.png` 美术资产**。
- 全部音频反馈由 `SynthAudio.ts` 基于浏览器原生 Web Audio `OscillatorNode` + `GainNode` 实时程序合成，**无任何第三方版权音乐/音效文件**。
- 仓内运行 `node 04_tests/provenance_dedup_check.mjs --strict` 可自动核验：
  1. `02_starter_project` 与 `03_reference_solution` 的 `bastiongrid_pc.json` SHA-256 严格一致；
  2. `package-lock.json` 零 GPL 依赖、源码零外部资源 URL、零 PII/密钥残留；
  3. 与同账号其它基准仓库零重复（`unique: true`）。

## 3. 显式 AI 模型训练、评测与改写授权
权利人显式授权平台方及最终采购方将本仓库全部源码、配置文件、需求文档、测试脚本、设计改版记录、AI 开发轨迹与试玩反馈数据用于 **AI 模型预训练、微调、智能体基准评测、基准重构及衍生物改写加工**。
