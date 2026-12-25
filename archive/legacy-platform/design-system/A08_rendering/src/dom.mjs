// A08 渲染与平台绑定层 · 原生 DOM 宿主（零依赖，一等公民绑定）
// mount(name, container, props) -> { update(nextProps), destroy(), getController() }
// 能力：VNode→DOM、增量 keyed diff（保留节点身份/滚动位置/焦点）、事件绑定、portal（挂 body 或指定容器）、
//       层叠栈（仅最上层响应 Esc）、重绘后焦点与输入光标恢复、弹窗/抽屉打开聚焦与 Tab 焦点圈养、
//       表格列宽拖拽转发、单元格提示（.hs-table-tip）。
import { createComponentController, renderComponent, componentContract } from './runtime.mjs';
import { bindDomImplWrappers, defineDomContext, onKeydownImpl, createDomMountApi } from './dom-mount-helpers.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'use', 'path', 'g', 'circle', 'rect']);
const OVERLAY = new Set(['dialog', 'sheet', 'menu', 'popover', 'select', 'tooltip']);
const FOCUSABLE_TAGS = new Set(['A', 'BUTTON', 'INPUT', 'SELECT', 'TEXTAREA']);
const SPECIAL_PROPS = new Set(['value', 'checked', 'disabled', 'hidden', 'selected', 'style']);

const openStack = [];

function isEventProp(k) {
  return k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90;
}
function eventTypeOf(k) { return k.slice(2).toLowerCase(); }
function keyOf(vnode) {
  const p = vnode && typeof vnode === 'object' ? vnode.props : null;
  if (!p) return null;
  const k = p.key ?? p['data-row-key'];
  return k === undefined || k === null ? null : String(k);
}
function flattenVnodes(list, out = []) {
  for (const v of list ?? []) {
    if (v === null || v === undefined || v === false) continue;
    if (Array.isArray(v)) { flattenVnodes(v, out); continue; }
    if (typeof v === 'object' && v.tag === '#fragment') { flattenVnodes(v.children ?? [], out); continue; }
    out.push(v);
  }
  return out;
}

export function mount(name, container, initialProps = {}, options = {}) {
  const __ctx = {};
  const doc = options.document ?? globalThis.document;
  componentContract(name);
  let props = { ...initialProps };
  let destroyed = false;
  const token = { name };
  const ctrl = createComponentController(name, props);
  let portalHolders = [];
  let resizeBound = false;
  let tipEl = null;

  const wrappers = bindDomImplWrappers(__ctx);
  const unsub = ctrl?.subscribe(() => wrappers.renderNow());
  const onKeydown = (e) => onKeydownImpl(__ctx, e);
  const targetDoc = options.document ?? globalThis.document;

  defineDomContext(__ctx, {
    statics: {
      SVG_NS, SVG_TAGS, OVERLAY, FOCUSABLE_TAGS, SPECIAL_PROPS, openStack, renderComponent,
      eventTypeOf, flattenVnodes, isEventProp, keyOf,
    },
    immutable: { name, container, initialProps, options, doc, token, ctrl, unsub, onKeydown, targetDoc },
    mutable: {
      getProps: () => props,
      setProps: (v) => { props = v; },
      getDestroyed: () => destroyed,
      setDestroyed: (v) => { destroyed = v; },
      getPortalHolders: () => portalHolders,
      setPortalHolders: (v) => { portalHolders = v; },
      getResizeBound: () => resizeBound,
      setResizeBound: (v) => { resizeBound = v; },
      getTipEl: () => tipEl,
      setTipEl: (v) => { tipEl = v; },
    },
  });

  targetDoc?.addEventListener?.('keydown', onKeydown);
  wrappers.renderNow();

  return createDomMountApi(__ctx, { ctrl, onKeydown, targetDoc });
}

export const DOM_HOST_CAPABILITIES = Object.freeze({
  portal: true, eventBinding: true, focusRestore: true, escapeStack: true,
  incrementalDiff: true, focusTrap: true, columnResize: true, cellTooltip: true,
  note: '增量 keyed diff 保留节点身份/滚动位置；弹窗与抽屉支持 Tab 焦点圈养；表格列宽拖拽与单元格提示内置',
});
