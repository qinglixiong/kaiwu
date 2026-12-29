/**
 * 页面作用域控制器：页面标记内的交互（轻提示、确认对话框、浮层、表单提交、资产总览量测、资产工作台、详情页提示）。
 *
 * 这些控制器的 DOM 宿主是服务端渲染的同构页面标记，因此以「安装到文档」的方式运行；
 * 页签、主题与路由由 `./index.ts` 的客户端入口负责，两边只通过 `kw:*` CustomEvent 通信。
 * 目的：把原先内联在文档里的字符串脚本收成一个可被类型检查与单测覆盖的模块。
 */
declare global {
  interface Window {
    KwTabs?: {
      render: (options: Record<string, unknown>) => string;
      refresh: () => void;
    };
  }
}

export function installPageScope(): void {
  const win: any = window;
  const pick = (node: any, selector: string): any => (node === null || node === undefined ? null : node.querySelector(selector));
  const pickAll = (node: any, selector: string): any[] => (node === null || node === undefined ? [] : Array.prototype.slice.call(node.querySelectorAll(selector)));
  const pickById = (id: string): any => document.getElementById(id);

const $ = function (sel: any) { return pick(document, sel); };
const $$ = function (sel: any) { return pickAll(document, sel); };
const iconSvg = function (name: any, size: any) {
  return '<svg class="kw-icon" data-size="' + (size || 'md') + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><use href="#icon-' + name + '"></use></svg>';
};
// 页签、路由与主题由统一应用客户端入口（platform/app/client）接管；
// 这里只保留页面作用域控制器需要的能力，并通过 CustomEvent 请求导航。
function requestRetarget(spec: any) {
  document.dispatchEvent(new CustomEvent('kw:route-param', { detail: { spec: spec } }));
}
function requestNavigation(spec: any, opts: any = {}) {
  document.dispatchEvent(new CustomEvent('kw:navigate', { detail: Object.assign({ spec: spec }, opts || {}) }));
}

// ---- 轻提示与确认对话框：结构由 Toast / Dialog 组件输出，这里只做宿主接线（显隐、焦点、确认与自动消失） ----
function toastRegion() {
  let el = pickById('kw-toast-region');
  if (!el) {
    el = document.createElement('div');
    el.id = 'kw-toast-region';
    el.className = 'kw-toast-region';
    document.body.appendChild(el);
  }
  return el;
}
toastRegion();
let toastTimer: any = null;
function showToast(html: any) {
  if (!html) return;
  const region = toastRegion();
  region.innerHTML = html; // Toast 组件契约：同一时刻只保留一条，不堆叠
  const el = region.firstElementChild;
  if (!el) return;
  const stop = function () { if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; } };
  const dismiss = function () { stop(); if (el.parentNode) el.parentNode.removeChild(el); };
  const start = function () { stop(); toastTimer = setTimeout(dismiss, 6000); };
  const close = pick(el, '.toast__close');
  if (close) close.addEventListener('click', dismiss);
  el.addEventListener('mouseenter', stop);
  el.addEventListener('mouseleave', start);
  el.addEventListener('focusin', stop);
  el.addEventListener('focusout', start);
  start();
}
let pendingConfirm: any = null;
let dialogReturnFocus: any = null;
function closeModalDialog(dialog: any, reason: any) {
  if (!dialog || dialog.hidden) return;
  dialog.hidden = true;
  dialog.setAttribute('data-state', 'closed');
  pendingConfirm = null;
  const target = dialogReturnFocus;
  dialogReturnFocus = null;
  if (reason !== 'route' && target && typeof target.focus === 'function') target.focus();
}
function closeModalDialogs(reason: any) {
  pickAll(document, '[role="dialog"][aria-modal="true"]').forEach(function (dialog: any) { closeModalDialog(dialog, reason); });
}
function openModalDialog(dialog: any, form: any) {
  pendingConfirm = form;
  dialogReturnFocus = document.activeElement;
  dialog.hidden = false;
  dialog.setAttribute('data-state', 'open');
  const target = pick(dialog, '[data-kw-dialog-cancel]') || pick(dialog, '.dialog__close') || pick(dialog, 'button');
  if (target && typeof target.focus === 'function') target.focus();
}
document.addEventListener('click', function (e: any) {
  if (!e.target || !e.target.closest) return;
  const dialog = e.target.closest('[role="dialog"][aria-modal="true"]');
  if (!dialog) return;
  if (e.target.closest('[data-kw-dialog-confirm]')) {
    const form = pendingConfirm;
    closeModalDialog(dialog, 'confirm');
    if (form) {
      form.dataset.kwConfirmed = '1';
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    }
    return;
  }
  if (e.target.closest('[data-kw-dialog-cancel]') || e.target.closest('.dialog__close') || e.target.classList.contains('dialog__overlay')) {
    closeModalDialog(dialog, 'dismiss');
  }
});
document.addEventListener('keydown', function (e: any) {
  const dialog = pick(document, '[role="dialog"][aria-modal="true"]:not([hidden])');
  if (!dialog) return;
  if (e.key === 'Escape') { e.preventDefault(); closeModalDialog(dialog, 'escape'); return; }
  if (e.key !== 'Tab') return;
  const items = pickAll(dialog, 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])').filter(function (el: any) { return !el.disabled && el.offsetParent !== null; });
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
});
// ---- 右浮层与拖拽改宽 ----
let lastFocus: any = null;
async function openOverlay(kind: any, resourceId: any, trigger: any) {
  const res = await fetch('/api/overlay?kind=' + encodeURIComponent(kind) + '&resourceId=' + encodeURIComponent(resourceId));
  const data = await res.json();
  pick(document, '#overlay-title').textContent = data.title || '详情';
  pick(document, '#overlay-body').innerHTML = data.html || '';
  const el = pick(document, '#overlay');
  el.hidden = false;
  lastFocus = trigger || document.activeElement;
  pick(document, '#overlay-close').focus();
}
function closeOverlay(reason: any) {
  const el = pick(document, '#overlay');
  if (el.hidden) return;
  el.hidden = true;
  const target = lastFocus;
  lastFocus = null;
  if (reason !== 'route' && target && typeof target.focus === 'function') target.focus();
}
// ---- 事件委托：导航折叠/跳转、浮层入口 ----
document.addEventListener('click', function (e: any) {
  const trigger = e.target.closest ? e.target.closest('[data-overlay-kind]') : null;
  if (trigger) { openOverlay(trigger.dataset.overlayKind, trigger.dataset.resourceId, trigger); }
});
document.addEventListener('submit', async function (e: any) {
  const form = e.target && e.target.closest ? e.target.closest('form[data-kw-post]') : null;
  if (!form) return;
  e.preventDefault();
  e.stopPropagation();
  const confirmId = form.getAttribute('data-kw-confirm');
  if (confirmId && form.dataset.kwConfirmed !== '1') {
    const dialog = pickById(confirmId);
    if (dialog) { openModalDialog(dialog, form); return; }
  }
  delete form.dataset.kwConfirmed;
  const errorEl = pick(form, '.kw-form-error');
  if (errorEl) errorEl.textContent = '';
  const body = new URLSearchParams();
  new FormData(form).forEach(function (value: any, key: any) { body.append(key, String(value)); });
  try {
    const res = await fetch(form.getAttribute('action'), {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: body
    });
    const data = await res.json();
    if (data && data.toast) showToast(data.toast);
    if (!res.ok || data.error || data.ok === false) throw new Error(data.error || '操作失败');
    if (data.route) requestNavigation(data.route);
  } catch (err) {
    if (errorEl) errorEl.textContent = String((err as Error).message || err);
  }
});
const overlayClose = pick(document, '#overlay-close');
if (overlayClose) overlayClose.addEventListener('click', function () { closeOverlay('button'); });
document.addEventListener('kw:overlay-close', function () { closeOverlay('escape'); });

// ---- 资产总览：横向标准行容器 + 触发式竖列级联下拉 + 真实外壳骨架画布 ----
function initAssetOverview() {
  var root = pick(document, '[data-aw-ov-root]');
  if (!root) return;
  var canvas = pick(root, '[data-aw-ov-canvas]');
  var iframe = pick(root, '[data-aw-ov-iframe]');
  var viewport = pick(root, '[data-aw-ov-viewport]');
  var overlay = pick(root, '[data-aw-ov-overlay]');
  var layer = root.getAttribute('data-aw-ov-layer') || 'whole';
  var atlas: any = {};
  var meta: any[] = [];
  try {
    var dataEl = pick(root, '[data-aw-ov-data]');
    if (dataEl) atlas = JSON.parse(dataEl.textContent || '{}');
    meta = atlas.regions || [];
  } catch (err) {}
  var selectedRegion = '';
  var activeItem = atlas.item || '';

  function overviewParams(currentRoot: any) {
    var hash = location.hash || '';
    var spec = hash.indexOf('#/') === 0 ? hash.slice(2) : hash.replace('#', '');
    var parts = spec.split('?');
    var params = new URLSearchParams(parts.slice(1).join('?'));
    params.set('view', 'overview');
    return { base: parts[0] || 'assets.catalog', params: params, root: currentRoot };
  }
  function navigateOverview(ctx: any) {
    return requestNavigation(ctx.base + '?' + ctx.params.toString(), { reuseActiveTab: true });
  }
  async function applySelection(ctx: any, key: any, value: any) {
    var params = ctx.params;
    if (key === 'facet') {
      params.delete('item');
      params.delete('layer');
      params.delete('theme');
      params.set('facet', value);
    } else if (key === 'item') {
      var facet = ctx.root.getAttribute('data-aw-ov-layer') || params.get('facet') || params.get('layer') || '';
      params.delete('layer');
      params.set('facet', facet);
      params.set('item', value);
      if (facet === 'theme') params.set('theme', value);
    } else if (key === 'shell') {
      params.set('shell', value);
      params.delete('item');
      params.delete('theme');
    } else if (key === 'end') {
      params.set('end', value);
    } else return;
    var pinnedLevel = win.__kwCdropIntent && win.__kwCdropIntent.pinned
      ? win.__kwCdropIntent.level : -1;
    await navigateOverview(ctx);
    if (pinnedLevel >= 0 && win.KwCascadeDropdown) win.KwCascadeDropdown.openPinned(pinnedLevel);
  }

  if (!win.__awOvBound) {
    win.__awOvBound = true;
    function handleOverviewSelection(event: any, key: any, value: any) {
      var currentRoot = pick(document, '[data-aw-ov-root]');
      if (!currentRoot || !event.target || !currentRoot.contains(event.target)) return;
      applySelection(overviewParams(currentRoot), key, value);
    }
    document.addEventListener('kw:tabs-change', function (e: any) {
      var detail = e.detail || {};
      var map: any = { 'ov-shell': 'shell', 'ov-facet': 'facet', 'ov-item': 'item', 'ov-end': 'end' };
      var key = map[detail.key];
      if (key) handleOverviewSelection(e, key, detail.value);
    });
    document.addEventListener('kw:cascade-change', function (e: any) {
      var detail = e.detail || {};
      var keys = ['shell', 'facet', 'item'];
      var key = keys[Number(detail.level)];
      if (key) handleOverviewSelection(e, key, detail.value);
    });
  }

  function fitRoot() {
    var container = root.closest('[data-region="content"]') || root.parentElement;
    if (!container) return;
    var cr = container.getBoundingClientRect();
    var rr = root.getBoundingClientRect();
    var top = rr.top - cr.top + (container.scrollTop || 0);
    var padBottom = 0;
    var page = root.closest('#page');
    if (page) {
      var pcs = getComputedStyle(page);
      padBottom = parseFloat(pcs.paddingBottom || '0') || 0;
    }
    var avail = container.clientHeight - top - padBottom - 2;
    if (avail < 360) avail = 360;
    root.style.height = Math.round(avail) + 'px';
  }

  /** 只按当前 selectedRegion 同步 DOM，不翻转状态；重绘与深链都走这里。 */
  function syncRegionSelection() {
    pickAll(root, '[data-ov-slot]').forEach(function (el: any) {
      el.hidden = !!selectedRegion && el.getAttribute('data-ov-slot-region') !== selectedRegion;
    });
    pickAll(root, '[data-ov-hot-region]').forEach(function (el: any) {
      el.setAttribute('aria-pressed', el.getAttribute('data-ov-hot-region') === selectedRegion ? 'true' : 'false');
    });
    var clearBtn = pick(root, '[data-ov-region-clear]');
    if (clearBtn) clearBtn.hidden = !selectedRegion;
  }

  function selectRegion(id: any) {
    selectedRegion = selectedRegion === id ? '' : id;
    syncRegionSelection();
  }

  /** 第三级选中的下一级项，在检查器与画布热区上给出真实落点。 */
  function applyActiveItem() {
    if (!activeItem) return;
var hit: any = null;
    pickAll(root, '[data-ov-item]').forEach(function (el: any) {
      var match = el.getAttribute('data-ov-item') === activeItem;
      el.classList.toggle('is-active', match);
      if (match && !hit) hit = el;
    });
    if (hit && hit.scrollIntoView) hit.scrollIntoView({ block: 'nearest' });
  }

  function drawOverlay() {
    if (!overlay) return;
    overlay.innerHTML = '';
    if (!iframe) return;
    var doc: any;
    try { doc = iframe.contentDocument; } catch (err) { return; }
    // 样式未就绪时区域矩形会退化为整幅画布，等文档 complete 再画，避免瞬态错框。
    if (!doc || doc.readyState !== 'complete') return;
    var scale = (viewport && viewport.__awScale) || 1;
    var maxW = viewport ? viewport.clientWidth : 0;
    var maxH = viewport ? viewport.clientHeight : 0;
    var win = doc.defaultView;
    var metaById: any = {};
    meta.forEach(function (item: any) { metaById[item.id] = item; });

    function rectOf(node: any) {
      if (!node || node.hasAttribute('hidden') || node.getAttribute('aria-hidden') === 'true') return null;
      var style: any;
      try { style = win.getComputedStyle(node); } catch (err) {}
      if (style && (style.display === 'none' || style.visibility === 'hidden')) return null;
      var r = node.getBoundingClientRect();
      if (r.width < 2 || r.height < 2 || r.right <= 1 || r.bottom <= 1) return null;
      return { x: r.left * scale, y: r.top * scale, w: r.width * scale, h: r.height * scale, style: style };
    }

    function regions() {
      var list: any[] = [];
      pickAll(doc, '[data-region]').forEach(function (node: any) {
        var id = node.getAttribute('data-region');
        var r = rectOf(node);
        if (id && r) list.push({ id: id, info: metaById[id] || { id: id, label: id, count: 0 }, r: r });
      });
      return list;
    }

    function clamp(el: any, x: any, y: any) {
      overlay.appendChild(el);
      var w = el.offsetWidth || 80;
      var h = el.offsetHeight || 20;
      x = Math.max(2, Math.min(x, Math.max(2, maxW - w - 2)));
      y = Math.max(2, Math.min(y, Math.max(2, maxH - h - 2)));
      el.style.left = Math.round(x) + 'px';
      el.style.top = Math.round(y) + 'px';
    }

    function regionBox(label: any, r: any, detail: any) {
      var box = document.createElement('div');
      box.className = 'aw-ov-pin aw-ov-pin--region';
      box.style.left = Math.round(r.x) + 'px';
      box.style.top = Math.round(r.y) + 'px';
      box.style.width = Math.round(r.w) + 'px';
      box.style.height = Math.round(r.h) + 'px';
      var tag = document.createElement('span');
      tag.textContent = label;
      if (detail) {
        var em = document.createElement('em');
        em.textContent = detail;
        tag.appendChild(em);
      }
      box.appendChild(tag);
      overlay.appendChild(box);
    }

    // 应用骨架由 iframe 内脚本异步装配；只看到空文档时先不画，避免贴片落在空画布上。
    var contentProbe = rectOf(pick(doc, '[data-region="content"]'));
    if (!contentProbe || contentProbe.w < 60 || contentProbe.h < 40) return;
    var all = regions();
    var byId: any = {};
    all.forEach(function (item: any) { byId[item.id] = item; });

    if (layer !== 'slot' && layer !== 'shell') return;

    if (layer === 'slot') {
      // 02 语义槽位：真实区域热区 + 槽位计数，点热区筛选右侧槽位清单。
      all.forEach(function (item: any) {
        if (item.info.count === 0) return;
        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'aw-ov-region-hot';
        btn.setAttribute('data-ov-hot-region', item.id);
        btn.setAttribute('aria-pressed', selectedRegion === item.id ? 'true' : 'false');
        btn.setAttribute('aria-label', item.info.label + '，' + item.info.count + ' 个槽位');
        btn.style.left = Math.round(item.r.x) + 'px';
        btn.style.top = Math.round(item.r.y) + 'px';
        btn.style.width = Math.round(item.r.w) + 'px';
        btn.style.height = Math.round(item.r.h) + 'px';
        var tag = document.createElement('span');
        tag.className = 'aw-ov-region-tag';
        var label = document.createElement('b');
        label.textContent = item.info.label;
        tag.appendChild(label);
        var count = document.createElement('em');
        count.textContent = String(item.info.count);
        tag.appendChild(count);
        btn.appendChild(tag);
        btn.addEventListener('click', function (ev: any) { ev.preventDefault(); ev.stopPropagation(); selectRegion(item.id); });
        overlay.appendChild(btn);
      });
      syncRegionSelection();
      return;
    }

    if (layer === 'shell') {
      // 03 应用外壳：只标真实物理区域与实测尺寸，不混入槽位计数。
      all.forEach(function (item: any) {
        regionBox(item.info.label, item.r, Math.round(item.r.w / scale) + ' x ' + Math.round(item.r.h / scale));
      });
      return;
    }

  }

  function layoutFrame() {
    if (!iframe || !canvas || !viewport) return;
    var cs = getComputedStyle(canvas);
    var availW = canvas.clientWidth - (parseFloat(cs.paddingLeft || '0') || 0) - (parseFloat(cs.paddingRight || '0') || 0);
    var availH = canvas.clientHeight - (parseFloat(cs.paddingTop || '0') || 0) - (parseFloat(cs.paddingBottom || '0') || 0);
    if (availW <= 0 || availH <= 0) return;
    var w = Number(iframe.getAttribute('data-aw-w') || 1440);
    var h = Number(iframe.getAttribute('data-aw-h') || 900);
    var scale = Math.min(availW / w, availH / h, 1);
    viewport.style.width = Math.max(1, Math.round(w * scale)) + 'px';
    viewport.style.height = Math.max(1, Math.round(h * scale)) + 'px';
    iframe.style.width = w + 'px';
    iframe.style.height = h + 'px';
    iframe.style.transform = 'scale(' + scale + ')';
    viewport.__awScale = scale;
    drawOverlay();
  }

  function applyThemeVars() {
    if (layer !== 'theme' || !iframe) return;
    var doc: any;
    try { doc = iframe.contentDocument; } catch (err) { return; }
    if (!doc || !doc.documentElement) return;
    var cs: any;
    try { cs = doc.defaultView.getComputedStyle(doc.documentElement); } catch (err) { return; }
    pickAll(root, '[data-ov-var]').forEach(function (el: any) {
      var name = el.getAttribute('data-ov-var');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) el.style.background = value;
    });
    pickAll(root, '[data-ov-font]').forEach(function (el: any) {
      var name = el.getAttribute('data-ov-font');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) el.style.fontSize = value;
      var color = el.getAttribute('data-ov-color');
      var colorValue = color ? cs.getPropertyValue(color).trim() : '';
      if (colorValue) el.style.color = colorValue;
    });
    pickAll(root, '[data-ov-radius]').forEach(function (el: any) {
      var name = el.getAttribute('data-ov-radius');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) el.style.borderRadius = value;
    });
    pickAll(root, '[data-ov-bg]').forEach(function (el: any) {
      var name = el.getAttribute('data-ov-bg');
      var value = name ? cs.getPropertyValue(name).trim() : '';
      if (value) {
        el.style.background = value;
        el.style.color = cs.getPropertyValue('--kw-s-color-label-primary').trim();
      }
    });
  }

  function refresh() {
    if (!root.isConnected) return;
    fitRoot();
    layoutFrame();
    applyThemeVars();
  }
  win.__awOvRefresh = refresh;

  var clearBtn = pick(root, '[data-ov-region-clear]');
  if (clearBtn) clearBtn.addEventListener('click', function () {
    selectedRegion = '';
    pickAll(root, '[data-ov-slot]').forEach(function (el: any) { el.hidden = false; });
    pickAll(root, '[data-ov-hot-region]').forEach(function (el: any) { el.setAttribute('aria-pressed', 'false'); });
    clearBtn.hidden = true;
  });
  if (iframe) iframe.addEventListener('load', function () {
    layoutFrame();
    applyThemeVars();
    try {
      var fdoc = iframe.contentDocument;
      if (fdoc && !fdoc.__awOvClickBound) {
        fdoc.__awOvClickBound = true;
        fdoc.addEventListener('click', function () { setTimeout(layoutFrame, 420); });
      }
    } catch (err) {}
  });
  if (typeof ResizeObserver !== 'undefined' && canvas) {
    var observer = new ResizeObserver(function () { win.requestAnimationFrame(layoutFrame); });
    observer.observe(canvas);
  }
  if (!win.__awOvResizeBound) {
    win.__awOvResizeBound = true;
    win.addEventListener('resize', function () {
      if (typeof win.__awOvRefresh === 'function') win.__awOvRefresh();
    });
  }
  applyActiveItem();
  fitRoot();
  win.requestAnimationFrame(function () { layoutFrame(); applyThemeVars(); });
  // 同 URL 缓存命中时 iframe 的 load 可能早于脚本绑定，轮询到文档就绪再画贴片。
  (function retryReady(tries: any) {
    setTimeout(function () {
      if (!root.isConnected) return;
      layoutFrame();
      applyThemeVars();
var d: any = null;
      try { d = iframe && iframe.contentDocument; } catch (err) {}
      if (d && d.readyState === 'complete' && overlay && overlay.hasChildNodes()) return;
      if (tries < 12) retryReady(tries + 1);
    }, 200);
  })(0);
}

// ---- 资产体验中心：应用内工作台（六层分类 / 故事 / 多端 / 主题，URL 与当前标签原位同步） ----
var assetWorkbenches: any[] = [];
function awEsc(value: any) {
  return String(value).replace(/[&<>"']/g, function (ch: any) { var table: any = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }; return table[ch] || ch; });
}
function awKey(asset: any, storyId: any) { return asset + '::' + storyId; }
function awSpec(st: any) {
  return 'assets.catalog?asset=' + encodeURIComponent(st.asset) + '&story=' + encodeURIComponent(st.story) + '&ends=' + encodeURIComponent(st.ends) + '&theme=' + encodeURIComponent(st.theme);
}
function initAssetWorkbench() {
  var root = pick(document, '[data-aw-root]');
  if (!root || root.dataset.awReady === '1') return;
  var cfgEl = pick(root, '#aw-config');
  if (!cfgEl) return;
  var cfg: any = {};
  try { cfg = JSON.parse(cfgEl.textContent || '{}'); } catch (err) { return; }
  if (!cfg.default || !cfg.stories) return;
  var st = { asset: cfg.default.asset, story: cfg.default.story, ends: cfg.default.ends, theme: cfg.default.theme };
  var story = cfg.stories[awKey(st.asset, st.story)];
  if (!story) return;
  root.dataset.awReady = '1';

  function normalize() {
    story = cfg.stories[awKey(st.asset, st.story)];
    if (!story) return;
    if (story.themes.indexOf(st.theme) < 0) st.theme = story.defaultTheme || story.themes[0] || 'light';
    var endIds = story.ends.map(function (e: any) { return e.id; });
    if (endIds.length === 1) st.ends = endIds[0];
    else if (st.ends !== 'all' && endIds.indexOf(st.ends) < 0) st.ends = 'all';
  }
  function syncLocation() {
    var spec = awSpec(st);
    try { history.replaceState(null, '', '#/' + spec); } catch (err) {}
    syncNavigation(spec);
    if (typeof requestRetarget === 'function') requestRetarget(spec);
  }
  function renderControls() {
    var endBox = pick(root, '[data-aw-end-modes]');
    var themeBox = pick(root, '[data-aw-themes]');
    if (endBox && win.KwTabs) {
      var endItems = [];
      if (story.ends.length > 1) endItems.push({ id: 'all', label: '并排' });
      story.ends.forEach(function (end: any) { endItems.push({ id: end.id, label: end.label }); });
      endBox.innerHTML = win.KwTabs.render({ key: 'aw-end-mode', items: endItems, value: st.ends, ariaLabel: '预览端', inline: true });
    }
    if (themeBox && win.KwTabs) {
      var themeItems = story.themes.map(function (theme: any) { return { id: theme, label: theme === 'light' ? '浅色' : '深色' }; });
      themeBox.innerHTML = win.KwTabs.render({ key: 'aw-theme', items: themeItems, value: st.theme, ariaLabel: '预览主题', inline: true });
    }
    if (win.KwTabs) win.KwTabs.refresh();
  }
  function syncHeader() {
    var catalog = (cfg.catalogs || {})[st.asset] || {};
    var titleEl = pick(root, '[data-aw-story-title]');
    var descEl = pick(root, '[data-aw-story-desc]');
    var metaEl = pick(root, '[data-aw-story-meta]');
    if (titleEl) titleEl.textContent = story.title;
    if (descEl) descEl.textContent = story.description || '';
    if (metaEl) metaEl.innerHTML = awEsc(catalog.title || st.asset) + ' v' + awEsc(catalog.version || '') + ' · <code>' + awEsc(st.story) + '</code>';
  }
  function effectiveHeight(iframe: any, fallback: any) {
    try {
      var doc = iframe.contentDocument;
      if (!doc || !doc.documentElement) return fallback;
      var demo = pick(doc, '.demo-page');
      // 组件样例页有固定 900px 最小高度，裁掉内容以下的空白；带浮层的故事保留完整画布，避免截断弹层。
      if (demo && !pick(demo, '.dialog, .menu-panel, .popover, [role="dialog"]')) {
        var bottom = 0;
        var kids = demo.children;
        for (var i = 0; i < kids.length; i += 1) {
          var rect = kids[i].getBoundingClientRect();
          if (rect.bottom > bottom) bottom = rect.bottom;
        }
        if (bottom > 0) return Math.min(fallback, Math.ceil(bottom + 24));
      }
      return Math.max(doc.documentElement.scrollHeight || 0, doc.body ? (doc.body.scrollHeight || 0) : 0, fallback);
    } catch (err) { return fallback; }
  }
  function layout() {
    var stage = pick(root, '[data-aw-stage]');
    if (!stage || !stage.isConnected) return;
    var frames = pickAll(stage, '.aw-frame');
    if (!frames.length) return;
    var cs = win.getComputedStyle(stage);
    var availW = stage.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
    if (availW <= 0) return;
    var gap = parseFloat(cs.columnGap || cs.gap || '16') || 16;
    var zoomed = root.classList.contains('is-zoomed');
    var multi = frames.length > 1 && !zoomed;
    var stack = multi && availW < 640;
    stage.classList.toggle('is-stack', stack);
    var totalW = 0;
    frames.forEach(function (frame: any) {
      var vp = pick(frame, '.aw-viewport');
      if (vp) totalW += Number(vp.dataset.awW || 0);
    });
    frames.forEach(function (frame: any) {
      var vp = pick(frame, '.aw-viewport');
      var iframe = vp ? pick(vp, 'iframe') : null;
      if (!vp || !iframe) return;
      var w = Number(vp.dataset.awW || iframe.width || 0);
      var h = Number(vp.dataset.awH || iframe.height || 0);
      if (!w || !h) return;
      var scale: any;
      if (zoomed) scale = Math.min(1, 1200 / w, 900 / h);
      else if (stack) scale = Math.min((availW - 4) / w, 760 / h, 1);
      else if (multi) scale = Math.min((availW - gap * (frames.length - 1)) / totalW, 1);
      else scale = Math.min((availW - 4) / w, 760 / h, 1);
      vp.style.width = Math.max(1, Math.round(w * scale)) + 'px';
      vp.style.height = Math.max(1, Math.round(effectiveHeight(iframe, h) * scale)) + 'px';
      iframe.style.transform = 'scale(' + scale + ')';
      if (!iframe.dataset.awLoadBound) {
        iframe.dataset.awLoadBound = '1';
        iframe.addEventListener('load', function () { layout(); });
      }
    });
  }
  function renderStage() {
    var wrap = pick(root, '[data-aw-stage-wrap]');
    if (!wrap) return;
    var catalog = (cfg.catalogs || {})[st.asset] || {};
    var title = (catalog.title || st.asset) + ' · ' + (story.title || st.story);
    if (catalog.renderable === false) {
      wrap.innerHTML = '<div class="aw-unavailable">' + awEsc(catalog.diagnostic || '暂无预览渲染器') + '</div>';
      return;
    }
    var ends = st.ends === 'all' ? story.ends : story.ends.filter(function (e: any) { return e.id === st.ends; });
    if (!ends.length) ends = story.ends;
    var frames = ends.map(function (end: any) {
      var src = (story.previewUrls[st.theme] && story.previewUrls[st.theme][end.id]) || story.previewUrl || '';
      return '<figure class="aw-frame" data-aw-frame="' + awEsc(end.id) + '">' +
        '<figcaption class="aw-frame-cap"><strong>' + awEsc(end.label) + '</strong><span>' + end.width + '&times;' + end.height + '</span></figcaption>' +
        '<div class="aw-viewport" data-aw-w="' + end.width + '" data-aw-h="' + end.height + '"><iframe src="' + awEsc(src) + '" width="' + end.width + '" height="' + end.height + '" title="' + awEsc(title + ' · ' + end.label) + '" loading="eager"></iframe></div></figure>';
    }).join('');
    wrap.innerHTML = '<div class="aw-stage' + (st.ends === 'all' && ends.length > 1 ? ' is-multi' : '') + '" data-aw-stage>' + frames + '</div>';
    layout();
  }
  function applyAll() { normalize(); renderControls(); syncHeader(); renderStage(); syncLocation(); }

  root.addEventListener('click', function (e: any) {
    var target = e.target && e.target.closest ? e.target.closest('[data-aw-story], [data-aw-refresh], [data-aw-zoom]') : null;
    if (!target || !root.contains(target)) return;
    if (target.hasAttribute('data-aw-zoom')) {
      var zoomed = root.classList.toggle('is-zoomed');
      target.setAttribute('aria-pressed', String(zoomed));
      target.textContent = zoomed ? '还原画布' : '放大画布';
      layout();
      return;
    }
    if (target.hasAttribute('data-aw-story')) {
      st.asset = target.getAttribute('data-aw-asset') || st.asset;
      st.story = target.getAttribute('data-aw-story') || st.story;
      var next = cfg.stories[awKey(st.asset, st.story)];
      if (!next) return;
      st.ends = next.ends.length === 1 ? next.ends[0].id : 'all';
      st.theme = next.themes.indexOf(st.theme) >= 0 ? st.theme : (next.defaultTheme || next.themes[0] || 'light');
      applyAll();
      return;
    }
    if (target.hasAttribute('data-aw-refresh')) { renderStage(); return; }
  });
  root.addEventListener('kw:tabs-change', function (e: any) {
    var detail = (e && e.detail) || {};
    if (detail.key === 'aw-end-mode') {
      if (detail.value === 'all' || story.ends.some(function (end: any) { return end.id === detail.value; })) { st.ends = detail.value; applyAll(); }
      return;
    }
    if (detail.key === 'aw-theme') {
      if (story.themes.indexOf(detail.value) >= 0) { st.theme = detail.value; applyAll(); }
    }
  });
  assetWorkbenches.push({ root: root, layout: layout });
  normalize();
  layout();
  syncNavigation(awSpec(st));
}
win.addEventListener('resize', function () {
  assetWorkbenches = assetWorkbenches.filter(function (item: any) { return item.root && item.root.isConnected; });
  assetWorkbenches.forEach(function (item: any) { try { item.layout(); } catch (err) {} });
});

// ---- 详情页技术参数悬浮提示：悬停 / 聚焦 / 点按均可在视口内显示 ----
(function () {
var tip: any = null;
  function hideTip() { if (tip && tip.parentNode) tip.parentNode.removeChild(tip); tip = null; }
  function showTip(target: any) {
    var text = target && target.getAttribute ? target.getAttribute('data-tip') : '';
    if (!text) return;
    hideTip();
    tip = document.createElement('div');
    tip.className = 'aw-tooltip';
    tip.setAttribute('role', 'tooltip');
    tip.textContent = text;
    document.body.appendChild(tip);
    var rect = target.getBoundingClientRect();
    var tipRect = tip.getBoundingClientRect();
    var host = target.closest ? target.closest('.kw-center') : null;
    var bounds = host ? host.getBoundingClientRect() : { left: 0, top: 0, right: win.innerWidth, bottom: win.innerHeight };
    var left = rect.left + rect.width / 2 - tipRect.width / 2;
    left = Math.max(bounds.left + 8, Math.min(left, bounds.right - tipRect.width - 8));
    var top = rect.bottom + 8;
    if (top + tipRect.height > bounds.bottom - 8) top = Math.max(bounds.top + 8, rect.top - tipRect.height - 8);
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }
  document.addEventListener('mouseover', function (e: any) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) showTip(t); });
  document.addEventListener('mouseout', function (e: any) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) hideTip(); });
  document.addEventListener('focusin', function (e: any) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) showTip(t); });
  document.addEventListener('focusout', function (e: any) { var t = e.target && e.target.closest ? e.target.closest('.aw-tip') : null; if (t) hideTip(); });
  win.addEventListener('scroll', hideTip, true);
})();
document.addEventListener('click', function (e: any) {
  var target = e.target && e.target.closest ? e.target : null;
  if (!target) return;
  var copy = target.closest('[data-copy-prompt]');
  if (copy) {
    var text = copy.getAttribute('data-copy-prompt') || '';
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).catch(function () {});
    var old = copy.textContent;
    copy.textContent = '已复制';
    win.setTimeout(function () { copy.textContent = old; }, 1200);
  }
});

// ---- 页面作用域控制器：首屏初始化，页面切换后由客户端入口广播事件重跑 ----
initAssetWorkbench();
initAssetOverview();
if (win.KwTabs) win.KwTabs.refresh();
document.addEventListener('kw:page-changed', function () {
  closeOverlay('route');
  closeModalDialogs('route');
  initAssetWorkbench();
  initAssetOverview();
  if (win.KwTabs) win.KwTabs.refresh();
});
/** 导航片段回写：主导航与面包屑由 /api/navigation 提供，避免整页刷新。 */
function applyNavigation(navigation: any): void {
  if (!navigation) return;
  const main = pickById('nav-main');
  if (main && typeof navigation.primaryHtml === 'string') main.innerHTML = navigation.primaryHtml;
  const drawer = pick(document, '.tn-drawer-nav');
  if (drawer && typeof navigation.drawerHtml === 'string' && navigation.drawerHtml) drawer.innerHTML = navigation.drawerHtml;
  const existing = pick(document, '[data-nav-breadcrumb]');
  if (existing) {
    if (navigation.breadcrumbHtml) existing.outerHTML = navigation.breadcrumbHtml;
    else existing.remove();
  } else if (navigation.breadcrumbHtml) {
    const page = pickById('page');
    if (page && page.parentElement) page.parentElement.insertAdjacentHTML('beforebegin', navigation.breadcrumbHtml);
  }
}

async function syncNavigation(routeSpec: any): Promise<void> {
  const parts = routeSpec.split('?');
  const base = parts[0] || 'workbench.home';
  const query = parts.slice(1).join('?');
  const layout = win.__KAIWU_APP__ === undefined ? 'console' : win.__KAIWU_APP__.layout;
  try {
    const res = await fetch('/api/navigation?route=' + encodeURIComponent(base) + (query ? '&' + query : '') + '&layout=' + encodeURIComponent(layout));
    if (!res.ok) return;
    applyNavigation(await res.json());
  } catch (error) {
    /* 导航片段刷新失败不阻断页面切换 */
  }
}

}
