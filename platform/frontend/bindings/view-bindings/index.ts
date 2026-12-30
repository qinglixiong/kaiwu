/**
 * view-bindings 公开入口：VNode 到宿主节点的纯翻译与标准绑定工厂。
 * 能力包的宿主绑定一律通过 `#kaiwu/view-bindings` 消费，不再各自复制翻译层。
 */
export { reactEventName, toReact, toVue, mapVNode } from './src/translate.ts';
export type { ReactApi, VueApi } from './src/translate.ts';
export { createReactBindings, createVueBindings, defineStandardElement } from './src/bind.ts';
export type { ComponentFactory, ControllerLike, HostBindingOptions } from './src/bind.ts';
