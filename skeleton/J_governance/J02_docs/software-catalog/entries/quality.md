<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# quality · 质量与测试

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/quality` |
| Domain | delivery-runtime |
| Owner | `group:platform/quality` |
| Lifecycle | production |
| 一句话职责 | 测试与验收、门禁脚本与工具、测试夹具与数据 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `quality/gate` | 统一门禁入口 | `J_governance/J06_scripts/脚本/检查全部.mjs` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/governance`（[governance](./governance.md)）
- 消费契约 `api:governance/rules`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（3 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| I03 | I03 测试与验收层 | library | production | `I_delivery/I03_test` |
| J06 | J06 脚本与工具层 | tooling | production | `J_governance/J06_scripts` |
| J07 | J07 测试夹具与数据层 | tooling | production | `J_governance/J07_fixtures` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
