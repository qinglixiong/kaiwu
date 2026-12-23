<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# quality · 质量与测试

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/quality` |
| Domain | delivery-runtime |
| Owner | `group:platform/quality` |
| Lifecycle | production |
| 版本 | 1.0.0 |
| 消费类型 | tooling |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 测试与验收、门禁脚本与工具、测试夹具与数据 |

## 适用场景（whenToUse）

- 开发期：测试与验收、统一门禁脚本、测试夹具与数据
- 新增或调整门禁时登记到检查全部.mjs

## 不适用场景（whenNotToUse）

- 项目运行时引用（工具型系统不提供运行时门面）
- 产物或业务功能实现

## 示例（examples）

- `platform/quality/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 1.0.0 | 2026-12-22 | 定为 1.0.0 稳定基线：质量与测试工具定版 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `quality/gate` | 统一门禁入口 | `quality/J06_scripts/脚本/检查全部.mjs` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/client-runtime`（[client-runtime](./client-runtime.md)）
- 依赖 `system:kaiwu/data`（[data](./data.md)）
- 依赖 `system:kaiwu/governance`（[governance](./governance.md)）
- 消费契约 `api:governance/rules`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（3 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| I03 | I03 测试与验收层 | library | production | `quality/I03_test` |
| J06 | J06 脚本与工具层 | tooling | production | `quality/J06_scripts` |
| J07 | J07 测试夹具与数据层 | tooling | production | `quality/J07_fixtures` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
