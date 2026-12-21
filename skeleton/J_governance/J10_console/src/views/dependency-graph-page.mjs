/* 依赖关系 · 实况图（生成视图）：实况＝扫描每层源码里的真实 import；底线＝门禁脚本里的域级白名单。
   唯一数据源（不新增任何登记文件，零维护）：
   - 分层标准.md 的层表与六边形环位 → core/layer-map.mjs
   - package.json imports 别名（imports-map 生成器投影）
   - J_governance/J03_rules/门禁/检查依赖方向.mjs 的 allowedDomains 白名单（原样读，不抄）
   - 各层源码里的真实 import（#层码 别名＋相对路径，语义与门禁一致、跳过清单一致）
   仓库怎么变，图就怎么变；本文件只做投影，产物不手改。 */
import fs from 'node:fs';
import path from 'node:path';
import { loadLayerMap } from '../core/layer-map.mjs';
import { esc } from '../core/util.mjs';

const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'absorbed']);
const SCRIPT_EXT = new Set(['.js', '.jsx', '.mjs', '.cjs', '.ts', '.tsx', '.vue', '.svelte']);
const WALK_EXT = new Set(['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.vue', '.svelte', '.py', '.go', '.java', '.kt', '.swift', '.rb', '.rs', '.php', '.cs']);

/* 画布逻辑坐标（等比适配容器宽度） */
const W = 640, H = 600, CX = 320, CY = 296;
const RING_RADII = [56, 104, 150, 206, 258];
const RING_NODE_R = [8, 7, 6.2, 5.6, 5.6];

const RING_IDX = {
  '内核逻辑（纯）': 0,
  '端口（接口声明）': 1,
  '内圈编排': 1,
  '装配根（最外层特例）': 1,
  '横切能力': 2,
  '驱动侧适配器': 3,
  '被驱动侧适配器': 3,
  '平台提供（不写代码）': 4,
  '开发期/治理（不参与运行时）': 4,
};
const ZONE_OF = {
  '内核逻辑（纯）': 'core',
  '端口（接口声明）': 'inner',
  '内圈编排': 'inner',
  '装配根（最外层特例）': 'inner',
  '横切能力': 'cross',
  '驱动侧适配器': 'adapter',
  '被驱动侧适配器': 'adapter',
  '平台提供（不写代码）': 'dev',
  '开发期/治理（不参与运行时）': 'dev',
};
const ZONES = {
  core: { label: '内核逻辑（纯）', v: '--color-blue-600' },
  inner: { label: '端口 · 内圈编排 · 装配根', v: '--color-green-600' },
  cross: { label: '横切能力', v: '--color-amber-600' },
  adapter: { label: '适配器（驱动侧 / 被驱动侧）', v: '--color-neutral-500' },
  dev: { label: '平台提供 · 开发期治理（不参与运行时）', v: '--color-neutral-400' },
};

/* 规则底线：域级允许白名单，读自门禁脚本（唯一源，不抄一份） */
function loadAllowedDomains(skeleton) {
  const p = path.join(skeleton, 'J_governance/J03_rules/门禁/检查依赖方向.mjs');
  const src = fs.readFileSync(p, 'utf8');
  const m = src.match(/const allowedDomains\s*=\s*\{([\s\S]*?)\};/);
  if (!m) throw new Error('检查依赖方向.mjs 里找不到 allowedDomains 白名单（依赖图的数据源断了）');
  const allow = {};
  for (const line of m[1].split('\n')) {
    const r = line.match(/^\s*([A-J])\s*:\s*(null|\[([^\]]*)\])/);
    if (!r) continue;
    allow[r[1]] = r[2] === 'null' ? null : [...((r[3] || '').matchAll(/'([A-J])'/g))].map((x) => x[1]);
  }
  return allow;
}

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (WALK_EXT.has(path.extname(e.name))) out.push(p);
  }
  return out;
}

/* 实况扫描：与 检查依赖方向.mjs 同语义（#层码 别名＋相对路径；同层内部不算跨层边） */
function scanImports({ skeleton, layerDirs, codes, aliasToCode, allow }) {
  const pairMap = new Map();
  const layerFiles = new Map();
  let fileCount = 0, specCount = 0, testFiles = 0;

  for (const { code, absDir } of layerDirs) {
    if (!fs.existsSync(absDir)) continue;
    const files = walk(absDir);
    layerFiles.set(code, files.length);
    for (const file of files) {
      fileCount++;
      const isTest = /\.test\.[mc]?[jt]s$/.test(path.basename(file));
      if (isTest) testFiles++;
      if (!SCRIPT_EXT.has(path.extname(file))) continue;
      const text = fs.readFileSync(file, 'utf8');
      const pats = [
        /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
        /require\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
        /import\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
      ];
      for (const re of pats) {
        for (const m of text.matchAll(re)) {
          const spec = m[1];
          let tgt = null, why = '';
          if (spec.startsWith('#')) {
            tgt = aliasToCode.get(spec);
            if (!tgt) continue; /* 未定义别名由门禁报红，图里不画 */
          } else if (spec.startsWith('./') || spec.startsWith('../')) {
            const abs = path.resolve(path.dirname(file), spec);
            const rel = path.relative(skeleton, abs).split(path.sep);
            let tc = null;
            for (const seg of rel) {
              const mm = seg.match(/^([A-J]\d{2})_/);
              if (mm && codes.includes(mm[1])) { tc = mm[1]; break; }
            }
            if (!tc) continue;
            tgt = tc;
            const tLayer = layerDirs.find((l) => l.code === tc);
            if (tLayer) {
              const relT = path.relative(tLayer.absDir, abs).split(path.sep);
              const exempt = relT[0] !== 'src' || (tc === 'J06' && relT[0] === '脚本' && relT[1] === 'lib');
              if (!exempt) why = '跨层相对路径绕过 #别名 正门（R-ARCH-05）';
            }
          } else continue; /* 外部包/裸模块不是层间依赖 */
          if (tgt === code) continue;
          specCount++;
          const key = code + '>' + tgt;
          let e = pairMap.get(key);
          if (!e) { e = { s: code, t: tgt, n: 0, tn: 0, bad: 0, why: '' }; pairMap.set(key, e); }
          if (isTest) e.tn++; else e.n++;
          let bad = !!why;
          if (!bad && tgt !== 'B07' && code[0] !== 'I' && code[0] !== 'J' && code !== 'C05') {
            const allowed = allow[code[0]];
            if (allowed && !allowed.includes(tgt[0])) {
              bad = true;
              why = code[0] + ' 域只允许依赖 ' + allowed.join('/') + ' 域';
            }
          }
          if (bad) { e.bad = 1; if (!e.why) e.why = why; }
        }
      }
    }
  }
  const edges = [...pairMap.values()].sort((a, b) => (a.s === b.s ? a.t.localeCompare(b.t) : a.s.localeCompare(b.s)));
  return { edges, layerFiles, fileCount, specCount, testFiles };
}

/* 扇出：按六边形环位由内到外摆成同心环，确定性布局（同源同坐标，产物可复现） */
function layout({ domains, layers, layerFiles }) {
  const rad = (deg) => (deg * Math.PI) / 180;
  const pos = new Map();
  const put = (code, ring, deg) => {
    const r = RING_RADII[ring];
    pos.set(code, { x: CX + r * Math.cos(rad(deg)), y: CY + r * Math.sin(rad(deg)), r: ring });
  };
  const byCode = (a, b) => a.code.localeCompare(b.code);
  const ofRing = (k) => layers.filter((l) => RING_IDX[l.ring] === k).sort(byCode);

  /* 环 0：内核逻辑（纯）——8 层均布 */
  const r0 = ofRing(0);
  r0.forEach((l, i) => put(l.code, 0, -90 + i * 360 / r0.length));

  /* 环 1：端口＋内圈编排＋装配根——把 C05 装配根转到正上方 */
  const r1 = ofRing(1);
  const rot1 = r1.map((l, i) => ({ l, i })).sort((a, b) => a.l.code.localeCompare(b.l.code));
  const at1 = rot1.findIndex((x) => x.l.code === 'C05');
  const order1 = at1 >= 0 ? rot1.slice(at1).concat(rot1.slice(0, at1)) : rot1;
  order1.forEach((x, i) => put(x.l.code, 1, -90 + i * 360 / order1.length));

  /* 环 2：横切能力——8 层均布 */
  const r2 = ofRing(2);
  r2.forEach((l, i) => put(l.code, 2, -90 + i * 360 / r2.length));

  /* 环 3：适配器——上半弧（驱动侧 A/B）＋下半弧（被驱动侧 E/F/G），弧间留 10° 缺口 */
  const r3 = ofRing(3);
  const drive = r3.filter((l) => l.domain === 'A' || l.domain === 'B');
  const driven = r3.filter((l) => ['E', 'F', 'G'].includes(l.domain));
  const span = (arr, ring, center, total) => arr.forEach((l, i) => put(l.code, ring, arr.length === 1 ? center : center - total / 2 + i * total / (arr.length - 1)));
  span(drive, 3, -90, 130);
  span(driven, 3, 90, 210);

  /* 环 4：平台提供（正上小弧）＋开发期/治理（下半大弧） */
  const r4 = ofRing(4);
  const plat = r4.filter((l) => l.ring === '平台提供（不写代码）');
  const dev = r4.filter((l) => l.ring !== '平台提供（不写代码）');
  span(plat, 4, -90, 72);
  span(dev, 4, 90, 250);

  const nodes = layers.map((l) => {
    const p = pos.get(l.code);
    const ring = RING_IDX[l.ring] ?? 4;
    const dom = domains.find((d) => d.letter === l.domain);
    return {
      c: l.code,
      n: l.name,
      d: l.domain,
      dn: dom ? dom.cn : l.domain,
      z: ZONE_OF[l.ring] || 'dev',
      rg: l.ring,
      r: ring,
      rr: RING_NODE_R[ring],
      b: (layerFiles.get(l.code) || 0) > 0 ? 1 : 0,
      x: p ? Math.round(p.x * 10) / 10 : CX,
      y: p ? Math.round(p.y * 10) / 10 : CY,
    };
  });

  /* 域质心：规则底线（域级允许方向）灰虚线的锚点 */
  const dom = domains.map((d) => {
    const ns = nodes.filter((n) => n.d === d.letter);
    const mx = ns.reduce((s, n) => s + n.x, 0) / ns.length;
    const my = ns.reduce((s, n) => s + n.y, 0) / ns.length;
    return { l: d.letter, cn: d.cn, n: d.layers.length, x: Math.round(mx * 10) / 10, y: Math.round(my * 10) / 10 };
  });

  return { nodes, dom };
}

export function dependencyGraphPage({ skeleton, stdFile }) {
  const { domains, layers } = loadLayerMap({ stdFile, skeleton });
  const codes = layers.map((l) => l.code);
  const aliasToCode = new Map();
  const pkg = JSON.parse(fs.readFileSync(path.join(skeleton, 'package.json'), 'utf8'));
  for (const k of Object.keys(pkg.imports || {})) aliasToCode.set(k, k.slice(1).toUpperCase());

  const allow = loadAllowedDomains(skeleton);
  const layerDirs = [];
  for (const d of domains) for (const l of d.layers) if (l.dirName) layerDirs.push({ code: l.code, absDir: path.join(skeleton, d.dir, l.dirName) });

  const { edges, layerFiles, fileCount, specCount, testFiles } = scanImports({ skeleton, layerDirs, codes, aliasToCode, allow });
  const { nodes, dom } = layout({ domains, layers, layerFiles });

  const prodPairs = edges.filter((e) => e.n > 0).length;
  const testOnlyPairs = edges.filter((e) => !e.n && e.tn > 0).length;
  const violations = edges.filter((e) => e.bad).length;

  /* 规则底线（域级）：allowedDomains 里除自域与通配（null）之外的方向 */
  const base = [];
  for (const L of domains.map((d) => d.letter)) {
    const a = allow[L];
    if (!a) continue;
    for (const T of a) if (T !== L) base.push([L, T]);
  }
  const usedPairs = new Set();
  for (const e of edges) usedPairs.add(e.s[0] + '>' + e.t[0]);
  const baseUsed = base.filter(([a, b]) => usedPairs.has(a + '>' + b)).length;

  const edgePayload = edges.map((e) => ({ s: e.s, t: e.t, n: e.n, tn: e.tn, bad: e.bad, why: e.why }));
  const nodeIdx = new Map(nodes.map((n, i) => [n.c, i]));
  for (const e of edges) if (e.bad) { nodes[nodeIdx.get(e.s)].bad = 1; nodes[nodeIdx.get(e.t)].bad = 1; }

  const G = {
    w: W, h: H, cx: CX, cy: CY,
    ringR: RING_RADII,
    zones: ZONES,
    meta: {
      layers: layers.length, domains: domains.length, files: fileCount, tests: testFiles,
      pairs: edges.length, prodPairs, testOnlyPairs, specCount, violations,
      base: base.length, baseUsed,
      allow,
      src: {
        std: 'J_governance/J02_docs/分层标准.md',
        gate: 'J_governance/J03_rules/门禁/检查依赖方向.mjs',
        imports: 'package.json imports（imports-map 生成器投影）',
        gen: 'J_governance/J10_console/src/views/dependency-graph-page.mjs',
      },
    },
    nodes, dom, base, edges: edgePayload,
  };

  /* 静态说明与明细表（无 JS 也能核对；画布只是同一份数据的图形投影） */
  const nameOf = new Map(nodes.map((n) => [n.c, n.n]));
  const edgeRows = edges
    .map((e) => `<tr><td><code>${esc(e.s)}</code> ${esc(nameOf.get(e.s) || '')}</td><td><code>${esc(e.t)}</code> ${esc(nameOf.get(e.t) || '')}</td><td>${e.n}</td><td>${e.tn}</td><td>${e.n > 0 ? '生产' : '仅测试'}</td><td>${e.bad ? '<b class="depg__bad">越界</b>：' + esc(e.why) : '合规'}</td></tr>`)
    .join('\n');
  const allowRows = domains
    .map((d) => {
      const a = allow[d.letter];
      const used = [...usedPairs].filter((p) => p[0] === d.letter).map((p) => p[2]);
      const allowedText = a === null ? '任意域（开发期，可读任意层）' : a.map((x) => x + ' 域').join('、');
      const usedText = used.length ? [...new Set(used)].join('、') + ' 域' : '（暂未用到）';
      const unusedText = a === null ? '—' : a.filter((x) => x !== d.letter && !used.includes(x)).map((x) => x + ' 域').join('、') || '无（除本域外全用到）';
      return `<tr><td><code>${esc(d.letter)}</code> ${esc(d.cn)}域</td><td>${esc(allowedText)}</td><td>${esc(usedText)}</td><td>${a === null ? '—' : esc(unusedText)}</td></tr>`;
    })
    .join('\n');

  const zoneLegend = Object.entries(ZONES)
    .map(([k, z]) => `<span class="depg__chip"><i class="depg__dot" style="background:var(${z.v})"></i>${esc(z.label)}</span>`)
    .join('');

  const html = `<div class="page depg">
  <div class="page__head">
    <h1>依赖关系 · 实况图 <small>10 域 · ${layers.length} 层 · 由生成器投影，不手绘</small></h1>
    <p>实况＝扫描每层源码里的真实 import（<code>#层码</code> 别名＋跨层相对路径，与门禁 <code>检查依赖方向.mjs</code> 同语义）；底线＝同一门禁脚本里的域级允许白名单。不新增任何登记文件：仓库怎么变，图就怎么变。</p>
  </div>

  <div class="depg__legend" aria-label="图例">${zoneLegend}</div>
  <div class="depg__legend depg__legend--edges">
    <span class="depg__chip"><i class="depg__line depg__line--solid"></i>实况 import（合规）</span>
    <span class="depg__chip"><i class="depg__line depg__line--dash"></i>仅测试 import</span>
    <span class="depg__chip"><i class="depg__line depg__line--ghost"></i>规则允许但未用到（域级）</span>
    <span class="depg__chip"><i class="depg__line depg__line--bad"></i>越界（红闪）</span>
    <span class="depg__chip"><i class="depg__dot depg__dot--hollow"></i>仅层卡（未实现）</span>
  </div>

  <div class="depg__controls">
    <label class="depg__ctl"><input type="checkbox" id="dep-base" checked> 显示规则底线</label>
    <label class="depg__ctl"><input type="checkbox" id="dep-move" checked> 粒子流动</label>
    <button type="button" class="depg__btn" id="dep-reset">重置高亮</button>
    <span class="depg__hint">悬停看层名 · 点击某层钉住看它的依赖与被依赖</span>
  </div>

  <div class="depg__main">
    <div class="depg__canvas-wrap">
      <canvas id="dep-canvas" role="img" aria-label="分层依赖关系实况图：10 域 ${layers.length} 层按六边形环位同心排布，连线为源码里真实存在的跨层 import，背景灰虚线为门禁允许的域级依赖方向。明细见下方表格。"></canvas>
      <div class="depg__tip" id="dep-tip" hidden></div>
    </div>
    <aside class="depg__side" id="dep-side" aria-live="polite"></aside>
  </div>

  <details class="depg__audit">
    <summary>实况依赖明细（${edges.length} 对层、${specCount} 处跨层 import 语句）</summary>
    <div class="table-wrap"><table>
      <thead><tr><th>依赖方（import 发出）</th><th>被依赖方</th><th>生产次数</th><th>测试次数</th><th>类别</th><th>规则判定</th></tr></thead>
      <tbody>${edgeRows || '<tr><td colspan="6">暂无跨层 import</td></tr>'}</tbody>
    </table></div>
  </details>

  <details class="depg__audit">
    <summary>规则底线：门禁允许的域级方向（${base.length} 条，已用到 ${baseUsed} 条）</summary>
    <div class="table-wrap"><table>
      <thead><tr><th>域</th><th>门禁白名单允许依赖</th><th>实况已用到</th><th>允许但未用到</th></tr></thead>
      <tbody>${allowRows}</tbody>
    </table></div>
    <p class="su__note">白名单原样读自 <code>检查依赖方向.mjs</code> 的 <code>allowedDomains</code>（唯一源）；另有特例：C05 装配根允许认识所有层、B07 协议契约可被任何域引用——它们不画进灰虚线，判定时按门禁同口径放行。</p>
  </details>

  <p class="su__note">口径：① 节点＝分层标准层表 83 层，位置按 §三·二 六边形环位由内到外同心排布；② 边＝源码里真实存在的跨层 import（同层内部 import 不算边；外部包不算层间边；absorbed/dist 等跳过清单与门禁一致）；③ 判定＝门禁 <code>allowedDomains</code> 白名单＋入口封装（跨层相对路径绕过 <code>#别名</code> 判越界）；④ 越界 ${violations} 处。</p>
</div>
<script>window.__DEPGRAPH__=${JSON.stringify(G).replace(/</g, '\\u003c')};</script>
<script>${CLIENT_JS}</script>`;

  return html;
}

/* 端上脚本：零依赖 canvas 渲染。刻意不用模板字面量（免去在生成器里转义）。 */
const CLIENT_JS = `(function () {
  var G = window.__DEPGRAPH__;
  if (!G) return;
  var cv = document.getElementById('dep-canvas');
  var tip = document.getElementById('dep-tip');
  var side = document.getElementById('dep-side');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var W = G.w, H = G.h, CX = G.cx, CY = G.cy;

  var probe = document.createElement('span');
  probe.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none';
  document.body.appendChild(probe);
  function cvCol(name, fb) {
    probe.style.color = '';
    probe.style.color = 'var(' + name + ')';
    var c = getComputedStyle(probe).color;
    return c && c !== '' ? c : fb;
  }
  function rgba(c, a) {
    var m = String(c).match(/rgba?\\(([^)]+)\\)/);
    if (!m) return c;
    var p = m[1].split(',').map(parseFloat);
    return 'rgba(' + p[0] + ',' + p[1] + ',' + p[2] + ',' + a + ')';
  }
  var C = {
    text1: cvCol('--color-text-primary', 'rgb(20,20,20)'),
    text2: cvCol('--color-text-secondary', 'rgb(85,94,109)'),
    text3: cvCol('--color-text-tertiary', 'rgb(108,119,137)'),
    brand: cvCol('--color-brand-text', 'rgb(23,95,211)'),
    danger: cvCol('--color-danger-text', 'rgb(211,23,23)'),
    hair: cvCol('--color-border-hairline', 'rgb(214,217,222)'),
    surface: cvCol('--color-bg-surface', 'rgb(255,255,255)')
  };
  var ZC = {};
  for (var zk in G.zones) ZC[zk] = cvCol(G.zones[zk].v, 'rgb(108,119,137)');

  var nodes = G.nodes, edges = G.edges;
  var byCode = {};
  for (var i = 0; i < nodes.length; i++) {
    var n0 = nodes[i]; n0.i = i; n0.out = []; n0.inn = []; byCode[n0.c] = i;
    /* 标签一律朝环外放：外圈层的标签不会压到内一圈的节点 */
    var dx0 = n0.x - CX, dy0 = n0.y - CY, dl0 = Math.hypot(dx0, dy0) || 1, ux0 = dx0 / dl0, uy0 = dy0 / dl0;
    if (uy0 < -0.45) { n0.la = 'center'; n0.lx = n0.x; n0.ly = n0.y - n0.rr - 5; n0.lb = [n0.x - 12, n0.ly - 11, 24, 13]; }
    else if (uy0 > 0.45) { n0.la = 'center'; n0.lx = n0.x; n0.ly = n0.y + n0.rr + 11.5; n0.lb = [n0.x - 12, n0.y + n0.rr + 1, 24, 13]; }
    else if (ux0 > 0) { n0.la = 'left'; n0.lx = n0.x + n0.rr + 4; n0.ly = n0.y; n0.lb = [n0.x + n0.rr, n0.y - 7, 24, 14]; }
    else { n0.la = 'right'; n0.lx = n0.x - n0.rr - 4; n0.ly = n0.y; n0.lb = [n0.x - n0.rr - 24, n0.y - 7, 24, 14]; }
  }
  for (var ei = 0; ei < edges.length; ei++) {
    var e0 = edges[ei]; var a0 = byCode[e0.s], b0 = byCode[e0.t];
    if (a0 === undefined || b0 === undefined) continue;
    e0.a = a0; e0.b = b0; nodes[a0].out.push(e0); nodes[b0].inn.push(e0);
  }

  function curve(ax, ay, bx, by, sameRing) {
    var mx = (ax + bx) / 2, my = (ay + by) / 2;
    var dx = bx - ax, dy = by - ay; var len = Math.hypot(dx, dy) || 1;
    var vx = CX - mx, vy = CY - my; var dc = Math.hypot(vx, vy);
    var k = sameRing ? 0.46 : 0.22;
    var qx = mx + vx * k, qy = my + vy * k;
    if (dc < 20) { var nx = -dy / len, ny = dx / len; qx = mx + nx * len * 0.17; qy = my + ny * len * 0.17; }
    return { x0: ax, y0: ay, x1: bx, y1: by, cx: qx, cy: qy };
  }
  for (var gi = 0; gi < edges.length; gi++) {
    var eg = edges[gi]; var na = nodes[eg.a], nb = nodes[eg.b];
    eg.g = curve(na.x, na.y, nb.x, nb.y, na.r === nb.r);
  }
  var domBy = {};
  for (var di = 0; di < G.dom.length; di++) domBy[G.dom[di].l] = G.dom[di];
  var baseGeo = [];
  for (var bi = 0; bi < G.base.length; bi++) {
    var pa = domBy[G.base[bi][0]], pb = domBy[G.base[bi][1]];
    if (!pa || !pb) continue;
    var bg = curve(pa.x, pa.y, pb.x, pb.y, false); bg.pair = G.base[bi]; baseGeo.push(bg);
  }

  var state = { hover: -1, sel: -1, base: true, move: true, t: 0 };
  var reduced = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  var dpr = 1, vs = 1;
  function resize() {
    var box = cv.parentElement.getBoundingClientRect();
    var cw = Math.max(300, box.width);
    var ch = cw * H / W;
    cv.style.height = Math.round(ch) + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = Math.round(cw * dpr);
    cv.height = Math.round(ch * dpr);
    vs = cv.width / W;
    draw();
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function bpt(g, u) {
    var v = 1 - u;
    return { x: v * v * g.x0 + 2 * v * u * g.cx + u * u * g.x1, y: v * v * g.y0 + 2 * v * u * g.cy + u * u * g.y1 };
  }
  function labelOf(code) {
    for (var i = 0; i < nodes.length; i++) if (nodes[i].c === code) return nodes[i];
    return null;
  }

  function draw() {
    if (!ctx) return;
    var f = state.hover >= 0 ? state.hover : state.sel;
    var conn = null, hlE = null;
    if (f >= 0) {
      conn = {}; conn[f] = 1; hlE = {};
      var fn = nodes[f];
      for (var k1 = 0; k1 < fn.out.length; k1++) { hlE[fn.out[k1].s + '>' + fn.out[k1].t] = 1; conn[fn.out[k1].b] = 1; }
      for (var k2 = 0; k2 < fn.inn.length; k2++) { hlE[fn.inn[k2].s + '>' + fn.inn[k2].t] = 1; conn[fn.inn[k2].a] = 1; }
    }
    ctx.setTransform(vs, 0, 0, vs, 0, 0);
    ctx.clearRect(0, 0, W, H);

    /* 同心环导轨 */
    ctx.lineWidth = 1; ctx.setLineDash([2, 6]);
    for (var r = 0; r < G.ringR.length; r++) {
      ctx.beginPath(); ctx.arc(CX, CY, G.ringR[r], 0, Math.PI * 2);
      ctx.strokeStyle = rgba(C.text3, 0.16); ctx.stroke();
    }
    ctx.setLineDash([]);

    /* 规则底线：域级允许方向（灰虚线） */
    if (state.base) {
      ctx.lineWidth = 1.1; ctx.setLineDash([2, 6]);
      for (var b1 = 0; b1 < baseGeo.length; b1++) {
        var bgg = baseGeo[b1];
        var used = false;
        for (var q = 0; q < edges.length; q++) if (edges[q].s[0] === bgg.pair[0] && edges[q].t[0] === bgg.pair[1]) { used = true; break; }
        ctx.beginPath(); ctx.moveTo(bgg.x0, bgg.y0); ctx.quadraticCurveTo(bgg.cx, bgg.cy, bgg.x1, bgg.y1);
        ctx.strokeStyle = rgba(C.text3, used ? (f >= 0 ? 0.10 : 0.22) : (f >= 0 ? 0.05 : 0.11));
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    /* 实况依赖边 */
    for (var e1 = 0; e1 < edges.length; e1++) {
      var e = edges[e1]; var g = e.g; if (!g) continue;
      var testOnly = !e.n && e.tn > 0;
      var hl = f < 0 || hlE[e.s + '>' + e.t];
      var col = e.bad ? C.danger : (testOnly ? C.text3 : C.brand);
      var pulse = e.bad ? 0.62 + 0.36 * Math.sin(state.t * 6) : 0.5;
      var al = hl ? pulse : pulse * 0.12;
      var lw = (e.bad ? 1.9 : 1.1 + Math.min(e.n + e.tn, 6) * 0.34) * (hl ? 1 : 0.7);
      ctx.beginPath(); ctx.moveTo(g.x0, g.y0); ctx.quadraticCurveTo(g.cx, g.cy, g.x1, g.y1);
      ctx.strokeStyle = rgba(col, al); ctx.lineWidth = lw;
      if (testOnly) ctx.setLineDash([3, 4]);
      ctx.stroke(); ctx.setLineDash([]);
    }

    /* 粒子：沿边从「依赖方」流到「被依赖方」 */
    if (state.move && !reduced) {
      for (var e2 = 0; e2 < edges.length; e2++) {
        var e3 = edges[e2]; var g2 = e3.g; if (!g2) continue;
        var hl2 = f < 0 || hlE[e3.s + '>' + e3.t];
        if (!hl2) continue;
        var cnt = Math.min(3, 1 + Math.floor((e3.n + e3.tn) / 2));
        var spd = 0.09 + 0.028 * Math.min(e3.n + e3.tn, 4);
        var col2 = e3.bad ? C.danger : ((!e3.n && e3.tn > 0) ? C.text3 : C.brand);
        for (var j = 0; j < cnt; j++) {
          var u = (state.t * spd + j / cnt + (e2 * 0.37) % 1) % 1;
          var p = bpt(g2, u);
          ctx.beginPath(); ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); ctx.fillStyle = rgba(col2, 0.20); ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.25, 0, Math.PI * 2); ctx.fillStyle = rgba(col2, 0.95); ctx.fill();
        }
      }
    }

    /* 节点与层码标签 */
    for (var i2 = 0; i2 < nodes.length; i2++) {
      var n = nodes[i2]; var zc = ZC[n.z];
      var active = f < 0 || conn[n.i];
      var isF = n.i === f;
      if (isF) {
        var pr = n.rr + 7 + (state.sel === n.i ? Math.sin(state.t * 3) * 1.1 : 0);
        ctx.beginPath(); ctx.arc(n.x, n.y, pr, 0, Math.PI * 2);
        ctx.strokeStyle = rgba(zc, 0.42); ctx.lineWidth = 2; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(n.x, n.y, n.rr, 0, Math.PI * 2);
      if (n.b) { ctx.fillStyle = rgba(zc, active ? 0.92 : 0.22); ctx.fill(); }
      else { ctx.strokeStyle = rgba(zc, active ? 0.75 : 0.22); ctx.lineWidth = 1.2; ctx.setLineDash([2, 2]); ctx.stroke(); ctx.setLineDash([]); }
      if (n.bad) { ctx.beginPath(); ctx.arc(n.x, n.y, n.rr + 3, 0, Math.PI * 2); ctx.strokeStyle = rgba(C.danger, 0.8); ctx.lineWidth = 1.4; ctx.stroke(); }
      ctx.font = (n.r <= 2 ? '600 10px ' : '500 9.5px ') + 'ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = isF ? C.text1 : (active ? rgba(C.text2, 0.95) : rgba(C.text3, 0.32));
      ctx.textAlign = n.la; ctx.textBaseline = n.la === 'center' ? 'alphabetic' : 'middle';
      ctx.fillText(n.c, n.lx, n.ly);
    }
  }

  /* 命中：圆点或它的层码标签 */
  function pick(p) {
    var best = -1, bd = 1e9;
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var d = Math.hypot(n.x - p.x, n.y - p.y);
      var hitDot = d <= Math.max(13, n.rr + 9);
      var b = n.lb;
      var hitLab = p.x >= b[0] && p.x <= b[0] + b[2] && p.y >= b[1] && p.y <= b[1] + b[3];
      if (hitDot && d < bd) { bd = d; best = i; }
      else if (!hitDot && best === -1 && hitLab) { best = i; }
      else if (!hitDot && hitLab && best >= 0 && Math.hypot(nodes[best].x - p.x, nodes[best].y - p.y) > Math.max(13, nodes[best].rr + 9)) { best = i; }
    }
    return best;
  }
  function loc(ev) {
    var r = cv.getBoundingClientRect();
    var x = (ev.clientX - r.left) / r.width * W;
    var y = (ev.clientY - r.top) / r.height * H;
    return { x: x, y: y };
  }

  function sideHtml() {
    var m = G.meta;
    var s = state.sel >= 0 ? nodes[state.sel] : null;
    if (!s) {
      var pct = m.pairs ? Math.round(m.baseUsed / m.base * 100) : 0;
      return '<h3>实况概览</h3>' +
        '<div class="depg__kpi">' +
        '<div><b>' + m.layers + '</b><span>层 / ' + m.domains + ' 域</span></div>' +
        '<div><b>' + m.pairs + '</b><span>对实况依赖</span></div>' +
        '<div><b class="' + (m.violations ? 'depg__bad' : '') + '">' + m.violations + '</b><span>处越界</span></div>' +
        '</div>' +
        '<p class="depg__p">扫描 ' + m.files + ' 个源文件（含 ' + m.tests + ' 个测试），跨层 import 语句 ' + m.specCount + ' 处 → 聚合为 ' + m.pairs + ' 对层依赖：生产 ' + m.prodPairs + ' 对 · 仅测试 ' + m.testOnlyPairs + ' 对。</p>' +
        '<p class="depg__p">规则底线（门禁白名单，域级）共 ' + m.base + ' 条方向，实况已用到 ' + m.baseUsed + ' 条（' + pct + '%）。</p>' +
        '<p class="depg__p depg__muted">点任意层：看它依赖谁、被谁依赖、规则允许它依赖哪些域。</p>';
    }
    var allow = m.allow, L = s.d[0];
    var allowText;
    if (s.c === 'C05') allowText = '任意层（装配根特例）';
    else if (L === 'I' || L === 'J') allowText = '任意域（开发期，可读任意层）';
    else allowText = (allow[L] || []).map(function (x) { return x + ' 域'; }).join('、');
    function list(arr, dir) {
      if (!arr.length) return '<p class="depg__p depg__muted">暂无</p>';
      return '<ul class="depg__list">' + arr.map(function (e) {
        var other = dir === 'out' ? e.t : e.s; var o = labelOf(other);
        var tag = (!e.n && e.tn > 0) ? '<em class="depg__tag">仅测试</em>' : '';
        var bad = e.bad ? ' <b class="depg__bad">越界</b>' : '';
        return '<li' + (e.bad ? ' class="depg__bad"' : '') + '><code>' + esc(other) + '</code> ' + esc(o ? o.n : '') + ' <span class="depg__n">×' + (e.n + e.tn) + '</span>' + tag + bad + '</li>';
      }).join('') + '</ul>';
    }
    return '<h3><code>' + esc(s.c) + '</code> ' + esc(s.n) + '</h3>' +
      '<p class="depg__p depg__muted">' + esc(s.dn) + '域 · ' + esc(s.rg) + (s.b ? '' : ' · 仅层卡（未实现）') + '</p>' +
      '<p class="depg__p"><b>规则允许依赖的域</b>：' + esc(allowText) + '</p>' +
      '<p class="depg__p"><b>它依赖谁</b>（' + s.out.length + ' 对）</p>' + list(s.out, 'out') +
      '<p class="depg__p"><b>谁依赖它</b>（' + s.inn.length + ' 对）</p>' + list(s.inn, 'in');
  }
  function renderSide() { if (side) side.innerHTML = sideHtml(); }

  function showTip(i, ev) {
    if (!tip) return;
    if (i < 0) { tip.hidden = true; return; }
    var n = nodes[i];
    tip.innerHTML = '<b>' + esc(n.c) + '</b> ' + esc(n.n) + '<span>' + esc(n.dn) + '域 · ' + esc(n.rg) + ' · 出 ' + n.out.length + ' 入 ' + n.inn.length + '</span>';
    tip.hidden = false;
    var wrap = cv.parentElement.getBoundingClientRect();
    var x = ev.clientX - wrap.left + 14, y = ev.clientY - wrap.top + 14;
    if (x + 230 > wrap.width) x = Math.max(4, x - 260);
    if (y + 70 > wrap.height) y = Math.max(4, y - 74);
    tip.style.left = x + 'px'; tip.style.top = y + 'px';
  }

  cv.addEventListener('mousemove', function (ev) {
    var i = pick(loc(ev));
    if (state.hover !== i) { state.hover = i; cv.style.cursor = i >= 0 ? 'pointer' : 'default'; if (reduced) draw(); }
    showTip(i, ev);
  });
  cv.addEventListener('mouseleave', function () { state.hover = -1; if (tip) tip.hidden = true; if (reduced) draw(); });
  cv.addEventListener('click', function (ev) {
    var i = pick(loc(ev));
    state.sel = (i === state.sel) ? -1 : i;
    renderSide();
    if (reduced) draw();
  });

  var cbBase = document.getElementById('dep-base');
  var cbMove = document.getElementById('dep-move');
  var btnReset = document.getElementById('dep-reset');
  if (cbBase) cbBase.addEventListener('change', function () { state.base = cbBase.checked; if (reduced) draw(); });
  if (cbMove) cbMove.addEventListener('change', function () { state.move = cbMove.checked; });
  if (btnReset) btnReset.addEventListener('click', function () { state.sel = -1; state.hover = -1; if (tip) tip.hidden = true; renderSide(); if (reduced) draw(); });

  renderSide();
  var last = 0, raf = 0;
  function frame(ts) {
    var dt = Math.min(0.05, ((ts - last) || 16) / 1000); last = ts;
    if (state.move) state.t += dt;
    draw();
    raf = requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize);
  resize();
  if (reduced) draw(); else { last = performance.now(); raf = requestAnimationFrame(frame); }
})();`;