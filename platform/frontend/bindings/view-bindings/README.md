# view-bindings

> 消费侧桶 `frontend` · 种类 `bindings` · 版本 `0.1.0` · 来源 `platform/frontend/bindings/view-bindings`

## 职责

宿主渲染与水合薄绑定：把框架无关 VNode 翻译成 React/Vue 节点，并封装 React/Vue/Web Components 的标准组件绑定工厂。
宿主运行时由调用方注入，本包零第三方依赖；组件结构、状态、无障碍与外观不在此处复制。

## 契约面

对外仅暴露 `contract.d.ts`、`manifest.json`、`version.json` 与 `tests/` 契约测试；内核为 `src/*.ts`（零第三方依赖），不暴露内部实现文件。

- `toReact(React, vnode, opts) / toVue(VueApi, vnode, opts) / reactEventName`
- `createReactBindings / createVueBindings / defineStandardElement`
- `h / cls / portal / fragment / iconVNode`

## 退出方式

项目侧删除 `assets/<cap>/` 即完成退出；源码以拷源码方式分发，升级走显式同步，本包不注册、不上报、不依赖其它能力包。
`tests/` 下的卸载测试以临时目录拷贝-删除并扫描平台桶跨包引用，验证删除后项目与其它包零残留依赖。

## 来源竖切

- archive/legacy-platform/design-system/A08_rendering/src/vnode-translators.mjs
- archive/legacy-platform/design-system/A08_rendering/src/standard-bindings.mjs
- archive/legacy-platform/app-shell/A01_view/src/headless/vnode.mjs
