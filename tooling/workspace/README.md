# 可选本地开发工作区助手（tooling/workspace）

零依赖轻量 CLI，是开发者本地管理多个独立 checkout 的可选便利工具。它与 ADR-0071 的项目自治和平台/产品分离方向一致；历史决策背景由 Git 追溯。**只登记独立仓库路径与启动命令，不拥有产品源码、不改 Git 远端、不删产品、不成为产品运行时依赖，也不是所有开发者必须使用的中央控制面。**

## 用户工作区与项目管理（`manager/`）

`manager/` 是面向普通用户与 AI Agent 的统一工作区/项目管理 CLI，由根 `kaiwu.ts` 的 `workspace` / `project` 命令路由。它使用 S03 `kaiwu.workspace/1` 作为工作区内成员的共享 Manifest，并用机器本地层 `.kaiwu/workspace.local.json`（`kaiwu.workspace-local/1`）登记工作区外项目和非 Kaiwu 仓库。设计与完整命令契约见 [仓库目录与模块职责](../../platform/governance/architecture/仓库目录与模块职责.md)。

```bash
node tooling/workspace/manager/cli.ts workspace init ~/Kaiwu --name "My Workspace"
cd ~/Kaiwu
node tooling/workspace/manager/cli.ts project create my-app --title "My App" --template browser-web-app --json
node tooling/workspace/manager/cli.ts workspace status --json
node tooling/workspace/manager/cli.ts workspace discover . --json
```

- 所有命令非交互；`--json` 输出唯一 `kaiwu.cli-result/1` 对象；退出码 `0` 成功、`1` 失败、`2` 参数错误、`3` 冲突。
- 不覆盖已有目录、不删除磁盘项目、不修改 Git 远端、不提交/推送。
- 本目录的旧 `workspace.config.json`（`kaiwu.workspace-config/1`）与 `workspace.ts` 继续可用，不被自动迁移或双写。

## 独立分发（发布包）

`manager/` 与发布包共用同一份用例与命令契约，只替换资源与宿主适配器：

```bash
node tooling/workspace/manager/publish/build.ts --out /tmp/kaiwu-cli-pkg   # 构建（只写 --out）
cd /tmp/kaiwu-cli-pkg && npm pack                                          # 打包
```

- 产物：`lib/`（编译闭包 + 随包 JSON 资源）、`resources/`（`templates/`、`platform/scaffold-profiles/` 按仓库相对路径镜像，`manifest.json` 逐文件 sha256）、`package.json`（`files` 白名单、`bin: kaiwu`）。
- 构建期门禁：相对导入必须闭合在包内、产物不含构建机绝对路径、开发态适配器不进包、资源摘要可重算。
- 发布包不读 cwd、不猜仓库根、不读环境变量；宿主身份为 undefined（安装目录不冒充平台仓库）。
- 验收：`node --test tooling/workspace/tests/cli-package.test.ts`（含仓库外 `npm install` 后 init/create/status 冒烟）。npm 实际发布与包名所有权属单独授权。

## 配置契约

`workspace.config.json` 符合 `workspace.config.schema.json`（`schema: kaiwu.workspace-config/1`）；公开模板见 `workspace.config.example.json`（不含私有仓库地址与凭证，真实配置放本地或私有位置）。每条登记含 `id`、`kind`（`platform|product`）、`path`（相对配置文件目录或绝对路径，须指向已有独立 Git checkout）、可选 `start`（按空白拆分为 argv，不经 shell 解释）与 `description`。

## 命令

```bash
node tooling/workspace/workspace.ts list                          # 列出登记仓库与当前项目
node tooling/workspace/workspace.ts status                        # 显示各仓库 Git 分支与状态
node tooling/workspace/workspace.ts use <id>                      # 指定当前项目（只写配置）
node tooling/workspace/workspace.ts start [id] [--duration <ms>]  # 启动项目；--duration 到期自动停止
node tooling/workspace/workspace.ts add <id> <path> [--kind platform|product] [--start "命令"]
node tooling/workspace/workspace.ts remove <id>                   # 只从登记移除，磁盘仓库不动
node tooling/workspace/workspace.ts platform [--start]            # 进入/启动平台开发入口
```

所有命令支持 `--config <path>` 指定本地配置。

## 独立产品 CI 设计

`tooling/workspace/templates/independent-product.ci.yml` 为零平台依赖的独立产品仓库 CI 模板（build → project gate → unit/e2e tests → start smoke）；相应验收证据已于 2026-12-28 随归档收敛移出仓库，需要追溯时用 Git 历史。

## 回归测试

```bash
node --test tooling/workspace/tests/*.test.ts
```
