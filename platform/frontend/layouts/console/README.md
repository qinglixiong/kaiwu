# console

> 消费侧桶 `frontend` · 种类 `layouts` · 版本 `0.2.0` · 来源 `platform/frontend/layouts/console`

## 职责

驾驶舱五区壳体（topbar / rail / tabstrip / content / right overlay）：几何数值、收起展开状态、断点抽屉换结构、右栏浮层比例。
外观唯一源为 `appearance/shell.css` + `appearance/appearance.json`；几何数值唯一源为 `contract.json`（生成的 `tokens/cockpit-tokens/appearance/shell-geometry.generated.css` 由此而来）。本包不读全局、不做 DOM、不含能力预检。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json`、`examples/` 与 `tests/`；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现。

- `createShellState(options): ShellState`
- `isDrawer / railWidth / gridTemplate / rightOverlayBox`
- `REGIONS / GEOMETRY / GEOMETRY_VARS / geometryValue`
- `appearance/shell.css + appearance/appearance.json + appearance/capabilities.json`
- `examples/cockpit-shell.html`（可运行装配示例，浏览器直接打开）

## 装配契约（照抄 examples/cockpit-shell.html，不要自己拼）

1. **加载顺序**：`cockpit-tokens/{tokens,base,texture,shell-geometry.generated}.css` → `cockpit-theme/theme.css` → `base-primitives/{surface,button,row}.css` → `svg-icons/icon.css`（图标唯一规格层）→ 本包 `shell.css`。少任何一层都会缺变量。
2. **行容器**：所有横排都挂 `.kw-row`（行高 / 内边距 / 间距的唯一来源），语义类 `.kw-topbar` / `.kw-tabbar` / `.kw-rail-head` / `.kw-account-bar` 只覆盖差异。**不写 height/padding/gap**。
3. **面板**：`.kw-panel` = 面板底 + 发丝边 + 12 圆角 + 阴影一档；`.kw-card` = 抬升档。不要再写 box-shadow 或 border。
4. **按钮**：`.kw-btn` + 变体 `is-primary` / `is-secondary` / `is-ghost` / `is-danger` / `is-link` + 档位 `is-sm` / `is-md` / `is-lg` + `is-icon-only`。按钮内图标尺寸由 `.kw-btn svg` 统一收口，禁止给 svg 单独写宽高。
5. **结构骨架**：`.kw-shell > .kw-topbar-band(.kw-panel) + .kw-body > .kw-rail-space + .kw-rail + .kw-main-col > .kw-tabs + .kw-center`。
   - `.kw-rail` 默认是**收起浮层**（`translateX(-110%)`），常驻展开必须写 `data-collapsed="false"`。
   - `.kw-rail-space` 宽度取 `--kw-c-shell-frame-rail-width`（运行时写回，默认 0）；静态页直接给它 `width:var(--kw-c-rail-width)`。
   - `.kw-rail` 宽 = `--kw-c-rail-flyout-width`；展开态由占位条过渡，不要手写 width。
6. **导航项**：`.kw-btn.kw-nav-row`，内部 `<span class="label">图标 + .kw-nav-label</span>`，可选 `.kw-nav-badge`；选中加 `is-active`。
7. **标签**：`.kw-tab > .kw-tab-main(含 .kw-tab-name) + .kw-tab-close`；关闭键默认透明，悬停/选中浮现（触屏常显）。

## 退出方式

项目侧删除 `assets/console/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报。
`tests/uninstall.test.ts` 以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后零残留依赖。

## 来源竖切

- headless-shell `foundation/kernel/design/shell/console/shell.css`（`--hs-` → `--kw-`）
- headless-shell `foundation/kernel/design/shell/console/contract.json`
- archive/legacy-platform/design-system/A10_design_system/shells/console/src/geometry.mjs
- archive/legacy-platform/design-system/A10_design_system/shells/console/src/shell.mjs
- archive/legacy-platform/design-system/A10_design_system/shells/console/appearance.json
- archive/legacy-platform/design-system/A10_design_system/shells/console/capabilities.json
