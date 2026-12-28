# console

> 消费侧桶 `frontend` · 种类 `layouts` · 版本 `0.4.0` · 来源 `platform/frontend/layouts/console`

## 职责

Kaiwu 唯一统一应用的全局五区 Shell 契约（`rail`/`topbar`/`tabstrip`/`content`/`bottom`），`right-overlay` 是可选覆盖槽位而非第六区。
纯函数布局几何、断点抽屉换结构、左栏收放、右侧浮层几何，导航/上下文、Tabstrip、Overlay Host、Bottom 状态聚合四组纯状态契约，以及**标准五区 HTML 装配器**（纯字符串输出，不读全局、不做 DOM 操作）；不含能力预检或降级协商。
外观唯一源为 `appearance/shell.css` + `appearance/appearance.json`；几何数值唯一源为 `src/geometry.ts`（`appearance.json.geometry` 与 `tokens/cockpit-tokens/appearance/shell-geometry.generated.css` 为镜像），由 `tests/contract.test.ts` 断言一致。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json`、`examples/` 与 `tests/`；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现。

- 几何与区域：`createShellState(options): ShellState`、`isDrawer / railWidth / gridTemplate / rightOverlayBox / isOverlaySlot`、`REGIONS / OVERLAY_SLOTS / GEOMETRY / GEOMETRY_VARS / geometryValue`
- 导航与上下文（SHELL-03）：`createNavRegistry / visibleNavItems / canAccessRoute / canSwitchContext / SHELL_SLOTS`
- Tabstrip（SHELL-04）：`openTab / activateTab / closeTab / closeOtherTabs / closeRightTabs / retainContextTabs / overflowTabs / setTabDirty / togglePin`
- Right Overlay Host（SHELL-06）：`openOverlay / pushOverlay / topOverlay / closeOverlay / clearOverlays / overlayWidthFor / OVERLAY_POLICIES`
- Bottom 状态聚合（SHELL-05）：`deriveBottomStatus / maxLevel`
- 外观与预览：`appearance/shell.css`、`appearance/appearance.json`、`appearance/capabilities.json`、`preview/index.html`
- HTML 装配器（0.4.0）：`renderConsoleShell(model, icon)`、`renderConsoleNav`、`renderConsoleNavSections`、`renderConsoleNavButton`、`renderConsoleTabs`、`renderConsoleStatuses`；输出标准五区结构与槽位，图标由调用方注入，应用不再手拼壳标记。导航模型支持 `navSections` 分区、带 `children` 的分组折叠子菜单、`state: planned/disabled`、`badge`/`subtitle`；账号栏输出整行 `.kw-account-trigger` 按钮（首字头像 + 名称 + 右箭头）
- 装配示例：`examples/cockpit-shell.html`（静态参考示例，浏览器直接打开）

## 装配契约（优先调用 renderConsoleShell；静态页参照 examples/cockpit-shell.html，不要自己拼）

1. **加载顺序**：`cockpit-tokens/{tokens,base,texture,shell-geometry.generated}.css` → `cockpit-theme/theme.css` → `base-primitives/{surface,button,row}.css` → `svg-icons/icon.css`（图标唯一规格层）→ 本包 `shell.css`。少任何一层都会缺变量。
2. **行容器**：所有横排都挂 `.kw-row`（行高 / 内边距 / 间距的唯一来源），语义类 `.kw-topbar` / `.kw-tabbar` / `.kw-rail-head` / `.kw-account-bar` 只覆盖差异。**不写 height/padding/gap**。
3. **面板**：`.kw-panel` = 面板底 + 发丝边 + 12 圆角 + 阴影一档；`.kw-card` = 抬升档。不要再写 box-shadow 或 border。
4. **按钮**：`.kw-btn` + 变体 `is-primary` / `is-secondary` / `is-ghost` / `is-danger` / `is-link` + 档位 `is-sm` / `is-md` / `is-lg` + `is-icon-only`。按钮内图标尺寸由 `.kw-btn svg` 统一收口，禁止给 svg 单独写宽高。
5. **结构骨架**：`.kw-shell > .kw-topbar-band(.kw-panel) + .kw-body > .kw-rail-space + .kw-rail + .kw-main-col > .kw-tabs + .kw-center`。
   - `.kw-rail` 默认是**收起浮层**（`translateX(-110%)`），常驻展开必须写 `data-collapsed="false"`。
   - `.kw-rail-space` 宽度取 `--kw-c-shell-frame-rail-width`（运行时写回，默认 0）；静态页直接给它 `width:var(--kw-c-rail-width)`。
   - `.kw-rail` 宽 = `--kw-c-rail-flyout-width`；展开态由占位条过渡，不要手写 width。
6. **导航项**：`.kw-btn.is-ghost.is-md.kw-nav-row`，内部 `<span class="label">图标 + .kw-nav-label</span>`，可选 `.kw-nav-badge`/`.kw-nav-subtitle`；选中加 `is-active`，禁用加 `is-disabled`，规划中加 `is-planned`。悬停/焦点反馈由 `.kw-btn.is-ghost` 统一提供，不在导航行另写背景色。分组用 `.kw-nav-group` + `.kw-nav-children.is-open` + `.kw-nav-chevron.is-closed`，通过 `data-group`/`aria-expanded` 驱动折叠。
7. **标签**：`.kw-tab > .kw-tab-main(含 .kw-tab-name) + .kw-tab-close`；关闭键默认透明，悬停/选中浮现（触屏常显）。

## 契约要点

- 五区 ID 与顺序冻结；`right-overlay` 只在 `OVERLAY_SLOTS`，不在 `REGIONS`。
- `appearance.json.anatomy = 五区 + overlaySlots`；`geometrySource.file = src/geometry.ts`。
- 几何唯一源 `src/geometry.ts` → `appearance.json.geometry` 镜像 + `cockpit-tokens` 几何镜像（`shell-geometry.generated.css`），测试对账并校验 768 断点。
- Overlay 默认单主面板，模态确认层用后进先出栈；Esc/遮罩遇脏内容阻断；关闭后焦点归还触发控件；遮罩关闭按面板类型策略。
- 导航注册失败（重复 ID、未知路由、非法槽位、非法 order）隔离为诊断，不使 Shell 崩溃；权限/能力/运行模式过滤只影响可见性，不是授权边界。
- 标签身份 = `(contextKey, viewId)`；脏标签关闭默认阻断，需显式 `force`；固定标签不被“关闭其他/关闭右侧”移除。
- Bottom 每项都给出 `level + iconId + label + detail`，不允许只靠颜色；Runtime 连接与同步状态分别表达，离线/过期标记 `stale`。

## 当前边界（未验证项）

- 本包是 Shell 的**契约、状态内核与标准 HTML 装配器**；`preview/index.html` 是最小可运行参考页（静态示例数据），不是生产应用入口。
- Rail 收起宽当前为 0（整栏隐藏）；是否改为 64–72px 图标条属破坏性契约变更，待 ADR 裁决（见 SHELL-00 台账 G-06）。
- 控件档位已统一为 24/24/28/32（xs/sm/md/lg），导航与账号栏使用 `is-md`（28px）；`notifications` 能力仍为 `unsupported`（G-08）。
- 已有真实浏览器交互与计算样式断言（hover 背景、字号/行高、账号栏宽度），但像素级图像 diff 基线与性能预算尚未纳入默认门禁，不得宣称 stable 或性能合规。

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
- 0.4.0 新增：`src/assembly.ts` 标准五区 HTML 装配器与 `tests/assembly.test.ts`（统一应用改为调用该装配器，不再手写壳标记；图标统一注入 svg-icons 渲染）
- 0.2.0 新增：`src/navigation.ts`、`src/tabs.ts`、`src/overlay.ts`、`src/status.ts`、`preview/index.html`（SHELL-01~09 契约施工，非历史归档来源）