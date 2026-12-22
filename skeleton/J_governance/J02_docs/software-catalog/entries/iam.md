<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# iam · 身份与权限

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/iam` |
| Domain | core |
| Owner | `group:platform/iam` |
| Lifecycle | production |
| 一句话职责 | 登录会话、角色策略、权限点、数据范围 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `iam/session` | 会话认证接口 | `F_infrastructure/F04_auth/src` |
| `iam/policy` | 权限策略接口 | `D_domain/D09_policy/src` |

## 依赖（dependsOn / consumesApis）

不依赖其他系统。

## 被依赖（反向）

[resource-engine](./resource-engine.md)、[resource-engine](./resource-engine.md)

## 归位层（2 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| D09 | D09 策略层 | library | production | `D_domain/D09_policy` |
| F04 | F04 认证授权层 | library | production | `F_infrastructure/F04_auth` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
