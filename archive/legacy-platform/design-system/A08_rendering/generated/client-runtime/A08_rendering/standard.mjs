// A08 渲染与平台绑定层 · 标准组件统一运行时（单一无头内核 + 标准门面）
// 标准 15 组件的结构来自 A01 声明式 API，交互状态来自 A02 标准控制器/A03，
// 外观来自 A10 清单与 look.css；本文件只负责把二者接起来，不复制任何行为或样式。
import { STANDARD_COMPONENTS } from '../A01_view/index-browser.mjs';
import {
  createButtonController,
  createTableController,
  createInputController,
  createSelectController,
  createDialogController,
  createTabsController,
  createTooltipController,
  createToastController,
  createPopoverController,
  createMenuController,
} from '../A02_interaction/index-browser.mjs';
import { renderVNodeToString } from './string.mjs';

export const STANDARD_COMPONENT_NAMES = Object.freeze(Object.keys(STANDARD_COMPONENTS));

const CONTROLLER_FACTORIES = Object.freeze({
  button: createButtonController,
  table: createTableController,
  input: createInputController,
  select: createSelectController,
  dialog: createDialogController,
  tabs: createTabsController,
  tooltip: createTooltipController,
  toast: createToastController,
  popover: createPopoverController,
  menu: createMenuController,
});

function passiveController(initialProps) {
  let props = initialProps || {};
  let state = {};
  const listeners = new Set();
  return {
    name: 'passive',
    getState: () => state,
    getProps: () => props,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    dispatch(ev) {
      if (ev && ev.type === 'state.replace' && ev.state && typeof ev.state === 'object') {
        state = { ...state, ...ev.state };
        for (const fn of listeners) fn(state);
        return true;
      }
      return false;
    },
    setProps(patch) { props = { ...props, ...(patch || {}) }; },
    destroy() { listeners.clear(); },
  };
}

export function createStandardController(name, props = {}) {
  if (!Object.prototype.hasOwnProperty.call(STANDARD_COMPONENTS, name)) {
    throw new RangeError(`未知标准组件：${String(name)}`);
  }
  const factory = CONTROLLER_FACTORIES[name];
  return factory ? factory(props || {}) : passiveController(props || {});
}

export function resolveStandardProps(name, props = {}, state = {}, dispatch = () => false) {
  const p = { ...(props || {}) };
  switch (name) {
    case 'button':
      if (props.loading === undefined && state && state.loading !== undefined) p.loading = Boolean(state.loading);
      p.onClick = (event) => dispatch({ type: 'button.activate', source: 'pointer', event });
      break;
    case 'input':
      if (props.value === undefined && state && state.value !== undefined) p.value = state.value;
      p.onChange = (event) => dispatch({ type: 'input.change', value: event?.target?.value ?? event?.value ?? event });
      p.onKeydown = (event) => { props.onKeydown?.(event); dispatch({ type: 'keydown', key: event?.key }); };
      p.onBlur = (event) => { props.onBlur?.(event); dispatch({ type: 'input.commit', source: 'blur' }); };
      break;
    case 'select':
      if (props.open === undefined && state && state.open !== undefined) p.open = Boolean(state.open);
      p.onOpenChange = (open) => dispatch({ type: open ? 'select.open' : 'select.close' });
      p.onChange = (value) => dispatch({ type: 'select.select', value });
      break;
    case 'dialog':
      if (props.open === undefined && state && state.open !== undefined) p.open = Boolean(state.open);
      p.onClose = () => dispatch({ type: 'dialog.close', reason: 'close' });
      break;
    case 'tabs':
      if (props.value === undefined && state && state.selectedId !== undefined) p.value = state.selectedId;
      break;
    case 'tooltip':
      if (props.open === undefined && state && state.visible !== undefined) p.open = Boolean(state.visible);
      break;
    case 'popover':
      if (props.open === undefined && state && state.open !== undefined) p.open = Boolean(state.open);
      break;
    case 'menu':
      if (props.open === undefined && state && state.open !== undefined) p.open = Boolean(state.open);
      break;
    case 'toast':
      if (props.open === undefined && state && state.open !== undefined) p.open = Boolean(state.open);
      p.onClose = () => dispatch({ type: 'toast.close' });
      break;
    case 'table':
      if (state) {
        for (const key of ['sorting', 'columnFilters', 'globalFilter', 'pagination', 'rowSelection', 'columnVisibility', 'columnOrder', 'columnSizing', 'columnPinning']) {
          if (props[key] === undefined && state[key] !== undefined) p[key] = state[key];
        }
      }
      break;
    default:
      break;
  }
  return p;
}

function attachHandlers(name, node, dispatch, props) {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map((child) => attachHandlers(name, child, dispatch, props));
  if (node.type === 'text' || typeof node.tag === 'string' && !node.props && !node.children) { /* leaf */ }
  const next = { ...node, props: { ...(node.props || {}) }, children: (node.children || []).map((child) => attachHandlers(name, child, dispatch, props)) };
  const cls = String(next.props.class || '');
  if (name === 'tabs' && next.props.role === 'tab' && typeof next.props.id === 'string' && next.props.id.endsWith('-tab')) {
    const id = next.props.id.slice(0, -4);
    next.props.onClick = () => dispatch({ type: 'tabs.select', id });
    next.props.onKeydown = (event) => {
      const key = String(event?.key ?? '');
      if (['ArrowRight', 'ArrowLeft', 'Home', 'End', 'Enter', ' '].includes(key)) {
        event?.preventDefault?.();
        dispatch({ type: 'keydown', key });
      }
    };
  }
  if (name === 'dialog') {
    if (cls.split(/\s+/).includes('dialog__overlay')) next.props.onClick = () => dispatch({ type: 'overlay.click' });
    if (cls.split(/\s+/).includes('dialog__close')) next.props.onClick = () => dispatch({ type: 'dialog.close', reason: 'close' });
    if (next.props.role === 'dialog') {
      next.props.tabindex = next.props.tabindex ?? '-1';
      next.props.onKeydown = (event) => dispatch({ type: 'keydown', key: event?.key });
    }
  }
  if (name === 'toast' && cls.split(/\s+/).includes('toast__close')) {
    next.props.onClick = () => dispatch({ type: 'toast.close' });
  }
  return next;
}

export function renderStandardVNode(name, { props = {}, content, state = {}, dispatch = () => false } = {}) {
  const Component = STANDARD_COMPONENTS[name];
  if (typeof Component !== 'function') throw new RangeError(`未知标准组件：${String(name)}`);
  const renderProps = resolveStandardProps(name, props, state, dispatch);
  const vnode = Component(renderProps, content);
  return attachHandlers(name, vnode, dispatch, props);
}

export function renderStandardToString(name, options = {}) {
  const { props = {}, content, state = {}, dispatch = () => false } = options;
  const vnode = renderStandardVNode(name, { props, content, state, dispatch });
  return renderVNodeToString(vnode);
}

export function isStandardComponent(name) {
  return Object.prototype.hasOwnProperty.call(STANDARD_COMPONENTS, name);
}
