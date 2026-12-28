# 来源、许可与可复核范围

本题源自 Clawhunt #06573（订单 #15585）对 PlayCanvas 专家塔防开发题的委托。题目设定、实现、测试及图像为本项目内容。沿用本项目 [原版 b4672b5](https://github.com/Stephen-Wiggins/b2-15585-playcanvas-tower-defense-benchmark/tree/b4672b53172cf0245bbdc308a8d7e21cf3916772) 的起始骨架、A*、基础战斗规则、合成音效和部分测试结构，保留根目录 MIT 声明。赤岩场景、程序化网格、界面、平衡配置和新增测试由本次 AI 辅助开发完成。版本渊源不代表原仓库已发布本版。

| 范围 | 来源与授权 |
|---|---|
| 两个工程的自有源码、测试、构建与 CI | 本项目贡献者，见根目录 LICENSE（MIT） |
| 两份关卡 JSON、程序生成的几何与音效、图标、题面与自有文档、评分表、截图、项目实测报告 | 本项目自有内容按 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 提供 |
| PlayCanvas 2.25.0 与 @types/webxr | npm 锁文件中的上游发行包。MIT，见 docs/licenses/PlayCanvas.txt、WebXR-types.txt |
| Vite 6.4.6、TypeScript 5.9.3 和 Playwright 1.66.1 | 上游开发依赖，分别见 docs/licenses/Vite.md、TypeScript.txt、Playwright.txt。两份 package-lock.json 记录精确来源与完整性 |
| 离线 HTML | 04_tests/offline.mjs 从参考工程构建并内嵌本项目及 PlayCanvas 许可。无外部字体、模型、纹理或音频请求 |

对于本项目自有内容，允许平台和采购方复制、修改、再分发并用于 AI 模型训练、微调、评测、智能体测试和衍生改写。第三方组件保留上游许可及署名。本项目使用系统字体，不分发字体文件。音效使用 Web Audio 振荡器生成。

## 核查边界

`node 04_tests/provenance_dedup_check.mjs --strict` 对齐配置 SHA-256，检查两份锁文件许可标识、运行源码外链、常见凭证和个人路径模式。静态规则无法识别所有隐私信息。实际交付不含账号、订单原文、群聊记录或生产数据。

同类项目对照范围为本机可用的另一套 B2 配置 CyberMetro Strike #15571。peer_fingerprints.json 仅保留配置摘要和规则结构摘要，便于在 CI 复核，与全网查重无关。可附加 `--peer 文件路径` 另测其他配置；unique 只对已列样本有效。
