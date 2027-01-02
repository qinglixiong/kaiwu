# 代码现状定位

> 本文件只记代码里现在真实是什么、在哪；目标与完成态归 [TARGET.md](TARGET.md)，契约字段归 [CONTRACTS.md](CONTRACTS.md)。文档说法与代码不符时以代码为准，差异在本节末尾记录。

## 承载位置

- **绑定与样式**：[`react.ts`](../../../../../frontend/shells/implementations/partition/src/bindings/react.ts) 与 [`vue.ts`](../../../../../frontend/shells/implementations/partition/src/bindings/vue.ts) 出抽屉/浮层标记；框架无关的抽屉无障碍控制器在 [`drawer-a11y.ts`](../../../../../frontend/shells/implementations/partition/src/bindings/drawer-a11y.ts)（`attachDrawerA11y`，返回 `{ sync, detach }`）。交互样式在 [`shell.css`](../../../../../frontend/shells/implementations/partition/appearance/shell.css)。
- **客户端状态机**：[`shell-controller.ts`](../../../../../app/clients/shell-controller.ts)；React/Vue 客户端入口在 `clients/react/`、`clients/vue/`，注册表 [`clients/index.ts`](../../../../../app/clients/index.ts)。
- **协议与宿主绑定**：[`vnode.ts`](../../../../../frontend/runtime/view-runtime/src/vnode.ts)、[`view-bindings/src/`](../../../../../frontend/bindings/view-bindings/src/)。

## 现状事实

1. 控制器状态面（`AppState` + `dark` + `viewport`，`shell-controller.ts:37-59`）只有路由/页签/导航/浮层/明暗/视口；全文无 `layoutId / algorithm / profile / density` 状态位，也无换壳、换档动作入口。
2. 浮层关闭两条路径：`kw:overlay-close` 事件与全局 `keydown` 的 Escape（`shell-controller.ts:385-388`）；浮层取数失败保持关闭。
3. 明暗持久化：`applyTheme` 写 `document.documentElement.dataset.theme` 与 localStorage 键 `kaiwu.theme`（`shell-controller.ts:137-141`）；React/Vue 正式客户端启动时读同一键（`clients/react/app.ts:137`、`clients/vue/app.ts:29`）。页签、浮层、导航均为会话内内存态，不写存储。
4. 视口：`ResizeObserver` 取 content box 实测宽，`resolveBreakpoint` 由宿主注入；未测到时档位为 `null`，不编一个 desktop（`shell-controller.ts:219-247`）。
5. 抽屉行为：未受控走复选框承载开合（可静态导出）；受控走按钮 + `aria-expanded / aria-controls / aria-modal`，Esc 关闭、焦点归还、Tab 循环、滚动锁由 `attachDrawerA11y` 挂在同一状态上。
6. 能力要求链路未接线：[`check-shell-assets.ts:34`](../../../../../tools/check-shell-assets.ts) 自报 `requirementsWired: false`；[`shell.ts:230-240`](../../../../../app/shell.ts) `buildShellProfile` 只构造 `pages[].requires / requiresFeatures`，不构造 `slotCapabilities / capabilities`。
7. 承载位：枚举 `drawer / popover / sheet / dialog` 写在 [`shell-slots/src/index.ts:300`](../../../../../public/contracts/shell-slots/src/index.ts)，未独立版本化；预算只实现 `drawer`（`index.ts:320-330`），其余恒返回 `undefined`。`shell.css` 内 `sheet / dialog` 选择器为 0；popover 仅有阴影与定位偏移样式。
8. 视图协议与外壳运行时无关：`view-runtime` 只描述节点结构与属性守卫，不参与外壳装配；`view-bindings` 把 VNode 翻译成宿主节点并封装标准绑定工厂。

## 文档-代码差异记录

- 任务提示称绑定位于 `partition/bindings/{react,vue}.ts`；实际路径为 `partition/src/bindings/react.ts`、`vue.ts`（多一层 `src/`），以代码为准。
- 抽屉无障碍控制器框架无关、设计为三宿主共用；当前接线点只见于 React 预览 [`preview.ts:165-179`](../../../../../app/clients/react/preview.ts)；Vue 预览与正式客户端未挂载同一控制器，React/Vue 绑定在槽位交付与模型消费上是否完全同形，未逐行比对。
- 审计口径称 `view-bindings` 为宿主差异唯一入口；代码中组件包与外壳绑定均经该包出宿主节点，未见并行的框架直连。
- 任务提示把键盘/焦点/浮层关闭/持久化归在 binding 层统一；代码中抽屉焦点与 Esc 归绑定层控制器，浮层关闭与明暗持久化归壳控制器，绑定层只出标记，以代码为准。
