# 从干净环境复现

用 Node.js 20（实测 20.20.2），npm 和可运行 WebGL 2 的 Chromium。首装需要下载 npm 依赖和浏览器。运行游戏无需登录、远端服务或桌面引擎。两个工程各自包含 .nvmrc、package-lock.json 和同一份关卡配置。

## 启动

从根目录执行。将 02_starter_project 换成 03_reference_solution 可启动参考成品。

```sh
npm ci --prefix 02_starter_project
npm run --prefix 02_starter_project dev
```

访问 Vite 提示的本地地址，可在末尾添加 `?seed=20261226`。默认种子也是 20261226。骨架只渲染网格，玩法待实现。运行环境锁定 PlayCanvas 2.25.0、TypeScript 5.9.3、Vite 6.4.6、Playwright 1.66.1。

## 双工程复现与验收

在仓库根目录使用 Bash 或 zsh 执行。Linux 首次安装浏览器可将 install chromium 换成 install --with-deps chromium。

```sh
set -e
for p in 02_starter_project 03_reference_solution; do
  npm ci --prefix "$p"
  npm run --prefix "$p" typecheck
  npm run --prefix "$p" build
done
(cd 03_reference_solution && npx playwright install chromium)
node 04_tests/path_oracle.mjs
node 04_tests/negative.mjs
node 04_tests/verify_e2e.mjs --target 03_reference_solution --seed 20261226 --strict --report 04_tests/req_coverage.json
node 04_tests/provenance_dedup_check.mjs --strict
node 04_tests/offline.mjs
```

- negative.mjs 执行同一脚本并指定起始工程。只有页面正常加载、无报错且初始路径为零时，才认定预期失败成立。缺少浏览器、构建失败等情况会报错。
- 正例临时启动 Vite 预览，自动选择空闲端口。采用 Chromium 无头模式，参数包括 `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --enable-webgl --ignore-gpu-blocklist`。macOS 未装配套 Chromium 时可使用本机 Chrome。软件渲染只在本地测试页使用。
- 测试依次写入逐条验收报告和 docs/screenshots。通过时 all_passed 为 true。若失败，以控制台异常与退出码为准，历史报告不代表该轮结果。CI 在 .github/workflows/ci.yml 配置。
- 最后一行把本地构建、CSS 和许可文本内嵌到根目录 HTML。修改源码后须先重新 build，再执行该命令。
