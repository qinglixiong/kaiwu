<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# data · 数据与持久化

> 仓储、ORM、缓存、读模型、迁移与多源持久化

| 栏 | 内容 |
|---|---|
| System | `data` |
| Domain | data-integration |
| Owner | `group:platform/data` |
| Lifecycle | production |
| 组件数 | 9 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `data`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口（系统门面）**：`import * as api from '#platform/data'`，入口 `data/index.mjs`；也可按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `data/persistence` | 持久化数据源契约 | `data/E04_persistence/src` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

不依赖其他系统。

## 被依赖（反向）

[resource-engine](../resource-engine/README.md)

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
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/data.md)
