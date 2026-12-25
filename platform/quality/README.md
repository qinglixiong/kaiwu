<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# quality · 质量与测试

> 测试与验收、门禁脚本与工具、测试夹具与数据

| 栏 | 内容 |
|---|---|
| System | `quality` |
| Domain | delivery-runtime |
| Owner | `group:platform/quality` |
| Lifecycle | production |
| 版本 | 1.0.0（兼容策略 semver） |
| 消费类型 | tooling |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 3 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `quality`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **代码入口**：本系统不提供 `#platform/quality` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 开发期：测试与验收、统一门禁脚本、测试夹具与数据
- 新增或调整门禁时登记到检查全部.mjs

## 示例

- `platform/quality/README.md`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `quality/gate` | 统一门禁入口 | `quality/J06_scripts/脚本/检查全部.mjs` |

## 消费契约（consumesApis）

- `api:governance/rules`

## 依赖系统（dependsOn）

- `system:kaiwu/client-runtime`（[client-runtime](../client-runtime/README.md)）
- `system:kaiwu/data`（[data](../data/README.md)）
- `system:kaiwu/governance`（[governance](../governance/README.md)）

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位组件（3 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| I03 | I03 测试与验收层 | library | production | `quality/I03_test` | [README](./I03_test/README.md) |
| J06 | J06 脚本与工具层 | tooling | production | `quality/J06_scripts` | [README](./J06_scripts/README.md) |
| J07 | J07 测试夹具与数据层 | tooling | production | `quality/J07_fixtures` | [README](./J07_fixtures/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/quality.md)
