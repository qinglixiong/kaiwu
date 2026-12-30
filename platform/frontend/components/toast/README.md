# toast

> 消费侧桶 `frontend` · 种类 `components` · 版本 `0.5.0` · 来源 `platform/frontend/components/toast`

## 职责

轻提示组件：声明式结构 VNode（WAI-ARIA status/alert）+ 无头开启/关闭控制器 + 状态模型 + 外观样式。
成功/信息用 role=status + aria-live=polite；错误/警告升为 role=alert + assertive；关闭按钮可读名称为「关闭 + 标题」。

## 契约面

- 公开入口 `index.ts`：跨包只从这里 import 本包能力与类型，不直接引用 `src/` 内部文件。

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `Toast(props, content): VNode`
- `createToastController(props): Controller<ToastState>`
- `createReactToastBinding(ReactApi)` / `toReactToastNode(React, node)`：React 19 官方薄绑定（宿主注入 API，资产内零 React 静态 import）
- `toastReducer / toastActions / createAutoDismiss / createToastManager`（自动消失与多实例可选适配器，计时器可注入）
- `assertProps / pickEnum / pickBool / pickFn`
- `appearance/look.css + appearance/appearance.json`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/app-shell/A01_view/src/toast.mjs
- archive/legacy-platform/app-shell/A01_view/src/standard-props.mjs
- archive/legacy-platform/design-system/A02_interaction/src/toast.mjs
- archive/legacy-platform/client-runtime/A03_state/src/toast-state.mjs
- archive/legacy-platform/design-system/A10_design_system/components/toast/default/*
