<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# client-runtime · 端侧运行时

> 端侧状态、用例、计算、数据访问、本地存储、平台适配

| 栏 | 内容 |
|---|---|
| System | `client-runtime` |
| Domain | experience |
| Owner | `group:platform/client-runtime` |
| Lifecycle | experimental |
| 版本 | 0.1.0（兼容策略 semver） |
| 消费类型 | runtime |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 组件数 | 6 层 |

## 怎么用

- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 `projects/<id>/project.json` 的 `systems` 中声明 `client-runtime`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；`runtime: host`（含缺省）须声明 `host`）。
- **稳定性提示**：本系统 lifecycle=experimental，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。
- **代码入口**：本系统不提供 `#platform/client-runtime` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 `#层码` 正门。
- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。

## 适用场景

- 端侧状态管理、本地存储或远程数据访问的评估性使用
- 设计端侧离线与平台适配方案时参考

## 示例

- `platform/client-runtime/A03_state/README.md`

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `client-runtime/state` | 端侧状态接口 | `client-runtime/A03_state/src` |

## 消费契约（consumesApis）

- `api:design-system/components`
- `api:contracts/ports`

## 依赖系统（dependsOn）

- `system:kaiwu/contracts`（[contracts](../contracts/README.md)）
- `system:kaiwu/design-system`（[design-system](../design-system/README.md)）

## 被依赖（反向）

[design-system](../design-system/README.md)、[app-shell](../app-shell/README.md)、[quality](../quality/README.md)

## 归位组件（6 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |
|---|---|---|---|---|---|
| A03 | A03 状态层 | library | production | `client-runtime/A03_state` | [README](./A03_state/README.md) |
| A04 | A04 端侧用例层 | scaffold | experimental | `client-runtime/A04_use_case` | [README](./A04_use_case/README.md) |
| A05 | A05 端侧计算层 | library | production | `client-runtime/A05_compute` | [README](./A05_compute/README.md) |
| A06 | A06 端侧数据访问层 | library | production | `client-runtime/A06_data_access` | [README](./A06_data_access/README.md) |
| A07 | A07 端侧存储层 | scaffold | experimental | `client-runtime/A07_local_storage` | [README](./A07_local_storage/README.md) |
| A09 | A09 平台适配层 | scaffold | experimental | `client-runtime/A09_platform_adapter` | [README](./A09_platform_adapter/README.md) |

## 验收信号

- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`
- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）

[查看软件目录条目](../governance/J02_docs/software-catalog/entries/client-runtime.md)
