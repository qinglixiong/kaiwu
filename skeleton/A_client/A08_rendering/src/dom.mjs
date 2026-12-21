// A08 渲染与平台绑定层 · 原生 DOM 宿主（零依赖，一等公民绑定）
// mount(name, container, props) -> { update(nextProps), destroy(), getController() }
// 能力：VNode→DOM、增量 keyed diff（保留节点身份/滚动位置/焦点）、事件绑定、portal（挂 body 或指定容器）、
//       层叠栈（仅最上层响应 Esc）、重绘后焦点与输入光标恢复、弹窗/抽屉打开聚焦与 Tab 焦点圈养、
//       表格列宽拖拽转发、单元格提示（.hs-table-tip）。
import { createComponentController, renderComponent, componentContract } from './runtime.mjs';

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
  const doc = options.document ?? globalThis.document;
  componentContract(name);
  let props = { ...initialProps };
  let destroyed = false;
  const token = { name };
  const ctrl = createComponentController(name, props);
  let portalHolders = [];
  let resizeBound = false;
  let tipEl = null;
  const unsub = ctrl?.subscribe(() => renderNow());

  function setStyle(el, v) {
    if (!el.style) return;
    if (v === undefined || v === null || v === false) { el.style.cssText = ''; return; }
    if (typeof v === 'string') { el.style.cssText = v; return; }
    el.style.cssText = Object.entries(v).filter(([, b]) => b !== undefined && b !== null && b !== false).map(([a, b]) => `${a}:${b}`).join(';');
  }

  function eventMapOf(node) {
    if (!node.__hsEvents) node.__hsEvents = {};
    return node.__hsEvents;
  }

  function applyProps(el, oldProps, newProps) {
    const op = oldProps ?? {};
    const np = newProps ?? {};
    // 事件：先移除变更/消失的，再绑定新的
    const evOld = eventMapOf(el);
    const nextTypes = {};
    for (const [k, v] of Object.entries(np)) {
      if (!isEventProp(k) || typeof v !== 'function') continue;
      const t = eventTypeOf(k);
      nextTypes[t] = v;
    }
    for (const [t, fn] of Object.entries(evOld)) {
      if (nextTypes[t] !== fn) { el.removeEventListener?.(t, fn); delete evOld[t]; }
    }
    for (const [t, fn] of Object.entries(nextTypes)) {
      if (evOld[t] !== fn) { evOld[t] = fn; el.addEventListener?.(t, fn); }
    }
    for (const [k, v] of Object.entries(np)) {
      if (isEventProp(k) || k === 'key') continue;
      if (k === 'style') { setStyle(el, v); continue; }
      if (k === 'value') { el.value = v ?? ''; if (v !== undefined && v !== null && v !== false) el.setAttribute?.('value', String(v)); else el.removeAttribute?.('value'); continue; }
      if (k === 'checked') { el.checked = Boolean(v); if (v) el.setAttribute?.('checked', ''); else el.removeAttribute?.('checked'); continue; }
      if (k === 'disabled') { el.disabled = Boolean(v); if (v) el.setAttribute?.('disabled', ''); else el.removeAttribute?.('disabled'); continue; }
      if (k === 'hidden') { el.hidden = Boolean(v); if (v) el.setAttribute?.('hidden', ''); else el.removeAttribute?.('hidden'); continue; }
      if (k === 'selected') { el.selected = Boolean(v); if (v) el.setAttribute?.('selected', ''); else el.removeAttribute?.('selected'); continue; }
      if (v === undefined || v === null || v === false) { el.removeAttribute?.(k); continue; }
      el.setAttribute?.(k, v === true ? '' : String(v));
    }
    // 清理旧属性
    for (const k of Object.keys(op)) {
      if (isEventProp(k) || k === 'key' || SPECIAL_PROPS.has(k)) continue;
      if (!(k in np) || np[k] === undefined || np[k] === null || np[k] === false) el.removeAttribute?.(k);
    }
    for (const k of SPECIAL_PROPS) {
      if (k === 'style' || k in np) continue;
      if (!(k in op)) continue;
      if (k === 'value') el.value = '';
      else if (k === 'checked' || k === 'disabled' || k === 'hidden' || k === 'selected') el[k] = false;
    }
  }

  function createElement(vnode, ctx, inSvg) {
    const isSvg = inSvg || SVG_TAGS.has(vnode.tag);
    const el = isSvg ? doc.createElementNS(SVG_NS, vnode.tag) : doc.createElement(vnode.tag);
    applyProps(el, null, vnode.props ?? {});
    patchChildren(el, [], vnode.children ?? [], ctx, isSvg);
    return el;
  }

  function patchNode(oldNode, vnode, ctx, inSvg = false) {
    if (vnode === null || vnode === undefined || vnode === false) return null;
    if (typeof vnode === 'string' || typeof vnode === 'number' || typeof vnode !== 'object') {
      const s = String(vnode);
      if (oldNode && oldNode.nodeType === 3) {
        if (oldNode.nodeValue !== undefined) oldNode.nodeValue = s; else oldNode._text = s;
        return oldNode;
      }
      return doc.createTextNode(s);
    }
    if (vnode.tag === '#portal') {
      const idx = ctx.portalIndex++;
      let holder = portalHolders[idx];
      if (!holder) {
        holder = doc.createElement('div');
        holder.setAttribute('data-hs-portal', name);
        const host = options.portalContainer ?? doc.body;
        host.appendChild(holder);
        portalHolders[idx] = holder;
      }
      patchChildren(holder, [...(holder.childNodes ?? holder.children)], vnode.children ?? [], ctx, false);
      return null;
    }
    if (vnode.tag === '#fragment') {
      // 根级 fragment：把子节点直接铺到父容器由 patchChildren 处理；这里仅作兜底
      const frag = doc.createDocumentFragment();
      for (const c of flattenVnodes(vnode.children ?? [])) { const n = patchNode(null, c, ctx, inSvg); if (n) frag.appendChild(n); }
      return frag;
    }
    const isSvg = inSvg || SVG_TAGS.has(vnode.tag);
    if (oldNode && oldNode.nodeType === 1 && oldNode.tagName === String(vnode.tag).toUpperCase()) {
      applyProps(oldNode, oldNode.__hsProps ?? {}, vnode.props ?? {});
      oldNode.__hsProps = vnode.props ?? {};
      patchChildren(oldNode, [...(oldNode.childNodes ?? oldNode.children)], vnode.children ?? [], ctx, isSvg);
      return oldNode;
    }
    const el = createElement(vnode, ctx, isSvg);
    el.__hsProps = vnode.props ?? {};
    return el;
  }

  function patchChildren(parent, oldChildren, newRaw, ctx, inSvg) {
    const oldList = [...oldChildren];
    const oldKeyed = new Map();
    for (const n of oldList) {
      if (n && n.__hsKey !== undefined && n.__hsKey !== null) oldKeyed.set(n.__hsKey, n);
    }
    const newList = flattenVnodes(newRaw);
    const used = new Set();
    const newNodes = [];
    for (let i = 0; i < newList.length; i++) {
      const v = newList[i];
      const key = keyOf(v);
      let old = null;
      if (key !== null && oldKeyed.has(key) && !used.has(oldKeyed.get(key))) old = oldKeyed.get(key);
      else {
        const cand = oldList[i];
        if (cand && !used.has(cand) && (key === null || cand.__hsKey === undefined || cand.__hsKey === null)) old = cand;
      }
      if (old) used.add(old);
      let node = patchNode(old, v, ctx, inSvg);
      if (node && node.isFragment) {
        // fragment 结果摊平
        const kids = [...node.children];
        for (const k of kids) node.appendChild(k);
        newNodes.push(...kids);
        continue;
      }
      if (node) {
        if (key !== null) node.__hsKey = key; else if (node.__hsKey !== undefined) delete node.__hsKey;
      }
      newNodes.push(node);
    }
    for (const n of oldList) {
      if (!newNodes.includes(n)) parent.removeChild?.(n);
    }
    // 按新顺序对齐（insertBefore 自动移动已存在节点）
    for (let i = 0; i < newNodes.length; i++) {
      const node = newNodes[i];
      if (!node) continue;
      const cur = parent.childNodes ? parent.childNodes[i] : parent.children[i];
      if (cur !== node) parent.insertBefore?.(node, cur ?? null);
    }
    // 清掉多余尾巴
    const extra = [...(parent.childNodes ?? parent.children)].slice(newNodes.filter(Boolean).length);
    for (const n of extra) parent.removeChild?.(n);
  }

  function syncOpenStack() {
    const isOpen = Boolean(ctrl?.getState?.().open) && OVERLAY.has(name);
    const at = openStack.indexOf(token);
    if (isOpen && at < 0) openStack.push(token);
    if (!isOpen && at >= 0) openStack.splice(at, 1);
  }

  function isInside(el) {
    if (!el) return false;
    if (container.contains?.(el)) return true;
    return portalHolders.some((h) => h?.contains?.(el));
  }

  function snapshotFocus() {
    const active = doc.activeElement;
    if (!active || !isInside(active)) return null;
    const key = active.id ? `#${active.id}` : active.getAttribute?.('data-focus-key');
    const snap = { key, value: active.value, start: active.selectionStart, end: active.selectionEnd };
    return snap.key || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' ? snap : null;
  }

  function restoreFocus(snap) {
    if (!snap) return;
    let target = null;
    if (snap.key && snap.key.startsWith('#')) {
      target = doc.getElementById?.(snap.key.slice(1)) ?? null;
      if (!target) for (const h of portalHolders) { target = h?.querySelector?.(`#${snap.key.slice(1)}`); if (target) break; }
    }
    if (!target && snap.key) {
      target = container.querySelector?.(`[data-focus-key="${snap.key}"]`) ?? null;
      if (!target) for (const h of portalHolders) { target = h?.querySelector?.(`[data-focus-key="${snap.key}"]`); if (target) break; }
    }
    if (target?.focus) {
      target.focus();
      const max = target.value !== undefined ? String(target.value).length : 0;
      if (snap.start !== null && snap.start !== undefined && target.setSelectionRange) {
        target.setSelectionRange(Math.min(snap.start, max), Math.min(snap.end ?? snap.start, max));
      }
    }
  }

  function findPanel() {
    for (let i = portalHolders.length - 1; i >= 0; i--) {
      const p = portalHolders[i]?.querySelector?.('.hs-dialog-content, .hs-sheet-content');
      if (p) return p;
    }
    return null;
  }

  function focusables(root) {
    const out = [];
    const walk = (n) => {
      for (const c of n.children ?? []) {
        if (!c || c.nodeType !== 1) continue;
        const tag = String(c.tagName ?? '').toUpperCase();
        const ti = c.getAttribute?.('tabindex');
        const enabled = (FOCUSABLE_TAGS.has(tag) || (ti !== null && ti !== undefined && Number(ti) >= 0))
          && !c.disabled && !c.hidden && c.getAttribute?.('aria-hidden') !== 'true' && ti !== '-1';
        if (enabled) out.push(c);
        walk(c);
      }
    };
    walk(root);
    return out;
  }

  function showTip(target) {
    hideTip();
    const text = target.getAttribute?.('data-tooltip');
    if (!text) return;
    tipEl = doc.createElement('div');
    tipEl.setAttribute('class', 'hs-table-tip');
    tipEl.setAttribute('role', 'tooltip');
    tipEl.textContent = text;
    doc.body.appendChild(tipEl);
    if (typeof target.getBoundingClientRect === 'function') {
      const r = target.getBoundingClientRect();
      if (r) setStyle(tipEl, { left: `${Math.round((r.left ?? 0))}px`, top: `${Math.round((r.top ?? 0) + (r.height ?? 0) + 6)}px` });
    }
  }
  function hideTip() {
    if (!tipEl) return;
    tipEl.parentNode?.removeChild?.(tipEl);
    tipEl = null;
  }
  function bindTips() {
    const roots = [container, ...portalHolders].filter(Boolean);
    for (const root of roots) {
      const all = root.querySelectorAll ? root.querySelectorAll('[data-tooltip]') : [];
      for (const el of all) {
        if (el.__hsTipBound) continue;
        el.__hsTipBound = true;
        el.addEventListener?.('mouseenter', () => showTip(el));
        el.addEventListener?.('focus', () => showTip(el));
        el.addEventListener?.('mouseleave', hideTip);
        el.addEventListener?.('blur', hideTip);
      }
    }
  }

  function onDocPointerMove(e) {
    ctrl?.dispatch({ type: 'col.resize.move', clientX: e?.clientX ?? 0 });
  }
  function onDocPointerUp(e) {
    ctrl?.dispatch({ type: 'col.resize.end', clientX: e?.clientX ?? 0 });
  }
  function syncResizeBinding() {
    const resizing = Boolean(ctrl?.getState?.().resizing);
    if (resizing && !resizeBound) {
      resizeBound = true;
      doc.addEventListener?.('pointermove', onDocPointerMove);
      doc.addEventListener?.('pointerup', onDocPointerUp);
    } else if (!resizing && resizeBound) {
      resizeBound = false;
      doc.removeEventListener?.('pointermove', onDocPointerMove);
      doc.removeEventListener?.('pointerup', onDocPointerUp);
    }
  }

  function renderNow() {
    if (destroyed || !container) return;
    const snap = snapshotFocus();
    const vnode = renderComponent(name, { props, state: ctrl?.getState() ?? {}, dispatch: (ev) => ctrl?.dispatch(ev) });
    const ctx = { doc, portalIndex: 0 };
    const oldRoots = [...(container.childNodes ?? container.children)];
    if (vnode && vnode.tag === '#fragment') {
      patchChildren(container, oldRoots, vnode.children ?? [], ctx, false);
      for (const r of oldRoots) if (r.parentNode === container) container.removeChild(r);
    } else {
      const node = patchNode(oldRoots[0] ?? null, vnode, ctx, false);
      for (let i = 1; i < oldRoots.length; i++) if (oldRoots[i].parentNode === container) container.removeChild(oldRoots[i]);
      if (node) {
        const cur = (container.childNodes ?? container.children)[0] ?? null;
        if (cur !== node) container.insertBefore?.(node, cur);
      } else {
        for (let i = 0; i < oldRoots.length; i++) if (oldRoots[i].parentNode === container) container.removeChild(oldRoots[i]);
      }
    }
    for (let i = ctx.portalIndex; i < portalHolders.length; i++) portalHolders[i]?.parentNode?.removeChild?.(portalHolders[i]);
    portalHolders.length = ctx.portalIndex;
    syncOpenStack();
    restoreFocus(snap);
    // 打开浮层：焦点进入内容容器
    if (ctrl?.getState?.().open && (name === 'dialog' || name === 'sheet')) {
      const panel = findPanel();
      if (panel && doc.activeElement !== panel && !panel.contains?.(doc.activeElement)) panel.focus?.();
    }
    syncResizeBinding();
    bindTips();
  }

  const onKeydown = (e) => {
    if (!ctrl?.getState?.().open) return;
    if (openStack[openStack.length - 1] !== token) return; // 仅最上层响应
    if (e?.key === 'Tab' && (name === 'dialog' || name === 'sheet')) {
      const panel = findPanel();
      if (!panel) return;
      const list = focusables(panel);
      if (!list.length) { e.preventDefault?.(); panel.focus?.(); return; }
      const active = doc.activeElement;
      const first = list[0];
      const last = list[list.length - 1];
      if (e.shiftKey) {
        if (active === first || active === panel || !panel.contains?.(active)) { e.preventDefault?.(); last.focus?.(); }
      } else if (active === last || active === panel || !panel.contains?.(active)) {
        e.preventDefault?.();
        first.focus?.();
      }
      return;
    }
    if (e?.key !== 'Escape') return;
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
      ctrl?.setProps?.(nextProps);
      renderNow();
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      unsub?.();
      ctrl?.destroy?.();
      hideTip();
      for (const h of portalHolders) h?.parentNode?.removeChild?.(h);
      portalHolders = [];
      const at = openStack.indexOf(token);
      if (at >= 0) openStack.splice(at, 1);
      if (resizeBound) {
        resizeBound = false;
        targetDoc?.removeEventListener?.('pointermove', onDocPointerMove);
        targetDoc?.removeEventListener?.('pointerup', onDocPointerUp);
      }
      targetDoc?.removeEventListener?.('keydown', onKeydown);
      while (container.firstChild) container.removeChild(container.firstChild);
    },
  };
}

export const DOM_HOST_CAPABILITIES = Object.freeze({
  portal: true, eventBinding: true, focusRestore: true, escapeStack: true,
  incrementalDiff: true, focusTrap: true, columnResize: true, cellTooltip: true,
  note: '增量 keyed diff 保留节点身份/滚动位置；弹窗与抽屉支持 Tab 焦点圈养；表格列宽拖拽与单元格提示内置',
});
