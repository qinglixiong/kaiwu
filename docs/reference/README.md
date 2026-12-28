# 参考

> 规范事实的唯一来源是 [`platform/governance/`](../../platform/governance/README.md)；本页只提供索引。

## CLI

两种取得方式，命令与退出码完全一致：

```bash
npm install -g kaiwu-cli     # 独立分发包（自带模板、Profile 与能力资产）
kaiwu --version              # 打印平台版本

node kaiwu.ts --help         # 在平台仓库 checkout 内直接运行（开发态）
```

| 命令 | 用途 |
|---|---|
| `node kaiwu.ts product create --id <id> --title "<标题>" --out <仓库外路径> [--git-init]` | 创建独立产品 |
| `node kaiwu.ts check` | 手动诊断：密钥不入库 + 类型检查（两项，秒级） |
| `node kaiwu.ts verify` | 兼容别名，等价 `check` |
| `node kaiwu.ts capability list\|status\|diff\|add\|upgrade\|uninstall` | 能力资产管理（npm 安装的 `kaiwu` 同样可用） |
| `node kaiwu.ts workspace init\|add\|status\|list` | 本机工作区（容器，不进任何仓库） |
| `node kaiwu.ts project create\|init\|copy\|templates` | 生成独立项目仓库 |
| `node kaiwu.ts context <项目>` | 查看项目上下文入口 |
| `node kaiwu.ts build\|test <项目>` | 独立项目（已登记 id 或目录）构建/测试 |

完整帮助：`node kaiwu.ts --help` 或 `kaiwu --help`。

## 平台版本

平台版本是「资产版本 + 模板版本 + CLI 版本」的聚合，真源为 [`platform/releases/manifest.json`](../../platform/releases/manifest.json)；项目 `.provenance.json` 记录 `platformVersion`。平台改动不会自动进入项目，升级仍走 `capability diff` → `capability upgrade --apply`。

## 目录职责

| 路径 | 职责 |
|---|---|
| `docs/` | 使用者文档入口（overview / getting-started / reference） |
| `platform/governance/` | 唯一正式治理入口：architecture / standards / decisions/adr / workflows / skills |
| `platform/frontend\|backend\|public/` | 可交付能力资产桶：一能力一包，带 manifest、契约、版本、provenance 与测试 |
| `platform/tools/` | 平台工程工具：产品生成、能力安装、资产目录、项目检查、手动诊断（check-all） |
| `templates/` | 创建独立产品使用的项目模板 |
| `tooling/` | 仓库级生态工具：工作区、公共目录、登记模拟器、共享校验 |
| （仓库外）独立项目仓库 | 原 `projects/` 与 `examples/` 已拆为平台仓库之外的独立 Git 仓库，经 `tooling/workspace/workspace.config.json` 登记 |
| `archive/` | 旧平台来源代码与静态资料（能力资产 provenance）；只允许 `README.md` 一份文档 |

完整说明见 [`仓库目录与模块职责.md`](../../platform/governance/architecture/仓库目录与模块职责.md)。

## 能力资产

查看当前能力清单：

```bash
node kaiwu.ts capability list
```

机器可读清单：[`能力资产目录.json`](../../platform/governance/standards/能力资产目录.json)、[`资产版本清单.json`](../../platform/governance/standards/资产版本清单.json)、[`准入定义.json`](../../platform/governance/standards/准入定义.json)。

## 治理文档

- [架构与治理索引](../../platform/governance/architecture/架构与治理索引.md)
- [标准目录](../../platform/governance/standards/README.md)
- [ADR 索引](../../platform/governance/decisions/README.md)
- [AI 研发流程](../../platform/governance/workflows/AI研发流程.md)
- [Skills 目录](../../platform/governance/skills/README.md)
