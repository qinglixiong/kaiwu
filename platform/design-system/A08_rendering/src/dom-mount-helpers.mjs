// dom.mjs 中 mount 的拆分实现（原生 DOM 宿主装配）：
// 1) bindDomImplWrappers：把 dom-helpers 的 *Impl 经 __ctx 绑定为运行时短名包装；
// 2) defineDomContext：在 __ctx 上定义只读静态/不可变依赖与可变状态的 get/set 访问器；
// 3) onKeydownImpl：Esc 层叠栈与 dialog/sheet 的 Tab 焦点圈养；
// 4) createDomMountApi：mount 返回的 { getController, getProps, update, destroy }。
import {
  setStyleImpl, eventMapOfImpl, applyPropsImpl, createElementImpl, patchNodeImpl, patchChildrenImpl,
  syncOpenStackImpl, isInsideImpl, snapshotFocusImpl, restoreFocusImpl, findPanelImpl, focusablesImpl,
  showTipImpl, hideTipImpl, bindTipsImpl, onDocPointerMoveImpl, onDocPointerUpImpl, syncResizeBindingImpl,
  renderNowImpl,
} from './dom-helpers.mjs';

/** 生成 dom-helpers 各 *Impl 的 __ctx 包装并挂到 __ctx（等价原 mount 内联箭头）。 */
export function bindDomImplWrappers(__ctx) {
  const wrap = (impl) => (...args) => impl(__ctx, ...args);
  const wrappers = {
    setStyle: wrap(setStyleImpl),
    eventMapOf: wrap(eventMapOfImpl),
    applyProps: wrap(applyPropsImpl),
    createElement: wrap(createElementImpl),
    patchNode: wrap(patchNodeImpl),
    patchChildren: wrap(patchChildrenImpl),
    syncOpenStack: wrap(syncOpenStackImpl),
    isInside: wrap(isInsideImpl),
    snapshotFocus: wrap(snapshotFocusImpl),
    restoreFocus: wrap(restoreFocusImpl),
    findPanel: wrap(findPanelImpl),
    focusables: wrap(focusablesImpl),
    showTip: wrap(showTipImpl),
    hideTip: wrap(hideTipImpl),
    bindTips: wrap(bindTipsImpl),
    onDocPointerMove: wrap(onDocPointerMoveImpl),
    onDocPointerUp: wrap(onDocPointerUpImpl),
    syncResizeBinding: wrap(syncResizeBindingImpl),
    renderNow: wrap(renderNowImpl),
  };
  Object.assign(__ctx, wrappers);
  return wrappers;
}

/** 复刻原 Object.defineProperties(__ctx, …) 的访问器语义：静态常量/模块函数只读，可变状态走 get/set。 */
export function defineDomContext(__ctx, deps) {
  const { statics, immutable, mutable } = deps;
  Object.defineProperties(__ctx, {
    FOCUSABLE_TAGS: { get: () => statics.FOCUSABLE_TAGS, enumerable: true },
    OVERLAY: { get: () => statics.OVERLAY, enumerable: true },
    SPECIAL_PROPS: { get: () => statics.SPECIAL_PROPS, enumerable: true },
    SVG_NS: { get: () => statics.SVG_NS, enumerable: true },
    SVG_TAGS: { get: () => statics.SVG_TAGS, enumerable: true },
    eventTypeOf: { get: () => statics.eventTypeOf, enumerable: true },
    flattenVnodes: { get: () => statics.flattenVnodes, enumerable: true },
    isEventProp: { get: () => statics.isEventProp, enumerable: true },
    keyOf: { get: () => statics.keyOf, enumerable: true },
    openStack: { get: () => statics.openStack, enumerable: true },
    renderComponent: { get: () => statics.renderComponent, enumerable: true },
    name: { get: () => immutable.name, enumerable: true },
    container: { get: () => immutable.container, enumerable: true },
    initialProps: { get: () => immutable.initialProps, enumerable: true },
    options: { get: () => immutable.options, enumerable: true },
    doc: { get: () => immutable.doc, enumerable: true },
    props: { get: mutable.getProps, set: mutable.setProps, enumerable: true },
    destroyed: { get: mutable.getDestroyed, set: mutable.setDestroyed, enumerable: true },
    token: { get: () => immutable.token, enumerable: true },
    ctrl: { get: () => immutable.ctrl, enumerable: true },
    portalHolders: { get: mutable.getPortalHolders, set: mutable.setPortalHolders, enumerable: true },
    resizeBound: { get: mutable.getResizeBound, set: mutable.setResizeBound, enumerable: true },
    tipEl: { get: mutable.getTipEl, set: mutable.setTipEl, enumerable: true },
    unsub: { get: () => immutable.unsub, enumerable: true },
    onKeydown: { get: () => immutable.onKeydown, enumerable: true },
    targetDoc: { get: () => immutable.targetDoc, enumerable: true },
  });
}

/** 文档级键盘：仅最上层浮层响应 Esc；dialog/sheet 内 Tab 焦点圈养（首尾循环 + Shift 反向）。 */
export function onKeydownImpl(__ctx, e) {
  const { ctrl, openStack, token, name, findPanel, focusables, doc } = __ctx;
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
}

/** mount 返回的宿主句柄：update 合并 props 并重绘；destroy 解绑、清 portal/栈/监听与容器。 */
export function createDomMountApi(__ctx, deps) {
  const { ctrl, onKeydown, targetDoc } = deps;
  return {
    getController: () => ctrl,
    getProps: () => __ctx.props,
    update(nextProps = {}) {
      if (__ctx.destroyed) return;
      __ctx.props = { ...__ctx.props, ...nextProps };
      ctrl?.setProps?.(nextProps);
      __ctx.renderNow();
    },
    destroy() {
      if (__ctx.destroyed) return;
      __ctx.destroyed = true;
      __ctx.unsub?.();
      ctrl?.destroy?.();
      __ctx.hideTip();
      for (const h of __ctx.portalHolders) h?.parentNode?.removeChild?.(h);
      __ctx.portalHolders = [];
      const at = __ctx.openStack.indexOf(__ctx.token);
      if (at >= 0) __ctx.openStack.splice(at, 1);
      if (__ctx.resizeBound) {
        __ctx.resizeBound = false;
        targetDoc?.removeEventListener?.('pointermove', __ctx.onDocPointerMove);
        targetDoc?.removeEventListener?.('pointerup', __ctx.onDocPointerUp);
      }
      targetDoc?.removeEventListener?.('keydown', onKeydown);
      while (__ctx.container.firstChild) __ctx.container.removeChild(__ctx.container.firstChild);
    },
  };
}
