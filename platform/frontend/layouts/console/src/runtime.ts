/** Console Shell 客户端运行时（标准壳资产的一部分）：
 *  只负责驾驶舱壳自身的交互：分组折叠、左栏折叠/悬停浮层预览、手机抽屉、顶栏动作溢出、
 *  账号/项目菜单、右浮层拖拽与 Escape 关闭。页面加载、标签状态、主题、表单与业务动作由宿主脚本负责，
 *  通过 document 上的 CustomEvent 通信：
 *    kw:tabs-close      detail { id }      点击某个标签的关闭键
 *    kw:tabs-close-all                      点击关闭全部标签
 *    kw:overlay-close   detail { reason }   Escape 请求宿主关闭右浮层
 *  由 renderConsoleShell 自动内联，使用方无需重写壳交互。 */
export function consoleShellRuntimeScript(): string {
  return `(function () {
  const boot = window.__KAIWU_BOOT__ || {};
  const $ = function (sel) { return document.querySelector(sel); };
  const $$ = function (sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); };
  const emit = function (name, detail) { document.dispatchEvent(new CustomEvent(name, { detail: detail || {} })); };

  // ---- 分组折叠 ----
  document.addEventListener('click', function (e) {
    const group = e.target.closest ? e.target.closest('.kw-nav-row[data-group]') : null;
    if (!group) return;
    e.preventDefault();
    const open = group.getAttribute('aria-expanded') !== 'true';
    group.setAttribute('aria-expanded', String(open));
    const children = group.parentElement && group.parentElement.querySelector('.kw-nav-children');
    if (children) children.classList.toggle('is-open', open);
    const chevron = group.querySelector('.kw-nav-chevron');
    if (chevron) chevron.classList.toggle('is-closed', !open);
  });

  // ---- 标签关闭（宿主维护 tabs 状态并重渲染） ----
  document.addEventListener('click', function (e) {
    const close = e.target.closest ? e.target.closest('.kw-tab-close') : null;
    if (close) {
      e.preventDefault();
      e.stopPropagation();
      const tab = close.closest('.kw-tab');
      if (tab) emit('kw:tabs-close', { id: tab.dataset.tab || '' });
      return;
    }
    if (e.target.closest && e.target.closest('#tab-close-all')) {
      e.preventDefault();
      emit('kw:tabs-close-all');
    }
  });

  // ---- 菜单（账号、项目切换） ----
  function setupMenu(triggerSel, menuSel) {
    const trigger = $(triggerSel);
    const menu = $(menuSel);
    if (!trigger || !menu) return null;
    function setOpen(open) {
      menu.hidden = !open;
      trigger.setAttribute('aria-expanded', String(open));
    }
    trigger.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(menu.hidden);
    });
    menu.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a,.kw-menu-item')) setOpen(false);
    });
    return { setOpen: setOpen, trigger: trigger, menu: menu };
  }
  const accountMenu = setupMenu('#account-trigger', '#account-menu');
  const switcherMenu = setupMenu('#rail-switcher-btn', '#rail-switcher-menu');

  // ---- 顶栏动作带：放不下收进「更多」 ----
  const topCenter = $('#top-actions');
  const topMore = $('#top-more');
  const topMoreBtn = $('#top-more-btn');
  const topMoreMenu = $('#top-more-menu');
  function layoutTopActions() {
    if (!topCenter || !topMore) return;
    const slots = $$('#top-actions .kw-top-action-slot');
    if (slots.length === 0) return;
    slots.forEach(function (slot) { slot.hidden = false; });
    topMore.hidden = true;
    topMoreMenu.hidden = true;
    topMoreBtn.setAttribute('aria-expanded', 'false');
    const available = topCenter.clientWidth;
    if (available <= 0) return;
    const moreReserve = 36;
    const gap = 4;
    const optional = slots.filter(function (slot) { return !slot.hasAttribute('data-keep'); });
    let used = 0;
    optional.forEach(function (slot) { used += slot.getBoundingClientRect().width + gap; });
    let hiddenAny = false;
    for (let i = optional.length - 1; i >= 0 && used > available - moreReserve; i--) {
      optional[i].hidden = true;
      used -= optional[i].getBoundingClientRect().width + gap;
      hiddenAny = true;
    }
    topMore.hidden = !hiddenAny;
    topMoreMenu.innerHTML = '';
    optional.filter(function (slot) { return slot.hidden; }).forEach(function (slot) {
      const source = slot.querySelector('button,a');
      if (!source) return;
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'kw-menu-item';
      item.setAttribute('role', 'menuitem');
      item.dataset.topMoreFor = source.dataset.topAction || '';
      item.innerHTML = source.innerHTML;
      item.addEventListener('click', function () {
        topMoreMenu.hidden = true;
        topMoreBtn.setAttribute('aria-expanded', 'false');
        if (source.getAttribute('href')) location.hash = '#' + source.getAttribute('href').replace(/^#/, '');
        else source.click();
      });
      topMoreMenu.appendChild(item);
    });
  }
  if (topMoreBtn && topMoreMenu) {
    topMoreBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = topMoreMenu.hidden;
      topMoreMenu.hidden = !open;
      topMoreBtn.setAttribute('aria-expanded', String(open));
    });
  }
  if (topCenter) {
    if (typeof ResizeObserver === 'function') new ResizeObserver(layoutTopActions).observe(topCenter);
    window.addEventListener('resize', layoutTopActions);
    layoutTopActions();
  }

  // ---- 左栏：桌面折叠/悬停浮层预览；手机迁入抽屉 ----
  const rail = $('#rail');
  const railSpace = $('#rail-space');
  const railToggle = $('#rail-toggle');
  const railClose = $('#rail-close');
  const railToggleUse = railToggle ? railToggle.querySelector('use') : null;
  const drawer = $('#nav-drawer');
  const drawerPanel = $('#nav-drawer-panel');
  const drawerBackdrop = $('#nav-drawer-backdrop');
  let railInDrawer = false;
  let drawerOpen = false;
  let railCollapsed = false;
  let railPreviewOpen = false;
  let previewTimer = null;
  function narrow() { return window.matchMedia('(max-width: 768px)').matches; }

  function placeRail(mobile) {
    if (!rail) return;
    if (mobile && !railInDrawer && drawerPanel) {
      drawerPanel.appendChild(rail);
      rail.classList.add('is-drawer');
      railInDrawer = true;
    } else if (!mobile && railInDrawer && railSpace && railSpace.parentElement) {
      rail.classList.remove('is-drawer');
      railSpace.insertAdjacentElement('afterend', rail);
      railInDrawer = false;
    }
  }
  function setDrawer(open) {
    if (!rail || !drawer || !railToggle || !narrow()) { drawerOpen = false; return; }
    drawerOpen = !!open;
    drawer.dataset.open = String(drawerOpen);
    drawer.setAttribute('aria-hidden', String(!drawerOpen));
    rail.dataset.collapsed = 'true';
    rail.dataset.open = String(drawerOpen);
    railToggle.setAttribute('aria-expanded', String(drawerOpen));
    railToggle.setAttribute('aria-label', drawerOpen ? '关闭导航' : '打开导航');
    if (railToggleUse) railToggleUse.setAttribute('href', '#icon-' + (drawerOpen ? (boot.icons && boot.icons.panelLeft || 'panel-left') : (boot.icons && boot.icons.menu || 'menu')));
    if (drawerOpen) {
      if (railClose) railClose.focus();
    } else if (railToggle && document.activeElement && rail.contains(document.activeElement)) {
      railToggle.focus();
    }
  }
  function setDockedRail(open) {
    if (!rail || !railSpace || !railToggle) return;
    railCollapsed = !open;
    railPreviewOpen = false;
    if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
    rail.dataset.collapsed = String(railCollapsed);
    rail.dataset.open = 'false';
    railSpace.style.width = railCollapsed ? '0px' : 'var(--kw-c-rail-width)';
    railToggle.setAttribute('aria-expanded', String(open));
    railToggle.setAttribute('aria-label', open ? '收起侧栏' : '展开侧栏');
    if (railToggleUse) railToggleUse.setAttribute('href', '#icon-' + (open ? (boot.icons && boot.icons.panelLeft || 'panel-left') : (boot.icons && boot.icons.panelLeftOpen || 'panel-left-open')));
  }
  function openPreview() {
    if (narrow() || !railCollapsed || !rail) return;
    if (previewTimer) { clearTimeout(previewTimer); previewTimer = null; }
    railPreviewOpen = true;
    rail.dataset.open = 'true';
  }
  function schedulePreviewClose() {
    if (narrow() || !railCollapsed || !railPreviewOpen || !rail || !railToggle) return;
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      previewTimer = null;
      if (!narrow() && railCollapsed && !rail.matches(':hover') && !railToggle.matches(':hover')) {
        railPreviewOpen = false;
        rail.dataset.open = 'false';
      }
    }, 180);
  }
  function applyLayout() {
    const mobile = narrow();
    placeRail(mobile);
    if (mobile) {
      if (railSpace) railSpace.style.width = '0px';
      setDrawer(drawerOpen);
      if (railToggle) {
        railToggle.setAttribute('aria-expanded', String(drawerOpen));
        railToggle.setAttribute('aria-label', drawerOpen ? '关闭导航' : '打开导航');
        if (railToggleUse) railToggleUse.setAttribute('href', '#icon-' + (drawerOpen ? (boot.icons && boot.icons.panelLeft || 'panel-left') : (boot.icons && boot.icons.menu || 'menu')));
      }
    } else {
      drawerOpen = false;
      if (drawer) { drawer.dataset.open = 'false'; drawer.setAttribute('aria-hidden', 'true'); }
      setDockedRail(!railCollapsed);
    }
    layoutTopActions();
  }
  if (railToggle) {
    railToggle.addEventListener('click', function () {
      if (narrow()) setDrawer(!drawerOpen);
      else setDockedRail(railCollapsed);
    });
    railToggle.addEventListener('mouseenter', function () { if (!narrow() && railCollapsed) openPreview(); });
    railToggle.addEventListener('mouseleave', schedulePreviewClose);
    railToggle.addEventListener('focus', function () { if (!narrow() && railCollapsed) openPreview(); });
    railToggle.addEventListener('blur', schedulePreviewClose);
  }
  if (railClose) railClose.addEventListener('click', function () { if (narrow()) setDrawer(false); else setDockedRail(false); });
  if (rail) {
    rail.addEventListener('mouseenter', function () { if (!narrow() && railCollapsed) openPreview(); });
    rail.addEventListener('mouseleave', schedulePreviewClose);
    rail.addEventListener('focusin', function () { if (!narrow() && railCollapsed) openPreview(); });
    rail.addEventListener('focusout', schedulePreviewClose);
  }
  if (drawerBackdrop) drawerBackdrop.addEventListener('click', function () { setDrawer(false); });

  // 点击导航叶项后关闭手机抽屉（桌面端由宿主路由接管）
  document.addEventListener('click', function (e) {
    if (narrow() && e.target.closest && e.target.closest('a.kw-nav-row[data-route]')) setDrawer(false);
  });

  // ---- 右浮层拖拽改宽 ----
  const overlayHandle = $('#overlay-handle');
  const overlayPanel = $('#overlay-panel');
  if (overlayHandle && overlayPanel) {
    let drag = null;
    overlayHandle.addEventListener('pointerdown', function (e) {
      drag = { x: e.clientX, width: overlayPanel.getBoundingClientRect().width };
      overlayHandle.classList.add('is-active');
      if (overlayHandle.setPointerCapture) overlayHandle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    overlayHandle.addEventListener('pointermove', function (e) {
      if (!drag) return;
      const max = Math.min(720, Math.max(280, window.innerWidth * 0.7));
      const width = Math.max(280, Math.min(max, drag.width + (drag.x - e.clientX)));
      overlayPanel.style.width = width + 'px';
    });
    function endDrag() { drag = null; overlayHandle.classList.remove('is-active'); }
    overlayHandle.addEventListener('pointerup', endDrag);
    overlayHandle.addEventListener('pointercancel', endDrag);
  }

  // ---- 全局点击收菜单 ----
  document.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('#top-more')) {
      if (topMoreMenu && !topMoreMenu.hidden) {
        topMoreMenu.hidden = true;
        if (topMoreBtn) topMoreBtn.setAttribute('aria-expanded', 'false');
      }
    }
    if (accountMenu && !e.target.closest('#account-trigger') && !e.target.closest('#account-menu')) accountMenu.setOpen(false);
    if (switcherMenu && !e.target.closest('#rail-switcher-btn') && !e.target.closest('#rail-switcher-menu')) switcherMenu.setOpen(false);
  });

  // ---- Escape 逐层关闭 ----
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    const overlay = $('#overlay');
    if (overlay && !overlay.hidden) {
      e.preventDefault();
      emit('kw:overlay-close', { reason: 'escape' });
      return;
    }
    if (accountMenu && !$('#account-menu').hidden) {
      accountMenu.setOpen(false);
      accountMenu.trigger.focus();
      return;
    }
    if (switcherMenu && !$('#rail-switcher-menu').hidden) {
      switcherMenu.setOpen(false);
      switcherMenu.trigger.focus();
      return;
    }
    if (topMoreMenu && !topMoreMenu.hidden) {
      topMoreMenu.hidden = true;
      if (topMoreBtn) { topMoreBtn.setAttribute('aria-expanded', 'false'); topMoreBtn.focus(); }
      return;
    }
    if (narrow()) {
      if (drawerOpen) { e.preventDefault(); setDrawer(false); }
      return;
    }
    if (railPreviewOpen) {
      railPreviewOpen = false;
      if (rail) rail.dataset.open = 'false';
      return;
    }
    if (!railCollapsed) setDockedRail(false);
  });

  if (rail && railSpace && railToggle) {
    window.addEventListener('resize', applyLayout);
    applyLayout();
  } else {
    layoutTopActions();
  }
})();`;
}
