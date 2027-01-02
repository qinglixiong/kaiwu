# 契约入口与字段

> 实现现状与漂移记录归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；本文件只列契约面、关键字段与消费方。

## shell-slots

- Schema 标识：`kaiwu.shell-slots/5`；契约包 [`platform/public/contracts/shell-slots/`](../../../../../public/contracts/shell-slots/)。
- 事实源：`src/index.ts`（冻结字典 + 校验/解析/预检纯函数）；对外类型面 `contract.d.ts`，JSON Schema 在 `schemas/`。
- 导出词典：`SHELL_SLOT_IDS`、`SHELL_SLOT_DEFINITIONS`、`SHELL_GROUP_DEFINITIONS`、`BASELINE_SLOTS`、`SHELL_FEATURES`、`BASELINE_FEATURES`、`SHELL_INTERACTION_CAPABILITIES`。
- 校验与解析纯函数：`validateShellForm`、`validateShellLayout`、`validateSlotCapabilities`、`placementsFrom`、`withLayoutPlacements`、`resolveShellSlot`、`placementFor`、`slotsInRegion`、`preflightShellSwitch`。

### 关键字段

- `ShellSlotDefinition`：`id`（封闭槽位枚举）、`group`（`global / navigation / content`）、`label`、`description`、`baseline`（底线槽位必须解析到 `provided`）、`order`。
- `ShellSlotCapabilityRequirement`：`requires`（必须保住的能力标识）、`allow`（授权放弃到指定形态的清单）。
- 形态 `provides`：该形态按真实交互兑现的能力标识；能力是候选资格，不产生第四套排序。
- 状态封闭三值：`provided / degraded / unsupported`；`degraded` 必须给 `target` + `mode`，且最终解析到 `provided`。
- 能力标识：平台公共能力 `interaction.<域>.<动作>`；应用自有能力 `app.<产品>.<名称>`，须先在 profile 登记；平台不解释其业务含义，只做精确覆盖比对。

### 消费方

- `platform/app/shell.ts`：由路由页构造 profile 的槽位要求与壳能力要求；切壳前预检。
- `platform/app/registry.ts` 与各渲染器 `partition-binding.ts`：按槽位 id 取定义、打锚点标记、装配落位。
- 外壳声明资产：`platform/frontend/shells/forms/region-1/form.json` 同族各档的 `layouts/` 目录。

## capability-contract

- Schema 标识：`kaiwu.capability-contract/1`、`kaiwu.conformance-suite/1`；契约包 [`platform/public/contracts/capability-contract/`](../../../../../public/contracts/capability-contract/)。
- 运行时入口（纯内存、不执行实现代码、不读环境/时钟、不落证据）：`parseCapabilityContract` / `parseConformanceSuite`、`validateCapabilityContract` / `validateConformanceSuite`、`analyzeCapabilityContract`、`classifyContractDiff`、`validateSuiteAgainstContract`、`evaluateConformanceCase`。
- 套件约束：一致性向量只含数据；跨引用完整性、状态可达、幂等与副作用一致性、版本 diff 分类由包内校验承担。

## 缺口（契约层如实登记）

- `capability-contract` 未进[资产版本清单](../../../../standards/资产版本清单.json)，属登记缺口；定位与是否承担 UI 能力目录待架构裁决。
- shell-slots 无旧 schema 接受/迁移规则，也无 schema 版本 diff 工具；声明里的版本字段只校验 SemVer 格式，不做兼容矩阵。
- 产品注册槽位字段在导航契约上是开放字符串数组，未收紧为封闭槽位联合类型（详见 [IMPLEMENTATION.md](IMPLEMENTATION.md)）。
