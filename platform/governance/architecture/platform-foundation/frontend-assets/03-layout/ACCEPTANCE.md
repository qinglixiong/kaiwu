# 验收项

> 每条为「动作 → 可观察结果」；能写成检查的直接指到 `check-*`。现状未满足的项保留为封层判据，不代表当前已通过。

- [ ] 运行 `node platform/tools/check-shell-assets.ts` → 87 个族 × 档组合逐档诊断退出码 0，error 与 warn 计数为 0；info 条目归属与计数与 [IMPLEMENTATION.md](IMPLEMENTATION.md) 记录一致。
- [ ] 运行 `npm run check:docs` → 本层六份文件齐全、行数在限额内，`README.md` 第二行状态词与按 [`layer-map.json`](../layer-map.json) 现算的成熟度逐字一致；树内 md 不出现登记表版本字面量。
- [ ] 运行 `node --import ./platform/app/test-setup.ts --test platform/public/contracts/layout-tracks/tests/layout-tracks.test.ts` → 轨道校验、CSS 轨宽与像素求解用例全过，无漂移报错。
- [ ] 在 `platform/frontend/shells/implementations/partition/appearance/` 下扫描 CSS 规则 → 除求值内联 style 生成外，不存在第二条手写 `grid-template-columns / grid-template-areas` 计算规则。
- [ ] 对照 `platform/public/contracts/layout-tracks/src/index.ts` 与 partition 源码 → 断点下界、宽档像素、参考视口只在 layout-tracks 一处定义，`platform/frontend/shells/implementations/partition/` 下不另写阈值常量。
- [ ] 核对 `platform/governance/standards/资产版本清单.json` → `shell-layout` 有登记行；且补齐该契约包的 `tests/` 目录，声明校验与参数档展开有用例（当前未登记、无测试）。
- [ ] 扫描 `platform/frontend/shells/implementations/partition/appearance/profiles/` → 抽屉宽、搜索框高、导航条目高度等结构尺寸全部移出，profile CSS 只覆写外观令牌（当前不满足，见 [IMPLEMENTATION.md](IMPLEMENTATION.md)）。
- [ ] 核对 `platform/frontend/tokens/cockpit-tokens/geometry/app-shell/contract.json` 及其生成物 → 抽屉宽、条目行高等结构取值只来自该契约，profile 与主题 CSS 不覆写这些结构角色。
- [ ] 检查契约包依赖边界：`platform/public/contracts/layout-tracks/` 与 `platform/public/contracts/shell-layout/` 源码 → 不 import `platform/frontend/**`、`platform/app/**` 或具体外壳实现；该边界由 `npm run arch:check` 守着。
