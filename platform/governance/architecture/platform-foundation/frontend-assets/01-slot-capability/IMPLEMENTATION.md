# 代码现状与差异记录

> 本文件只记代码里现在真实是什么、在哪；目标归 [TARGET.md](TARGET.md)，契约面归 [CONTRACTS.md](CONTRACTS.md)。文档说法与代码不符时以代码为准，差异记在第二节。

## 一、现状定位

- 槽位字典：`platform/public/contracts/shell-slots/src/index.ts`。16 个槽位封闭枚举（`SHELL_SLOT_IDS`），分组 `global / navigation / content`；默认次序表 `SHELL_SLOT_PRECEDENCE` 为跨分组扁平次序（10–160），不是三组各自优先级。底线槽位由 `baseline: true` 过滤出 `BASELINE_SLOTS`。
- Schema 标识 `kaiwu.shell-slots/5` 同时落在 `src/index.ts`、`schemas/shell-slots.schema.json` 与 `contract.d.ts`；无旧 schema 迁移/diff 规则。
- 能力标识：11 条 `interaction.*` 与 `app.` 前缀见 `SHELL_INTERACTION_CAPABILITIES`；壳能力枚举 `SHELL_FEATURES` 12 条，其中 3 条底线。
- 能力要求链路当前未接生产求值：`platform/tools/check-shell-assets.ts` 中 `RUNTIME_WIRING = { requirementsWired: false, declaredRequirements: 0 }`；`buildShellProfile` 只构造页面 `requires / requiresFeatures`，不构造 `slotCapabilities / capabilities`；`capability-uncovered` 诊断为 info 级，不阻断。
- 产品注册字段：`platform/public/contracts/navigation/contract.d.ts` 的 `slots?: readonly string[]`，类型开放；自定义槽位 id 只能在运行时 `preflightShellSwitch` 出 `unknown-slot` 诊断，编译期与静态门禁缺席。
- 新增槽位无派生工具，需手工同步：字典（`SHELL_SLOT_IDS` / 定义 / 次序 / 形态清单）、`contract.d.ts`、JSON Schema、包 README、测试夹具、各 `form.json` 声明与 `layouts/*.json`。
- `capability-contract` 包存在且自带 6 份测试（一致性、跨语言一致性、加载校验、Schema、语义分析、版本 diff）；但不在[资产版本清单](../../../../standards/资产版本清单.json)登记行内，属登记缺口。
- 现状诊断：`node platform/tools/check-shell-assets.ts` 退出码 0，error/warn 为 0，info 60 条（6 条 `capability-uncovered` + 54 条 `surface-unverified`）。

## 二、文档-代码差异（以代码为准）

- **对外类型面漂移**：`contract.d.ts` 的 `ShellSlotId` 联合与 `SHELL_SLOT_IDS` 元组只列 12 个槽位，缺 `search`、`help`、`settings`、`secondary-nav`；`src/index.ts` 字典为 16 槽。外部消费者按 d.ts 拿到的类型会漏掉这四个可选槽位。
- **注释 schema 号滞后**：`src/index.ts` 顶部块注释写作 `kaiwu.shell-slots/2`，常量与 Schema 实际为 `/5`；以常量与 Schema 为准。
- **包内 README 清单口径**：包 README 的「公开接口 / 模型描述」以字典为准；若后续修字典，d.ts 与 Schema 必须同批改齐。

## 三、没有把握的点

- 产品仓库侧实际注册了哪些槽位 id，本仓扫不到；开放类型的风险规模需在产品仓库接入类型/校验后复核。
- `capability-contract` 是否计划承担 UI 能力目录，当前 Schema 与 `interaction.*` 无引用关系；定位待架构决策，本层不推定。
- 54 条 `surface-unverified` 中哪些形态将来真进承载位、哪些永不收，需结合资产路线图判断，当前无法静态分级。
