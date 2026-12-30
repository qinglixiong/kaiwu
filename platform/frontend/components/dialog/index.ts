/** dialog 组件的公开入口：跨包只从这里 import Dialog 与类型，不 import 内部 src/。 */
export { Dialog } from './src/component.ts';
export { createReactDialogBinding, toReactDialogNode } from './src/bindings/react.ts';
export type { ReactDialogApi, ReactDialogProps } from './src/bindings/react.ts';
export { createDialogBehavior } from './src/behavior.ts';
export { h, cls, fragment, text, escapeHtml, renderToHtml, SERIALIZE_PROTOCOL } from '#kaiwu/view-runtime';
export type { DialogProps, DialogSize, DialogBehaviorState } from './src/component.ts';
export type { DialogBehavior, DialogBehaviorOptions, DialogDispatchEvent, DialogFocusDirective } from './src/behavior.ts';
export type { VNode, VNodeChild } from '#kaiwu/view-runtime';
