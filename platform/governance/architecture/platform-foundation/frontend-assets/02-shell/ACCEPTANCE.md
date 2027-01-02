# 验收项

> 每条为「动作 → 可观察结果」；能写成检查的直接指到 `check-*`。现状未满足的项保留为封层判据，不代表当前已通过。

- [ ] 运行 `node platform/tools/check-shell-assets.ts` → 退出码 0；报告覆盖 6 族 / 87 组合，error 级条目为 0。
- [ ] 运行 `npm run check:docs` → 本层六份文件齐全、行数在限额内，`README.md` 第二行状态词与按 [`layer-map.json`](../layer-map.json) 现算值逐字一致；树内 md 不出现登记表 SemVer 字面量。
- [ ] 清点 `platform/frontend/shells/forms/region-*/layouts/` 下的 `*.json` → 共 29 个布局档；各族 manifest 的 `preview.renderer` 全部为 `partition`。
- [ ] 静态扫描 `platform/frontend/shells/forms/` 声明中的槽位 id → 全部落在 16 槽位封闭枚举内，枚举外 id 命中 0。
- [ ] 对照 `platform/frontend/shells/implementations/partition/src/declaration.ts` 与 `platform/public/contracts/shell-layout/src/index.ts` → 容器 ∈ 族池、槽位 ∈ 枚举、一档一槽一位四项核对在共享校验器收口，实现位不再各判一套。
- [ ] 检查活跃装配链路 `platform/app/renderers/react/partition-binding.ts` 与 Vue 登记表 → 不 import `console` / `topnav` 的绑定、模型或呈现组件；保留位只出现在保留位登记与测试中（当前不满足）。
- [ ] 核对 `platform/governance/standards/资产版本清单.json` → `shell-layout` 有登记行，且契约包补齐 `tests/`（当前未登记、无 tests/）。
- [ ] 抽取每档落区表（`platform/frontend/shells/forms/region-1/form.json` 起六族）为机读快照 → 切换前后比对槽位集合、职责与承载契约，语义漂移可被快照 diff 捕获（当前无快照工具）。
- [ ] 核对 tablet 栅格 `platform/frontend/shells/forms/region-2/layouts/` 及同族其余档 → 侧栏收起口径统一为一套规则：图标轨宽度与文字侧栏断点都由声明表达，不存在同族两套口径。
