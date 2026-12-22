<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# iam · 身份与权限

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/iam` |
| Domain | core |
| Owner | `group:platform/iam` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 登录会话、角色策略、权限点、数据范围 |

## 适用场景（whenToUse）

- 需要登录会话、角色策略、权限点或数据范围判定
- 后台类项目的账号与授权内核

## 不适用场景（whenNotToUse）

- 无需身份与权限的纯展示页
- 把业务规则写进权限策略层

## 示例（examples）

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

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `iam/session` | 会话认证接口 | `iam/F04_auth/src` |
| `iam/policy` | 权限策略接口 | `iam/D09_policy/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/host`（[host](./host.md)）

## 被依赖（反向）

[resource-engine](./resource-engine.md)、[host](./host.md)

## 归位层（2 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| D09 | D09 策略层 | library | production | `iam/D09_policy` |
| F04 | F04 认证授权层 | library | production | `iam/F04_auth` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
