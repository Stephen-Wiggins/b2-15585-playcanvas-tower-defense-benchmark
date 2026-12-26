# BastionGrid 3D — Agent 试玩指南（`AGENT_PLAYTEST_GUIDE.md`）

## 1. 启动方式
- 默认确定性种子入口：`http://127.0.0.1:4185/?seed=20261226`
- 启动前按 `02_starter_project/SETUP_ENV.md` 执行 `npm ci && npm run build && npm run preview`。

## 2. 键位与交互说明
- **鼠标左键点击 3D 棋盘格**：在道路两侧高台建造当前所选炮塔（悬停时预览合法/禁建幽灵块与射程环；深色石板固定道路禁止建造且不可改道）；点击已建炮塔则选中并在底部栏展示属性、战绩（击杀/累计伤害）、4 档索敌策略（先锋/最强/残血/最近）、`升级`、`取消` 与 `拆除 (+70%)` 按钮；再次点击当前高亮塔卡、按 `Esc` 或右键单击可随时取消选中。
- **鼠标右键拖拽旋转 / `Shift`+左键或中键拖拽平移 / 滚轮缩放 / `[C]`**：3D 轨道旋转、视角平移、缩放与一键复位默认俯视视角。
- **底部炮塔栏 / 数字键 `1`–`4`**：切换 `Rapid` (`50g`) / `Laser` (`75g`) / `Frost` (`65g`) / `Splash` (`85g`)。
- **`Space` / `Start Wave`**：开始下一波；`Auto: ON/OFF` 切换波间自动开波；`1x / 2x / 4x` 切换推演速度。
- **`U`**：升级选中炮塔至 Lv.2；**`X` / `Backspace`**：拆除选中炮塔并返还 `floor(0.7 * totalSpent)` 金币；**`R` / `Restart`**：全盘清零重置。

## 3. 专家难度通关建议
1. **拐角交叉火力**：围绕固定 20 格 S 形石板路的内弯袋口（如 `(4,3)`、`(4,4)`、`(6,5)`、`(7,5)`）集中布置防御塔，单塔可覆盖多段直道与转弯路段。
2. **冰冻协同（Frost + Laser/Splash）**：先在中路交汇处部署 `Cryo Pylon (Frost)` 挂 `chilled` 减速与 `+35%` 易伤印记，再配合 `Prism Lance (Laser)` 点杀 Boss 与 `Mortar Bastion (Splash)` 清理集群疾跑怪。

## 4. 只读调试状态契约
- `window.__GAME_DEBUG__.getState()`：返回完整棋盘、波次、生命、金币、路径长度、塔与敌人状态及 `lastNoticeError`。
- `window.__GAME_DEBUG__.getGridCellScreenPos(gx, gz)`：返回 `(gx, gz)` 中心在当前视口上的真实像素坐标 `(x, y)`，供视觉 Agent 直接执行 `mouse.click(x, y)`。
