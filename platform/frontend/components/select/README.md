# select

## 职责

Select 标准下拉能力：S05 可移植状态机（core）、WAI-ARIA APG Combobox 声明式结构（role=combobox/listbox/option）、展开/方向键/Escape/选择、禁用选项跳过与无障碍属性，以及 S06 注入式 React/Vue 宿主绑定（首个可移植核心 + 多宿主闭环）。

`searchable` 打开独立浮层：搜索框与可滚动列表在浮层内，收起态保留隐藏的 listbox 保证 `aria-controls` 始终指向真实节点；`searchPlaceholder` 定制提示，`onSearch(query)` 由消费侧通过 `options` 受控过滤，核心状态机不增加第二套过滤规则。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。
- `createReactSelectBinding(React)`：结构产出与点击 / 键盘 / 隐藏字段同步的唯一归属，平台统一应用与组件预览都挂同一个绑定。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；源码为 `src/*.ts`（零第三方依赖）。唯一跨包依赖是平台统一触发契约 `trigger-contract` 的公开入口 `index.ts`：开合状态迁移（打开 / 切换 / 关闭 / 确认候选项）全部走 `decideTriggerOpen` / `decideTriggerClick` / `decideDismiss`，本包不私藏第二份开关规则；`manifest.dependencyClosure.files` 登记该闭包文件，拷源码走时一并带走。

- S05 core：`createSelectModel / initialSelectState / transition(state, model, action)`（`src/core.ts`，纯状态转移，无框架/DOM/Node import）
- S07 声明式视图：`renderSelectView(model, state, dispatch, options)`（`src/view.ts`）
- 兼容入口：`Select(props, content?): VNode`、`createSelectBehavior(props): Behavior`、`createReactSelectBinding(React)` / `toReactSelectNode(React, node)`
- S06 宿主绑定：`createSelectController`（`src/bindings/controller.ts`）、`createReactSelectBinding(ReactApi)`（`src/bindings/react.ts`）、`createVueSelectBinding(VueApi)`（`src/bindings/vue.ts`）；宿主 API 由调用方注入，资产内零 React/Vue 静态 import
- 共享 conformance：`SELECT_VECTORS`、`SELECT_HOST_SCENARIOS`、`runSelectCoreConformance`（`conformance/vectors.ts`）
- 绑定由 `createReactSelectBinding` / `createVueSelectBinding` 公开，宿主注入框架运行时；声明式核心仅供绑定内部组合

React / Vue 是消费方宿主的 peer/runtime 依赖，不随资产副本打包；clean consumer 测试验证仅复制本资产即可在两类宿主独立构建与运行。验证：`node --test platform/frontend/components/select/tests/*.test.ts`（真实宿主用例需 Playwright/Chrome；CI `frontend-evidence` 以 `KAIWU_REQUIRE_BROWSER=1` 强制运行）。

## 退出方式

项目侧删除 `assets/select/` 即完成退出；升级走显式同步（`copy-asset --diff` 审查后 `--upgrade --apply`），不静默覆盖本地修改。

## 外观皮肤

`appearance/look.css` + `appearance/appearance.json`：默认皮肤只消费驾驶舱语义令牌与组件绑定变量；宿主须先加载 `cockpit-tokens` 与 `base.css`。
