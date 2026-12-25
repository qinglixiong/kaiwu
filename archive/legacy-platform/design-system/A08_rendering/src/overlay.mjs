// A08 渲染与平台绑定层 · 统一浮层基础层（Portal / Anchored Positioning / Modal Stack）
// 单一事实源：所有标准浮层（Select / Dialog / Popover / Menu / Tooltip / Toast）与宿主/壳浮层都经本模块
// 进入 body 级门户、视口碰撞翻转、滚动/缩放跟随、外部指针与 Escape 关闭、模态焦点陷阱/滚动锁/背景 inert。
// 约束：只作为浏览器运行时；不依赖第三方库、不读写业务数据、不引入 hs-* 第二套外观。
const Z_VAR = Object.freeze({
  floating: 'var(--z-popover, 400)',
  modal: 'var(--z-modal, 300)',
  tooltip: 'var(--z-tooltip, 500)',
  toast: 'var(--z-toast, 600)',
});
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

const state = {
  layers: [],
  byPanel: new WeakMap(),
  bound: false,
  root: null,
  toastRoot: null,
  modalCount: 0,
  scrollLock: null,
  inert: new Map(),
};

import { isEl, isConnected, clamp, viewportSize, computePlacement as computePlacementCore, focusables, surfaceOf, focusElement, focusInitial, focusModal } from './overlay-helpers.mjs';

/** 纯几何计算入口（实际实现位于 overlay-helpers.mjs，保持外部导入路径稳定）。 */
export function computePlacement(rect = {}, size = {}, viewport = {}, placement = 'bottom-start', options = {}) {
  return computePlacementCore(rect, size, viewport, placement, options);
}

// 几何与焦点辅助在 overlay-helpers.mjs，保持单文件体量与职责收敛
export function getOverlayRoot() {
  if (typeof document === 'undefined') return null;
  if (state.root && isConnected(state.root)) return state.root;
  let root = document.getElementById('kaiwu-overlay-root');
  if (!root) {
    root = document.createElement('div');
    root.id = 'kaiwu-overlay-root';
    root.className = 'overlay-root';
    root.setAttribute('data-overlay-root', 'true');
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;overflow:visible;z-index:2147483000;';
    document.body.appendChild(root);
  }
  state.root = root;
  return root;
}

export function getToastViewport() {
  const root = getOverlayRoot();
  if (!root) return null;
  if (state.toastRoot && isConnected(state.toastRoot) && root.contains(state.toastRoot)) return state.toastRoot;
  let viewport = root.querySelector('.toast-viewport');
  if (!viewport) {
    viewport = document.createElement('div');
    viewport.className = 'toast-viewport';
    viewport.setAttribute('data-toast-viewport', 'true');
    viewport.style.cssText = 'position:fixed;inset-block-end:max(var(--space-inset-md,16px),env(safe-area-inset-bottom));inset-inline-end:max(var(--space-inset-md,16px),env(safe-area-inset-right));display:flex;flex-direction:column;align-items:flex-end;gap:var(--space-stack-sm,8px);pointer-events:none;z-index:var(--z-toast,600);max-inline-size:min(360px,calc(100vw - 32px));';
    root.appendChild(viewport);
  }
  state.toastRoot = viewport;
  return viewport;
}

function lockScroll() {
  if (state.scrollLock || typeof document === 'undefined') return;
  const body = document.body;
  const html = document.documentElement;
  const scrollbar = typeof window !== 'undefined' ? Math.max(0, (window.innerWidth || 0) - (html?.clientWidth || 0)) : 0;
  state.scrollLock = {
    bodyOverflow: body.style.overflow,
    bodyPaddingRight: body.style.paddingRight,
    htmlOverflow: html ? html.style.overflow : '',
    scrollbar,
  };
  body.style.overflow = 'hidden';
  if (html) html.style.overflow = 'hidden';
  if (scrollbar > 0) {
    const base = parseFloat(typeof window !== 'undefined' && window.getComputedStyle ? window.getComputedStyle(body).paddingRight : '0') || 0;
    body.style.paddingRight = `${base + scrollbar}px`;
  }
}

function unlockScroll() {
  if (!state.scrollLock || typeof document === 'undefined') return;
  const { bodyOverflow, bodyPaddingRight, htmlOverflow } = state.scrollLock;
  document.body.style.overflow = bodyOverflow;
  document.body.style.paddingRight = bodyPaddingRight;
  if (document.documentElement) document.documentElement.style.overflow = htmlOverflow;
  state.scrollLock = null;
}

function setBackgroundInert() {
  if (state.inert.size || typeof document === 'undefined' || !document.body) return;
  const root = getOverlayRoot();
  for (const child of [...document.body.children]) {
    if (child === root) continue;
    const tag = child.tagName;
    if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'LINK' || tag === 'TEMPLATE') continue;
    state.inert.set(child, { inert: child.hasAttribute('inert'), ariaHidden: child.getAttribute('aria-hidden') });
    child.setAttribute('inert', '');
    child.setAttribute('aria-hidden', 'true');
  }
}

function restoreBackgroundInert() {
  for (const [child, prev] of state.inert) {
    if (!prev.inert) child.removeAttribute('inert');
    if (prev.ariaHidden === null) child.removeAttribute('aria-hidden');
    else child.setAttribute('aria-hidden', prev.ariaHidden);
  }
  state.inert.clear();
}

function activateModal(entry) {
  state.modalCount += 1;
  if (state.modalCount === 1) {
    lockScroll();
    setBackgroundInert();
  }
  const { panel } = entry;
  if (!panel.__kaiwuModalClick) {
    panel.__kaiwuModalClick = true;
    panel.addEventListener('click', (ev) => {
      const current = state.byPanel.get(panel);
      if (!current) return;
      const target = ev.target;
      if (!target || !target.closest) return;
      const closeButton = target.closest('[data-overlay-close],.dialog__close,[data-dialog-dismiss],.settings-close');
      if (closeButton && panel.contains(closeButton)) {
        ev.preventDefault();
        closeLayer(current, 'close-button');
        return;
      }
      if (current.options.dismissible === false) return;
      const backdrop = target.closest('.dialog__overlay,[data-dialog-overlay],.settings-backdrop,.hs-drawer-backdrop,[data-modal-backdrop]');
      if (backdrop && panel.contains(backdrop)) closeLayer(current, 'overlay');
    });
  }
}

function deactivateModal(entry) {
  state.modalCount = Math.max(0, state.modalCount - 1);
  if (state.modalCount === 0) {
    unlockScroll();
    restoreBackgroundInert();
  }
  const panel = entry.panel;
  if (panel.__kaiwuModalClick) {
    panel.__kaiwuModalClick = false;
  }
}

/* 焦点归还目标：若原触发件位于已收起的菜单/浮层内，归还到该浮层的可见触发按钮，避免焦点掉到 body */
function focusReturnTarget(opener) {
  if (!isEl(opener) || !isConnected(opener)) return null;
  if (!opener.closest?.('[hidden]')) return opener;
  const host = opener.closest('.menu, .popover');
  const id = host?.id;
  if (!id) return null;
  return [...document.querySelectorAll('[aria-controls]')].find((el) => el.getAttribute('aria-controls') === id && !el.closest('[hidden]')) || null;
}

function positionLayer(entry) {
  const { panel, trigger, kind, options } = entry;
  if (!isEl(panel) || panel.hidden) return false;
  if (kind === 'modal' || kind === 'toast') return false;
  if (!trigger || !isEl(trigger) || typeof trigger.getBoundingClientRect !== 'function') return false;
  const rect = trigger.getBoundingClientRect();
  const viewport = viewportSize();
  const rawWidth = typeof window !== 'undefined' ? window.innerWidth : viewport.width;
  const rawHeight = typeof window !== 'undefined' ? window.innerHeight : viewport.height;
  if (rawWidth > 0 && rawHeight > 0 && (rect.bottom < 0 || rect.top > rawHeight || rect.right < 0 || rect.left > rawWidth)) {
    closeLayer(entry, 'anchor-out');
    return false;
  }
  panel.style.position = 'fixed';
  if (options.matchTriggerWidth) panel.style.minWidth = `${Math.max(0, rect.width || 0)}px`;
  panel.style.maxHeight = '';
  panel.style.left = '0px';
  panel.style.top = '0px';
  const measured = panel.getBoundingClientRect();
  const size = {
    width: measured.width || panel.offsetWidth || 0,
    height: measured.height || panel.offsetHeight || 0,
  };
  const placement = panel.getAttribute('data-placement') || options.placement || 'bottom-start';
  const result = computePlacement(rect, size, viewport, placement, {
    gap: Number.isFinite(options.gap) ? options.gap : 6,
    edge: Number.isFinite(options.edge) ? options.edge : 8,
    maxHeight: Number.isFinite(options.maxHeight) && options.maxHeight > 0 ? options.maxHeight : undefined,
  });
  panel.style.left = `${result.left}px`;
  panel.style.top = `${result.top}px`;
  if (result.maxHeight !== null) panel.style.maxHeight = `${result.maxHeight}px`;
  panel.setAttribute('data-actual-side', result.side);
  panel.setAttribute('data-actual-align', result.align);
  return true;
}

function repositionAll(source) {
  for (const entry of [...state.layers]) {
    if (entry.kind !== 'floating' && entry.kind !== 'tooltip') continue;
    const t = source && source.nodeType ? source : null;
    if (t && entry.panel && entry.panel.contains(t)) continue;
    positionLayer(entry);
  }
}

function sourceInsideAnyPanel(target) {
  if (!target || !target.closest) return false;
  for (const entry of state.layers) {
    if (entry.panel && entry.panel.contains(target)) return true;
  }
  return false;
}

function onScroll(ev) {
  if (sourceInsideAnyPanel(ev.target)) return;
  repositionAll(ev.target);
}

function onResize() {
  repositionAll(null);
}

function focusScopeOf(modalEntry) {
  const scope = [];
  const surface = surfaceOf(modalEntry.panel);
  if (modalEntry.panel.contains(document.activeElement) || document.activeElement === document.body) {
    scope.push(...focusables(surface));
  } else {
    scope.push(...focusables(surface));
  }
  const start = state.layers.indexOf(modalEntry);
  for (let i = start + 1; i < state.layers.length; i += 1) {
    const entry = state.layers[i];
    if (entry.kind === 'floating' || entry.kind === 'modal') scope.push(...focusables(entry.panel));
  }
  return scope;
}

function onKeydown(ev) {
  if (!state.layers.length) return;
  if (ev.key === 'Escape') {
    const top = state.layers[state.layers.length - 1];
    if (!top || top.kind === 'toast') return;
    if (top.options.dismissible === false) return;
    ev.preventDefault();
    ev.stopPropagation?.();
    closeLayer(top, 'escape');
    return;
  }
  if (ev.key !== 'Tab') return;
  let topModal = null;
  for (let i = state.layers.length - 1; i >= 0; i -= 1) {
    if (state.layers[i].kind === 'modal') { topModal = state.layers[i]; break; }
  }
  if (!topModal) return;
  const items = focusScopeOf(topModal);
  if (!items.length) { ev.preventDefault(); return; }
  const active = document.activeElement;
  const first = items[0];
  const last = items[items.length - 1];
  if (!topModal.panel.contains(active) && active !== document.body) { ev.preventDefault(); focusElement(first); return; }
  if (ev.shiftKey && (active === first || active === surfaceOf(topModal.panel))) { ev.preventDefault(); focusElement(last); return; }
  if (!ev.shiftKey && active === last) { ev.preventDefault(); focusElement(first); }
}

function onPointerDown(ev) {
  if (!state.layers.length) return;
  const target = ev.target;
  if (!target || !target.closest) return;
  for (const entry of [...state.layers].reverse()) {
    if (entry.kind === 'modal' || entry.kind === 'toast') continue;
    if (entry.options.closeOnOutside === false) continue;
    const { panel, trigger } = entry;
    if (panel && panel.contains(target)) continue;
    if (trigger && trigger.contains(target)) continue;
    closeLayer(entry, 'outside');
  }
}

export function bindOverlayGlobals() {
  if (state.bound || typeof document === 'undefined') return;
  state.bound = true;
  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('keydown', onKeydown, true);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('scroll', onScroll, true);
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', onResize, { passive: true });
    window.visualViewport.addEventListener('scroll', onResize, { passive: true });
  }
}

function rememberHome(panel) {
  if (panel.__kaiwuHome) return panel.__kaiwuHome;
  const home = { parent: panel.parentNode, next: panel.nextSibling };
  panel.__kaiwuHome = home;
  return home;
}

function closeFloatingFor(panel, trigger) {
  const keep = new Set();
  let node = trigger && trigger.closest ? trigger.closest('[data-portal="true"]') : null;
  while (node) {
    keep.add(node);
    node = node.parentElement && node.parentElement.closest ? node.parentElement.closest('[data-portal="true"]') : null;
  }
  for (const other of [...state.layers]) {
    if (other.kind !== 'floating' && other.kind !== 'tooltip') continue;
    if (other.panel === panel || keep.has(other.panel)) continue;
    if (other.panel && other.panel.contains(panel)) continue;
    closeLayer(other, 'replaced');
  }
}

/**
 * 打开一个浮层或模态层。
 * @param {Element} panel 浮层根元素
 * @param {Element|null} trigger 锚点/触发元素（模态可为 null）
 * @param {object} options { kind:'floating'|'modal'|'tooltip'|'toast', placement, gap, edge, maxHeight, matchTriggerWidth,
 *   initialFocus, dismissible, closeOnOutside, opener, onClose }
 */
export function openLayer(panel, trigger, options = {}) {
  if (!isEl(panel) || typeof document === 'undefined') return null;
  const existing = state.byPanel.get(panel);
  if (existing) return existing;
  bindOverlayGlobals();
  const kind = options.kind || 'floating';
  if (kind === 'modal') closeFloatingFor(panel, null);
  else if (kind !== 'toast') closeFloatingFor(panel, trigger);
  const root = kind === 'toast' ? getToastViewport() : getOverlayRoot();
  if (!root) return null;
  const entry = {
    panel,
    trigger: trigger || null,
    kind,
    options,
    home: kind === 'toast' ? null : rememberHome(panel),
    opener: kind === 'modal' ? (options.opener || trigger || document.activeElement) : null,
    closed: false,
  };
  if (kind === 'toast' && options.keepHome) entry.home = rememberHome(panel);
  if (trigger) {
    trigger.setAttribute('aria-expanded', 'true');
    if (kind !== 'tooltip' && panel.id && !trigger.hasAttribute('aria-controls')) trigger.setAttribute('aria-controls', panel.id);
  }
  root.appendChild(panel);
  panel.hidden = false;
  panel.setAttribute('data-portal', 'true');
  panel.style.position = kind === 'modal' && panel.classList.contains('dialog') ? '' : 'fixed';
  panel.style.pointerEvents = kind === 'tooltip' ? 'none' : 'auto';
  panel.style.zIndex = Z_VAR[kind === 'toast' ? 'toast' : kind] || Z_VAR.floating;
  state.byPanel.set(panel, entry);
  state.layers.push(entry);
  if (kind === 'modal') {
    activateModal(entry);
    setTimeout(() => { const current = state.byPanel.get(panel); if (current === entry) focusModal(entry); }, 0);
  } else if (kind === 'floating' || kind === 'tooltip') {
    positionLayer(entry);
    setTimeout(() => { const current = state.byPanel.get(panel); if (current === entry) positionLayer(entry); }, 0);
    if (kind === 'floating') {
      const mode = options.initialFocus === undefined ? 'first' : options.initialFocus;
      if (mode) setTimeout(() => { const current = state.byPanel.get(panel); if (current === entry) focusInitial(entry, mode); }, 0);
    }
  }
  panel.dispatchEvent?.(new CustomEvent('overlay:opened', { bubbles: true, detail: { kind, trigger } }));
  return entry;
}

export function getLayer(panel) {
  if (!panel) return null;
  return state.byPanel.get(panel) || (typeof panel === 'string' ? state.byPanel.get(document.getElementById(panel)) : null) || null;
}

export function isOpen(panel) {
  return Boolean(getLayer(panel));
}

export function closeLayer(panelOrEntry, reason = 'api') {
  const entry = panelOrEntry && panelOrEntry.panel ? panelOrEntry : getLayer(panelOrEntry);
  if (!entry || entry.closed) return false;
  entry.closed = true;
  const idx = state.layers.indexOf(entry);
  if (idx >= 0) state.layers.splice(idx, 1);
  const { panel, trigger, kind, options, home } = entry;
  state.byPanel.delete(panel);
  if (trigger) {
    trigger.setAttribute('aria-expanded', 'false');
    if (kind === 'tooltip' && trigger.hasAttribute('aria-describedby') && panel.id === trigger.getAttribute('aria-describedby')) {
      // 保留 aria-describedby（无障碍关联），仅隐藏浮层
    }
  }
  if (kind === 'modal') deactivateModal(entry);
  panel.removeAttribute('data-portal');
  panel.removeAttribute('data-actual-side');
  panel.removeAttribute('data-actual-align');
  panel.style.position = '';
  panel.style.left = '';
  panel.style.top = '';
  panel.style.maxHeight = '';
  panel.style.minWidth = '';
  panel.style.maxWidth = '';
  panel.style.zIndex = '';
  panel.style.pointerEvents = '';
  panel.hidden = true;
  if (entry.home && entry.home.parent && isConnected(entry.home.parent)) {
    if (entry.home.next && entry.home.next.parentNode === entry.home.parent) entry.home.parent.insertBefore(panel, entry.home.next);
    else entry.home.parent.appendChild(panel);
  }
  delete panel.__kaiwuHome;
  try { options.onClose?.(reason, entry); } catch (err) { /* 回调失败不阻塞关闭链 */ }
  if (kind === 'modal') {
    const back = focusReturnTarget(entry.opener || trigger);
    if (back) setTimeout(() => { if (isConnected(back)) focusElement(back); }, 0);
  } else if (trigger && (reason === 'escape' || reason === 'tab' || reason === 'trigger') && isConnected(trigger)) {
    setTimeout(() => { if (isConnected(trigger) && !trigger.closest?.('[hidden]')) focusElement(trigger); }, 0);
  }
  panel.dispatchEvent?.(new CustomEvent('overlay:closed', { bubbles: true, detail: { kind, reason } }));
  return true;
}

export function closeAllLayers(kinds) {
  const filter = kinds ? new Set(Array.isArray(kinds) ? kinds : [kinds]) : null;
  for (const entry of [...state.layers].reverse()) {
    if (filter && !filter.has(entry.kind)) continue;
    closeLayer(entry, 'close-all');
  }
}

export function openById(id, trigger = null, options = {}) {
  if (typeof document === 'undefined') return null;
  const panel = document.getElementById(id);
  if (!panel) return null;
  return openLayer(panel, trigger, options);
}

export function repositionLayer(panel) {
  const entry = getLayer(panel);
  return entry ? positionLayer(entry) : false;
}

export function listLayers() {
  return state.layers.map((entry) => ({ kind: entry.kind, id: entry.panel?.id || '', trigger: entry.trigger || null, panel: entry.panel }));
}

let apiInstalled = false;
export function installOverlayApi() {
  if (apiInstalled || typeof window === 'undefined') return;
  apiInstalled = true;
  window.__kaiwuOverlay = Object.freeze({
    openLayer,
    openById,
    closeLayer,
    closeAll: closeAllLayers,
    isOpen,
    listLayers,
    repositionLayer,
    getLayer,
  });
  if (typeof document !== 'undefined') bindOverlayGlobals();
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installOverlayApi);
  else installOverlayApi();
}
