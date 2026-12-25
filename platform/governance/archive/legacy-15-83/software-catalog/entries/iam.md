<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# iam · 身份与权限（历史系统条目）

> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。

| 栏 | 内容 |
|---|---|
| 历史实体引用 | `system:kaiwu/iam` |
| 历史 Domain | core |
| 历史 Owner | `group:platform/iam` |
| 历史 Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 历史职责描述 | 登录会话、角色策略、权限点、数据范围 |

## 历史适用场景记录


## whenToUse

- 需要登录会话、角色策略、权限点或数据范围判定
- 后台类项目的账号与授权内核

## whenNotToUse

- 无需身份与权限的纯展示页
- 把业务规则写进权限策略层

## examples

- `projects/admin-demo`
- `projects/cooladmin`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：权限内核 D09 与认证授权 F04 定版 |

## 系统门面命名空间

入口 `platform/iam/index.mjs`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：

| 命名空间 | 来源模块 |
|---|---|
| `policy` | `platform/iam/D09_policy/src/index.mjs` |
| `auth` | `platform/iam/F04_auth/src/index.mjs` |

## 历史契约引用（不作为新 API 入口）

| API | 名称 | 历史路径 |
|---|---|---|
| `iam/session` | 会话认证接口 | `iam/F04_auth/src` |
| `iam/policy` | 权限策略接口 | `iam/D09_policy/src` |

## 历史依赖记录

- `system:kaiwu/host`

## 历史反向引用

`resource-engine`、`host`

## 历史 83 Layer 归位映射（仅迁移参考）

| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |
|---|---|---|---|---|
| D09 | D09 策略层 | library | production | `iam/D09_policy` |
| F04 | F04 认证授权层 | library | production | `iam/F04_auth` |

## 迁移检查

- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。
- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。

[返回历史兼容目录](../%E7%9B%AE%E5%BD%95.md)
