# Kaiwu Platform — 平台仓库 AI 指引

平台仓库提供可移植能力、公开契约、产品模板、开发工具和架构知识；它不是所有产品的单体运行时。开始平台任务前先读根目录 [`AGENTS.md`](../AGENTS.md)。

任务分级、角色调用、设计深度与交付要求以 [KAES 方法手册](./governance/workflows/AI研发流程.md) 为准；知识归属与文档纪律以[知识生命周期与文档规范](./governance/standards/文档规范.md)为准。

## 平台边界

- `platform/governance/`：当前架构、标准、ADR、AI 工作方式和按需 Skills。
- `platform/frontend/`、`platform/backend/`、`platform/public/`：可被产品按需消费的能力资产。
- `platform/tools/`：产品创建、能力复制/升级和平台工程工具。
- `templates/`：独立产品起始模板。
- `tooling/`：仓库级开发与协作工具，不是产品运行时依赖。
- 独立产品仓库位于平台仓库之外；原平台内 7 个参考/演示项目与 2 个迁移样板已拆为九个独立 Git 仓库。`tooling/workspace/` 只协调本地 checkout，不拥有产品源码或运行时。

## 设计约束

1. 平台不得依赖产品业务代码；产品运行不得依赖 Kaiwu 平台仓库路径。
2. 产品只消费需要的能力；通过稳定公开契约、独立包或可追溯资产接入。
3. 能力包清楚表达身份、职责、公开面、依赖、运行时、权限/副作用、版本、来源和验证方式。
4. 领域与应用核心保持 headless、runtime-agnostic；数据库、身份、存储、网络、队列和云服务通过 Ports & Adapters 接入。
5. 不强制所有产品采用相同目录、框架、数据库、部署平台或 UI。
6. 第一方手写源码统一使用 TypeScript + ESM，不新增手写 JS/MJS；生成产物和第三方工具要求的配置格式可保留。目标运行时由产品声明。
7. 不新增旧 15/83 层码、层卡或依赖旧路径的消费者。

## 按任务调查

- 能力开发：读取目标能力的 README、manifest、契约、源码、测试和直接消费者。
- 生成器/模板/CI：沿“源定义 → 生成器 → 生成结果 → 消费者 → CI”核对完整链路。
- 架构变更：读取目标架构、直接相关 accepted ADR、标准和受影响代码；不加载全部 ADR。
- 产品任务：进入产品自己的上下文，不默认加载平台全部治理资料。

## 验证与交付

根 `package.json` 是命令真源。默认只跑 `npm run check`（密钥不入库 + 类型检查，约 3 秒），CI 同样只跑这一步；`npm test`、`npm run check:docs`、`npm run contracts:check` 与项目检查按改动范围在本地显式调用。交付说明改动、未验证项、风险与回滚即可。
