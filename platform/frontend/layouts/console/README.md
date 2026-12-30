# console

> 消费侧桶 `frontend` · 种类 `layouts` · 版本 `0.10.0` · 来源 `platform/frontend/layouts/console`

## 职责

Kaiwu 唯一统一应用的全局五区 Shell 物理布局（`rail`/`topbar`/`tabstrip`/`content`/`bottom`），`right-overlay` 是可选覆盖槽位而非第六区。

0.8.0 起，本包通过 `appearance/capabilities.json`（`kaiwu.shell-slots/1`）声明**物理区域 + 12 个固定语义槽位的能力状态与绑定**：`primary-nav` 落到 `side / side-panel`（手机断点覆写为 `drawer / drawer-list`），`topbar` 落到 `header / action-band`，`page-header` 与 `main` 落到 `content`，`brand` 显式降级到 `project-switcher`。`rail`、`tabstrip` 等只是本布局的物理区域/表现名，不再出现在模块注册的语义槽位里；能力声明合法性与切布局预检由 `shell-slots` 公开契约和统一应用组合根负责。

0.9.0 起通过 `appearance/navigation.json`（`kaiwu.navigation-layout/1`）声明主导航为 `side-panel`、支持任意深度与局部导航；装配器消费统一解析后的导航上下文，在侧栏顶部渲染返回、根标题与面包屑，局部树由平台递归渲染，并在内容区顶部输出面包屑；页面不得再自绘侧栏。

纯函数布局几何、断点抽屉换结构、左栏收放、右侧浮层几何，Tabstrip、Overlay Host、Bottom 状态聚合与导航上下文呈现，以及**标准五区 HTML 装配器**（纯字符串输出，不读全局、不做 DOM 操作）；不含能力预检或降级协商。
外观唯一源为 `appearance/shell.css` + `appearance/appearance.json`；几何数值唯一源为 `src/geometry.ts`（`appearance.json.geometry` 与 `tokens/cockpit-tokens/appearance/shell-geometry.generated.css` 为镜像），由 `tests/contract.test.ts` 断言一致。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json`、`stories/` 与 `tests/`；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现。预览入口由统一应用资产体验中心按 `stories/console-shell.json`（`kaiwu.asset-preview/1`）动态渲染，不提交静态 HTML 示例页。

- 几何与区域：`createShellState(options): ShellState`、`isDrawer / railWidth / gridTemplate / rightOverlayBox / isOverlaySlot`、`REGIONS / OVERLAY_SLOTS / GEOMETRY / GEOMETRY_VARS / geometryValue`
- 导航与上下文（SHELL-03，0.9.0）：导航模型与解析由平台公开契约 `navigation`（`kaiwu.navigation/1`）提供；Console 只导出 `renderConsoleNavContext`、`renderConsoleContentBreadcrumb`、`renderConsoleNavButton` 等呈现函数，接收平台解析后的分区、激活路径、局部导航根、返回与面包屑（旧 `src/navigation.ts` 与内置注册表已删除）
- Tabstrip（SHELL-04）：`openTab / activateTab / closeTab / closeOtherTabs / closeRightTabs / retainContextTabs / overflowTabs / setTabDirty / togglePin`
- Right Overlay Host（SHELL-06）：`openOverlay / pushOverlay / topOverlay / closeOverlay / clearOverlays / overlayWidthFor / OVERLAY_POLICIES`
- Bottom 状态聚合（SHELL-05）：`deriveBottomStatus / maxLevel`
- 外观与预览：`appearance/shell.css`、`appearance/appearance.json`、`appearance/capabilities.json`（槽位布局声明 `kaiwu.shell-slots/1`）、`appearance/navigation.json`（导航承载声明 `kaiwu.navigation-layout/1`）、`stories/console-shell.json`（`kaiwu.asset-preview/1`，每个故事通过 `props.slots` 声明覆盖的语义槽位）
- React 19 官方薄绑定（0.10.0）：`createConsoleShellBinding(ReactApi)` 返回 `ConsoleShell` 与导航/标签/状态/动作/工具条/视图切换组件；注入 `createElement`/`Fragment`，不 import React、不打包框架。组件直接从 `ConsoleShellModel` 生成 React 元素，保持与 legacy 字符串装配器相同的 DOM 契约（id / class / data-* / aria-*），并用独立消费者验证 SSR 与 hydration；`tests/react-binding.test.ts` 在真实浏览器归一化对比两种输出结构一致。
- HTML 装配器（0.5.0，迁移期兼容）：`renderConsoleShell(model, icon)`、`renderConsoleNav`、`renderConsoleNavSections`、`renderConsoleNavButton`、`renderConsoleTabs`、`renderConsoleStatuses`、`renderConsoleTopActions`、`renderConsoleToolbar`、`renderConsoleViewToggle`、`consoleShellRuntimeScript()`；输出驾驶舱完整结构：左栏通高（`kw-rail-space + aside#rail`）与右内容列（`kw-main-col` 内依次 `kw-topbar-band`、`kw-tabs`、`kw-center`、`kw-bottom-wrap`），以及移动抽屉、右浮层、账号/项目切换菜单、顶栏动作带（`#top-more` 溢出）、悬浮工具条、视图切换、保存胶囊。导航叶项默认输出 `<a href="#/route">`（planned/disabled 为 `aria-disabled` span），分组为 button + `.kw-nav-group/.kw-nav-children/.kw-nav-chevron`。壳交互运行时由 `renderConsoleShell` 自动内联，页面只通过 `kw:tabs-close`/`kw:tabs-close-all`/`kw:overlay-close` 事件协作
- 预览故事：`stories/console-shell.json` 由统一应用资产中心通过 `/assets/preview/console?story=&theme=` 实时渲染；静态 HTML 仅在测试需要时按需生成，不入库、不作为入口。

## 装配契约（优先调用 renderConsoleShell；不要自己拼壳，也不按资产维护静态示例页）

1. **加载顺序**：`cockpit-tokens/{tokens,base,texture,shell-geometry.generated}.css` → `cockpit-theme/theme.css` → `base-primitives/{surface,button,row}.css` → `svg-icons/icon.css`（图标唯一规格层）→ 本包 `shell.css`。少任何一层都会缺变量。
2. **行容器**：所有横排都挂 `.kw-row`（行高 / 内边距 / 间距的唯一来源），语义类 `.kw-topbar` / `.kw-tabbar` / `.kw-rail-head` / `.kw-account-bar` 只覆盖差异。**不写 height/padding/gap**。
3. **面板**：`.kw-panel` = 面板底 + 发丝边 + 12 圆角 + 阴影一档；`.kw-card` = 抬升档。不要再写 box-shadow 或 border。
4. **按钮（壳私有）**：`.kw-btn` + 变体 `is-primary` / `is-secondary` / `is-ghost` / `is-danger` / `is-link` + 档位 `is-sm` / `is-md` / `is-lg` + `is-icon-only`。按钮内图标尺寸由 `.kw-btn svg` 统一收口，禁止给 svg 单独写宽高。`.kw-btn` 只服务外壳布局的结构件（导航行、关闭键、折叠键、账号/项目触发器、标签关闭键），由本包装配器产出；页面与内容区的动作按钮一律走组件 `button` 的公开入口 `Button()`（`platform/app/ui.ts` 的 `buttonHtml`），不照抄 `.kw-btn`。
5. **结构骨架**：`.kw-shell > .kw-body > (.kw-rail-space + aside#rail) + .kw-main-col > (.kw-topbar-band(.kw-panel) + .kw-tabs + .kw-center + .kw-bottom-wrap)`，末尾 `.kw-drawer` 与 `#overlay.kw-right`。
   - 左栏通高在最左；顶栏/标签/内容/底栏同属右内容列，不再有通栏顶栏。
   - `.kw-rail-space` 宽度取 `--kw-c-shell-frame-rail-width`；桌面展开必须 `data-collapsed="false"`，移动端 `#rail` 由运行时迁入 `#nav-drawer-panel` 并加 `is-drawer`。
   - `.kw-rail` 宽 = `--kw-c-rail-flyout-width`；展开态由占位条过渡，不要手写 width。
6. **导航项**：可跳转叶项用 `<a class="kw-btn is-ghost is-md kw-nav-row" href="#/route" data-route>`，阻断态用 span + `aria-disabled`；内部 `<span class="label">图标 + .kw-nav-label</span>`，可选 `.kw-nav-badge`/`.kw-nav-subtitle`；选中加 `is-active`，悬停/焦点反馈由 `.kw-btn.is-ghost` 统一提供。分组用 `.kw-nav-group` + `.kw-nav-children.is-open` + `.kw-nav-chevron.is-closed`，由 `data-group`/`aria-expanded` 驱动折叠。
7. **标签**：`.kw-tab > .kw-tab-main(含 .kw-tab-name) + .kw-tab-close`；关闭键默认透明，悬停/选中浮现（触屏常显）；固定标签不带关闭键，单标签时关闭全部隐藏。
8. **按钮与动作**：顶栏动作带 `.kw-top-action-slot`（`data-keep` 固定项、收起时溢出到 `#top-more` 菜单）、主按钮 `.kw-btn` 的 hover/active/focus-visible/disabled/loading 全由 `base-primitives/button.css` 与 shell 令牌提供。

## 契约要点

- 五区 ID 与顺序冻结；`right-overlay` 只在 `OVERLAY_SLOTS`，不在 `REGIONS`。
- `appearance.json.anatomy = 五区 + overlaySlots`；`geometrySource.file = src/geometry.ts`。
- 几何唯一源 `src/geometry.ts` → `appearance.json.geometry` 镜像 + `cockpit-tokens` 几何镜像（`shell-geometry.generated.css`），测试对账并校验 768 断点。
- Overlay 默认单主面板，模态确认层用后进先出栈；Esc/遮罩遇脏内容阻断；关闭后焦点归还触发控件；遮罩关闭按面板类型策略。
- 导航注册失败（重复 ID、未知路由、传入 `knownSlots` 时的非法槽位、非法 order）隔离为诊断，不使 Shell 崩溃；权限/能力/运行模式过滤只影响可见性，不是授权边界。
- 语义槽位固定、物理区域由布局声明：`primary-nav` 在五区布局是 `side / side-panel`，在顶栏布局可以是 `header / menubar`；模块与页面只依赖语义槽位。
- 标签身份 = `(contextKey, viewId)`；脏标签关闭默认阻断，需显式 `force`；固定标签不被“关闭其他/关闭右侧”移除。
- Bottom 每项都给出 `level + iconId + label + detail`，不允许只靠颜色；Runtime 连接与同步状态分别表达，离线/过期标记 `stale`。

## 当前边界

- 本包是 Shell 的**契约、状态内核、标准 HTML 装配器与壳交互运行时**；可交互预览统一走统一应用资产体验中心（读取 `stories/`），本包不维护静态预览页。
- Rail 收起宽当前为 0（整栏隐藏）；是否改为 64–72px 图标条属破坏性契约变更，待 ADR 裁决（见 SHELL-00 台账 G-06）。
- 控件档位已统一为 24/24/28/32（xs/sm/md/lg），导航与账号栏使用 `is-md`（28px）；`notifications` 能力仍为 `unsupported`（G-08）。
- 视觉与交互对照以真实浏览器计算样式与截图核对（`npm run evidence:app`）；不设图像 diff 门禁。
- 顶栏/工具栏/视图切换等槽位由 `ConsoleShellModel` 提供，未传时对应槽位为空；应用项目切换菜单当前由 `railSwitcher` 渲染，真正的跨项目切换数据由宿主传入。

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
- 0.9.1 变更：底栏状态条改为行内 flex 垂直居中（图标、文字、分隔符按行中线对齐），状态色与陈旧态样式归位壳资产；右浮层宽度改由 `--kw-c-shell-right-width` 令牌提供，统一应用不再内联覆盖壳样式。
- 0.9.0 变更：新增 `appearance/navigation.json` 导航承载声明（`side-panel`、任意深度、支持局部导航）；装配器消费统一导航上下文，支持局部导航根、返回、面包屑与递归分组；删除内置 `src/navigation.ts` 与旧 `createNavRegistry` 体系。
- 0.8.0 变更：`appearance/capabilities.json` 升级为 `kaiwu.shell-slots/1` 布局槽位声明（7 个物理区域 + 12 固定语义槽位绑定 + 12 固定壳能力），移除 `SHELL_SLOTS` 物理白名单导出，`createNavRegistry` 改为组合根注入 `knownSlots`；`stories/console-shell.json` 每个故事通过 `props.slots` 声明覆盖槽位，供资产中心按 `global / navigation / content` 槽位树归类。
- 0.7.0 变更：`stories/console-shell.json` 升级为多端维度——`ends` 声明桌面 1440×900 / 平板 1024×768 / 手机 390×844，`overview` 默认三端并排、`navigation-states` 收窄桌面/平板、`mobile-drawer` 为手机端专属故事（默认展开抽屉）；接入应用内工作台预览。
- 0.6.0 变更：预览改为统一资产体验中心驱动——新增 `stories/console-shell.json` 与 `manifest.preview`，删除 `examples/cockpit-shell.html` 与 `preview/index.html` 两个静态页（预览 HTML 只按需生成）；正式接入 `kaiwu.asset-preview/1` 契约。
- 0.5.0 新增：驾驶舱布局机制完整复刻——左栏通高 + 右内容列五区结构、移动抽屉/右浮层/账号与项目切换菜单/顶栏动作溢出/悬浮工具条/视图切换/保存胶囊、锚点导航语义、壳交互运行时 `src/runtime.ts` 自动内联（分组折叠、标签关闭、菜单、折叠预览、抽屉、浮层拖拽与 Esc 分层）；应用只保留业务层脚本并通过事件协作。
- 0.4.0 新增：`src/assembly.ts` 标准五区 HTML 装配器与 `tests/assembly.test.ts`（统一应用改为调用该装配器，不再手写壳标记；图标统一注入 svg-icons 渲染）
- 0.2.0 新增：`src/navigation.ts`、`src/tabs.ts`、`src/overlay.ts`、`src/status.ts`、`preview/index.html`（SHELL-01~09 契约施工，非历史归档来源）