// design-system/A08_rendering 层公开面（#a08 唯一正门）：
// 一份无头组件资产（A01 渲染模型 + A02 控制器 + A10 外观）→ 多宿主薄绑定：
//   原生 DOM（mount）、React（createReactBindings）、Vue 3（createVueBindings）、React Native（createReactNativeBindings）、
//   Web Components（defineHeadlessElement(s)）。
export { componentContract, createComponentController, renderHeadless, HEADLESS_NAMES, PROTOCOLS, HEADLESS_COMPONENTS } from './runtime.mjs';
export { mount, DOM_HOST_CAPABILITIES } from './dom.mjs';
export { toReact, createReactBindings, reactEventName } from './react.mjs';
export { toVue, createVueBindings } from './vue.mjs';
export { toReactNative, createReactNativeBindings, RN_TAG_MAP } from './native.mjs';
export { defineHeadlessElement, defineHeadlessElements } from './web-component.mjs';
export { renderVNodeToString, escapeHtml } from './string.mjs';
export { bindTableDom } from './table-dom.mjs';

// S63 标准组件统一运行时与多宿主薄绑定（结构 A01 + 状态 A02/A03 + 外观 A10）
export {
  STANDARD_COMPONENT_NAMES,
  createStandardController,
  resolveStandardProps,
  renderStandardVNode,
  renderStandardToString,
  isStandardComponent,
} from './standard.mjs';
export { mountStandard, renderStandardToDom } from './standard-dom.mjs';
export {
  createStandardReactBindings,
  createStandardVueBindings,
  defineStandardElement,
  defineStandardElements,
} from './standard-bindings.mjs';
export {
  renderStaticDocument,
  renderStaticPage,
  createFetchHandler,
  createCloudFunctionHandler,
  createEdgeHandler,
} from './deploy.mjs';

export { hydrateStandard } from './hydrate.mjs';
