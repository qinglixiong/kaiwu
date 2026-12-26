# console

> 消费侧桶 `frontend` · 种类 `layouts` · 版本 `0.2.0` · 来源 `platform/frontend/layouts/console`

## 职责

Kaiwu 唯一统一应用的全局五区 Shell 契约（`rail`/`topbar`/`tabstrip`/`content`/`bottom`），`right-overlay` 是可选覆盖槽位而非第六区。
纯函数布局几何、断点抽屉换结构、左栏收放、右侧浮层几何，以及导航/上下文、Tabstrip、Overlay Host、Bottom 状态聚合四组纯状态契约；不读全局、不做 DOM，不含能力预检或降级协商。
外观与几何数值唯一源为 `appearance/appearance.json` 与 `src/geometry.ts`；`look.css` 的 `--sh-*` 变量是壳私有镜像，由 `tests/contract.test.ts` 断言三方一致。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- 几何与区域：`createShellState(options): ShellState`、`isDrawer / railWidth / gridTemplate / rightOverlayBox / isOverlaySlot`、`REGIONS / OVERLAY_SLOTS / GEOMETRY / GEOMETRY_VARS / geometryValue`
- 导航与上下文（SHELL-03）：`createNavRegistry / visibleNavItems / canAccessRoute / canSwitchContext / SHELL_SLOTS`
- Tabstrip（SHELL-04）：`openTab / activateTab / closeTab / closeOtherTabs / closeRightTabs / retainContextTabs / overflowTabs / setTabDirty / togglePin`
- Right Overlay Host（SHELL-06）：`openOverlay / pushOverlay / topOverlay / closeOverlay / clearOverlays / overlayWidthFor / OVERLAY_POLICIES`
- Bottom 状态聚合（SHELL-05）：`deriveBottomStatus / maxLevel`
- 外观与预览：`appearance/look.css`、`appearance/appearance.json`、`preview/index.html`

## 契约要点

- 五区 ID 与顺序冻结；`right-overlay` 只在 `OVERLAY_SLOTS`，不在 `REGIONS`。
- `appearance.json.anatomy = 五区 + overlaySlots`；`geometrySource.file = src/geometry.ts`。
- 几何唯一源 `src/geometry.ts` → `look.css` `--sh-*` 镜像 + `appearance.json.geometry` 镜像，测试三方对账并校验 768 断点字面量。
- Overlay 默认单主面板，模态确认层用后进先出栈；Esc/遮罩遇脏内容阻断；关闭后焦点归还触发控件；遮罩关闭按面板类型策略。
- 导航注册失败（重复 ID、未知路由、非法槽位、非法 order）隔离为诊断，不使 Shell 崩溃；权限/能力/运行模式过滤只影响可见性，不是授权边界。
- 标签身份 = `(contextKey, viewId)`；脏标签关闭默认阻断，需显式 `force`；固定标签不被"关闭其他/关闭右侧"移除。
- Bottom 每项都给出 `level + iconId + label + detail`，不允许只靠颜色；Runtime 连接与同步状态分别表达，离线/过期标记 `stale`。

## 当前边界（未验证项）

- 本包是 Shell 的**契约与纯状态内核**，不含浏览器宿主实现；`preview/index.html` 是最小可运行参考页（静态示例数据），不是生产应用入口。
- Rail 收起宽当前为 0（整栏隐藏）；是否改为 64–72px 图标条属破坏性契约变更，待 ADR 裁决（见 SHELL-00 台账 G-06）。
- 30px 统一行高待真实浏览器实测后决定（G-07）；`notifications` 能力仍为 `unsupported`（G-08）。
- 统一视觉回归、真实浏览器交互、WCAG 2.2 AA、性能预算尚未完成，不得宣称 stable 或合规。
- 历史类名 `.hs-skip` / `.hs-shell` 作为公开样式契约保留，未批量重命名。

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/design-system/A10_design_system/shells/console/src/geometry.mjs
- archive/legacy-platform/design-system/A10_design_system/shells/console/src/shell.mjs
- archive/legacy-platform/design-system/A10_design_system/shells/console/look.css
- archive/legacy-platform/design-system/A10_design_system/shells/console/appearance.json
- archive/legacy-platform/design-system/A10_design_system/shells/console/capabilities.json
- 0.2.0 新增：`src/navigation.ts`、`src/tabs.ts`、`src/overlay.ts`、`src/status.ts`、`preview/index.html`（SHELL-01~09 契约施工，非历史归档来源）
