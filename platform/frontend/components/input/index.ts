/** input 组件的公开入口：跨包只从这里 import Input 与类型，不 import 内部 src/。 */
export { Input } from './src/component.ts';
export { createInputBehavior } from './src/behavior.ts';
export { createReactInputBinding, toReactInputNode } from './src/bindings/react.ts';
export type { ReactInputApi, ReactInputProps } from './src/bindings/react.ts';
export { h, cls, fragment, text, escapeHtml, renderToHtml, SERIALIZE_PROTOCOL } from '#kaiwu/view-runtime';
export type { InputProps, InputType, InputSize, InputBehaviorState, InputChangeInfo, InputBlurInfo } from './src/component.ts';
export type { InputBehavior, InputBehaviorOptions, InputDispatchEvent } from './src/behavior.ts';
export type { VNode, VNodeChild } from '#kaiwu/view-runtime';
