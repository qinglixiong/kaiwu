# view-runtime

平台无头核心的视图节点协议与属性校验：`VNode`（`h` / `fragment` / `portal` / `text` / `iconVNode` / `cls`）与组件声明式入口共用的属性守卫（`assertProps` / `pickEnum` / `pickBool` / `pickFn` / `pickDataAriaProps`）。

只描述结构，不做 HTML 字符串序列化；实际渲染由宿主框架绑定（React / Vue 官方薄绑定）完成。
