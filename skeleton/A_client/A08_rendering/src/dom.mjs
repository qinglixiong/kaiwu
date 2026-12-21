// A08 渲染与平台绑定层 · 原生 DOM 宿主（零依赖，一等公民绑定）
// mount(name, container, props) -> { update(nextProps), destroy(), getController() }
// 能力：VNode→DOM、事件绑定、portal（挂 body 或指定容器）、打开层叠栈（仅最上层响应 Esc）、
//       重绘后焦点与输入光标恢复、打开浮层时自动聚焦其内容容器（焦点陷阱的进入侧）。
import { createComponentController, renderComponent, componentContract } from './runtime.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const SVG_TAGS = new Set(['svg', 'use', 'path', 'g', 'circle', 'rect']);
const OVERLAY = new Set(['dialog', 'sheet', 'menu', 'popover', 'select', 'tooltip']);

const openStack = []; // 全局打开浮层栈（每个宿主挂载点一个 token）

export function mount(name, container, initialProps = {}, options = {}) {
  const doc = options.document ?? globalThis.document;
  componentContract(name);
  let props = { ...initialProps };
  let destroyed = false;
  let portals = [];
  const token = { name };
  const ctrl = createComponentController(name, props);
  const unsub = ctrl?.subscribe(() => renderNow());

  function removePortals() {
    for (const n of portals) n.parentNode?.removeChild?.(n);
    portals = [];
  }

  function build(vnode, ctx, inSvg = false) {
    if (vnode === null || vnode === undefined || vnode === false) return null;
    if (typeof vnode === 'string' || typeof vnode === 'number') return doc.createTextNode(String(vnode));
    if (typeof vnode !== 'object') return doc.createTextNode(String(vnode));
    if (vnode.tag === '#fragment') {
      const frag = doc.createDocumentFragment();
      for (const c of vnode.children ?? []) { const n = build(c, ctx, inSvg); if (n) frag.appendChild(n); }
      return frag;
    }
    if (vnode.tag === '#portal') {
      const host = options.portalContainer ?? doc.body;
      const holder = doc.createElement('div');
      holder.setAttribute('data-hs-portal', name);
      for (const c of vnode.children ?? []) { const n = build(c, ctx, false); if (n) holder.appendChild(n); }
      host.appendChild(holder);
      portals.push(holder);
      return null;
    }
    const isSvg = inSvg || SVG_TAGS.has(vnode.tag);
    const el = isSvg ? doc.createElementNS(SVG_NS, vnode.tag) : doc.createElement(vnode.tag);
    const p = vnode.props ?? {};
    for (const [k, v] of Object.entries(p)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.length > 2 && k.startsWith('on') && k.charCodeAt(2) >= 65 && k.charCodeAt(2) <= 90) {
        if (typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
        continue;
      }
      if (k === 'style' && typeof v === 'object') { el.style.cssText = Object.entries(v).map(([a, b]) => `${a}:${b}`).join(';'); continue; }
      if (k === 'value') { el.value = v; el.setAttribute('value', String(v)); continue; }
      if (k === 'checked') { el.checked = Boolean(v); continue; }
      if (k === 'disabled') { if (v) { el.disabled = true; el.setAttribute('disabled', ''); } continue; }
      if (k === 'hidden') { if (v) { el.hidden = true; el.setAttribute('hidden', ''); } continue; }
      if (k === 'selected') { el.selected = Boolean(v); continue; }
      el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of vnode.children ?? []) {
      const n = build(c, ctx, isSvg);
      if (n) el.appendChild(n);
    }
    return el;
  }

  function syncOpenStack() {
    const isOpen = Boolean(ctrl?.getState?.().open) && OVERLAY.has(name);
    const at = openStack.indexOf(token);
    if (isOpen && at < 0) openStack.push(token);
    if (!isOpen && at >= 0) openStack.splice(at, 1);
  }

  function snapshotFocus() {
    const active = doc.activeElement;
    if (!active || !container.contains?.(active)) return null;
    const key = active.id ? `#${active.id}` : active.getAttribute?.('data-focus-key');
    const snap = { key, value: active.value, start: active.selectionStart, end: active.selectionEnd };
    return snap.key || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' ? snap : null;
  }
  function restoreFocus(snap) {
    if (!snap) return;
    let target = null;
    if (snap.key && snap.key.startsWith('#')) target = doc.getElementById?.(snap.key.slice(1));
    if (!target && snap.key) target = container.querySelector?.(`[data-focus-key="${snap.key}"]`);
    if (target?.focus) {
      target.focus();
      // 只恢复光标位置；值以本次渲染结果为准（避免把旧值写回覆盖控制器的新状态）
      const max = target.value !== undefined ? String(target.value).length : 0;
      if (snap.start !== null && snap.start !== undefined && target.setSelectionRange) {
        target.setSelectionRange(Math.min(snap.start, max), Math.min(snap.end ?? snap.start, max));
      }
    }
  }

  function renderNow() {
    if (destroyed || !container) return;
    const snap = snapshotFocus();
    removePortals();
    const vnode = renderComponent(name, { props, state: ctrl?.getState() ?? {}, dispatch: (ev) => ctrl?.dispatch(ev) });
    const node = build(vnode, { doc }, false);
    while (container.firstChild) container.removeChild(container.firstChild);
    if (node) container.appendChild(node);
    syncOpenStack();
    restoreFocus(snap);
    // 打开浮层：焦点进入内容容器（entry 侧；Tab 圈养在宿主层的焦点循环中做基础闭环）
    if (ctrl?.getState?.().open && (name === 'dialog' || name === 'sheet')) {
      const panel = doc.querySelector?.('.hs-dialog-content, .hs-sheet-content');
      if (panel && doc.activeElement !== panel && !panel.contains?.(doc.activeElement)) panel.focus?.();
    }
  }

  const onKeydown = (e) => {
    if (e?.key !== 'Escape' || !ctrl?.getState?.().open) return;
    if (openStack[openStack.length - 1] !== token) return; // 仅最上层响应 Esc
    if (name === 'dialog' || name === 'sheet') ctrl.dispatch({ type: 'keydown', key: 'Escape' });
    else ctrl.dispatch({ type: 'close', reason: 'escape' });
  };
  const targetDoc = options.document ?? globalThis.document;
  targetDoc?.addEventListener?.('keydown', onKeydown);

  renderNow();

  return {
    getController: () => ctrl,
    getProps: () => props,
    update(nextProps = {}) {
      if (destroyed) return;
      props = { ...props, ...nextProps };
      ctrl?.setProps(nextProps);
      renderNow();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsub?.();
      ctrl?.destroy();
      removePortals();
      const at = openStack.indexOf(token);
      if (at >= 0) openStack.splice(at, 1);
      targetDoc?.removeEventListener?.('keydown', onKeydown);
      while (container.firstChild) container.removeChild(container.firstChild);
    },
  };
}

export const DOM_HOST_CAPABILITIES = Object.freeze({
  portal: true, eventBinding: true, focusRestore: true, escapeStack: true,
  note: '首批为全量重绘 + 焦点/光标恢复；增量 keyed diff 列入后续优化（不影响行为等价）',
});
