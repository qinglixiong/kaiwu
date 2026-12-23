<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# data · 数据与持久化

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/data` |
| Domain | data-integration |
| Owner | `group:platform/data` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 仓储、ORM、缓存、读模型、迁移与多源持久化 |

## 适用场景（whenToUse）

- 需要仓储、ORM、缓存、读模型、事件存储或本地 JSON 文件持久化
- 数据迁移与多源持久化接入

## 不适用场景（whenNotToUse）

- 不持久化任何状态的纯前端页面
- 绕过契约直接拼 SQL 到视图层

## 示例（examples）

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：九层数据能力定版 |

## 系统门面命名空间

入口 `platform/data/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `repository` | `platform/data/E01_repository/src/index.mjs` |
| `orm` | `platform/data/E02_orm/src/index.mjs` |
| `cache` | `platform/data/E03_cache/src/index.mjs` |
| `persistence` | `platform/data/E04_persistence/src/index.mjs` |
| `readModel` | `platform/data/E05_read_model/src/index.mjs` |
| `eventStore` | `platform/data/E06_event_store/src/index.mjs` |
| `searchIndex` | `platform/data/E07_search_index/src/index.mjs` |
| `migration` | `platform/data/E08_migration/src/index.mjs` |
| `replication` | `platform/data/E09_replication/src/index.mjs` |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `data/persistence` | 持久化数据源契约 | `data/E04_persistence/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/resource-engine`（[resource-engine](./resource-engine.md)）

## 被依赖（反向）

[resource-engine](./resource-engine.md)、[host](./host.md)、[quality](./quality.md)、[governance](./governance.md)

## 归位层（9 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| E01 | E01 仓储层 | library | production | `data/E01_repository` |
| E02 | E02 查询与ORM映射层 | library | production | `data/E02_orm` |
| E03 | E03 缓存层 | library | production | `data/E03_cache` |
| E04 | E04 持久化引擎层 | library | production | `data/E04_persistence` |
| E05 | E05 读模型层 | library | production | `data/E05_read_model` |
| E06 | E06 事件存储层 | library | production | `data/E06_event_store` |
| E07 | E07 搜索索引层 | library | production | `data/E07_search_index` |
| E08 | E08 数据库迁移层 | library | production | `data/E08_migration` |
| E09 | E09 数据同步与复制层 | library | production | `data/E09_replication` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
