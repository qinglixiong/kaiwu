# 参考

> 规范事实的唯一来源是 [`platform/governance/`](../../platform/governance/README.md)；本页只提供索引。

## CLI

| 命令 | 用途 |
|---|---|
| `node kaiwu.ts product create --id <id> --title "<标题>" --out <仓库外路径> [--git-init]` | 创建独立产品 |
| `node kaiwu.ts check [--fast\|--project <id\|路径>\|--files a,b]` | 局部质量门（L0/L1） |
| `node kaiwu.ts verify --integration` | 跨模块/契约集成检查（L2） |
| `node kaiwu.ts verify --full` | 全量验证（L3） |
| `node kaiwu.ts capability list\|status\|diff\|add\|upgrade\|uninstall` | 能力资产管理 |
| `node kaiwu.ts context <项目>` | 查看项目上下文入口 |
| `node kaiwu.ts build\|test <项目>` | 独立项目（已登记 id 或目录）构建/测试 |

完整帮助：`node kaiwu.ts --help`。

## 目录职责

| 路径 | 职责 |
|---|---|
| `docs/` | 使用者文档入口（overview / getting-started / reference） |
| `platform/governance/` | 唯一正式治理入口：architecture / standards / decisions/adr / ai / workflows / skills / evidence |
| `platform/frontend\|backend\|public/` | 可交付能力资产桶：一能力一包，带 manifest、契约、版本、provenance 与测试 |
| `platform/tools/` | 平台工程工具：产品生成、能力安装、资产目录、项目检查、统一门禁链 |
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
- [AI 上下文加载协议](../../platform/governance/ai/加载协议.md)
- [统一 AI 研发流程](../../platform/governance/workflows/统一AI研发施工验证与交付流程目标版.md)
- [Skills 目录](../../platform/governance/skills/README.md)
