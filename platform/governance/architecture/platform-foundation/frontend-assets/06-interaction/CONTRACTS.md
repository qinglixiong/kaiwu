# 契约入口与字段

> 代码现状与缺口定位归 [IMPLEMENTATION.md](IMPLEMENTATION.md)；本层无独立资产树，下列契约均归属承载资产。

## 一、槽位与交互能力契约（shell-slots）

承载位与挂载模式的封闭枚举在 [`shell-slots/src/index.ts`](../../../../../public/contracts/shell-slots/src/index.ts)：

- `SHELL_SURFACES`：`drawer / popover / sheet / dialog`；挂载模式 `inline / trigger / yield`。
- `SHELL_INTERACTION_CAPABILITIES`：导航进入/多级/多选/拖拽排序、页签多开/排序、浮层钉住、快捷键、动效减弱、主题切换、设置进入等 `interaction.*` 标识；另有应用自有 `app.*` 前缀。
- 能力三层口径：应用 `requires`（必须保住）/ `allow`（授权放弃到哪个形态）；形态 `provides`（兑现哪些能力）；`validateSlotCapabilities` 只校验标识合法、登记与授权目标真实。

消费方：求值器 `presentationChoiceFor` 按 `providesAll` 过滤候选；应用装配 `buildShellProfile` 构造页面要求。接线现状见 [IMPLEMENTATION.md](IMPLEMENTATION.md)。

## 二、视图协议（view-runtime）

[`view-runtime/src/vnode.ts`](../../../../../frontend/runtime/view-runtime/src/vnode.ts)：框架无关最小节点描述 `VNode`（tag / props / children，含 portal / fragment / text / 图标节点）；事件用 `on<DOM事件名>` 稳定拼写，不含框架词。属性守卫在 `props.ts`：`assertProps / pickEnum / pickBool / pickFn / pickDataAriaProps`。

消费方：所有组件与模板经此协议出节点；不做 HTML 序列化，渲染交给宿主绑定。

## 三、宿主绑定（view-bindings）

[`view-bindings/`](../../../../../frontend/bindings/view-bindings/) 是宿主差异的唯一入口：`toReact / toVue / reactEventName`、`createReactBindings / createVueBindings / defineStandardElement`；宿主运行时由调用方注入，包内零第三方依赖。组件结构、状态、无障碍与外观不在此层复制。

## 四、客户端壳控制器（app/clients）

[`shell-controller.ts`](../../../../../app/clients/shell-controller.ts) 对外契约面：

- 状态快照：`AppState`（`spec / page / title / tabs / nav / overlay`）、`dark`、`viewport{width,breakpoint}`。
- 事件通道：`kw:navigate`、`kw:route-param(s)`、`kw:tabs-close(|-all)`、`kw:nav-refresh`、`kw:overlay-close`；浮层触发按 `data-overlay-kind` + `data-resource-id`；主题点击按 `data-top-action="theme"`。
- 模型装配：`buildModel` 把页面节点、浮层节点、图标、视口与明暗喂给绑定；控制器不 import React 也不 import Vue。

## 五、缺口（契约缺位如实写）

- 能力要求链路未接生产求值：`buildShellProfile` 不构造 `slotCapabilities / capabilities`，求值 options 不传 `requires / allow`；「能力在新外壳下不可用」当前不可静态发现。
- 承载位预算模型只有 `drawer` 一档；`popover / sheet / dialog` 预算恒返回未知，契约未给盒子尺寸与承载分类交叉校验规则。
- 运行时呈现维度切换（外壳/档位/语汇/密度）无状态契约与事务状态机；现有预检只在出文档前生效。
