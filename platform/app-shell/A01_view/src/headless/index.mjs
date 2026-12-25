// A01 视图层 · 无头组件注册表（名称 → 纯渲染函数）与统一渲染入口。
// 渲染模型只读 { props, state, dispatch }，不持状态、不访问 DOM、不依赖任何框架。
import * as D from './display.mjs';
import * as I from './interactive.mjs';
export { VNODE_PROTOCOL, h, portal, fragment, cls } from './vnode.mjs';
export { SERIALIZE_PROTOCOL, renderToHtml } from './serialize.mjs';

export const COMPONENT_RENDERERS = Object.freeze({
  alert: D.renderAlert,
  badge: D.renderBadge,
  button: I.renderButton,
  checkbox: I.renderCheckbox,
  codeview: D.renderCodeview,
  dialog: I.renderDialog,
  empty: D.renderEmpty,
  field: D.renderField,
  icon: D.renderIcon,
  input: I.renderInput,
  menu: I.renderMenu,
  pagination: I.renderPagination,
  popover: I.renderPopover,
  progress: D.renderProgress,
  select: I.renderSelect,
  sheet: I.renderSheet,
  skeleton: D.renderSkeleton,
  stack: D.renderStack,
  surface: D.renderSurface,
  switch: I.renderSwitch,
  table: I.renderTable,
  tabs: I.renderTabs,
  text: D.renderText,
  toast: I.renderToast,
  toolbar: D.renderToolbar,
  tooltip: I.renderTooltip,
  tree: I.renderTree,
});

export const COMPONENT_NAMES = Object.freeze(Object.keys(COMPONENT_RENDERERS));

export function renderComponent(name, ctx = {}) {
  const fn = COMPONENT_RENDERERS[name];
  if (!fn) throw new Error(`A01 未登记的无头组件：${name}`);
  return fn({ props: ctx.props ?? {}, state: ctx.state ?? {}, dispatch: ctx.dispatch ?? (() => false) });
}
