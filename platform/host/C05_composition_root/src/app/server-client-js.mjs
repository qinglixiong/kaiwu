// C05 应用宿主 · 浏览器端壳交互脚本（由 server.mjs 拆分；作为 /assets/app.js 原样下发，勿在模板内引入构建依赖）
// 壳框架客户端行为（选择器/存储键/CSS 变量/行为常量）单一事实源已收拢到 A10 console 壳适配器：
//   platform/design-system/A10_design_system/shells/console/src/client-adapter.mjs
// 本文件只负责加载 A10 壳脚本并注入宿主壳自身能力（页签条、帮助锚点）；旧无头页面套件（表格/弹窗/详情页签/
// 组件搜索/项目切换/行内归档等）已由 A08 标准组件水合层（hydrateStandard）接管，此处不再保留重复处理器。
import { buildConsoleShellClientScript } from '../../../../design-system/A10_design_system/shells/console/src/client-adapter.mjs';
import { buildRetieheShellClientScript } from '../../../../design-system/A10_design_system/shells/retiehe/src/client-adapter.mjs';

const consoleShellClientScript = buildConsoleShellClientScript();
const retieheShellClientScript = buildRetieheShellClientScript();

export const CLIENT_JS = `// 应用壳交互：壳框架行为由 A10 console/retiehe 适配器注入；本层只保留宿主壳自身能力（页签条/帮助锚点），标准组件组合行为由 A08 水合层接管。
${consoleShellClientScript}
${retieheShellClientScript}
(function () {
  function initTabs(){
    var strip = document.querySelector('.hs-tabstrip'); if(!strip) return;
    var key = 'kaiwu_tabs_' + (strip.getAttribute('data-tab-store') || 'default');
    var pHref = strip.getAttribute('data-tab-pinned-href') || '/';
    var pTitle = strip.getAttribute('data-tab-pinned-title') || '首页';
    var pIcon = strip.getAttribute('data-tab-pinned-icon') || '#icon-home';
    var curHref = location.pathname + location.search;
    var curTab = strip.querySelector('.hs-tab.is-active');
    var curName = curTab && curTab.querySelector('.hs-tab-name') ? curTab.querySelector('.hs-tab-name').textContent : (document.title || '');
    var curUse = curTab && curTab.querySelector('use');
    var curIcon = curUse ? (curUse.getAttribute('href') || curUse.getAttribute('xlink:href') || pIcon) : pIcon;
    var list = []; try { list = JSON.parse(sessionStorage.getItem(key) || '[]'); } catch (e) { list = []; }
    if(!Array.isArray(list)) list = [];
    list = list.filter(function(t){ return t && t.href && t.href !== pHref; });
    if(curHref !== pHref){
      var found = list.find(function(t){ return t.href === curHref; });
      if(found){ found.title = curName; found.icon = curIcon; }
      else list.push({ href: curHref, title: curName, icon: curIcon });
    }
    list = list.slice(-7);
    try { sessionStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* 降级：会话/本地存储不可用时忽略，不阻塞主流程 */ }
    function tabSvg(href){
      var svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'hs-shell-icon'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('data-size', 'sm'); svg.setAttribute('aria-hidden', 'true');
      var use = document.createElementNS('http://www.w3.org/2000/svg', 'use'); use.setAttribute('href', href); svg.appendChild(use); return svg;
    }
    function topTab(){
      var d = document.createElement('div'); d.className = 'hs-tab' + (curHref === pHref ? ' is-active' : ''); d.title = pTitle;
      var a = document.createElement('a'); a.className = 'hs-tab-main'; a.href = pHref; if(curHref === pHref) a.setAttribute('aria-current', 'page');
      a.appendChild(tabSvg(pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = pTitle.replace(/（固定，不可关闭）/, ''); a.appendChild(sp); d.appendChild(a); return d;
    }
    function normalTab(t){
      var d = document.createElement('div'); d.className = 'hs-tab' + (t.href === curHref ? ' is-active' : ''); d.title = t.title;
      var a = document.createElement('a'); a.className = 'hs-tab-main'; a.href = t.href; if(t.href === curHref) a.setAttribute('aria-current', 'page');
      a.appendChild(tabSvg(t.icon || pIcon)); var sp = document.createElement('span'); sp.className = 'hs-tab-name'; sp.textContent = t.title; a.appendChild(sp);
      var x = document.createElement('button'); x.type = 'button'; x.className = 'hs-btn is-ghost is-sm is-icon-only hs-tab-close'; x.title = '关闭 ' + t.title; x.setAttribute('aria-label', '关闭 ' + t.title);
      x.appendChild(tabSvg('#icon-close'));
      x.addEventListener('click', function(ev){
        ev.preventDefault(); ev.stopPropagation();
        list = list.filter(function(o){ return o.href !== t.href; });
        try { sessionStorage.setItem(key, JSON.stringify(list)); } catch (e) { /* 降级：会话/本地存储不可用时忽略，不阻塞主流程 */ }
        if(t.href === curHref) location.href = list.length ? list[list.length - 1].href : pHref; else render();
      });
      d.appendChild(x); return d;
    }
    function render(){
      strip.innerHTML = ''; strip.appendChild(topTab());
      list.forEach(function(t){ strip.appendChild(normalTab(t)); });
    }
    render();
    var all = document.querySelector('[data-tab-close-all]');
    if(all && !all.__bound){ all.__bound = true; all.addEventListener('click', function(){ list = []; try { sessionStorage.setItem(key, '[]'); } catch (e) { /* 降级：会话/本地存储不可用时忽略，不阻塞主流程 */ } if(curHref !== pHref) location.href = pHref; else render(); }); }
  }

  function initHelpAnchors(){
    var links = Array.prototype.slice.call(document.querySelectorAll('a[data-help-anchor]'));
    if(!links.length) return;
    function mark(){
      var id = decodeURIComponent(location.hash.replace(/^#/, ''));
      if(!id) return;
      links.forEach(function(a){
        var on = a.getAttribute('data-help-anchor') === id;
        a.classList.toggle('is-active', on);
        if(on){ var el = document.getElementById(id); if(el) el.scrollIntoView({block:'start'}); }
      });
    }
    links.forEach(function(a){ a.addEventListener('click', function(){ setTimeout(mark, 30); }); });
    window.addEventListener('hashchange', mark);
    mark();
  }

  /* 浏览器水合（A08 hydrateStandard）：标准组件的组合行为交给水合层，缺失时静默跳过 */
  function initPage(root) {
    initTabs();
    initHelpAnchors();
    if (window.__standardHydrate) window.__standardHydrate(root || document);
  }
  window.__kaiwuInitPage = initPage;
  function bootPage() {
    try { initPage(document); } catch (err) { /* 降级：初始化不可用时忽略，不阻塞主流程 */ }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootPage); else bootPage();
})();
`;
