// I01 组件展台 · 单壳运行时（被验收台内嵌与独立展台共用）
// 职责：只负责「总览 ↔ 组件文档」路由、按需分片加载与页内目录滚动；不生成业务 HTML，不嵌自带导航。
// 组件树导航由宿主壳承担：验收台内为统一侧栏的「组件展台」树，独立导出为总览页卡片。
export const WORKBENCH_RUNTIME = `
(function () {
  var doc = document;
  var root = doc.getElementById('wb-app');
  if (!root) return;
  var base = root.getAttribute('data-wb-base') || 'chunks/';
  var routes = window.__WB_ROUTES__ || {};
  var catalog = root.querySelector('[data-workbench-catalog]');
  var detail = root.querySelector('[data-workbench-detail]');
  var loadingKey = '';
  var observer = null;

  function chunkRegistry() {
    window.__KAIWU_CHUNKS__ = window.__KAIWU_CHUNKS__ || {};
    return window.__KAIWU_CHUNKS__;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }

  function applyCatalogSearch() {
    if (!catalog) return;
    var input = catalog.querySelector('[data-wb-search]');
    var count = catalog.querySelector('[data-wb-search-count]');
    var empty = catalog.querySelector('[data-wb-search-empty]');
    var gallery = catalog.querySelector('[data-wb-gallery]');
    if (!gallery) return;
    var keyword = String(input && input.value ? input.value : '').trim().toLowerCase();
    var cards = gallery.querySelectorAll('.wb-card[data-wb-key]');
    var total = cards.length;
    var shown = 0;
    for (var i = 0; i < cards.length; i++) {
      var hit = !keyword || (cards[i].getAttribute('data-search') || '').indexOf(keyword) !== -1;
      if (hit) { cards[i].removeAttribute('hidden'); shown++; }
      else cards[i].setAttribute('hidden', '');
    }
    var sections = gallery.querySelectorAll('[data-wb-category]');
    for (var j = 0; j < sections.length; j++) {
      var sectionCards = sections[j].querySelectorAll('.wb-card[data-wb-key]');
      var visible = 0;
      for (var k = 0; k < sectionCards.length; k++) if (!sectionCards[k].hasAttribute('hidden')) visible++;
      if (visible) sections[j].removeAttribute('hidden');
      else sections[j].setAttribute('hidden', '');
    }
    if (count) count.textContent = keyword ? '显示 ' + shown + ' / ' + total + ' 个组件' : total + ' 个组件';
    if (empty) {
      if (shown === 0) empty.removeAttribute('hidden');
      else empty.setAttribute('hidden', '');
    }
  }

  function initCatalog() {
    if (!catalog) return;
    var input = catalog.querySelector('[data-wb-search]');
    if (input && !input.__wbSearchBound) {
      input.__wbSearchBound = true;
      input.addEventListener('input', applyCatalogSearch);
    }
    applyCatalogSearch();
  }

  function teardownDetail() {
    if (observer) {
      observer.disconnect();
      observer = null;
    }
    if (detail) detail.innerHTML = '';
  }

  function showCatalog() {
    if (catalog) { catalog.removeAttribute('hidden'); initCatalog(); }
    if (detail) {
      detail.setAttribute('hidden', '');
      teardownDetail();
    }
    loadingKey = '';
    window.scrollTo(0, 0);
  }

  function showError(message) {
    if (!detail) return;
    if (catalog) catalog.setAttribute('hidden', '');
    teardownDetail();
    detail.innerHTML = '<article class="wb"><div class="wb-note wb-note--danger">' + escapeHtml(message) + '</div></article>';
    detail.removeAttribute('hidden');
    loadingKey = '';
  }

  function activateScripts(container) {
    var scripts = container.querySelectorAll('script');
    for (var i = 0; i < scripts.length; i++) {
      var old = scripts[i];
      var next = doc.createElement('script');
      for (var j = 0; j < old.attributes.length; j++) next.setAttribute(old.attributes[j].name, old.attributes[j].value);
      next.textContent = old.textContent;
      old.parentNode.replaceChild(next, old);
    }
  }

  /* 页内目录（组件文档页顶部锚点条）：点击滚动到对应区块，滚动时高亮当前区块 */
  function initDetail() {
    if (!detail) return;
    var toc = detail.querySelectorAll('[data-wb-toc]');
    for (var i = 0; i < toc.length; i++) {
      toc[i].addEventListener('click', function (event) {
        var id = this.getAttribute('data-wb-toc');
        var target = doc.getElementById(id);
        if (!target) return;
        event.preventDefault();
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if (!('IntersectionObserver' in window) || !toc.length) return;
    var watched = {};
    for (var j = 0; j < toc.length; j++) watched[toc[j].getAttribute('data-wb-toc')] = true;
    observer = new IntersectionObserver(function (entries) {
      for (var k = 0; k < entries.length; k++) {
        if (!entries[k].isIntersecting) continue;
        var activeId = entries[k].target.id;
        for (var m = 0; m < toc.length; m++) toc[m].classList.toggle('is-active', toc[m].getAttribute('data-wb-toc') === activeId);
      }
    }, { rootMargin: '-10% 0px -70% 0px', threshold: 0 });
    var sections = detail.querySelectorAll('section[id]');
    for (var s = 0; s < sections.length; s++) if (watched[sections[s].id]) observer.observe(sections[s]);
  }

  function renderDetail(key) {
    var route = routes[key];
    if (!route || !route.chunk) {
      showError('未找到组件展台路由：' + key);
      return;
    }
    var registry = chunkRegistry();
    var pack = registry[route.chunk];
    if (!pack) {
      showError('组件详情分片未加载：' + route.chunk);
      return;
    }
    var item = pack[key];
    if (!item || typeof item.html !== 'string') {
      showError('组件详情分片缺少内容：' + key);
      return;
    }
    if (!detail) return;
    teardownDetail();
    detail.innerHTML = item.html;
    activateScripts(detail);
    if (catalog) catalog.setAttribute('hidden', '');
    detail.removeAttribute('hidden');
    initDetail();
    window.scrollTo(0, 0);
    loadingKey = '';
  }

  function loadRoute(key) {
    var route = routes[key];
    if (!route || !route.chunk) {
      showCatalog();
      showError('未找到组件展台路由：' + key);
      return;
    }
    var registry = chunkRegistry();
    if (registry[route.chunk]) {
      renderDetail(key);
      return;
    }
    if (loadingKey === key) return;
    loadingKey = key;
    if (detail) {
      detail.innerHTML = '<article class="wb"><div class="wb-note">正在加载组件文档…</div></article>';
      detail.removeAttribute('hidden');
      if (catalog) catalog.setAttribute('hidden', '');
    }
    var script = doc.createElement('script');
    script.src = base + route.chunk + '.js';
    script.onload = function () {
      if (loadingKey === key) renderDetail(key);
    };
    script.onerror = function () {
      loadingKey = '';
      showError('组件详情分片加载失败：' + route.chunk);
    };
    doc.head.appendChild(script);
  }

  /* 宿主壳（验收台侧栏）打开某个组件时，会把入口路由通过 __ENTRY_HASH__ 传进来；
     独立导出直接走 location.hash。 */
  function routeFromHash() {
    var raw = (window.location.hash || '').replace(/^#/, '');
    if (!raw && typeof window.__ENTRY_HASH__ === 'string') raw = window.__ENTRY_HASH__;
    if (raw.indexOf('component=') === 0) {
      try {
        return decodeURIComponent(raw.slice('component='.length));
      } catch (e) {
        return '';
      }
    }
    return '';
  }

  function navigate(key) {
    var target = key ? '#component=' + encodeURIComponent(key) : '#catalog';
    if (window.location.hash === target) {
      if (key) loadRoute(key);
      else showCatalog();
    } else {
      window.location.hash = target;
    }
  }

  window.__WB_OPEN__ = navigate;
  root.addEventListener('click', function (event) {
    var target = event.target;
    while (target && target !== root) {
      if (target.getAttribute && target.getAttribute('data-wb-key')) {
        event.preventDefault();
        navigate(target.getAttribute('data-wb-key'));
        return;
      }
      if (target.getAttribute && target.hasAttribute('data-wb-back')) {
        event.preventDefault();
        navigate('');
        return;
      }
      target = target.parentNode;
    }
  });
  window.addEventListener('hashchange', function () {
    var key = routeFromHash();
    if (key) loadRoute(key);
    else showCatalog();
  });
  var initial = routeFromHash();
  if (initial) loadRoute(initial);
  else showCatalog();
  initCatalog();
})();
`;