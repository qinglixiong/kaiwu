/* 派生项目外壳行为：按「导航片契约」渲染侧栏分组（每片一组；视图型片平铺、目录型片成树）、路由、搜索、主题、窄屏抽屉。
   数据全部来自生成器写入的 __CONSOLE__；壳不认识任何具体片或项目名。
   侧栏结构对齐驾驶舱五区外壳的成熟做法：分组是 section + button[aria-expanded]，
   整组共享 .rail__groups 单一滚动区，任何分组都不抢弹性高度、不溢出盖住别的分组。 */
(function () {
  const D = window.__CONSOLE__;
  const groupsEl = document.getElementById('slice-groups');
  const stage = document.getElementById('stage');
  const titleEl = document.getElementById('title');
  const subEl = document.getElementById('sub');
  const badgeEl = document.getElementById('badge');
  const crumbEl = document.getElementById('crumb');
  const searchEl = document.getElementById('search');
  const railEl = document.getElementById('rail');
  const railToggle = document.getElementById('rail-toggle');
  const scrimEl = document.getElementById('scrim');
  const tabCurrentEl = document.getElementById('tab-current');
  const bottomStampEl = document.getElementById('bottom-stamp');
  const bottomCurrentEl = document.getElementById('bottom-current');
  const appTitle = (D.project && D.project.title) || '项目';

  /* 动效偏好：写入 data-motion；CSS 经 --motion-duration-* 归零，JS 滚动保持 nearest 无动画 */
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const applyMotion = () => { document.documentElement.dataset.motion = reduceMotion.matches ? 'reduce' : 'full'; };
  applyMotion();
  reduceMotion.addEventListener('change', applyMotion);

  /* 壳变体：data-shell = console-review（默认验收台壳）| console（驾驶舱五区）；
     存储键 console-shell；模板内联脚本已在首帧前落 data-shell，这里只同步控件与持久化。 */
  const SHELL_KEY = 'console-shell';
  const shellButtons = [...document.querySelectorAll('[data-shell-option]')];
  const applyShell = (shell) => {
    const v = shell === 'console' ? 'console' : 'console-review';
    document.documentElement.dataset.shell = v;
    try { localStorage.setItem(SHELL_KEY, v); } catch { /* 离线单文件打开时忽略 */ }
    shellButtons.forEach((b) => {
      const on = b.dataset.shellOption === v;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.dataset.selected = on ? '1' : '';
    });
  };
  applyShell(document.documentElement.dataset.shell || 'console-review');
  shellButtons.forEach((b) => b.addEventListener('click', () => applyShell(b.dataset.shellOption)));

  /* 检查状态：产物里永远不写（否则同源不同机产物就不同），运行时向 ./status.json 取一次；
     取不到（例如单文件离线打开）就只显示结构信息 */
  const STATUS_RE = /^console-status\/[1234]$/;
  const readInlineStatus = () => {
    const el = document.getElementById('console-status');
    if (!el) return null;
    try {
      const v = JSON.parse(el.textContent || 'null');
      return v && STATUS_RE.test(v.schema) ? v : null;
    } catch {
      return null;
    }
  };
  let STATUS = readInlineStatus();
  let PUBLISH = null;
  const PUBLISH_RE = /^console-publish\/1$/;

  const failedGates = () => (STATUS ? STATUS.global.filter((g) => !g.ok) : []);

  let TODO = new Set((STATUS && STATUS.todo) || []);

  /* 状态只对"这一次检查过的那份产物"有效：指纹对不上就当作没有状态，不拿过期结果冒充 */
  const statusFresh = () => !!STATUS && (!STATUS.stamp || STATUS.stamp === D.stamp);

  function layerState(layer) {
    if (!STATUS) return { s: 'unknown', t: '状态未取到（离线打开或还没生成 status.json）：不做猜测' };
    if (!statusFresh()) return { s: 'unknown', t: '检查状态与当前产物不一致（已过期）：重新跑 检查全部 --status 再看' };
    if (TODO.has(layer)) return { s: 'todo', t: '未建层：只有层卡，还没有产物；建层时须同时声明层门禁' };
    const gateFail = failedGates();
    if (gateFail.length) {
      return { s: 'fail', t: '全局门禁未过：' + gateFail.map((g) => g.name).join('、') };
    }
    const L = STATUS.layers && STATUS.layers[layer];
    if (!L) return { s: 'none', t: '本层尚无层内门禁（只有全局门禁覆盖）' };
    const bad = L.steps.filter((x) => !x.ok).map((x) => x.name);
    return L.ok
      ? { s: 'ok', t: L.steps.length + ' 项层内门禁全部通过' }
      : { s: 'fail', t: '未通过：' + bad.join('、') };
  }

  const KIND_ICO = { doc: 'MD', data: '{}', style: 'CSS', code: 'JS', markup: '<>', icon: 'SVG', image: 'IMG', text: 'TXT', file: '·', dir: '', view: '◉' };
  const KIND_LABEL = { doc: '文档', data: '数据', style: '样式', code: '脚本', markup: '页面', icon: '图标', image: '图片', text: '文本', file: '文件', view: '生成视图' };
  const CAT_G = { u: '内核', s: '选型', b: '业务' };
  const CAT_T = { u: '内核：换项目基本不用动', s: '选型：挑一套或加一套即可，业务不动', b: '业务：换项目通常要调；现成实现成熟、直接可用' };
  const escAttr = (x) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  const escHtml = (x) => String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

  const nameHtml = (n) => n.cn && n.cn !== n.t
    ? `<span class="tw__name">${escHtml(n.cn)}</span><span class="tw__en">${escHtml(n.en || n.t)}</span>`
    : `<span class="tw__name">${escHtml(n.cn || n.t)}</span>`;

  /* 每片各自建立索引，互不干扰：
     - 视图型片（全部叶子都是生成视图）：平铺成一项一行的页面入口，不按文件路径建树；
     - 目录型片（目录树/文档树）：按路径建树，缺失的中间目录补成虚拟目录节点，保证任何节点都能显示出来。 */
  function buildSliceState(slice) {
    const leaves = slice.nodes.filter((n) => n.d === 0);
    /* 视图型片默认平铺；若显式声明了不带层的分组目录（如组件展台按分类分组），则按目录成树（目录型片不适用此分支） */
    const isViewLeaves = leaves.length > 0 && leaves.every((n) => n.k === 'view');
    const hasGroupDir = isViewLeaves && slice.nodes.some((n) => n.d === 1 && !n.layer);
    const flat = isViewLeaves && !hasGroupDir;
    const byPath = new Map(slice.nodes.map((n) => [n.p, n]));
    const synth = [];
    if (!flat) {
      const rootGuard = hasGroupDir && slice.entry ? slice.entry : '';
      for (const n of slice.nodes) {
        let cur = n.p;
        while (cur.includes('/')) {
          cur = cur.slice(0, cur.lastIndexOf('/'));
          if (rootGuard && cur === rootGuard) break;
          if (rootGuard && !cur.startsWith(rootGuard + '/')) break;
          if (byPath.has(cur)) continue;
          const v = { p: cur, d: 1, t: cur.split('/').pop() };
          byPath.set(cur, v);
          synth.push(v);
        }
      }
    }
    const all = flat ? slice.nodes : slice.nodes.concat(synth);
    /* 带分组目录的视图片以入口为树根（如组件展台：入口即根，分类/组件挂在入口之下），其余目录片照旧从仓库根起 */
    const groupRoot = !flat && hasGroupDir && slice.entry ? slice.entry : '';
    const keyOf = (p) => {
      if (!groupRoot) return p;
      if (p === groupRoot) return '';
      return p.startsWith(groupRoot + '/') ? p.slice(groupRoot.length + 1) : p;
    };
    const children = new Map();
    for (const n of all) {
      const k = keyOf(n.p);
      const cut = k.lastIndexOf('/');
      const parent = cut === -1 ? '' : k.slice(0, cut);
      if (!children.has(parent)) children.set(parent, []);
      children.get(parent).push(n);
    }
    return { slice, byPath, children, flat, keyOf, entries: flat ? leaves : null };
  }
  const sliceStates = new Map();
  for (const slice of D.slices || []) sliceStates.set(slice.id, buildSliceState(slice));
  const firstSlice = (D.slices || [])[0];
  const dirSlice = (D.slices || []).find((s) => s.id === 'directory') || firstSlice;
  const dirState = dirSlice ? sliceStates.get(dirSlice.id) : null;
  const DOMAIN_CODES = new Set(dirState ? dirState.slice.nodes.filter((n) => n.d && /^[A-J]$/.test(n.code || '') && !n.layer).map((n) => n.code) : []);

  function countFiles(state, p) {
    let c = 0;
    for (const n of state.slice.nodes) if (n.d === 0 && n.p.startsWith(p + '/')) c++;
    return c;
  }

  function domainAlertCount(code) {
    if (!statusFresh()) return 0;
    return (STATUS.domainAlerts && STATUS.domainAlerts[code]) || 0;
  }
  function domainAlertHtml(code) {
    const n = domainAlertCount(code);
    if (!n) return '';
    const shown = n >= 9 ? '9+' : String(n);
    return `<span class="dom__alert${n >= 9 ? ' is-max' : ''}" aria-hidden="true">${shown}</span>`;
  }
  function domainAriaLabel(code) {
    const n = domainAlertCount(code);
    return `域 ${code}` + (n ? `，${n} 层门禁红` : '');
  }

  function buildBranch(state, parent, depth) {
    const wrap = document.createElement('div');
    wrap.className = depth === 0 ? 'tree__root' : 'kids';
    const list = state.children.get(parent) || [];
    const isLayerLevel = list.length > 0 && list.every((x) => x.d && x.layer);
    const foldTodo = isLayerLevel && STATUS && statusFresh();
    const todos = foldTodo ? list.filter((x) => TODO.has(x.layer)) : [];
    const shown = foldTodo ? list.filter((x) => !TODO.has(x.layer)) : list;

    for (const n of shown) {
      if (n.d) {
        const d = layerNode(state, n, depth + 1);
        if (depth < 1) d.open = depth === 0 && !n.p.includes('/') ? false : true;
        wrap.appendChild(d);
      } else {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'node node--' + (n.k === 'view' ? 'view' : 'file');
        b.dataset.p = n.p;
        b.dataset.cn = n.cn || '';
        b.dataset.slice = state.slice.id;
        b.title = n.p;
        b.innerHTML = `<span class="node__ico">${KIND_ICO[n.k] || '·'}</span>${nameHtml(n)}`;
        wrap.appendChild(b);
      }
    }

    if (todos.length) {
      const fold = document.createElement('details');
      fold.className = 'fold';
      fold.dataset.fold = 'todo';
      const fs = document.createElement('summary');
      fs.innerHTML = `<span class="fold__t">未建 ${todos.length} 层</span><span class="fold__h">仅层卡，点开看</span>`;
      fold.appendChild(fs);
      const inner = document.createElement('div');
      inner.className = 'kids';
      for (const n of todos) inner.appendChild(layerNode(state, n, depth + 1));
      fold.appendChild(inner);
      wrap.appendChild(fold);
    }
    return wrap;
  }

  function buildFlat(state) {
    const wrap = document.createElement('div');
    wrap.className = 'tree__root';
    for (const n of state.entries) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'node node--view';
      b.dataset.p = n.p;
      b.dataset.cn = n.cn || '';
      b.dataset.slice = state.slice.id;
      b.title = n.p;
      b.innerHTML = `<span class="node__ico">${KIND_ICO.view}</span><span class="tw__name">${escHtml(n.t)}</span>` +
        (n.layer ? `<span class="node__code">${escHtml(n.layer)}</span>` : '');
      wrap.appendChild(b);
    }
    return wrap;
  }

  function layerNode(state, n, depth) {
    const d = document.createElement('details');
    d.dataset.p = n.p;
    d.dataset.cn = n.cn || '';
    d.dataset.slice = state.slice.id;
    d.title = n.p;
    d.open = false;
    const s2 = document.createElement('summary');
    const isDomain = DOMAIN_CODES.has(n.code) && !n.layer;
    const st = isDomain ? null : layerState(n.layer);
    const badge = !n.code ? ''
      : isDomain
        ? `<span class="tw__badge tw__badge--domain" title="域 ${escAttr(n.code)}" aria-label="${escAttr(domainAriaLabel(n.code))}">${n.code}${domainAlertHtml(n.code)}</span>`
        : `<span class="tw__badge"${st && st.s !== 'unknown' ? ` data-s="${st.s}" title="${escAttr(st.t)}" aria-label="${escAttr(st.t)}"` : ' title="状态未取到"'}>${n.code}</span>`;
    s2.innerHTML =
      badge +
      (n.cat && CAT_G[n.cat] ? `<span class="tw__cat cat--${n.cat}" title="${escAttr(CAT_T[n.cat])}" aria-label="${escAttr(CAT_T[n.cat])}">${CAT_G[n.cat]}</span>` : '') +
      nameHtml(n) +
      `<span class="tw__count">${countFiles(state, n.p)}</span>`;
    if (st) s2.setAttribute('aria-description', st.t);
    d.appendChild(s2);
    d.appendChild(buildBranch(state, state.keyOf(n.p), depth));
    return d;
  }

  function ancestors(p) {
    const out = [];
    let cur = p;
    while (cur.includes('/')) {
      cur = cur.slice(0, cur.lastIndexOf('/'));
      out.push(cur);
    }
    return out;
  }

  function resolveEntry() {
    const slices = D.slices || [];
    if (D.entry) {
      for (const s of slices) if (sliceStates.get(s.id).byPath.has(D.entry)) return { sliceId: s.id, p: D.entry };
    }
    for (const s of slices) {
      const st = sliceStates.get(s.id);
      if (s.entry && st.byPath.has(s.entry)) return { sliceId: s.id, p: s.entry };
      const leaf = s.nodes.find((n) => n.d === 0);
      if (leaf) return { sliceId: s.id, p: leaf.p };
    }
    return { sliceId: firstSlice ? firstSlice.id : '', p: '' };
  }

  let current = resolveEntry();

  const groupOf = (sliceId) => groupsEl.querySelector(`section.rgroup[data-slice="${CSS.escape(sliceId)}"]`);
  function setGroupOpen(group, open) {
    if (!group) return;
    const head = group.querySelector(':scope > .rgroup__head');
    const body = group.querySelector(':scope > .rgroup__body');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (body) body.hidden = !open;
  }

  /* 侧栏：每个导航片是一组（section.rgroup），组内是这片自己的内容；壳不写死任何分组 */
  function renderSliceGroups() {
    groupsEl.innerHTML = (D.slices || []).map((s) => {
      const open = current.sliceId === s.id || s.open;
      const bodyId = 'slice-body-' + s.id;
      return `<section class="rgroup" data-slice="${escAttr(s.id)}">` +
        `<button type="button" class="rgroup__head" aria-expanded="${open ? 'true' : 'false'}" aria-controls="${escAttr(bodyId)}" title="${escAttr(s.hint || '')}">` +
        `<span class="rgroup__t">${escAttr(s.title)}</span><span class="rgroup__h">${escAttr(s.hint || '')}</span></button>` +
        `<div class="rgroup__body" role="group" id="${escAttr(bodyId)}"${open ? '' : ' hidden'}></div></section>`;
    }).join('');
    for (const s of D.slices || []) {
      const group = groupOf(s.id);
      const body = group ? group.querySelector(':scope > .rgroup__body') : null;
      if (!body) continue;
      const state = sliceStates.get(s.id);
      body.appendChild(state.flat ? buildFlat(state) : buildBranch(state, '', 0));
    }
  }
  renderSliceGroups();

  /* S31 拆包：内容/视图按需从同源 chunks/ 分片加载（script 标签兼容 file:// 离线打开） */
  const loadedChunks = new Map();
  function loadChunk(id) {
    if (!id) return Promise.resolve();
    if (loadedChunks.has(id)) return loadedChunks.get(id);
    const job = new Promise((resolve, reject) => {
      const sc = document.createElement('script');
      sc.src = 'chunks/' + encodeURIComponent(id) + '.js';
      sc.onload = () => resolve();
      sc.onerror = () => reject(new Error('分片加载失败：' + id));
      document.head.appendChild(sc);
    });
    loadedChunks.set(id, job);
    return job;
  }

  const metaHtml = (n) => {
    const kind = n.d ? '目录' : (KIND_LABEL[n.k] || '文件');
    const bits = [];
    if (n.size) bits.push('大小 ' + n.size);
    if (n.lines) bits.push(n.lines + ' 行');
    return '<div class="meta"><p><b>' + escHtml(n.cn || n.t) + '</b></p>' +
      '<p>路径：<code>' + escHtml(n.p) + '</code></p>' +
      '<p>类型：' + escHtml(kind) + (bits.length ? ' · ' + escHtml(bits.join(' · ')) : '') + '</p>' +
      '<p>当前分组只做结构映射，不内嵌文件正文；需要阅读正文请打开对应的内容分组。</p></div>';
  };
  const noContentHtml = (n) => '<div class="meta"><p><b>' + escHtml(n.cn || n.t) + '</b></p><p>该节点没有可显示的内容。</p></div>';

  async function select(sliceId, p, push) {
    let state = sliceStates.get(sliceId);
    if (!state || !state.byPath.has(p)) {
      /* 兼容旧链接 #/<路径>：跨片按路径找节点 */
      const hit = [...sliceStates.values()].find((st) => st.byPath.has(p));
      if (!hit) return;
      state = hit;
      sliceId = state.slice.id;
    }
    const n = state.byPath.get(p);
    if (!n) return;
    current = { sliceId, p };
    /* metadataOnly 分组（如目录树）只显示节点元数据，即使同路径在内容分组里有正文也不加载 */
    const metadataOnly = state.slice.metadataOnly === true;
    let contentKey = p;
    let c = metadataOnly ? null : D.content[p];
    if (!metadataOnly && !c) {
      let base = p;
      while (base.includes('/')) {
        base = base.slice(0, base.lastIndexOf('/'));
        if (D.content[base]) { c = D.content[base]; contentKey = base; break; }
      }
    }
    if (c && c.chunk && !c.html) {
      try {
        await loadChunk(c.chunk);
        const pack = (window.__KAIWU_CHUNKS__ && window.__KAIWU_CHUNKS__[c.chunk]) || {};
        c = Object.assign({}, c, pack[contentKey] || {});
      } catch (e) {
        c = Object.assign({}, c, { html: '<p style="padding:20px">内容分片加载失败，请重新构建派生项目。</p>' });
      }
    }
    const needs = c ? c.needs : 'base';
    const theme = c && c.theme ? c.theme : document.documentElement.dataset.theme || 'light';
    const css = needs === 'design' ? D.css.design : D.css.base;
    const entryHash = typeof n.h === 'string' ? n.h : '';
    /* 主题 id 取文档根已注入的 data-brand（生成器按项目 theme 写入），回落产物内记录的项目主题；不写死主题名 */
    const siteBrand = document.documentElement.dataset.brand || D.project.theme || 'standard';
    stage.srcdoc =
      '<!doctype html><html lang="zh-CN" data-brand="' + escAttr(siteBrand) + '" data-theme="' + theme + '"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style>' +
      (entryHash ? '<script>window.__ENTRY_HASH__=' + JSON.stringify(entryHash).replace(/</g, '\\u003c') + ';<\/script>' : '') +
      '</head><body>' +
      (metadataOnly ? metaHtml(n) : (c && c.html ? c.html : noContentHtml(n))) + '</body></html>';
    titleEl.textContent = n.t;
    subEl.textContent = p + (n.size ? ' · ' + n.size : '') + (n.lines ? ' · ' + n.lines + ' 行' : '');
    badgeEl.textContent = KIND_LABEL[n.k] || '文件';
    if (tabCurrentEl) tabCurrentEl.textContent = n.t;
    if (bottomStampEl) bottomStampEl.textContent = D.stamp;
    const nameOf = (x) => { const a = state.byPath.get(x); return (a && (a.cn || a.t)) || x.split('/').pop(); };
    const grand = ancestors(p).filter((x) => state.byPath.has(x)).reverse();
    const selfLabel = n.cn && n.en ? (n.en + ' ' + n.cn) : (n.cn || n.t);
    crumbEl.innerHTML = '<b>' + escAttr(state.slice.title) + '</b>' + grand
      .map((x) => '<span>/</span><b>' + escAttr(nameOf(x)) + '</b>')
      .join('') + '<span>/</span><span>' + escAttr(selfLabel) + '</span>';
    if (bottomCurrentEl) bottomCurrentEl.textContent = state.slice.title + ' / ' + selfLabel;

    document.querySelectorAll('.node[aria-current]').forEach((b) => b.removeAttribute('aria-current'));
    const group = groupOf(sliceId);
    if (group) {
      setGroupOpen(group, true);
      group.querySelectorAll('.rgroup__body details[data-p]').forEach((d) => {
        if (p === d.dataset.p || p.startsWith(d.dataset.p + '/')) d.open = true;
      });
      const cur = group.querySelector('.node[data-p="' + CSS.escape(p) + '"]');
      if (cur) {
        cur.setAttribute('aria-current', 'true');
        let parent = cur.parentElement;
        while (parent && parent !== group) {
          if (parent.tagName === 'DETAILS' && parent.dataset.p) parent.open = true;
          parent = parent.parentElement;
        }
        cur.scrollIntoView({ block: 'nearest' });
      }
    }
    if (push) history.replaceState(null, '', '#/' + encodeURIComponent(sliceId) + '/' + encodeURIComponent(p));
    document.title = (n.cn || n.t) + ' · ' + appTitle;
    setRail(false);
  }

  groupsEl.addEventListener('click', (e) => {
    const head = e.target.closest('.rgroup__head');
    if (head) {
      const group = head.closest('section.rgroup');
      setGroupOpen(group, head.getAttribute('aria-expanded') !== 'true');
      return;
    }
    const btn = e.target.closest('.node[data-p]');
    if (!btn) return;
    const group = btn.closest('section[data-slice]');
    if (group) select(group.dataset.slice, btn.dataset.p, true);
  });

  function fromHash() {
    const m = location.hash.match(/^#\/(.+)$/);
    if (!m) return current;
    const parts = m[1].split('/');
    const maybeSlice = decodeURIComponent(parts[0]);
    if (sliceStates.has(maybeSlice) && parts.length > 1) {
      return { sliceId: maybeSlice, p: decodeURIComponent(parts.slice(1).join('/')) };
    }
    return { sliceId: '', p: decodeURIComponent(m[1]) };
  }
  window.addEventListener('hashchange', () => {
    const r = fromHash();
    select(r.sliceId, r.p, false);
  });

  /* 搜索：跨所有导航片匹配路径与中文显示名；中文按字序宽松匹配（"文档层"能命中"文档与契约层"） */
  searchEl.addEventListener('input', () => {
    const q = searchEl.value.trim().toLowerCase();
    const match = (el) => {
      const text = ((el.dataset.p || '') + ' ' + (el.dataset.cn || '') + ' ' + (el.textContent || '')).toLowerCase();
      if (text.includes(q)) return true;
      if (!/[\u4e00-\u9fa5]/.test(q)) return false;
      let i = 0;
      for (const ch of text) {
        if (ch === q[i]) i++;
        if (i === q.length) return true;
      }
      return false;
    };
    for (const group of groupsEl.querySelectorAll('section.rgroup')) {
      const tree = group.querySelector(':scope > .rgroup__body');
      if (!tree) continue;
      tree.querySelectorAll('.node').forEach((b) => { b.hidden = q ? !match(b) : false; });
      [...tree.querySelectorAll('details')].reverse().forEach((d) => {
        const selfHit = q ? match(d) : false;
        if (selfHit) d.querySelectorAll(':scope > .kids > .node').forEach((b) => { b.hidden = false; });
        const hit = selfHit || [...d.querySelectorAll('.node')].some((b) => !b.hidden);
        d.hidden = q ? !hit : false;
        if (q && hit) d.open = true;
      });
      const labelHit = q && ((group.dataset.slice || '') + ' ' + (group.querySelector('.rgroup__t')?.textContent || '')).toLowerCase().includes(q);
      const hasHit = [...tree.querySelectorAll('.node')].some((b) => !b.hidden);
      group.hidden = q ? !(hasHit || labelHit) : false;
      if (q && (hasHit || labelHit)) setGroupOpen(group, true);
    }
  });

  function setRail(open) {
    if (open) document.body.dataset.rail = 'open';
    else document.body.removeAttribute('data-rail');
    if (railToggle) {
      railToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      railToggle.setAttribute('aria-label', open ? '关闭导航' : '打开导航');
    }
  }
  if (railToggle) railToggle.addEventListener('click', () => setRail(document.body.dataset.rail !== 'open'));
  if (scrimEl) scrimEl.addEventListener('click', () => setRail(false));

  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchEl) { e.preventDefault(); searchEl.focus(); }
    if (e.key === 'Escape') {
      if (document.body.dataset.rail === 'open') { setRail(false); return; }
      searchEl.value = '';
      searchEl.dispatchEvent(new Event('input'));
      railEl.blur();
    }
  });

  /* 主题：跟随系统，可手动切换 */
  const saved = localStorage.getItem('console-theme');
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = (t) => {
    document.documentElement.dataset.theme = t;
    document.getElementById('theme').textContent = t === 'dark' ? '☾' : '☀';
    localStorage.setItem('console-theme', t);
    select(current.sliceId, current.p, false);
  };
  applyTheme(saved || (prefersDark.matches ? 'dark' : 'light'));
  document.getElementById('theme').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  /* 底栏只出一行摘要；明细与图例都在同一个弹层里（默认零噪声） */
  const footLine = document.getElementById('foot-line');
  const footDetail = document.getElementById('foot-detail');
  const footDot = document.getElementById('foot-dot');
  const allLeafPaths = new Set(dirState ? dirState.slice.nodes.filter((n) => n.d === 0).map((n) => n.p) : []);
  const files = allLeafPaths.size;
  const views = (D.slices || []).reduce((sum, s) => sum + s.nodes.filter((n) => n.k === 'view').length, 0);

  function paintStat() {
    const base = `<b>${files}</b> 个文件 · <b>${views}</b> 个生成视图<br>构建指纹 ${D.stamp}`;
    if (STATUS && !statusFresh()) {
      footDot.dataset.s = 'unknown';
      footLine.textContent = '检查状态与产物不一致';
      footDetail.innerHTML = base + '<br>状态已过期：重新跑 检查全部 --status 再看，不拿旧结论冒充。';
      return;
    }
    if (!STATUS) {
      footDot.dataset.s = 'unknown';
      footLine.textContent = `${files} 文件 · ${views} 视图 · 状态未取到`;
      footDetail.innerHTML = base + '<br>站点会读 ./status.json；离线单文件打开则没有状态，不做猜测。';
      return;
    }
    const { total, passed, failed } = STATUS.summary;
    const ok = failed === 0;
    const st = STATUS.structure;
    const fails = [];
    for (const g of (STATUS.global || [])) if (!g.ok) fails.push(g.name);
    for (const [code, L] of Object.entries(STATUS.layers || {})) {
      for (const s of (L.steps || [])) if (!s.ok) fails.push(`${code} ${s.name}`);
    }
    footDot.dataset.s = ok ? 'ok' : 'fail';
    footLine.textContent = `${passed}/${total} 项通过 · ${files} 文件 · ${views} 视图` +
      (fails.length ? ` · ⚠ ${fails.join('、')}` : '');
    footDetail.innerHTML =
      base +
      `<br>检查于 ${STATUS.generatedAt}` +
      (st ? `<br>已建 ${st.built} · 未建 ${st.todo}${st.warnings ? ` · 待补门禁 ${st.warnings}` : ''}` : '') +
      (fails.length ? `<br><b>未过门禁</b>：${fails.join('、')}` : '');
  }

  function fillPublish() {
    const els = document.querySelectorAll('[data-pub]');
    if (!els.length) return;
    for (const el of els) {
      if (!PUBLISH) {
        el.textContent = '发布记录：未取到（站点还没有验证过的发布）';
        continue;
      }
      const rec = (PUBLISH.instances || []).find((x) => x.id === el.dataset.pub);
      const at = PUBLISH.verifiedAt ? new Date(PUBLISH.verifiedAt).toLocaleString('zh-CN') : '时间未知';
      el.textContent = rec
        ? `最近发布 ${PUBLISH.commit} · 验证 ${rec.ok ? '✓' : '✗'}（HTTP ${rec.http}）· ${at}`
        : `本次未发布（线上仍是 ${PUBLISH.commit}）`;
    }
  }

  function fillSecrets() {
    const rows = document.querySelectorAll('[data-sec]');
    if (!rows.length) return;
    const list = statusFresh() && Array.isArray(STATUS.secrets) ? STATUS.secrets : null;
    const byName = new Map((list || []).map((x) => [x.name, x]));
    for (const tr of rows) {
      const s = byName.get(tr.dataset.sec);
      const put = (k, ok) => {
        const cell = tr.querySelector('[data-k="' + k + '"]');
        if (!cell) return;
        if (ok === null || ok === undefined) {
          cell.innerHTML = '<span class="dep-unknown" title="这一侧无法自证：本机看不到 Secrets，CI 看不到本机 .local">未知</span>';
          return;
        }
        cell.innerHTML = ok
          ? '<span class="dep-yes">已配</span>'
          : '<span class="dep-no" title="未配意味着下次发布一定会失败">未配</span>';
      };
      if (!s) {
        for (const k of ['ci', 'local']) {
          const cell = tr.querySelector('[data-k="' + k + '"]');
          if (cell) cell.innerHTML = '<span class="dep-unknown" title="取不到检查状态：不猜">未知</span>';
        }
        const at = tr.querySelector('[data-k="at"]');
        if (at) at.innerHTML = '<span class="dep-unknown">—</span>';
        continue;
      }
      put('ci', s.ci);
      put('local', s.local);
      const at = tr.querySelector('[data-k="at"]');
      if (at) {
        at.textContent = s.localAt || (s.local ? 'CI 运行时' : '—');
        if (!s.localAt && s.local) at.title = 'CI 侧不落时间戳，避免每次构建都变';
      }
    }
  }

  function refreshStatusMarks() {
    TODO = new Set((STATUS && STATUS.todo) || []);
    for (const host of groupsEl.querySelectorAll('details[data-slice][data-p]')) {
      const state = sliceStates.get(host.dataset.slice);
      const n = state ? state.byPath.get(host.dataset.p) : null;
      if (!n || !n.layer) continue;
      const badge = host.querySelector(':scope > summary .tw__badge');
      if (!badge) continue;
      const st = layerState(n.layer);
      if (st.s === 'unknown') continue;
      badge.dataset.s = st.s;
      badge.title = st.t;
      badge.setAttribute('aria-label', st.t);
      host.setAttribute('aria-description', st.t);
    }
    for (const host of groupsEl.querySelectorAll('details[data-slice]')) {
      if (!host.dataset.p) continue;
      const state = sliceStates.get(host.dataset.slice);
      const n = state ? state.byPath.get(host.dataset.p) : null;
      if (!n || !DOMAIN_CODES.has(n.code) || n.layer) continue;
      const badge = host.querySelector(':scope > summary .tw__badge--domain');
      if (!badge) continue;
      const old = badge.querySelector('.dom__alert');
      if (old) old.remove();
      const fresh = domainAlertHtml(n.code);
      if (fresh) badge.insertAdjacentHTML('beforeend', fresh);
      badge.setAttribute('aria-label', domainAriaLabel(n.code));
    }
    paintStat();
    fillSecrets();
    fillPublish();
  }
  paintStat();
  fillSecrets();
  fillPublish();
  fetch('./publish.json', { cache: 'no-store' })
    .then((r) => (r.ok ? r.json() : null))
    .then((v) => {
      if (v && PUBLISH_RE.test(v.schema || '')) {
        PUBLISH = v;
        fillPublish();
      }
    })
    .catch(() => {});
  if (!STATUS) {
    fetch('./status.json', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((v) => {
        if (v && STATUS_RE.test(v.schema || '')) {
          STATUS = v;
          refreshStatusMarks();
        }
      })
      .catch(() => {});
  }
  const start = fromHash();
  select(start.sliceId, start.p, false);
})();