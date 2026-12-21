// I01 组件展台 · 单壳运行时（被 J10 验收台内嵌与独立展台共用）
// 职责：只负责目录 ↔ 组件详情的路由、按需分片加载与挂载；不生成业务 HTML，不复制外壳样式。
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

  function chunkRegistry() {
    window.__KAIWU_CHUNKS__ = window.__KAIWU_CHUNKS__ || {};
    return window.__KAIWU_CHUNKS__;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"]/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch];
    });
  }

  function showCatalog() {
    if (catalog) catalog.removeAttribute('hidden');
    if (detail) {
      detail.setAttribute('hidden', '');
      detail.innerHTML = '';
    }
    loadingKey = '';
  }

  function showError(message) {
    if (!detail) return;
    if (catalog) catalog.setAttribute('hidden', '');
    detail.innerHTML = '<article class="wb"><div class="wb-card wb-missing">' + escapeHtml(message) + '</div></article>';
    detail.removeAttribute('hidden');
    loadingKey = '';
  }

  function activateScripts(container) {
    var scripts = container.querySelectorAll('script');
    for (var i = 0; i < scripts.length; i++) {
      var old = scripts[i];
      var next = doc.createElement('script');
      for (var j = 0; j < old.attributes.length; j++) {
        next.setAttribute(old.attributes[j].name, old.attributes[j].value);
      }
      next.textContent = old.textContent;
      old.parentNode.replaceChild(next, old);
    }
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
    detail.innerHTML = item.html;
    activateScripts(detail);
    if (catalog) catalog.setAttribute('hidden', '');
    detail.removeAttribute('hidden');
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
      detail.innerHTML = '<article class="wb"><div class="wb-card"><p>正在加载组件展台…</p></div></article>';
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

  function routeFromHash() {
    var raw = (window.location.hash || '').replace(/^#/, '');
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
      if (key) loadRoute(key); else showCatalog();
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
    if (key) loadRoute(key); else showCatalog();
  });
  var initial = routeFromHash();
  if (initial) loadRoute(initial); else showCatalog();
})();
`;