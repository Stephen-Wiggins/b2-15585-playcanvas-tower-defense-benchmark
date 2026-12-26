# 实机试玩反馈与视觉验收记录（`05_agent_playtest/playtest_feedback.md`）

## 1. 无头 PlayCanvas WebGL + 真鼠标点击试玩观察
- **渲染后端**：PlayCanvas `2.25.0` 在 SwiftShader 无头 Chromium (`1280×800`) 成功初始化 `playcanvas-webgl2` 上下文，棋盘、A* 路径蓝色信标、四系炮塔与敌人血条渲染稳定清晰。
- **迷宫 A* 实时重算**：建造 `(11,3)`、`(11,5)` 与 `(5,4)` 后最短路径长度立即从 `12` 拉长为 `14`（后续扩展至 `16`）；尝试封死出口格 `(10,4)` 时触发红色错误提示并拒绝扣费，金币完好保留。
- **冰冻协同与 10 波压测**：Cryo Pylon (`Frost`) 施加范围减速（敌人材质切换为冰蓝）后，Prism Lance (`Laser`) 与 Mortar Bastion (`Splash`) 对冰冻目标触发 `+35%` 协同伤害，在 `4x` 倍速与 Lv.2 升级（金色底座皇冠）下稳定守住第 10 波 `Dreadnought` 双 Boss（112 杀、20 命满血 VICTORY）。
- **已修复打磨项**：
  1. 实机截图发现 `1280px` 视口下顶栏 `WAVE 10 / 10`、`LIVES 20 / 20` 曾出现换行；已通过 `.hud-top/.stat/.btn` `white-space: nowrap` 与紧凑间距修正为单行排布。
  2. 移除默认 `/favicon.ico` 缺失导致的浏览器控制台 404，保证全流程 `console.error === 0` 与 `pageerror === 0`。
