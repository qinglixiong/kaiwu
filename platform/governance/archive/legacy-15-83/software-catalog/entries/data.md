<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# data · 数据与持久化（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/data` |
| 历史 Domain | data-integration |
| 历史 Owner | `group:platform/data` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 仓储、ORM、缓存、读模型、迁移与多源持久化 |

## 历史适用场景记录


## whenToUse

- 需要仓储、ORM、缓存、读模型、事件存储或本地 JSON 文件持久化
- 数据迁移与多源持久化接入

## whenNotToUse

- 不持久化任何状态的纯前端页面
- 绕过契约直接拼 SQL 到视图层

## examples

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

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `data/persistence` | 持久化数据源契约 | `data/E04_persistence/src` |

## 历史依赖记录

- `system:kaiwu/resource-engine`

## 历史反向引用

`resource-engine`、`host`、`quality`、`governance`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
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

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
