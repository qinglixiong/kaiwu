# Repository archive

> 状态：archived / 只保留来源代码与静态资料；不是现行平台架构。

本目录只保留旧平台（15-System / 83-Layer 时代）的源码与静态资源，作用是给 `platform/**` 的能力资产提供 provenance（拷源码来源）证据：`platform/frontend/*/manifest.json` 的 `provenance` 直接指向这里的文件。它不参与运行时，也不是项目模板。

## 规则（由 `platform/tools/check-docs.ts` 强制）

1. 本目录只允许 `README.md` 一份 Markdown。任何其它 `.md` 出现在 `archive/` 下，文档门禁直接失败。
2. 旧设计文档、施工回执、验收报告已于 2026-12-28 从工作区移除，需要时用 Git 历史查：`git log -- archive/`。
3. 不得在此新增任何文件；能力资产只能把这里当来源记录，不得把它当运行时代码或默认上下文。
4. 删除或移动这里的源码前，必须先确认没有 `provenance`、生成器、测试、模板、CI 或已拷入的消费者还指向它。

## Current authority

现行架构与治理入口在 `platform/governance/architecture/`（目标架构、仓库目录与模块职责、架构与治理索引），决策在 accepted ADR，规则在 `platform/governance/standards/implementation-rules.md`。历史目录码、MJS-only 假设与固定产品布局都不是新开发要求。
