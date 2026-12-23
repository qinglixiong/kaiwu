// A08 渲染与平台绑定层 · 浏览器端标准组件水合（零依赖、零构建）
// 只操作 A01/A10 标准组件输出的结构与 ARIA 状态，不引入旧 hs-* 组件类或宿主私有弹窗实现。
// 所有浮层（Select / Dialog / Popover / Menu / Tooltip / Toast）统一经 A08 overlay.mjs 门户与层级栈。
import {
  openLayer,
  closeLayer,
  getLayer,
  isOpen as layerOpen,
  bindOverlayGlobals,
  installOverlayApi,
} from './overlay.mjs';
import { bindTables } from './hydrate-table.mjs';

const bound = new WeakSet();
const popoverTriggers = new WeakSet();
const tooltipTriggers = new WeakSet();
let dialogStateBridgeInstalled = false;
const isEl = (v) => v && typeof v === 'object' && typeof v.addEventListener === 'function';
/* ── Dialog：真模态（body 门户 / 遮罩 / 滚动锁 / 背景 inert / 焦点陷阱 / 焦点归还） ── */
function openDialog(dialog, trigger) {
  if (!dialog || layerOpen(dialog)) return null;
  const opener = trigger || document.activeElement;
  const keepOpen = dialog.getAttribute('data-dismissible') === 'false';
  dialog.setAttribute('data-state', 'open');
  const entry = openLayer(dialog, trigger || null, {
    kind: 'modal',
    opener,
    dismissible: !keepOpen,
    onClose: (reason) => {
      dialog.setAttribute('data-state', 'closed');
      dialog.dispatchEvent(new CustomEvent('dialog:close', { bubbles: true, detail: { reason } }));
    },
  });
  if (entry) dialog.dispatchEvent(new CustomEvent('dialog:open', { bubbles: true }));
  return entry;
}

function closeDialog(dialog, reason = 'api') {
  const entry = getLayer(dialog);
  if (entry) return closeLayer(entry, reason);
  if (!dialog) return false;
  dialog.hidden = true;
  dialog.setAttribute('data-state', 'closed');
  return true;
}

function bindDialogs(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('[aria-haspopup="dialog"][aria-controls]').forEach((trigger) => {
    if (bound.has(trigger)) return;
    const id = trigger.getAttribute('aria-controls');
    const target = id && document.getElementById(id);
    if (!target) return;
    if (target.classList.contains('popover')) return; // Popover 由 bindPopovers 统一接管
    if (!(target.classList.contains('dialog') || target.hasAttribute('data-settings-layer'))) return;
    bound.add(trigger);
    trigger.addEventListener('click', (ev) => {
      ev.preventDefault();
      if (layerOpen(target)) closeDialog(target, 'trigger');
      else openDialog(target, trigger);
    });
  });
}

/* ── Select：共享浮层基础层 + 完整键盘导航（方向/Home/End/Enter/Space/Tab/首字母） ── */
function selectStateAfterClose(sel, trigger) {
  if (sel.getAttribute('data-invalid') === 'true') return 'invalid';
  return trigger?.disabled ? 'disabled' : 'default';
}

function selectClose(sel, reason = 'api') {
  if (!sel) return;
  const trigger = sel.querySelector('.select__field');
  const menu = sel.__selectMenu || sel.querySelector('.select__menu');
  const entry = menu ? getLayer(menu) : null;
  if (entry) {
    closeLayer(entry, reason);
    return;
  }
  sel.setAttribute('data-open', 'false');
  sel.setAttribute('data-state', selectStateAfterClose(sel, trigger));
  if (trigger) trigger.setAttribute('aria-expanded', 'false');
  if (menu) menu.hidden = true;
}

function selectOpen(sel) {
  const trigger = sel.querySelector('.select__field');
  const menu = sel.__selectMenu || sel.querySelector('.select__menu');
  if (!trigger || trigger.disabled || !menu || layerOpen(menu)) return;
  sel.setAttribute('data-open', 'true');
  sel.setAttribute('data-state', 'open');
  trigger.setAttribute('aria-expanded', 'true');
  const entry = openLayer(menu, trigger, {
    kind: 'floating',
    placement: 'bottom-start',
    gap: 4,
    edge: 8,
    maxHeight: 240,
    matchTriggerWidth: true,
    initialFocus: false,
    onClose: (reason) => {
      sel.setAttribute('data-open', 'false');
      sel.setAttribute('data-state', selectStateAfterClose(sel, trigger));
      trigger.setAttribute('aria-expanded', 'false');
      if (reason === 'escape' || reason === 'choose') setTimeout(() => { if (trigger.isConnected) trigger.focus?.(); }, 0);
    },
  });
  if (!entry) {
    sel.setAttribute('data-open', 'false');
    sel.setAttribute('data-state', selectStateAfterClose(sel, trigger));
    trigger.setAttribute('aria-expanded', 'false');
    return;
  }
  const selected = menu.querySelector('[aria-selected="true"]') || menu.querySelector('[role="option"]:not([aria-disabled="true"])');
  if (selected) {
    selected.setAttribute('tabindex', '-1');
    setTimeout(() => { if (layerOpen(menu)) selected.focus?.(); }, 0);
  }
}

function selectChoose(sel, option) {
  if (!option || option.getAttribute('aria-disabled') === 'true') return;
  const menu = sel.__selectMenu || sel.querySelector('.select__menu');
  const trigger = sel.querySelector('.select__field');
  const display = sel.querySelector('.select__value');
  const hidden = sel.querySelector('input[type="hidden"][data-select-value]');
  const value = option.getAttribute('data-value') ?? '';
  const label = option.textContent ?? '';
  menu?.querySelectorAll('[role="option"]').forEach((o) => o.setAttribute('aria-selected', o === option ? 'true' : 'false'));
  if (display) display.textContent = label;
  if (hidden) {
    hidden.value = value;
    hidden.dispatchEvent(new Event('change', { bubbles: true }));
  }
  sel.dispatchEvent(new CustomEvent('select:change', { bubbles: true, detail: { value, label, selectId: sel.id || '' } }));
  trigger?.setAttribute('aria-activedescendant', '');
  selectClose(sel, 'choose');
}

function selectEnabledOptions(menu) {
  return [...menu.querySelectorAll('[role="option"]:not([aria-disabled="true"])')];
}

function selectFocusOption(menu, option) {
  if (!option) return;
  selectEnabledOptions(menu).forEach((o) => o.setAttribute('tabindex', '-1'));
  option.setAttribute('tabindex', '0');
  option.focus?.();
}

function selectMoveOption(menu, from, delta) {
  const options = selectEnabledOptions(menu);
  if (!options.length) return null;
  let idx = options.indexOf(from);
  if (idx < 0) idx = delta >= 0 ? 0 : options.length - 1;
  else idx = (idx + delta + options.length) % options.length;
  return options[idx];
}

function selectTypeahead(sel, menu, key, focusNow) {
  const now = Date.now();
  const typeBuffer = now - (sel.__typeAt || 0) > 600 ? key.toLowerCase() : (sel.__typeBuffer || '') + key.toLowerCase();
  sel.__typeBuffer = typeBuffer;
  sel.__typeAt = now;
  if (!layerOpen(menu)) selectOpen(sel);
  const match = selectEnabledOptions(menu).find((o) => (o.textContent || '').trim().toLowerCase().startsWith(typeBuffer));
  if (!match) return;
  if (focusNow) selectFocusOption(menu, match);
  else setTimeout(() => selectFocusOption(menu, match), 0);
}

function selectTriggerKeydown(sel, menu, trigger, ev) {
  const key = ev.key;
  const current = () => (menu.contains(document.activeElement) ? document.activeElement : menu.querySelector('[aria-selected="true"]'));
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    ev.preventDefault();
    if (!layerOpen(menu)) { selectOpen(sel); return; }
    selectFocusOption(menu, selectMoveOption(menu, current(), key === 'ArrowDown' ? 1 : -1));
    return;
  }
  if (key === 'Home' || key === 'End') {
    if (!layerOpen(menu)) return;
    ev.preventDefault();
    const options = selectEnabledOptions(menu);
    selectFocusOption(menu, key === 'Home' ? options[0] : options[options.length - 1]);
    return;
  }
  if (key === 'Enter' || key === ' ') {
    ev.preventDefault();
    if (!layerOpen(menu)) selectOpen(sel);
    else { const active = current(); if (active) selectChoose(sel, active); }
    return;
  }
  if (key === 'Tab' && layerOpen(menu)) selectClose(sel, 'blur');
  if (key.length === 1 && !ev.metaKey && !ev.ctrlKey && !ev.altKey) selectTypeahead(sel, menu, key, false);
}

function selectMenuKeydown(sel, menu, trigger, ev) {
  if (!layerOpen(menu)) return;
  const key = ev.key;
  if (key === 'ArrowDown' || key === 'ArrowUp') {
    ev.preventDefault();
    selectFocusOption(menu, selectMoveOption(menu, document.activeElement, key === 'ArrowDown' ? 1 : -1));
    return;
  }
  if (key === 'Home' || key === 'End') {
    ev.preventDefault();
    const options = selectEnabledOptions(menu);
    selectFocusOption(menu, key === 'Home' ? options[0] : options[options.length - 1]);
    return;
  }
  if (key === 'Enter' || key === ' ') {
    ev.preventDefault();
    const focused = document.activeElement?.closest?.('[role="option"]');
    if (focused) selectChoose(sel, focused);
    return;
  }
  if (key === 'Tab') {
    ev.preventDefault();
    selectClose(sel, 'blur');
    trigger.focus?.();
    return;
  }
  if (key.length === 1 && !ev.metaKey && !ev.ctrlKey && !ev.altKey) selectTypeahead(sel, menu, key, true);
}

function bindSelects(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.select').forEach((sel) => {
    if (bound.has(sel)) return;
    bound.add(sel);
    const trigger = sel.querySelector('.select__field');
    const menu = sel.querySelector('.select__menu');
    if (!trigger || !menu) return;
    sel.__selectMenu = menu;
    trigger.addEventListener('click', (ev) => {
      ev.preventDefault();
      if (layerOpen(menu)) selectClose(sel, 'trigger');
      else selectOpen(sel);
    });
    trigger.addEventListener('keydown', (ev) => selectTriggerKeydown(sel, menu, trigger, ev));
    menu.addEventListener('keydown', (ev) => selectMenuKeydown(sel, menu, trigger, ev));
    menu.querySelectorAll('[role="option"]').forEach((option) => {
      option.setAttribute('tabindex', '-1');
      option.addEventListener('click', (ev) => { ev.preventDefault(); selectChoose(sel, option); });
    });
  });
}
/* ── Popover / Menu：外部触发器通过 aria-controls 或相邻 data-popover-trigger 关联面板 ── */
function resolvePopoverTrigger(panel) {
  const id = panel.id || '';
  const candidates = [...document.querySelectorAll('[aria-controls],[data-popover-trigger]')];
  let trigger = candidates.find((el) => (id && el.getAttribute('aria-controls') === id) || (id && el.getAttribute('data-popover-trigger') === id));
  if (!trigger) {
    const direct = candidates.find((el) => el.getAttribute('data-popover-trigger') === id && id);
    if (direct) trigger = direct;
  }
  if (!trigger && panel.previousElementSibling?.matches?.('[data-popover-trigger]')) trigger = panel.previousElementSibling;
  if (!trigger && panel.parentElement) {
    trigger = [...panel.parentElement.querySelectorAll('[data-popover-trigger]')].find((el) => {
      const attr = el.getAttribute('data-popover-trigger');
      return attr === '' || attr === 'true' || !attr;
    }) || null;
  }
  return trigger;
}

function openPopover(panel, trigger) {
  if (!panel || layerOpen(panel)) return null;
  const role = panel.getAttribute('role') || 'dialog';
  const placement = panel.getAttribute('data-placement') || 'bottom-start';
  if (trigger && !trigger.hasAttribute('aria-haspopup')) trigger.setAttribute('aria-haspopup', role === 'menu' ? 'menu' : 'dialog');
  panel.setAttribute('data-state', 'open');
  const entry = openLayer(panel, trigger, {
    kind: 'floating',
    placement,
    gap: 6,
    edge: 8,
    initialFocus: role === 'menu' ? 'first-item' : 'first',
    onClose: (reason) => {
      panel.setAttribute('data-state', 'closed');
      panel.dispatchEvent(new CustomEvent('popover:close', { bubbles: true, detail: { reason } }));
    },
  });
  if (entry) panel.dispatchEvent(new CustomEvent('popover:open', { bubbles: true }));
  return entry;
}

function bindPopovers(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.popover, .menu').forEach((panel) => {
    if (bound.has(panel)) return;
    bound.add(panel);
    const trigger = resolvePopoverTrigger(panel);
    if (trigger && !popoverTriggers.has(trigger)) {
      popoverTriggers.add(trigger);
      trigger.addEventListener('click', (ev) => {
        if (trigger.disabled || trigger.getAttribute('aria-disabled') === 'true') return;
        ev.preventDefault();
        if (layerOpen(panel)) closeLayer(panel, 'trigger');
        else openPopover(panel, trigger);
      });
    }
    const menuItems = () => [...panel.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]')].filter((el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !el.hidden);
    panel.addEventListener('click', (ev) => {
      if (panel.getAttribute('role') !== 'menu') return;
      const item = ev.target?.closest?.('[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]');
      if (item && !item.hasAttribute('aria-disabled')) closeLayer(panel, 'select');
    });
    panel.addEventListener('keydown', (ev) => {
      if (!layerOpen(panel) || panel.getAttribute('role') !== 'menu') return;
      const items = menuItems();
      if (!items.length) return;
      const current = items.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
        ev.preventDefault();
        const next = current < 0 ? (ev.key === 'ArrowDown' ? 0 : items.length - 1) : (current + (ev.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
        items[next].focus?.();
      } else if (ev.key === 'Home' || ev.key === 'End') {
        ev.preventDefault();
        items[ev.key === 'Home' ? 0 : items.length - 1].focus?.();
      } else if (ev.key === 'Enter' || ev.key === ' ') {
        if (current >= 0) { ev.preventDefault(); items[current].click(); }
      } else if (ev.key === 'Tab') {
        ev.preventDefault();
        const entry = getLayer(panel);
        const back = entry?.trigger;
        closeLayer(panel, 'tab');
        back?.focus?.();
      }
    });
  });
}

/* ── Tooltip：锚点元素用 aria-describedby 指向提示 id，悬停/聚焦显示、移出/失焦隐藏 ── */
function bindTooltips(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.tooltip[role="tooltip"]').forEach((panel) => {
    if (bound.has(panel)) return;
    const id = panel.id;
    if (!id) return;
    const triggers = [...document.querySelectorAll('[aria-describedby]')].filter((el) => String(el.getAttribute('aria-describedby') || '').split(/\s+/).includes(id));
    if (!triggers.length) return;
    bound.add(panel);
    const placement = panel.getAttribute('data-placement') || 'top';
    let showTimer = null;
    let hideTimer = null;
    const show = (trigger, immediate = false) => {
      clearTimeout(hideTimer);
      clearTimeout(showTimer);
      const run = () => {
        if (layerOpen(panel)) return;
        panel.setAttribute('data-state', 'open');
        openLayer(panel, trigger, {
          kind: 'tooltip',
          placement,
          gap: 8,
          initialFocus: false,
          closeOnOutside: true,
          onClose: () => panel.setAttribute('data-state', 'closed'),
        });
      };
      if (immediate) run(); else showTimer = setTimeout(run, 300);
    };
    const hide = () => {
      clearTimeout(showTimer);
      clearTimeout(hideTimer);
      hideTimer = setTimeout(() => { if (layerOpen(panel)) closeLayer(panel, 'pointerleave'); }, 60);
    };
    triggers.forEach((trigger) => {
      if (tooltipTriggers.has(trigger)) return;
      tooltipTriggers.add(trigger);
      trigger.addEventListener('pointerenter', () => show(trigger));
      trigger.addEventListener('pointerleave', hide);
      trigger.addEventListener('focus', () => show(trigger, true));
      trigger.addEventListener('blur', hide);
    });
  });
}

function activateTab(tab) {
  const list = tab.closest('.tabs');
  if (!list || tab.disabled) return;
  const tabs = [...list.querySelectorAll('.tabs__tab')];
  const container = list.parentElement || document;
  tabs.forEach((t) => {
    const on = t === tab;
    t.setAttribute('aria-selected', on ? 'true' : 'false');
    t.setAttribute('tabindex', on ? '0' : '-1');
    t.setAttribute('data-state', t.disabled ? 'disabled' : on ? 'selected' : 'default');
    const panelId = t.getAttribute('aria-controls');
    const panel = panelId && [...container.querySelectorAll('[role="tabpanel"]')].find((p) => p.id === panelId);
    if (panel) panel.hidden = !on;
  });
}

function bindTabs(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.tabs[role="tablist"]').forEach((list) => {
    if (bound.has(list)) return;
    bound.add(list);
    const tabs = [...list.querySelectorAll('.tabs__tab')];
    tabs.forEach((tab, idx) => {
      tab.addEventListener('click', (ev) => { ev.preventDefault(); activateTab(tab); });
      tab.addEventListener('keydown', (ev) => {
        const enabled = tabs.filter((t) => !t.disabled);
        const current = enabled.indexOf(tab);
        let next = null;
        if (ev.key === 'ArrowRight') next = enabled[(current + 1 + enabled.length) % enabled.length];
        else if (ev.key === 'ArrowLeft') next = enabled[(current - 1 + enabled.length) % enabled.length];
        else if (ev.key === 'Home') next = enabled[0];
        else if (ev.key === 'End') next = enabled[enabled.length - 1];
        else if (ev.key === 'Enter' || ev.key === ' ') next = tab;
        if (next) {
          ev.preventDefault();
          activateTab(next);
          next.focus?.();
        }
      });
    });
  });
}

function closeToast(toast, reason = 'dismiss') {
  if (!toast) return;
  const entry = getLayer(toast);
  if (entry) closeLayer(entry, reason);
  else {
    toast.setAttribute('data-state', 'closed');
    toast.hidden = true;
  }
  toast.dispatchEvent(new CustomEvent('toast:close', { bubbles: true }));
}

function bindToasts(root) {
  if (!isEl(root)) return;
  root.querySelectorAll('.toast').forEach((toast) => {
    if (bound.has(toast)) return;
    bound.add(toast);
    const closed = toast.hidden || toast.getAttribute('data-state') === 'closed';
    if (!closed) {
      toast.setAttribute('data-state', 'open');
      openLayer(toast, null, {
        kind: 'toast',
        keepHome: true,
        onClose: () => toast.setAttribute('data-state', 'closed'),
      });
    }
    const close = toast.querySelector('.toast__close');
    if (close) close.addEventListener('click', (ev) => { ev.preventDefault(); closeToast(toast); });
  });
}

/* 模态状态桥：无论经 bindDialogs 还是 window.__kaiwuOverlay.openById 打开，.dialog 的 data-state 始终同步。 */
function installDialogStateBridge() {
  if (dialogStateBridgeInstalled || typeof document === 'undefined') return;
  dialogStateBridgeInstalled = true;
  document.addEventListener('overlay:opened', (ev) => {
    const panel = ev.target;
    if (panel?.classList?.contains?.('dialog') && panel.getAttribute('data-state') !== 'open') panel.setAttribute('data-state', 'open');
  });
  document.addEventListener('overlay:closed', (ev) => {
    const panel = ev.target;
    if (panel?.classList?.contains?.('dialog') && panel.getAttribute('data-state') !== 'closed') panel.setAttribute('data-state', 'closed');
  });
}

export function hydrateStandard(root = document) {
  if (!root || typeof document === 'undefined') return;
  installDialogStateBridge();
  bindOverlayGlobals();
  installOverlayApi();
  bindDialogs(root);
  bindSelects(root);
  bindPopovers(root);
  bindTooltips(root);
  bindTabs(root);
  bindTables(root, bound);
  bindToasts(root);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => hydrateStandard(document));
  else hydrateStandard(document);
  document.addEventListener('click', (ev) => {
    const target = ev.target;
    if (!target?.closest) return;
    const confirmEl = target.closest('[data-confirm]');
    if (confirmEl && !window.confirm(confirmEl.getAttribute('data-confirm'))) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  });
  document.addEventListener('change', (ev) => {
    const form = ev.target?.closest?.('form[data-autosubmit]');
    if (form) form.submit();
  });
  window.__standardHydrate = hydrateStandard;
}
