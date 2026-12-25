<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# contracts · 契约与协议（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/contracts` |
| 历史 Domain | core |
| 历史 Owner | `group:platform/contracts` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 资源契约、模块契约、系统契约、端口声明与错误码词表 |

## 历史适用场景记录


## whenToUse

- 定义资源契约、模块契约、系统契约或端口声明
- 需要统一错误码词表与动作错误契约

## whenNotToUse

- 运行期业务编排逻辑
- 替代领域层的端口实现

## examples

- `projects/crud-kit`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：契约声明与协议工具定版 |

## 系统门面命名空间

入口 `platform/contracts/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `contract` | `platform/contracts/B07_contract/src/index.mjs` |

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `contracts/resource` | 资源契约协议 | `contracts/B07_contract/contracts` |
| `contracts/ports` | 端口声明 | `contracts/D08_port/contracts` |

## 历史依赖记录

未登记历史依赖。

## 历史反向引用

`app-shell`、`client-runtime`、`resource-engine`、`integration`、`host`、`delivery`、`cross-cutting`、`governance`、`ai-platform`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| B07 | B07 协议与契约层 | library | production | `contracts/B07_contract` |
| D08 | D08 端口层 | library | production | `contracts/D08_port` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
