<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# client-runtime · 端侧运行时

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/client-runtime` |
| Domain | experience |
| Owner | `group:platform/client-runtime` |
| Lifecycle | experimental |
| 版本 | 0.1.0 |
| 消费类型 | runtime |
| 兼容策略 | semver |
| 支持渠道 | 平台治理（governance 系统）：提交执行卡或 ADR 变更记录（响应口径：随仓库迭代批次响应；每季度复核版本与生命周期） |
| 一句话职责 | 端侧状态、用例、计算、数据访问、本地存储、平台适配 |

## 适用场景（whenToUse）

- 端侧状态管理、本地存储或远程数据访问的评估性使用
- 设计端侧离线与平台适配方案时参考

## 不适用场景（whenNotToUse）

- 新项目的稳定起步能力（尚未到 production）
- 需要长期兼容承诺的对外交付

## 示例（examples）

- `platform/client-runtime/A03_state/README.md`

## 发布记录（releases）

| 版本 | 日期 | 摘要 |
|---|---|---|
| 0.1.0 | 2026-12-22 | 定为 0.1.0 实验基线：端侧状态与数据访问仍在收敛 |

## 系统门面命名空间

本系统未开门面：门面仅面向 `consumption=runtime` 且 `lifecycle=production` 的系统；按归位层 `#层码` 正门使用。

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `client-runtime/state` | 端侧状态接口 | `client-runtime/A03_state/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 依赖 `system:kaiwu/design-system`（[design-system](./design-system.md)）
- 消费契约 `api:design-system/components`
- 消费契约 `api:contracts/ports`

## 被依赖（反向）

[design-system](./design-system.md)、[app-shell](./app-shell.md)、[quality](./quality.md)

## 归位层（6 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| A03 | A03 状态层 | library | production | `client-runtime/A03_state` |
| A04 | A04 端侧用例层 | scaffold | experimental | `client-runtime/A04_use_case` |
| A05 | A05 端侧计算层 | library | production | `client-runtime/A05_compute` |
| A06 | A06 端侧数据访问层 | library | production | `client-runtime/A06_data_access` |
| A07 | A07 端侧存储层 | scaffold | experimental | `client-runtime/A07_local_storage` |
| A09 | A09 平台适配层 | scaffold | experimental | `client-runtime/A09_platform_adapter` |

## 验收信号

- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
