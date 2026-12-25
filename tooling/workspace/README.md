# Kaiwu 多仓库开发工作区（tooling/workspace）

> 状态：lightweight local coordinator / 本地开发期工具。
> 依据：ADR-0071、ADR-0073、ADR-0075。
> 工作区不拥有产品源码、不改 Git 远端、不删除产品、不成为产品运行时依赖。

## 职责

- 登记多个独立 Git checkout 的本地路径；
- 识别当前项目并展示 Git 状态；
- 按登记命令启动项目；
- 为 AI 提供当前项目上下文入口；
- 协调平台与产品仓库的本地开发，不合并仓库或共享产品数据。

产品离开工作区后必须仍可独立安装、类型检查、构建、测试、运行和部署。

## 配置契约

`workspace.config.json` 符合 `workspace.config.schema.json`（`schema: kaiwu.workspace-config/1`）；示例为 `workspace.config.example.json`。配置只记录项目 ID、kind、checkout path、可选 start argv 和描述；不存放凭据、秘密或生产配置。

项目的物理目录和运行时由项目自己决定。工作区不得强制 `frontend/backend/contracts` 等固定目录，也不得把 Node 工具链运行环境当作产品生产运行时。

## 当前命令

```bash
node tooling/workspace/workspace.mjs list
node tooling/workspace/workspace.mjs status
node tooling/workspace/workspace.mjs use <id>
node tooling/workspace/workspace.mjs start [id] [--duration <ms>]
node tooling/workspace/workspace.mjs add <id> <path> [--kind platform|product] [--start "命令"]
node tooling/workspace/workspace.mjs remove <id>
node tooling/workspace/workspace.mjs platform [--start]
```

所有命令支持 `--config <path>`。`start` 的参数必须作为 argv 安全执行，不经 shell 字符串解释。`remove` 只从登记移除，不删除磁盘仓库。

## 当前工程状态

CLI 和测试仍包含第一方 MJS 源码，按 ADR-0073 迁移；不得新增 MJS 实现。配置 Schema 和命令行为必须通过 clean-checkout 测试验证。

## 验证

```bash
node --test tooling/workspace/tests/*.test.mjs
```

测试文件仍是第一方 MJS 迁移对象。修改后应验证多个独立 checkout、缺失路径、无效配置、启动超时、进程退出和路径/命令安全；不得通过读取产品仓库之外的隐式全局状态让项目运行。
