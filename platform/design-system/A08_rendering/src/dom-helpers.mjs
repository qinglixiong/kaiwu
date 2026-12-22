
// 由 dom.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export function setStyleImpl(__ctx, el, v) {

    if (!el.style) return;
    if (v === undefined || v === null || v === false) { el.style.cssText = ''; return; }
    if (typeof v === 'string') { el.style.cssText = v; return; }
    el.style.cssText = Object.entries(v).filter(([, b]) => b !== undefined && b !== null && b !== false).map(([a, b]) => `${a}:${b}`).join(';');

}
export function eventMapOfImpl(__ctx, node) {

    if (!node.__hsEvents) node.__hsEvents = {};
    return node.__hsEvents;

}
export function applyPropsImpl(__ctx, el, oldProps, newProps) {
  const { SPECIAL_PROPS, eventMapOf, eventTypeOf, isEventProp, setStyle } = __ctx;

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
export function createElementImpl(__ctx, vnode, ctx, inSvg) {
  const { SVG_NS, SVG_TAGS, applyProps, createElement, doc, patchChildren } = __ctx;

    const isSvg = inSvg || SVG_TAGS.has(vnode.tag);
    const el = isSvg ? doc.createElementNS(SVG_NS, vnode.tag) : doc.createElement(vnode.tag);
    applyProps(el, null, vnode.props ?? {});
    patchChildren(el, [], vnode.children ?? [], ctx, isSvg);
    return el;

}
export function patchNodeImpl(__ctx, oldNode, vnode, ctx, inSvg = false) {
  const { SVG_TAGS, applyProps, createElement, doc, flattenVnodes, name, options, patchChildren, patchNode } = __ctx;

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
      let holder = __ctx.portalHolders[idx];
      if (!holder) {
        holder = doc.createElement('div');
        holder.setAttribute('data-hs-portal', name);
        const host = options.portalContainer ?? doc.body;
        host.appendChild(holder);
        __ctx.portalHolders[idx] = holder;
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
export function patchChildrenImpl(__ctx, parent, oldChildren, newRaw, ctx, inSvg) {
  const { flattenVnodes, keyOf, patchNode } = __ctx;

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
export function syncOpenStackImpl(__ctx) {
  const { OVERLAY, ctrl, name, openStack, token } = __ctx;

    const isOpen = Boolean(ctrl?.getState?.().open) && OVERLAY.has(name);
    const at = openStack.indexOf(token);
    if (isOpen && at < 0) openStack.push(token);
    if (!isOpen && at >= 0) openStack.splice(at, 1);

}
export function isInsideImpl(__ctx, el) {
  const { container } = __ctx;

    if (!el) return false;
    if (container.contains?.(el)) return true;
    return __ctx.portalHolders.some((h) => h?.contains?.(el));

}
export function snapshotFocusImpl(__ctx) {
  const { doc, isInside } = __ctx;

    const active = doc.activeElement;
    if (!active || !isInside(active)) return null;
    const key = active.id ? `#${active.id}` : active.getAttribute?.('data-focus-key');
    const snap = { key, value: active.value, start: active.selectionStart, end: active.selectionEnd };
    return snap.key || active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' ? snap : null;

}
export function restoreFocusImpl(__ctx, snap) {
  const { container, doc } = __ctx;

    if (!snap) return;
    let target = null;
    if (snap.key && snap.key.startsWith('#')) {
      target = doc.getElementById?.(snap.key.slice(1)) ?? null;
      if (!target) for (const h of __ctx.portalHolders) { target = h?.querySelector?.(`#${snap.key.slice(1)}`); if (target) break; }
    }
    if (!target && snap.key) {
      target = container.querySelector?.(`[data-focus-key="${snap.key}"]`) ?? null;
      if (!target) for (const h of __ctx.portalHolders) { target = h?.querySelector?.(`[data-focus-key="${snap.key}"]`); if (target) break; }
    }
    if (target?.focus) {
      target.focus();
      const max = target.value !== undefined ? String(target.value).length : 0;
      if (snap.start !== null && snap.start !== undefined && target.setSelectionRange) {
        target.setSelectionRange(Math.min(snap.start, max), Math.min(snap.end ?? snap.start, max));
      }
    }

}
export function findPanelImpl(__ctx) {

    for (let i = __ctx.portalHolders.length - 1; i >= 0; i--) {
      const p = __ctx.portalHolders[i]?.querySelector?.('.hs-dialog-content, .hs-sheet-content');
      if (p) return p;
    }
    return null;

}
export function focusablesImpl(__ctx, root) {
  const { FOCUSABLE_TAGS } = __ctx;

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
export function showTipImpl(__ctx, target) {
  const { doc, setStyle, createElement, hideTip } = __ctx;

    hideTip();
    const text = target.getAttribute?.('data-tooltip');
    if (!text) return;
    __ctx.tipEl = doc.createElement('div');
    __ctx.tipEl.setAttribute('class', 'hs-table-tip');
    __ctx.tipEl.setAttribute('role', 'tooltip');
    __ctx.tipEl.textContent = text;
    doc.body.appendChild(__ctx.tipEl);
    if (typeof target.getBoundingClientRect === 'function') {
      const r = target.getBoundingClientRect();
      if (r) setStyle(__ctx.tipEl, { left: `${Math.round((r.left ?? 0))}px`, top: `${Math.round((r.top ?? 0) + (r.height ?? 0) + 6)}px` });
    }

}
export function hideTipImpl(__ctx) {

    if (!__ctx.tipEl) return;
    __ctx.tipEl.parentNode?.removeChild?.(__ctx.tipEl);
    __ctx.tipEl = null;

}
export function bindTipsImpl(__ctx) {
  const { container, showTip, hideTip } = __ctx;

    const roots = [container, ...__ctx.portalHolders].filter(Boolean);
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
export function onDocPointerMoveImpl(__ctx, e) {
  const { ctrl } = __ctx;

    ctrl?.dispatch({ type: 'col.resize.move', clientX: e?.clientX ?? 0 });

}
export function onDocPointerUpImpl(__ctx, e) {
  const { ctrl } = __ctx;

    ctrl?.dispatch({ type: 'col.resize.end', clientX: e?.clientX ?? 0 });

}
export function syncResizeBindingImpl(__ctx) {
  const { doc, ctrl, onDocPointerMove, onDocPointerUp } = __ctx;

    const resizing = Boolean(ctrl?.getState?.().resizing);
    if (resizing && !__ctx.resizeBound) {
      __ctx.resizeBound = true;
      doc.addEventListener?.('pointermove', onDocPointerMove);
      doc.addEventListener?.('pointerup', onDocPointerUp);
    } else if (!resizing && __ctx.resizeBound) {
      __ctx.resizeBound = false;
      doc.removeEventListener?.('pointermove', onDocPointerMove);
      doc.removeEventListener?.('pointerup', onDocPointerUp);
    }

}
export function renderNowImpl(__ctx) {
  const { bindTips, container, ctrl, doc, findPanel, name, patchChildren, patchNode, renderComponent, restoreFocus, snapshotFocus, syncOpenStack, syncResizeBinding } = __ctx;

    if (__ctx.destroyed || !container) return;
    const snap = snapshotFocus();
    const vnode = renderComponent(name, { props: __ctx.props, state: ctrl?.getState() ?? {}, dispatch: (ev) => ctrl?.dispatch(ev) });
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
    for (let i = ctx.portalIndex; i < __ctx.portalHolders.length; i++) __ctx.portalHolders[i]?.parentNode?.removeChild?.(__ctx.portalHolders[i]);
    __ctx.portalHolders.length = ctx.portalIndex;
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
