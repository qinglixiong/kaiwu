/** tabs 组件的公开入口：跨包只从这里 import 状态机、React 绑定与类型，不 import 内部 src/。 */
export { resolveActive, initialState, selectTab, togglePicker, moveFocus } from './src/tabs.ts';
export { createReactTabsBinding } from './src/bindings/react.ts';
export type { ReactTabsApi, ReactTabsProps } from './src/bindings/react.ts';
export type { TabsItem, TabsProps, TabsState } from './src/tabs.ts';
