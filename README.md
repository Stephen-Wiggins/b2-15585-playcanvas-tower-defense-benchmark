# 赤岩防线 · BastionGrid 3D　v2

PlayCanvas 2.25.0 · 专家塔防 · #06573 / #15585

在赤岩峡谷拦下十波装甲车。炮塔可以占用道路，每次部署都会改变敌人的可选路径。把寒霜信标放在入口往右第 5 格，再把激光和迫击炮放在弯道两侧，即可用 225 金建立第一道防线。

![格子选塔和改道预览](docs/screenshots/07_choose.png)

## 在地图上操作

- 点空地选塔。弹窗显示价格和改道后的长度，移到不同塔种上查看射程。弹窗打开时，交战速度降为原来的四分之一。点同一格或 × 取消。
- 点炮塔看升级前后变化，再点升级或两次确认出售。绿色上箭头代表准备阶段有足够金币升级。开波前可全额撤销最后一座尚未升级的新塔。
- 点敌人优先集火，点晶矿让附近炮塔优先采矿，再点一次取消。采矿占用火力，清掉一座矿可得 35 金，还能腾出一格。
- 右上角回转箭头可回到刚才那波开战前。重试会回退整波战果，包括采矿收益。通关保住 20 点生命得三星，10 至 19 点得两星，其余胜局得一星。

## 开始游戏

直接用支持 WebGL 2 的 Chrome 或 Edge 打开根目录的 `BastionGrid-06573.html`。游戏不访问外部资源。若从源码运行，在仓库根目录执行下列命令。

```sh
npm ci --prefix 03_reference_solution
npm run --prefix 03_reference_solution dev
```

也可按 1–4 或点侧栏塔卡先选塔，再点格子建造。每次成功后自动取消快捷建造。空格开波。点塔可调整索敌、升级或拆除。P 可暂停布防，连战开关控制后续波次，右上角问号查看全部操作。首次游玩建议关闭连战。

## 验收入口

| 甲方验收项 | 文件与核验方式 |
|---|---|
| AC1 题目与工程完整 | [原始需求](01_spec/original_prompt.md)、[起始骨架](02_starter_project/)、[运行环境](02_starter_project/SETUP_ENV.md)、[参考成品](03_reference_solution/) |
| AC2 能运行、能通关 | 直接试离线版，或从锁文件构建后按 [复现步骤](02_starter_project/SETUP_ENV.md) 运行 |
| AC3 两种验收方式 | [自动化脚本](04_tests/verify_e2e.mjs) 与 [Agent 试玩指南](05_agent_playtest/AGENT_PLAYTEST_GUIDE.md) |
| AC4 每项有判据 | [逐项实测](04_tests/req_coverage.json) 和 [百分制评分表](05_agent_playtest/agent_rubric.json) 对应 REQ-01 至 REQ-05 |
| AC5 来源和授权 | [来源与授权](PROVENANCE_AND_LICENSE.md)、[许可证](docs/licenses/)、[核查结果](04_tests/provenance_report.json) |

[设计改版记录](01_spec/design_revisions.md) · [AI 开发轨迹](01_spec/ai_dev_trace.md) · [试玩反馈](05_agent_playtest/playtest_feedback.md) · [全部实机截图](docs/screenshots/)

## 验收者须知

向解题模型只提供 01_spec/original_prompt.md 和 02_starter_project。参考解、离线版、通关策略、测试结果和复盘供验收者使用。仅测试自己的实现时，保留 03_reference_solution 中的工具依赖，将另一个构建完毕的同结构项目作为 --target 参数传入。
