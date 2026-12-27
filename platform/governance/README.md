# Kaiwu 治理与知识入口

本目录保存平台当前有效的架构、工程标准、决策与按需知识；它不参与产品运行时。历史材料不在仓库内保留副本，由 Git 历史承接（`git log -- <path>`、`git show <commit>:<path>`）。

## 当前入口

- [架构与治理索引](architecture/架构与治理索引.md)：按主题找到唯一 owner（人工导航）。
- [主题权威登记表](architecture/authority-registry.json)：每个架构主题的唯一现行权威（机读唯一源，`node kaiwu.ts control-plane --task "<任务>"` 按需检索）。
- [目标架构](architecture/Kaiwu目标架构.md)：Kaiwu 的目标、系统边界、架构原则和 AI 协作模型。
- [目录职责地图](architecture/仓库目录与模块职责.md)：平台仓库的简要地图；真实实现优先于静态目录描述。
- [工程标准](standards/README.md)：可复用的工程约束（含[实现规则](standards/implementation-rules.md)、[文档规范](standards/文档规范.md)）。
- [ADR 索引](decisions/README.md)：现行重大决策；历史决策用 Git 追溯。
- [AI 研发流程](workflows/AI研发流程.md)：风险分级 T0–T4 的最小实施、验证和交付闭环。
- [能力资产使用与升级](workflows/能力资产使用与升级.md)：通过 Kaiwu CLI 显式发现、安装、升级和退出能力。
- [Skills](skills/README.md)：仅在专业任务需要时加载。

## 目录职责

| 目录 | 职责 |
|---|---|
| `architecture/` | 当前架构和目录地图（固定文件清单） |
| `standards/` | 长期工程规则与机器可读标准 |
| `decisions/` | 现行 ADR 决策记录 |
| `workflows/` | 最小研发闭环与能力资产操作指南 |
| `skills/` | 按需专业知识 |

## 维护原则

- 每项当前规则只有一个完整 owner；其他入口只链接。机器可验证事实由源码、Schema、manifest、配置和测试承载，不复制进 Markdown。
- 默认不落盘：对话、任务计划、施工/验收过程不写成仓库文档；需要时用提交信息、PR 描述和 Git 历史承接。
- 不建任务卡、交付报告、台账、阶段证据、审计快照、历史副本或重复索引；没有明确读者、实际用途和维护责任的文档不创建。
- 允许的文件清单由 `platform/tools/check-docs.ts` 强制；新增文档前先删除或合并同等体量内容。完整规则见[文档规范](standards/文档规范.md)。
