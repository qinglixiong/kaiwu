# button

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.5.0` · 来源 `platform/frontend/components/button`

公开入口：`index.ts`（跨包只从这里 import 本包能力与类型，不直接引用 `src/`）。

## 职责

触发单一动作的标准按钮：声明式结构 VNode + 无头 APG 交互控制器 + 按压/加载状态模型 + 外观样式。
支持 solid/plain/text 变体、五种语义色调、三档尺寸、禁用/加载/图标与链接模式；枚举与未登记属性均拒绝。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `Button(props, label): VNode`
- `createReactButtonBinding(ReactApi)` / `toReactButtonNode(React, node)`：React 19 官方薄绑定（宿主注入 API，资产内零 React 静态 import）
- `createButtonController(props): Controller<ButtonState>`
- `buttonReducer / buttonActions / selectButtonBusy`
- `h / cls / portal / fragment / text / iconVNode`
- `appearance/look.css + appearance/appearance.json`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/app-shell/A01_view/src/button.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs
- archive/legacy-platform/design-system/A02_interaction/src/button.mjs
- archive/legacy-platform/design-system/A02_interaction/src/headless/core.mjs
- archive/legacy-platform/client-runtime/A03_state/src/button-state.mjs
- archive/legacy-platform/design-system/A10_design_system/components/button/default/*
