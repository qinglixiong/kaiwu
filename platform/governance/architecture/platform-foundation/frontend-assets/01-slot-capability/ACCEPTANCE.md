# 验收项

> 每条为「动作 → 可观察结果」；能写成检查的直接指到 `check-*`。现状未满足的项保留为封层判据，不代表当前已通过。

- [ ] 运行 `node platform/tools/check-shell-assets.ts` → 退出码 0；error 与 warn 计数为 0，info 条目归属与计数与 [IMPLEMENTATION.md](IMPLEMENTATION.md) 记录一致。
- [ ] 运行 `npm run contracts:check` → 退出码 0；Schema 派生类型与源 Schema 同步，无 shell-slots / capability-contract 漂移报错。
- [ ] 运行 `npm run check:docs` → 本层六份文件齐全、行数在限额内，`README.md` 第二行状态词与按 [`layer-map.json`](../layer-map.json) 现算的成熟度逐字一致；树内 md 不出现登记表 SemVer 字面量。
- [ ] 对照 `platform/public/contracts/shell-slots/contract.d.ts` 与 `platform/public/contracts/shell-slots/src/index.ts` 的 `SHELL_SLOT_IDS` → 两处槽位集合逐字一致，缺槽报错为 0（当前不满足，见 [IMPLEMENTATION.md](IMPLEMENTATION.md)）。
- [ ] 检查 `platform/public/contracts/navigation/contract.d.ts` 的 `slots` 字段类型 → 收紧为封闭槽位联合类型（如 `readonly ShellSlotId[]`），产品侧自造 id 在编译期被拒（当前不满足）。
- [ ] 核对 `platform/governance/standards/资产版本清单.json` → `capability-contract` 有登记行；或在层文档中明确退出本层归属，不以未登记状态被消费侧解析（当前未登记）。
- [ ] 静态扫描外壳声明与产品注册清单中的槽位 id（`platform/frontend/shells/forms/` 及产品注册入口）→ 全部落在 `SHELL_SLOT_IDS` 封闭枚举内，未知槽位出可阻断诊断（当前无静态扫描工具，待接线）。
- [ ] 接线后复跑能力过滤：故意声明「要求多级导航」的窄档 → 不兑现该能力且无授权的形态被淘汰出候选集，`capability-uncovered` 升级为可阻断项（当前链路未接线）。
- [ ] 检查契约包依赖边界：`platform/public/contracts/shell-slots/` 与 `platform/public/contracts/capability-contract/` 源码 → 不 import `platform/frontend/**`、`platform/backend/**`、`platform/app/**` 或具体适配器；该边界由 `npm run arch:check` 守着。
- [ ] 新增槽位演练：在 `platform/public/contracts/shell-slots/src/index.ts` 字典登记一个新槽位后跑 `node platform/tools/check-shell-assets.ts` → 派生或一致性门禁覆盖 d.ts、JSON Schema、文档清单与测试夹具，遗漏任一处即报错（当前无派生工具，新增槽位需手工同步）。
