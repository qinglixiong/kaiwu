/** switch 组件的公开入口：跨包只从这里 import Switch 与类型，不 import 内部 src/。 */
export { Switch } from './src/component.ts';
export { createReactSwitchBinding, toReactSwitchNode } from './src/bindings/react.ts';
export type { ReactSwitchApi, ReactSwitchProps } from './src/bindings/react.ts';
export { h, cls, fragment, text, escapeHtml, renderToHtml, SERIALIZE_PROTOCOL } from './src/runtime.ts';
export type { SwitchProps, SwitchSize, SwitchContent, SwitchChangeInfo } from './src/component.ts';
export type { VNode, VNodeChild } from './src/runtime.ts';
