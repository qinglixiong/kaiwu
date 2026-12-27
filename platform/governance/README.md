# Kaiwu 治理与知识入口

本目录提供平台当前有效知识的入口，并保留可追溯的历史证据与归档资料；它不参与产品运行时。

## 当前权威

- [AI 开发控制面协议](ai/控制面协议.md)：任何任务的第一入口（`node kaiwu.ts control-plane`）。
- [主题权威登记表](architecture/authority-registry.json)：每个架构主题的唯一现行权威（机读唯一源）。
- [目标架构](architecture/Kaiwu目标架构.md)：Kaiwu 的目标、系统边界、架构原则和 AI 协作模型。
- [架构索引](architecture/架构与治理索引.md)：按主题找到唯一 owner（人工导航，以登记表为准）。
- [目录职责地图](architecture/仓库目录与模块职责.md)：平台仓库的简要地图；真实实现优先于静态目录描述。
- [ADR 索引](decisions/README.md)：重大决策及其历史关系。
- [工程标准](standards/README.md)：可复用的工程约束。
- [文档规范](standards/文档规范.md)：文档创建、维护和退出规则。
- [AI 上下文路由](ai/加载协议.md)：任务如何选择最小必要上下文。
- [研发流程](workflows/统一AI研发施工验证与交付流程目标版.md)：风险相称的实施、验证和交付闭环。
- [Skills](skills/README.md)：仅在专业任务需要时加载。

## 目录职责

| 目录 | 职责 |
|---|---|
| `architecture/` | 当前架构和目录地图 |
| `standards/` | 长期工程规则 |
| `decisions/` | ADR 决策记录 |
| `ai/`、`workflows/` | AI 上下文路由与最小研发闭环 |
| `skills/` | 按需专业知识 |
| `evidence/` | 有追溯价值的事实证据 |
| `archive/` | 历史规则、旧设计和历史资料 |

## 维护原则

每项当前规则只有一个完整 owner；其他入口只链接。机器可验证事实优先由源码、Schema、manifest、配置和测试承载。没有明确读者、实际用途和维护责任的文档不创建。

历史 ADR、旧规范、阶段回执、旧 Skill 和审计记录保持原样，不因新架构出现而逐份加 banner、改状态、补说明、补链接或重写。需要改变当前规则时，更新当前 owner 或新增 ADR；不篡改历史原件。

不建立长期逐文件审查台账、重复索引或无消费者模板。一次性审查与迁移记录完成后不成为日常工作流。
