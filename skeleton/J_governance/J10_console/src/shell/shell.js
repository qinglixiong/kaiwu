/* 验收台外壳行为：树、路由、搜索、主题、窄屏抽屉。数据全部来自生成器写入的 __CONSOLE__。 */
(function () {
  const D = window.__CONSOLE__;
  const treeEl = document.getElementById('tree');
  const stage = document.getElementById('stage');
  const titleEl = document.getElementById('title');
  const subEl = document.getElementById('sub');
  const badgeEl = document.getElementById('badge');
  const crumbEl = document.getElementById('crumb');
  const searchEl = document.getElementById('search');
  const railEl = document.getElementById('rail');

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

  const byPath = new Map(D.nodes.map((n) => [n.p, n]));
  const children = new Map();
  for (const n of D.nodes) {
    const cut = n.p.lastIndexOf('/');
    const parent = cut === -1 ? '' : n.p.slice(0, cut);
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(n);
  }

  const KIND_ICO = { doc: 'MD', data: '{}', style: 'CSS', code: 'JS', markup: '<>', icon: 'SVG', image: 'IMG', text: 'TXT', file: '·', dir: '', view: '◉' };
  const KIND_LABEL = { doc: '文档', data: '数据', style: '样式', code: '脚本', markup: '页面', icon: '图标', image: '图片', text: '文本', file: '文件', view: '生成视图' };
  /* 复用类别（正交于成熟度）：中文语义小字＋颜色；词表来自 复用类别.json，端上不改词。
     语义＝换项目时的预期调整量（相对）：内核基本不用动 / 选型挑一套即可 / 业务通常要调但现成成熟可用。 */
  const CAT_G = { u: '内核', s: '选型', b: '业务' };
  const CAT_T = { u: '内核：换项目基本不用动，直接沿用', s: '选型：挑一套或加一套即可，业务不动', b: '业务：换项目通常要调；现成实现成熟、直接可用' };

  /* 中英并列：中文是主名（不收缩），英文术语是次名（空间不足时省略）。
     层码/域字母由徽标单独承担，英文只留目录名后缀（A01 + view = A01_view）。 */
  /* 属性内联用：状态文字可能含「、」与引号，先转义再拼 */
  const escAttr = (x) => String(x).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

  const nameHtml = (n) => n.cn && n.cn !== n.t
    ? `<span class="tw__name">${n.cn}</span><span class="tw__en">${n.en || n.t}</span>`
    : `<span class="tw__name">${n.cn || n.t}</span>`;

  function countFiles(p) {
    let c = 0;
    for (const n of D.nodes) if (n.p.startsWith(p + '/')) c++;
    return c;
  }

  /* 域级角标：域是聚合容器，贴单层 ok/fail 就是冒充体检结论；两套标签分语义分形态。
     红层数的聚合由唯一生产者（检查全部.mjs）算好写进 status.domainAlerts，
     端上只读不算——避免生产/消费两端各算一遍漂移（曾踩层码去重坑）。 */
  const DOMAIN_CODES = new Set(D.nodes.filter((n) => n.d && /^[A-J]$/.test(n.code || '') && !n.layer).map((n) => n.code));

  /* 红色小数量角标 = 未展开就能扫到的预警：只标一个数——该域有几层门禁红。
     零噪声：无红层就不渲染；状态未知/过期也不渲染（不猜）。
     计数封顶：≥9 显示 9+（MD3 Badge max 范式，域最多 10 层防角标撑爆）。 */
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

  /* MD3：角标是可访问名称的一部分，并入宿主徽标一起读，角标自身 aria-hidden */
  function domainAriaLabel(code) {
    const n = domainAlertCount(code);
    return `域 ${code}` + (n ? `，${n} 层门禁红` : '');
  }

  function buildBranch(parent, depth) {
    const wrap = document.createElement('div');
    wrap.className = depth === 0 ? 'tree__root' : 'kids';
    const list = children.get(parent) || [];
    /* 未建层折叠：一个域里几十个"仅层卡"平铺到底，滚起来很难看；
       有状态且确认是 todo 才折，状态未知时不折（宁可见全，不可藏错） */
    const isLayerLevel = list.length > 0 && list.every((x) => x.d && x.layer);
    const foldTodo = isLayerLevel && STATUS && statusFresh();
    const todos = foldTodo ? list.filter((x) => TODO.has(x.layer)) : [];
    const shown = foldTodo ? list.filter((x) => !TODO.has(x.layer)) : list;

    for (const n of shown) {
      if (n.d) {
        const d = layerNode(n, depth + 1);
        if (depth < 1) d.open = true;
        wrap.appendChild(d);
      } else {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'node node--' + (n.k === 'view' ? 'view' : 'file');
        b.dataset.p = n.p;
        b.dataset.cn = n.cn || '';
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
      for (const n of todos) inner.appendChild(layerNode(n, depth + 1));
      fold.appendChild(inner);
      wrap.appendChild(fold);
    }
    return wrap;
  }

  /* 目录节点：域节点与层节点共用一行骨架，但徽标是两套语义——
     域字母 = 域标识（中性，不带 data-s）+ 成熟度角标；
     层码 = 门禁四态（ok/fail/todo/none，见 分层标准.md §14）。
     域不是门禁主体，绝不冒充单层体检结论。 */
  function layerNode(n, depth) {
    const d = document.createElement('details');
    d.dataset.p = n.p;
    d.dataset.cn = n.cn || '';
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
      `<span class="tw__count">${countFiles(n.p)}</span>`;
    if (st) s2.setAttribute('aria-description', st.t);
    d.appendChild(s2);
    d.appendChild(buildBranch(n.p, depth));
    return d;
  }

  treeEl.appendChild(buildBranch('', 0));

  function ancestors(p) {
    const out = [];
    let cur = p;
    while (cur.includes('/')) {
      cur = cur.slice(0, cur.lastIndexOf('/'));
      out.push(cur);
    }
    return out;
  }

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

  async function select(p, push) {
    const n = byPath.get(p);
    if (!n) return;
    let c = D.content[p];
    if (c && c.chunk && !c.html) {
      try {
        await loadChunk(c.chunk);
        const pack = (window.__KAIWU_CHUNKS__ && window.__KAIWU_CHUNKS__[c.chunk]) || {};
        c = Object.assign({}, c, pack[p] || {});
      } catch (e) {
        c = Object.assign({}, c, { html: '<p style="padding:20px">内容分片加载失败，请重新构建验收台。</p>' });
      }
    }
    const needs = c ? c.needs : 'doc';
    const theme = c && c.theme ? c.theme : document.documentElement.dataset.theme || 'light';
    const css = needs === 'design' ? D.css.design : D.css.base;
    stage.srcdoc =
      '<!doctype html><html lang="zh-CN" data-brand="cockpit" data-theme="' + theme + '"><head><meta charset="utf-8">' +
      '<meta name="viewport" content="width=device-width,initial-scale=1"><style>' + css + '</style></head><body>' +
      (c ? c.html : '<p style="padding:20px">无内容</p>') + '</body></html>';
    titleEl.textContent = n.t;
    subEl.textContent = p + (n.size ? ' · ' + n.size : '') + (n.lines ? ' · ' + n.lines + ' 行' : '');
    badgeEl.textContent = KIND_LABEL[n.k] || '文件';
    const nameOf = (x) => (byPath.get(x) && byPath.get(x).cn) || x.split('/').pop();
    crumbEl.innerHTML = ancestors(p)
      .reverse()
      .map((x) => '<b>' + nameOf(x) + '</b>')
      .join('<span>/</span>') + '<span>/</span><span>' + (n.cn || n.t) + '</span>';

    document.querySelectorAll('.node[aria-current]').forEach((b) => b.removeAttribute('aria-current'));
    const cur = treeEl.querySelector('.node[data-p="' + CSS.escape(p) + '"]');
    if (cur) {
      cur.setAttribute('aria-current', 'true');
      let parent = cur.parentElement;
      while (parent && parent !== treeEl) {
        if (parent.tagName === 'DETAILS') parent.open = true;
        parent = parent.parentElement;
      }
      cur.scrollIntoView({ block: 'nearest' });
    }
    if (push) history.replaceState(null, '', '#/' + encodeURIComponent(p));
    document.title = (n.cn || n.t) + ' · 验收台';
    document.body.removeAttribute('data-rail');
  }

  treeEl.addEventListener('click', (e) => {
    const btn = e.target.closest('.node[data-p]');
    if (btn) select(btn.dataset.p, true);
  });

  /* 侧栏功能视图入口由 views/registry.mjs 的 quick 元数据投影，壳里不写死任何视图路径 */
  const quickEl = document.getElementById('quick-views');
  if (quickEl) {
    quickEl.innerHTML = (D.quickViews || [])
      .map((q) => '<button type="button" class="node node--view rail__btn" data-goto="' + escAttr(q.p) + '"><span class="node__ico">◉</span>' + escAttr(q.label) + '</button>')
      .join('');
  }
  document.querySelectorAll('.rail__btn[data-goto]').forEach((b) => {
    b.addEventListener('click', () => select(b.dataset.goto, true));
  });

  /* 项目树组折叠（section+button，避免 details slot 破坏内滚） */
  const treeHead = document.getElementById('tree-head');
  treeHead.addEventListener('click', () => {
    const open = treeHead.getAttribute('aria-expanded') === 'true';
    treeHead.setAttribute('aria-expanded', open ? 'false' : 'true');
  });

  function fromHash() {
    const m = location.hash.match(/^#\/(.+)$/);
    return m ? decodeURIComponent(m[1]) : D.entry;
  }
  window.addEventListener('hashchange', () => select(fromHash(), false));

  /* 搜索：中文显示名与英文路径都可命中；中文按字序宽松匹配（"文档层"能命中"文档与契约层"） */
  searchEl.addEventListener('input', () => {
    const q = searchEl.value.trim().toLowerCase();
    const match = (el) => {
      const text = ((el.dataset.p || '') + ' ' + (el.dataset.cn || '')).toLowerCase();
      if (text.includes(q)) return true;
      if (!/[\u4e00-\u9fa5]/.test(q)) return false;
      let i = 0;
      for (const ch of text) {
        if (ch === q[i]) i++;
        if (i === q.length) return true;
      }
      return false;
    };
    treeEl.querySelectorAll('.node').forEach((b) => {
      b.hidden = q ? !match(b) : false;
    });
    /* 由深到浅：目录自身命中时，其直接子节点全部放出 */
    [...treeEl.querySelectorAll('details')].reverse().forEach((d) => {
      const selfHit = q ? match(d) : false;
      if (selfHit) d.querySelectorAll(':scope > .kids > .node').forEach((b) => { b.hidden = false; });
      const hit = selfHit || [...d.querySelectorAll('.node')].some((b) => !b.hidden);
      d.hidden = q ? !hit : false;
      if (q && hit) d.open = true;
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== searchEl) { e.preventDefault(); searchEl.focus(); }
    if (e.key === 'Escape') { searchEl.value = ''; searchEl.dispatchEvent(new Event('input')); railEl.blur(); }
  });

  /* 主题：跟随系统，可手动切换 */
  const saved = localStorage.getItem('console-theme');
  const prefersDark = matchMedia('(prefers-color-scheme: dark)');
  const applyTheme = (t) => {
    document.documentElement.dataset.theme = t;
    document.getElementById('theme').textContent = t === 'dark' ? '☾' : '☀';
    localStorage.setItem('console-theme', t);
    select(fromHash(), false);
  };
  applyTheme(saved || (prefersDark.matches ? 'dark' : 'light'));
  document.getElementById('theme').addEventListener('click', () => {
    applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  });

  /* 窄屏抽屉 */
  document.getElementById('rail-toggle').addEventListener('click', () => {
    document.body.dataset.rail = document.body.dataset.rail === 'open' ? '' : 'open';
  });

  /* 底栏只出一行摘要；明细与图例都在同一个弹层里（默认零噪声） */
  const footLine = document.getElementById('foot-line');
  const footDetail = document.getElementById('foot-detail');
  const footDot = document.getElementById('foot-dot');
  const files = D.nodes.filter((n) => !n.d).length;
  const views = D.nodes.filter((n) => n.k === 'view').length;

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
    /* 快速预警：摘要行点名失败项（哪一层·哪项门禁），不让人为了"71/72"去翻明细。
       失败项按层归集——层的 steps 里 ok=false 的即真失败；global 红单独一类。 */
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

  /* 发布记录：publish.json 由"发布后验证"在验证通过时写、随站点一起上传。
     它说的是"线上最近一次被验证过的发布"，取不到就是没有记录，不猜。 */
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

  /* 状态后到时重刷一遍层状态点与底栏 */
  function fillSecrets() {
    /* 密钥位：只把 status.json 里的布尔与时间填进表格；值本就不在产物里 */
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
    /* 状态后到时同步重建 TODO：离线单文件打开时 STATUS 为 null、TODO 为空，
       取到 status.json 后不重建就会把未建层当已建算，域角标数字跟着错。 */
    TODO = new Set((STATUS && STATUS.todo) || []);
    for (const badge of treeEl.querySelectorAll('.tw__badge')) {
      const host = badge.closest('details');
      const n = host ? byPath.get(host.dataset.p) : null;
      if (!n || !n.layer) continue;
      const st = layerState(n.layer);
      if (st.s === 'unknown') continue;
      badge.dataset.s = st.s;
      badge.title = st.t;
      badge.setAttribute('aria-label', st.t);
      host.setAttribute('aria-description', st.t);
    }
    for (const host of treeEl.querySelectorAll('details')) {
      const n = byPath.get(host.dataset.p);
      if (!n || !DOMAIN_CODES.has(n.code) || n.layer) continue;
      const badge = host.querySelector(':scope > summary .tw__badge--domain');
      if (!badge) continue;
      const old = badge.querySelector('.dom__alert');
      if (old) old.remove();
      /* 角标嵌在徽标内部、绝对定位浮右上角，不占行内空间 */
      const fresh = domainAlertHtml(n.code);
      if (fresh) badge.insertAdjacentHTML('beforeend', fresh);
      /* 可访问名称并入宿主徽标（MD3），角标自身 aria-hidden */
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
  select(fromHash(), false);
})();
