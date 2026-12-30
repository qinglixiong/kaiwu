/** cascade-nav 组件的公开入口：跨包只从这里 import 级联状态函数与类型，不 import 内部 src/。 */
export { initialCascadeState, selectCascade, selectBrowse, resolveCascade } from './src/cascade.ts';
export { createReactCascadeNavBinding } from './src/bindings/react.ts';
export type { ReactCascadeNavApi, ReactCascadeNavResult, ReactCascadeNavHook } from './src/bindings/react.ts';
export type { CascadeOption, CascadeLevelDef, CascadeState, CascadeLevelView, CascadeView } from './src/cascade.ts';
