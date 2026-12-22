<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# iam · 身份与权限

> 登录会话、角色策略、权限点、数据范围

| 栏 | 内容 |
|---|---|
| System | `iam` |
| Domain | core |
| Owner | `group:platform/iam` |
| Lifecycle | production |
| 组件数 | 2 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `iam`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `iam/session` | 会话认证接口 | `iam/F04_auth/src` |
| `iam/policy` | 权限策略接口 | `iam/D09_policy/src` |

## 消费契约（consumesApis）

不消费其他系统的对外契约。

## 依赖系统（dependsOn）

不依赖其他系统。

## 被依赖（反向）

[resource-engine](../resource-engine/README.md)

## 归位组件（2 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| D09 | D09 策略层 | library | production | `iam/D09_policy` | [README](./D09_policy/README.md) |
| F04 | F04 认证授权层 | library | production | `iam/F04_auth` | [README](./F04_auth/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/iam.md)
