# AI 开发轨迹日志（`01_spec/ai_dev_trace.md`）

1. **阶段 1 — 需求分解与基准契约固化**：解析 `REQ-01..REQ-05`、`bastiongrid_pc.json`（单源配置表）与只读 `window.__GAME_DEBUG__` 坐标映射接口，确保桌面与无头 Chromium 使用完全一致的 3D 射线拾取（`CameraComponent.screenToWorld` + `y=0` 平面求交）进行建塔与选塔，避免绕开 UI 的作弊式状态修改。
2. **阶段 2 — 起始骨架与参考成品分离构建**：先完成 `02_starter_project` 最小可编译 PlayCanvas 3D 网格壳体，再在 `03_reference_solution` 拆出 `core/astar.ts`、`core/rng.ts`、`core/GameEngine.ts`、`audio/SynthAudio.ts`、`render/PlayCanvasScene.ts` 与 `main.ts`。
3. **阶段 3 — TypeScript 严格编译与 PlayCanvas 2.25 适配**：处理 `GameConfig` JSON 字面量类型收窄与 `ShotVisualEvent` 分支收窄，完成 `tsc --noEmit` 与 Vite 6 生产打包。
4. **阶段 4 — 正反 Playwright 闭环与实机视觉查验**：在 SwiftShader 无头 WebGL 下先确认 `02_starter_project` 严格失败，再对 `03_reference_solution` 执行 1x/4x 对比、A* 堵路拦截、70% 卖塔、全 10 波 `VICTORY`、`DEFEAT` 终局与 `Restart` 全量清盘。
