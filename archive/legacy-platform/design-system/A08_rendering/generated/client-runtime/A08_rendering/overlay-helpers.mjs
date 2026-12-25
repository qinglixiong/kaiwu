const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// A08 渲染与平台绑定层 · 浮层几何/焦点辅助（被 overlay.mjs 与离线测试共用）
export const isEl = (v) => v && typeof v === 'object' && typeof v.addEventListener === 'function';
export const isConnected = (el) => Boolean(el && (el.isConnected !== false));
export const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

export function viewportSize() {
  if (typeof window === 'undefined') return { width: 1024, height: 768 };
  const doc = document.documentElement;
  const width = window.innerWidth || doc?.clientWidth || 1024;
  const height = window.innerHeight || doc?.clientHeight || 768;
  return { width, height };
}

/**
 * 纯几何计算：给定触发器矩形、浮层尺寸、视口与方位，返回 fixed 定位坐标和最大高度。
 * 供运行期定位与离线单测共用，不读写 DOM。
 */
export function computePlacement(rect = {}, size = {}, viewport = {}, placement = 'bottom-start', options = {}) {
  const gap = Number.isFinite(options.gap) ? options.gap : 6;
  const edge = Number.isFinite(options.edge) ? options.edge : 8;
  const vw = viewport.width || 1024;
  const vh = viewport.height || 768;
  const panelW = Math.max(0, size.width || 0);
  const panelH = Math.max(0, size.height || 0);
  const left0 = Number(rect.left) || 0;
  const right0 = Number.isFinite(rect.right) ? rect.right : left0 + (Number(rect.width) || 0);
  const top0 = Number(rect.top) || 0;
  const bottom0 = Number.isFinite(rect.bottom) ? rect.bottom : top0 + (Number(rect.height) || 0);
  const parts = String(placement || 'bottom-start').split('-');
  const side0 = ['top', 'right', 'bottom', 'left'].includes(parts[0]) ? parts[0] : 'bottom';
  const align0 = ['start', 'end', 'center'].includes(parts[1]) ? parts[1] : 'start';
  const opposite = { top: 'bottom', bottom: 'top', left: 'right', right: 'left' };
  const space = {
    top: Math.max(0, top0 - gap - edge),
    bottom: Math.max(0, vh - bottom0 - gap - edge),
    left: Math.max(0, left0 - gap - edge),
    right: Math.max(0, vw - right0 - gap - edge),
  };
  let side = side0;
  if (side === 'top' || side === 'bottom') {
    if (space[side] < panelH && space[opposite[side]] > space[side]) side = opposite[side];
  } else if (space[side] < panelW && space[opposite[side]] > space[side]) {
    side = opposite[side];
  }
  const limit = Number.isFinite(options.maxHeight) && options.maxHeight > 0 ? options.maxHeight : Infinity;
  let maxHeight = null;
  let top;
  let left;
  if (side === 'top' || side === 'bottom') {
    const available = Math.max(60, space[side]);
    maxHeight = Math.min(limit, available);
    const height = Math.min(panelH, maxHeight);
    top = side === 'bottom' ? bottom0 + gap : top0 - gap - height;
    if (align0 === 'start') left = left0;
    else if (align0 === 'end') left = right0 - panelW;
    else left = left0 + (right0 - left0) / 2 - panelW / 2;
    top = clamp(top, edge, vh - height - edge);
  } else {
    maxHeight = Math.min(limit, Math.max(60, vh - edge * 2));
    const height = Math.min(panelH, maxHeight);
    left = side === 'right' ? right0 + gap : left0 - gap - panelW;
    if (align0 === 'start') top = top0;
    else if (align0 === 'end') top = bottom0 - height;
    else top = top0 + (bottom0 - top0) / 2 - height / 2;
    top = clamp(top, edge, vh - height - edge);
  }
  left = clamp(left, edge, vw - panelW - edge);
  return {
    side,
    align: align0,
    left: Math.round(left * 100) / 100,
    top: Math.round(top * 100) / 100,
    width: panelW,
    height: Math.min(panelH, maxHeight),
    maxHeight: maxHeight === null ? null : Math.floor(maxHeight),
  };
}

export function focusables(root) {
  if (!isEl(root)) return [];
  return [...root.querySelectorAll(FOCUSABLE)].filter((el) => {
    if (el.hidden || el.getAttribute('aria-hidden') === 'true') return false;
    if (el.disabled) return false;
    const rect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
    return el === document.activeElement || (rect && (rect.width > 0 || rect.height > 0)) || !rect;
  });
}

export function surfaceOf(panel) {
  return panel.querySelector('.dialog__surface, .settings-dialog, .sheet__panel, [data-modal-surface]') || panel;
}

export function focusElement(el) {
  if (!el || typeof el.focus !== 'function') return false;
  try { el.focus({ preventScroll: true }); } catch { try { el.focus(); } catch { return false; } }
  return true;
}

export function focusInitial(entry, mode) {
  const { panel } = entry;
  if (mode === false || mode === 'none' || !panel) return;
  let target = null;
  if (mode === 'first-item') target = panel.querySelector('[role="menuitem"]:not([aria-disabled="true"]), [role="option"]:not([aria-disabled="true"])');
  if (!target && mode !== 'panel') target = panel.querySelector('[autofocus]') || focusables(panel)[0];
  if (!target) target = panel;
  if (target === panel && !panel.hasAttribute('tabindex')) panel.setAttribute('tabindex', '-1');
  focusElement(target);
}

export function focusModal(entry) {
  const { panel, options } = entry;
  const surface = surfaceOf(panel);
  let target = options.initialFocus && typeof options.initialFocus === 'object' ? options.initialFocus : null;
  if (!target && typeof options.initialFocus === 'string') {
    try { target = panel.querySelector(options.initialFocus); } catch { target = null; }
  }
  if (!target) target = panel.querySelector('[autofocus]') || focusables(surface).find((el) => !el.classList.contains('dialog__close') && !el.classList.contains('settings-close'));
  if (!target) target = focusables(surface)[0] || surface;
  if (target === surface && !surface.hasAttribute('tabindex')) surface.setAttribute('tabindex', '-1');
  focusElement(target);
}
