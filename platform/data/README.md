<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# data · 数据与持久化

> 仓储、ORM、缓存、读模型、迁移与多源持久化

| 栏 | 内容 |
|---|---|
| System | `data` |
| Domain | data-integration |
| Owner | `group:platform/data` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 9 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `data`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：项目经 `#platform/data` 按层命名空间取用，例如 `import { repository, orm, cache, persistence, readModel, eventStore, searchIndex, migration, replication } from '#platform/data'`；门面入口 `platform/data/index.mjs`，平台层间依赖仍走 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 需要仓储、ORM、缓存、读模型、事件存储或本地 JSON 文件持久化
- 数据迁移与多源持久化接入

## 示例

- `projects/crud-kit`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `data/persistence` | 持久化数据源契约 | `data/E04_persistence/src` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

- `system:kaiwu/resource-engine`（[resource-engine](../resource-engine/README.md)）

## 被依赖（反向）

[resource-engine](../resource-engine/README.md)、[host](../host/README.md)、[quality](../quality/README.md)、[governance](../governance/README.md)

## 归位组件（9 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| E01 | E01 仓储层 | library | production | `data/E01_repository` | [README](./E01_repository/README.md) |
| E02 | E02 查询与ORM映射层 | library | production | `data/E02_orm` | [README](./E02_orm/README.md) |
| E03 | E03 缓存层 | library | production | `data/E03_cache` | [README](./E03_cache/README.md) |
| E04 | E04 持久化引擎层 | library | production | `data/E04_persistence` | [README](./E04_persistence/README.md) |
| E05 | E05 读模型层 | library | production | `data/E05_read_model` | [README](./E05_read_model/README.md) |
| E06 | E06 事件存储层 | library | production | `data/E06_event_store` | [README](./E06_event_store/README.md) |
| E07 | E07 搜索索引层 | library | production | `data/E07_search_index` | [README](./E07_search_index/README.md) |
| E08 | E08 数据库迁移层 | library | production | `data/E08_migration` | [README](./E08_migration/README.md) |
| E09 | E09 数据同步与复制层 | library | production | `data/E09_replication` | [README](./E09_replication/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/data.md)
