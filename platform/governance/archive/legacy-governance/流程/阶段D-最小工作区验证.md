# 阶段 D · 最小工作区工具落地与验证

> 状态：**DONE**（E0 机器证据）
> 交付：`tooling/workspace/workspace.mjs`、`workspace.config.schema.json`、`workspace.config.example.json`、`README.md`、`tests/workspace.test.mjs`；独立产品 CI 模板 `templates/independent-product.ci.yml`。
> 依据：`ADR-0069` §2.3、总施工令 §8 / §14。

## 一、契约与安全边界

- 配置契约 `kaiwu.workspace-config/1`：仅存 `id`、`kind(platform|product)`、`path`、`start`、`description`、`current`；仅登记已有独立 Git checkout，拒绝凭证样式字符串，不解析 shell（启动命令按空白拆分为 argv）。
- 公开模板 `workspace.config.example.json` 不含私有仓库地址与个人凭证；真实配置放本地或私有位置。
- `remove` 只改工作区配置，绝不删除磁盘仓库；`add` 不改 Git 远端；产品源码零改动，工作区不是产品运行时依赖。

## 二、真实端到端验证（平台 + 独立 storefront checkout）

临时工作区：`/tmp/kaiwu-ws-demo-...`，登记 `platform/kaiwu` → 本仓根目录与 `products/storefront` → 仓库外独立 checkout（含 `server.mjs`、`AGENTS.md`、`assets/` 等整目录副本）。

| 命令 | 结果 | 证据要点 |
|---|---|---|
| `node workspace.mjs --config <cfg> list` | 退出码 0 | 列出 2 个登记仓库与 `*` 当前项目标记 |
| `node workspace.mjs --config <cfg> status` | 退出码 0 | 平台分支 `work/architecture-realignment` + 变更计数；产品 Git 状态独立显示 |
| `node workspace.mjs --config <cfg> platform` | 退出码 0 | 输出平台入口路径与默认开发命令 `node 启动.mjs` |
| `node workspace.mjs --config <cfg> use products/storefront` | 退出码 0 | 仅更新配置 `current`，未触碰产品仓库 |
| `node workspace.mjs --config <cfg> start --duration=1200` | 退出码 0 | `[storefront] 独立服务已启动：http://127.0.0.1:5198/`，数据文件落在独立 checkout 的 `.data/`，到期自动停止 |
| `node workspace.mjs --config <cfg> remove products/storefront` | 退出码 0 | 输出磁盘仓库路径并确认未删除；`test -f .../server.mjs` 通过 |

回归测试：`node --test tooling/workspace/tests/*.test.mjs` → **6 pass / 0 fail**（含契约校验、list/status/use/add/remove/platform、引用守卫、子进程 `--duration` 启动停止）。

## 三、非运行时依赖证明

- 独立 `start` 在仓库外目录执行 `node server.mjs`，启动日志仅引用独立 checkout 内的 `.data/storefront.json`；无任何 `platform/`、`#platform/`、`启动.mjs`、`shell.config.mjs` 参与。
- 阶段 F 的独立 checkout `build/check/test/start` 全绿进一步证明产品不依赖工作区或平台主仓库。
