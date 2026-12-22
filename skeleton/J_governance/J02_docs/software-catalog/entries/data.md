<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# data · 数据与持久化

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/data` |
| Domain | data-integration |
| Owner | `group:platform/data` |
| Lifecycle | production |
| 一句话职责 | 仓储、ORM、缓存、读模型、迁移与多源持久化 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `data/persistence` | 持久化数据源契约 | `E_data/E04_persistence/src` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[resource-engine](./resource-engine.md)、[resource-engine](./resource-engine.md)

## 归位层（9 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| E01 | E01 仓储层 | library | production | `E_data/E01_repository` |
| E02 | E02 查询与ORM映射层 | library | production | `E_data/E02_orm` |
| E03 | E03 缓存层 | library | production | `E_data/E03_cache` |
| E04 | E04 持久化引擎层 | library | production | `E_data/E04_persistence` |
| E05 | E05 读模型层 | library | production | `E_data/E05_read_model` |
| E06 | E06 事件存储层 | library | production | `E_data/E06_event_store` |
| E07 | E07 搜索索引层 | library | production | `E_data/E07_search_index` |
| E08 | E08 数据库迁移层 | library | production | `E_data/E08_migration` |
| E09 | E09 数据同步与复制层 | library | production | `E_data/E09_replication` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
