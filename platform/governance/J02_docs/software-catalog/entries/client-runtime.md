<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->

# client-runtime · 端侧运行时

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/client-runtime` |
| Domain | experience |
| Owner | `group:platform/client-runtime` |
| Lifecycle | experimental |
| 一句话职责 | 端侧状态、用例、计算、数据访问、本地存储、平台适配 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `client-runtime/state` | 端侧状态接口 | `client-runtime/A03_state/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/design-system`（[design-system](./design-system.md)）
- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 消费契约 `api:design-system/components`
- 消费契约 `api:contracts/ports`

## 被依赖（反向）

暂无其他系统依赖本系统。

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
