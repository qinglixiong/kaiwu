<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝J_governance/J02_docs/software-catalog/catalog.json；重跑 node skeleton/I_delivery/I01_build/generators/software-catalog/build.mjs -->

# host · 宿主与运行时

| 栏 | 内容 |
|---|---|
| 实体引用 | `system:kaiwu/host` |
| Domain | delivery-runtime |
| Owner | `group:platform/host` |
| Lifecycle | production |
| 一句话职责 | 装配根、事务协调、任务调度、内核能力、运行时挂载 |

## 对外契约（providesApis）

| API | 名称 | 路径 |
|---|---|---|
| `host/composition` | 宿主装配入口 | `C_application/C05_composition_root/src` |

## 依赖（dependsOn / consumesApis）

- 依赖 `system:kaiwu/contracts`（[contracts](./contracts.md)）
- 消费契约 `api:contracts/ports`

## 被依赖（反向）

暂无其他系统依赖本系统。

## 归位层（5 层，一层一主）

| 层 | 标题 | 类型 | lifecycle | 路径 |
|---|---|---|---|---|
| C03 | C03 事务协调层 | scaffold | experimental | `C_application/C03_transaction` |
| C04 | C04 任务调度与后台作业层 | scaffold | experimental | `C_application/C04_scheduler` |
| C05 | C05 入口与装配层 | library | production | `C_application/C05_composition_root` |
| F07 | F07 内核能力层 | library | production | `F_infrastructure/F07_kernel_capability` |
| I06 | I06 运行时与资源层 | scaffold | experimental | `I_delivery/I06_runtime` |

## 验收信号

- 目录门禁：`node skeleton/J_governance/J03_rules/门禁/检查软件目录.mjs`
- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`

[返回软件目录](../目录.md)
