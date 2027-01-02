# 验收项

> 每条为「动作 → 可观察结果」；能写成检查的直接指到 `check-*`。现状未满足的项保留为封层判据，不代表当前已通过。

- [ ] 运行 `npm run tokens:check` → 退出码 0；`platform/frontend/tokens/cockpit-tokens/appearance/shell-geometry.generated.css` 与 `platform/frontend/tokens/cockpit-tokens/geometry/app-shell/contract.json` 一致，生成物未被手改。
- [ ] 运行 `npm run check:docs` → 本层六份文件齐全、行数在限额内；`README.md` 第二行状态词与按 [`layer-map.json`](../layer-map.json) 现算的成熟度逐字一致；树内 md 不出现登记表 SemVer 字面量。
- [ ] 运行 `platform/tools/tests/token-architecture.test.ts` → cockpit manifest 的 `tokenOverrides` 与 theme.css 明暗选择器块逐项一致；令牌样式表先于主题样式表装配；几何变量只由契约生成。
- [ ] 运行 `platform/tools/tests/frontend-token-coverage.test.ts` → 全仓 `--kw-*` 引用都有定义；当前定义源只含 cockpit 令牌与 cockpit-theme，paper / indigo 未进引用闭环（缺口，见 [IMPLEMENTATION.md](IMPLEMENTATION.md)）。
- [ ] 核对 `platform/frontend/tokens/cockpit-tokens/appearance/texture.css` 暗色块选择器 → 发丝边、elevation、玻璃面的暗色值来自皮肤无关暗色层，选择器不含皮肤 id；`paper-dark`、`indigo-dark` 命中同一暗色层（当前不满足）。
- [ ] 遍历 `platform/frontend/themes/*/appearance/theme.css` → 每个正式主题亮、暗两个选择器块齐备，状态色/表面/品牌角色明暗成对；暗色缺项有令牌层补齐来源并登记（当前 cockpit 缺项由 texture.css 补齐，未登记）。
- [ ] 检查主题 CSS 声明名 → 不出现 `--kw-s-radius-*`、`--kw-s-size-control-*`、`--kw-c-shell-*` 几何/控件档变量；当前仅 cockpit 由 `cockpit-theme/tests/theme.test.ts` 守着，paper / indigo 无机检。
- [ ] 核对 `platform/public/contracts/` 与模板坐标 → 存在 theme 契约包枚举合法皮肤 id 与可覆写白名单；`template-instance` 的 `theme` 字段收紧为封闭联合类型，未知皮肤在预检被拒（当前不满足）。
- [ ] 核对 `platform/frontend/themes/*/appearance/theme.css` 的 profile / density 边界 → 抽屉宽、行高、分隔线、搜索高不出现在主题 CSS 内；结构值归布局声明（profile 夹带结构的问题归 02 Shell 层跟进）。
- [ ] 新增皮肤演练：在 `platform/frontend/themes/` 增加一套主题目录 → 契约注册表（缺口，待建）登记 id、明暗模式与白名单，机检自动纳入；未登记皮肤被预览与预检拒绝（当前无契约注册表）。
