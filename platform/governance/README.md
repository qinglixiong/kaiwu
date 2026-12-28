# Kaiwu 治理入口

本目录只保存**不可逆的东西**：当前架构边界、工程标准、决策记录与按需知识。它不参与产品运行时，也不定义「活怎么干」——方法层在 [`platform/method/`](../method/ADAPTER.md)。历史材料不在仓库内保留副本，由 Git 历史承接（`git log -- <path>`、`git show <commit>:<path>`）。

## 当前入口

- [架构与治理索引](architecture/架构与治理索引.md)：按主题找到唯一 owner（人工导航）。
- [主题权威登记表](architecture/authority-registry.json)：每个架构主题的唯一现行权威（机读唯一源，`node kaiwu.ts control-plane --task "<任务>"` 按需检索）。
- [目标架构](architecture/Kaiwu目标架构.md)：Kaiwu 的目标、系统边界、架构原则和 AI 协作模型。
- [目录职责地图](architecture/仓库目录与模块职责.md)：平台仓库的简要地图；真实实现优先于静态目录描述。
- [工程标准](standards/README.md)：可复用的工程约束（含[实现规则](standards/implementation-rules.md)、[知识生命周期与文档规范](standards/文档规范.md)）。
- [ADR 索引](decisions/README.md)：现行重大决策；历史决策用 Git 追溯。
- 方法层（入口、剧本、原则）：[`platform/method/kaiwu-mode`](../method/kaiwu-mode/SKILL.md)；[AI 研发流程](workflows/AI研发流程.md) **已退役**，仅作转发。
- [能力资产使用与升级](workflows/能力资产使用与升级.md)：通过 Kaiwu CLI 显式发现、安装、升级和退出能力。

## 目录职责

| 目录 | 职责 |
|---|---|
| `architecture/` | 当前架构和目录地图 |
| `standards/` | 长期工程规则与机器可读标准 |
| `decisions/` | 现行 ADR 决策记录 |
| `workflows/` | KAES 方法主手册与能力资产操作指南 |

## 维护原则

- 每项当前规则只有一个完整 owner；其他入口只链接。机器可验证事实由源码、Schema、manifest、配置和测试承载，不复制进 Markdown。
- 知识状态、默认不落盘与新增/删除规则以[知识生命周期与文档规范](standards/文档规范.md)为唯一 owner；本页只做导航。
- 新增文档不需要白名单审批；`npm run check:docs` 按需运行，只检查入口文档与相对链接。
