# BastionGrid 3D — 原始开发需求说明书（B2 PlayCanvas·塔防·专家）

## 0. 项目定位与目标
在单一公开仓库交付面向 **PlayCanvas `2.25.0`** 的完整 3D 塔防工程 benchmark **BastionGrid 3D**：玩家在一张 `12 × 9` 的立体战术网格地面上，围绕固定不变的 20 格蜿蜒石板主道在道路两侧高台建造并升级四系协同炮塔（道路格、出入口与黑曜石障碍禁止建塔，敌军路线不可改道），击退 10 波梯度压测敌军并守卫基地。所有 3D 几何体、材质贴图与音效均由代码程序化生成或 Web Audio 实时合成（配置文件与源码许可透明可追溯）。

---

## 1. 核心功能与工程需求（`REQ-01` .. `REQ-05`）

### `REQ-01` 固定石板路线与道路 / 障碍禁建拦截
- 战场为 `12 × 9` 网格（`spawn = (0, 4)` 入口至 `exit = (11, 4)` 基地），由 `bastiongrid_pc.json` 的 `grid.fixedPath` 定义唯一且不可变更的 20 格蜿蜒行军道路，并在 3D 地面通过深色凹嵌石道与流光导轨清晰标识。
- **禁建与路线不变性**：所有固定道路格、出入口与黑曜石障碍格（`(2,1)` / `(9,7)`）必须 **拒绝建塔**、给出明确错误反馈提示且 **不扣除金币**（`gold` 与 `towers.length` 保持不变）；在道路两侧合法空地建塔或卖塔时，主路线及在场存活敌人的行军路径严格保持固定不变。

### `REQ-02` 四系协同炮塔与升阶经济
- 提供四类特性互补的 3D 炮塔，初始金币 `260`：
  1. **Rapid 速射机炮（`50g`）**：高射速单体动能压制，升级 `55g` 提升攻速与单发伤害。
  2. **Laser 棱镜激光（`75g`）**：中远距离高精度瞬发射线，升级 `85g` 显著提升穿透伤害；攻击 **Frost 冰冻减速状态** 敌人额外造成 `+35%` 协同伤害。
  3. **Frost 寒霜信标（`65g`）**：高频脉冲施加范围减速与「寒霜印记（`chilled`）」，升级 `70g` 扩大减速幅度和持续时间。
  4. **Splash 迫击炮台（`85g`）**：远程范围溅射爆破（对集群敌军高收益，同样享 `+35%` 冰冻协同增伤），升级 `95g` 扩大爆破半径与威力。
- 支持选中任意已建炮塔执行 **2 级升阶**（显示视觉光环与属性强化）或 **折价拆除**：卖塔精准返还 `Math.floor(0.7 * totalSpent)` 金币；支持通过二次点击塔卡、`Esc`、画布右键或取消按钮随时取消当前选中。

### `REQ-03` `1x / 2x / 4x` 倍速与 10 波压测节奏
- 支持运行时无缝切换 `1x`、`2x`、`4x` 推演倍速，并采用固定仿真步长累积器保证高低倍速下移动距离、冷却计时与弹道命中严格一致。
- 共计 **10 波（Wave 1..10）** 递进敌军（包含 Scouts 侦察兵、Sprinters 疾跑体、Troopers 步兵、Armored 重甲单位、Shielded 护盾无人机、Siege 重型攻城体及 Wave 10 Boss 级 Dreadnought），击杀敌人实时发放对应金币并刷新经济面板。

### `REQ-04` 基地生命与胜利 / 失败双终局
- 基地初始生命 `lives = 20`；漏怪抵达终点基地时扣减对应生命值（Boss 扣减 5 点，其余普通单位扣减 1 点）。
- 当 `lives <= 0` 时立即切换至 `DEFEAT` 失败终局；当第 10 波全部敌军出清且 `lives > 0` 时切换至 `VICTORY` 胜利终局。
- 终局结算面板必须准确展示 `wave`、`kills`、`goldEarned`、`leaked` 与综合评分，且与真实运行状态 100% 一致。

### `REQ-05` 干净环境启动、零泄漏与全量重置清盘
- 纯前端 `PlayCanvas 2.25.0` + `TypeScript 5` + `Vite 6` 实现，无外部商用 3D 模型、外部 CDN 资源或第三方版权音视频，支持 `?seed=20261226` 确定性随机种子。
- PlayCanvas 3D 实体（敌人、弹道、光束、冲击波特效）在命中、出界、终局或重开时完整销毁释放；运行全程 `console.error === 0` 且 `pageerror === 0`。
- 点击 **Restart**（或按 `R`）后完整清盘并恢复初始状态：`wave === 0 && towers.length === 0 && lives === 20 && gold === 260 && phase === 'ready'`。

---

## 2. 只读状态探测契约（用于自动化验收与 Agent 试玩）
参考成品与 Agent 测试接口暴露只读 `window.__GAME_DEBUG__`：
- `getState()` 返回 `{ seed, phase, wave, totalWaves, lives, maxLives, gold, totalSpent, goldEarned, kills, leaked, speed, towers, enemies, path, pathLength, lastNotice, frameCount, glBackend }`
- `getGridCellScreenPos(gx, gz)` 通过 PlayCanvas `CameraComponent.worldToScreen()` 实时计算 3D 网格单元在当前画布中的屏幕坐标 `(x, y)`，确保自动化与 Agent 全程经由真实鼠标点击 3D 画布完成交互。
