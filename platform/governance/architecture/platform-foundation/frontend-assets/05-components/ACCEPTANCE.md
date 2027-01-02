# 验收项

> 每条为「动作 → 可观察结果」；能机检的指向 `check-*` 或测试文件，不靠人记。现状缺口与定位见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。

- [ ] 跑 `npm run contracts:check` → 退出码 0，各组件包 `contract.d.ts` 与生成类型一致，无契约漂移报错。
- [ ] 跑 `node platform/tools/check-capabilities.ts` → 11 个组件包与 `base-primitives` 的身份、契约面标记、可移除性校验通过，无缺件包。
- [ ] 跑 `npm run check:docs` → 本层六份文档的行数上限、状态派生、版本字面量、跨文件重复行检查全部通过。
- [ ] 跑 `npm run test:one platform/frontend/components/button/tests/button.test.ts` → 无头状态机与绑定用例通过；同法可跑 `table`、`select` 等包各自 `tests/` 目录。
- [ ] 跑 `npm run test:one platform/frontend/components/tests/skin.test.ts` → 组件皮肤只引用 `--kw-*` 令牌或组件本地变量，无旧前缀、无硬编码白色，CSS 结构可解析。
- [ ] 检视 `platform/frontend/components/button/appearance/look.css` 等组件样式 → hex 与 `rgb()` 颜色字面量计数为 0，颜色全部经 `var(--kw-*)` 引用语义令牌。
- [ ] 检视 `platform/frontend/components/button/index.ts` 等公开入口 → 跨包 import 只落对方 `index.ts` 与 `contract.d.ts`，扫不到对其他包 `src/` 的直接引用。
- [ ] 检视 `platform/frontend/components/table/appearance/look.css` → `16px` 复选框这类低于 24px 触控下限的实例已在 [IMPLEMENTATION.md](IMPLEMENTATION.md) 登记，验收记录不将其断言为达标。
- [ ] 检视 `platform/frontend/primitives/base-primitives/` → 原语只输出面板/按钮底座/行三份刻度 CSS，不定义组件 API，也不被页面动作按钮复用。
- [ ] 核对 `platform/frontend/components/` 目录 → 组件包数量与 [README.md](README.md) 登记一致；新增组件包随带 `contract.d.ts`、`manifest.json`、`version.json`、`.capability.json`、`tests/` 与活样例 `views/` 声明。
