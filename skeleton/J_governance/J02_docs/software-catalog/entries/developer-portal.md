<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# developer-portal · 开发者门户

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/developer-portal` |
| Domain | governance-ai |
| Owner | `group:platform/developer-portal` |
| Lifecycle | experimental |
| 一句话职责 | 软件目录与验收台：一屏看全平台系统与验收状态 |

## 对外契约（providesApis）

（暂未声明对外契约）

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/governance`（[governance](./governance.md)）
- 消费契约 `api:governance/rules`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（1 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| J10 | J10 验收台层 | tooling | production | `J_governance/J10_console` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
