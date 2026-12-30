/** select 组件的公开入口：跨包只从这里 import Select 与类型，不 import 内部 src/。 */
export { Select } from './src/component.ts';
export { createSelectBehavior } from './src/behavior.ts';
export { renderSelectView } from './src/view.ts';
export type { SelectProps, SelectOption, SelectSize, SelectBehaviorState } from './src/component.ts';
export type { SelectValue, SelectState, SelectAction, SelectEffect, SelectModel, SelectTransition } from './src/core.ts';
export type { SelectBehavior, SelectDispatchEvent } from './src/behavior.ts';
export type { SelectDispatch } from './src/view.ts';
export { createReactSelectBinding, toReactSelectNode } from './src/bindings/react.ts';
export type { ReactSelectApi, ReactSelectProps } from './src/bindings/react.ts';
export { createVueSelectBinding, toVueSelectNode } from './src/bindings/vue.ts';
export type { VueSelectApi } from './src/bindings/vue.ts';
