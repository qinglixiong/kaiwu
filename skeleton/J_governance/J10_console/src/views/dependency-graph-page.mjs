/* 依赖关系 · 楼层实况图（生成视图）：实况＝扫描每层源码里的真实 import；底线＝门禁脚本里的域级白名单。
   版式＝楼层式分层图：上下七层（5F 驱动侧 → 4F 编排 → 3F 内核 → 2F 横切 → 1F 被驱动侧 → 0F 平台底座 → B1 工程层），
   同层内按层码横排，依赖线整体自上而下流（被驱动适配器指向内核的少量线属依赖倒置，正常姿势）。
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
const W = 900;
const BOX_W = 52, BOX_H = 34, GAP = 4, PAD_L = 88, PAD_R = 12;
const ROW_GAP = 18, FLOOR_PAD = 8, FLOOR_GAP = 14;

const ZONES = {
  core: { label: '内圈 · 编排 / 内核 / 端口 / 装配根', v: '--color-blue-600' },
  inner: { label: '内圈 · 编排 / 内核 / 端口 / 装配根', v: '--color-blue-600' },
  cross: { label: '横切能力', v: '--color-amber-600' },
  adapter: { label: '适配器（驱动侧 / 被驱动侧）', v: '--color-neutral-500' },
  dev: { label: '平台底座 · 工程层（不参与运行时）', v: '--color-neutral-400' },
};
const ZONE_LEGEND = [
  ['--color-neutral-500', '驱动侧 / 被驱动侧适配器'],
  ['--color-blue-600', '内圈：编排 · 内核 · 端口 · 装配根'],
  ['--color-amber-600', '横切能力'],
  ['--color-neutral-400', '平台底座 · 工程层（不参与运行时）'],
];

/* 楼层定义：自上而下。rows 里是层码，顺序即横排顺序；所有 83 层必须恰好出现一次（构建期校验）。 */
const FLOORS = [
  { key: 'drive', floor: '5F', title: '驱动侧适配器', sub: '谁在调用系统', zone: 'adapter',
    rows: [['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08', 'A09', 'A10', 'B03', 'B05', 'B06', 'B07']] },
  { key: 'inner', floor: '4F', title: '内圈编排', sub: '应用编排', zone: 'inner',
    rows: [['C01', 'C02', 'C03', 'C04', 'C05']] },
  { key: 'core', floor: '3F', title: '内核逻辑（纯）', sub: '领域核心', zone: 'core',
    rows: [['D01', 'D02', 'D03', 'D04', 'D05', 'D06', 'D07', 'D08', 'D09']] },
  { key: 'cross', floor: '2F', title: '横切能力', sub: '公共能力', zone: 'cross',
    rows: [['H01', 'H02', 'H03', 'H04', 'H05', 'H06', 'H07', 'H08']] },
  { key: 'driven', floor: '1F', title: '被驱动侧适配器', sub: '数据·设施·智能', zone: 'adapter',
    rows: [
      ['E01', 'E02', 'E03', 'E04', 'E05', 'E06', 'E07', 'E08', 'E09'],
      ['F01', 'F02', 'F03', 'F04', 'F05', 'F06', 'F07'],
      ['G01', 'G02', 'G03', 'G04', 'G05', 'G06', 'G07', 'G08', 'G09'],
    ] },
  { key: 'base', floor: '0F', title: '平台底座', sub: '平台提供', zone: 'dev',
    rows: [['B01', 'B02', 'B04', 'I06']] },
  { key: 'eng', floor: 'B1', title: '工程层', sub: '不参与运行时', zone: 'dev', dashed: true,
    rows: [
      ['I01', 'I02', 'I03', 'I04', 'I05', 'I07', 'I08', 'I09'],
      ['J01', 'J02', 'J03', 'J04', 'J05', 'J06', 'J07', 'J08', 'J09', 'J10'],
    ] },
];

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

/* 楼层布局：自上而下逐层排版，确定性坐标（同源同坐标，产物可复现） */
function layout({ domains, layers, layerFiles }) {
  const meta = new Map(layers.map((l) => [l.code, l]));
  const domCn = new Map(domains.map((d) => [d.letter, d.cn]));
  const nodes = [];
  const floors = [];
  let y = 12;
  for (const fd of FLOORS) {
    const top = y;
    y += FLOOR_PAD;
    for (const row of fd.rows) {
      const n = row.length;
      const total = n * BOX_W + (n - 1) * GAP;
      const x0 = PAD_L + Math.max(0, (W - PAD_L - PAD_R - total) / 2);
      const rowTop = y;
      row.forEach((code, i) => {
        const l = meta.get(code);
        if (!l) throw new Error('楼层布局里出现了层表没有的层码：' + code);
        nodes.push({
          c: code,
          n: l.name,
          d: l.domain,
          dn: domCn.get(code[0]) || l.domain,
          z: fd.zone,
          rg: l.ring,
          ft: fd.floor + ' ' + fd.title,
          b: (layerFiles.get(code) || 0) > 0 ? 1 : 0,
          x: Math.round((x0 + i * (BOX_W + GAP)) * 10) / 10,
          y: rowTop,
          w: BOX_W, h: BOX_H,
        });
      });
      y += BOX_H + ROW_GAP;
    }
    y -= ROW_GAP;
    const bottom = y + FLOOR_PAD;
    floors.push({ k: fd.key, f: fd.floor, t: fd.title, s: fd.sub, z: fd.zone, dashed: !!fd.dashed, top, bottom });
    y = bottom + FLOOR_GAP;
  }
  const H = Math.ceil(y - FLOOR_GAP + 12);

  /* 域质心：规则底线（域级允许方向）灰虚线的锚点 */
  const dom = domains.map((d) => {
    const ns = nodes.filter((n) => n.d === d.letter);
    const mx = ns.reduce((s, n) => s + n.x + n.w / 2, 0) / ns.length;
    const my = ns.reduce((s, n) => s + n.y + n.h / 2, 0) / ns.length;
    return { l: d.letter, cn: d.cn, n: d.layers.length, x: Math.round(mx * 10) / 10, y: Math.round(my * 10) / 10 };
  });

  return { nodes, dom, floors, h: H };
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
  const { nodes, dom, floors, h: H } = layout({ domains, layers, layerFiles });

  /* 楼层定义必须恰好覆盖层表全部层（防止层表改动后新层漏进楼层） */
  const placed = new Set(nodes.map((n) => n.c));
  const missing = codes.filter((c) => !placed.has(c));
  if (missing.length) throw new Error('楼层布局漏了这些层：' + missing.join('、'));

  const prodPairs = edges.filter((e) => e.n > 0).length;
  const testOnlyPairs = edges.filter((e) => !e.n && e.tn > 0).length;
  const violations = edges.filter((e) => e.bad).length;
  const builtCount = nodes.filter((n) => n.b).length;

  /* 规则底线（域级）：allowedDomains 里除自域与通配（null）之外的方向 */
  const base = [];
  for (const L of domains.map((d) => d.letter)) {
    const a = allow[L];
    if (!a) continue;
    for (const T of a) if (T !== L) base.push([L, T]);
  }
  const prodDomPairs = [...new Set(edges.filter((e) => e.n > 0).map((e) => e.s[0] + '>' + e.t[0]))];
  const usedBase = base.filter(([a, b]) => prodDomPairs.includes(a + '>' + b));
  const unusedBase = base.filter(([a, b]) => !prodDomPairs.includes(a + '>' + b));

  const nodeIdx = new Map(nodes.map((n, i) => [n.c, i]));
  const edgePayload = edges.map((e) => ({ s: e.s, t: e.t, n: e.n, tn: e.tn, bad: e.bad, why: e.why }));
  for (const e of edges) if (e.bad) { nodes[nodeIdx.get(e.s)].bad = 1; nodes[nodeIdx.get(e.t)].bad = 1; }

  const G = {
    w: W, h: H,
    zones: ZONES,
    meta: {
      layers: layers.length, domains: domains.length, files: fileCount, tests: testFiles,
      pairs: edges.length, prodPairs, testOnlyPairs, specCount, violations, builtCount,
      base: base.length, baseUsed: usedBase.length,
      allow,
    },
    nodes, dom, floors, base, edges: edgePayload,
  };

  /* 结论（看图画不出来的话，用文字给结论；数字全部从同一份数据算出来） */
  const verdictOk = violations === 0;
  const badList = edges.filter((e) => e.bad).map((e) => e.s + '→' + e.t + '（' + e.why + '）').join('；');
  const facts = [
    '扫描 ' + fileCount + ' 个源文件（含 ' + testFiles + ' 个测试）：跨层 import 语句 ' + specCount + ' 处 → 聚成 ' + edges.length + ' 对层依赖，其中生产 ' + prodPairs + ' 对、仅测试 ' + testOnlyPairs + ' 对（画布默认只画生产，可勾选「仅测试依赖」）。',
    verdictOk
      ? '越界 0 处：所有跨层引用都落在门禁 allowedDomains 白名单允许的方向里。'
      : '越界 ' + violations + ' 处（红闪线）：' + badList + '。',
    '门禁允许的 ' + base.length + ' 条域级方向里，实况已用到 ' + usedBase.length + ' 条：' + (usedBase.map((p) => p.join('→')).join('、') || '无') + '；还没用到 ' + unusedBase.length + ' 条：' + (unusedBase.map((p) => p.join('→')).join('、') || '无') + '。',
    layers.length + ' 层里有代码的 ' + builtCount + ' 层、仅层卡（还没盖的楼层，空心虚线框）' + (layers.length - builtCount) + ' 层。',
  ];

  const nameOf = new Map(nodes.map((n) => [n.c, n.n]));
  const floorOf = new Map(nodes.map((n) => [n.c, n.ft]));
  const edgeRows = edges
    .map((e) => '<tr><td><code>' + esc(e.s) + '</code> ' + esc(nameOf.get(e.s) || '') + '<br><span class="depg__muted">' + esc(floorOf.get(e.s) || '') + '</span></td><td><code>' + esc(e.t) + '</code> ' + esc(nameOf.get(e.t) || '') + '<br><span class="depg__muted">' + esc(floorOf.get(e.t) || '') + '</span></td><td>' + e.n + '</td><td>' + e.tn + '</td><td>' + (e.n > 0 ? '生产' : '仅测试') + '</td><td>' + (e.bad ? '<b class="depg__bad">越界</b>：' + esc(e.why) : '合规') + '</td></tr>')
    .join('\n');
  const allowRows = domains
    .map((d) => {
      const a = allow[d.letter];
      const used = prodDomPairs.filter((p) => p[0] === d.letter).map((p) => p[2]);
      const allowedText = a === null ? '任意域（开发期，可读任意层）' : a.map((x) => x + ' 域').join('、');
      const usedText = used.length ? [...new Set(used)].join('、') + ' 域' : '（暂未用到）';
      const unusedText = a === null ? '—' : a.filter((x) => x !== d.letter && !used.includes(x)).map((x) => x + ' 域').join('、') || '无（除本域外全用到）';
      return '<tr><td><code>' + esc(d.letter) + '</code> ' + esc(d.cn) + '域</td><td>' + esc(allowedText) + '</td><td>' + esc(usedText) + '</td><td>' + (a === null ? '—' : esc(unusedText)) + '</td></tr>';
    })
    .join('\n');

  const DOM_COLOR = { A: '--color-neutral-500', B: '--color-neutral-500', C: '--color-blue-600', D: '--color-blue-600', E: '--color-neutral-500', F: '--color-neutral-500', G: '--color-neutral-500', H: '--color-amber-600', I: '--color-neutral-400', J: '--color-neutral-400' };
  const domChips = domains.map((d) => '<button type="button" class="depg__dom" data-d="' + d.letter + '"><i class="depg__dot" style="background:var(' + (DOM_COLOR[d.letter] || '--color-neutral-500') + ')"></i>' + d.letter + ' ' + esc(d.cn) + '</button>').join('');

  const zoneLegend = ZONE_LEGEND
    .map(([v, label]) => '<span class="depg__chip"><i class="depg__dot" style="background:var(' + v + ')"></i>' + esc(label) + '</span>')
    .join('');

  const html = `<div class="page depg">
  <div class="page__head">
    <h1>依赖关系 · 楼层实况图 <small>10 域 · ${layers.length} 层 · 由生成器投影，不手绘</small></h1>
    <p>按「楼层」自上而下排：上面是主动发起，下面是被调用的底座；方块＝一层，带箭头实线＝源码里真实存在的跨层 import（粒子朝被依赖方流动）。不新增任何登记文件：仓库怎么变，图就怎么变。</p>
  </div>

  <div class="depg__verdict" data-s="${verdictOk ? 'ok' : 'fail'}">
    <b>${verdictOk ? '分层秩序成立 · 越界 0 处' : '发现 ' + violations + ' 处越界'}</b>
    <ul class="depg__facts">${facts.map((f) => '<li>' + esc(f) + '</li>').join('')}</ul>
  </div>

  <div class="depg__legend" aria-label="图例">${zoneLegend}</div>
  <div class="depg__legend depg__legend--edges">
    <span class="depg__chip"><i class="depg__line depg__line--solid"></i>实况 import（生产；向下调用为主色，箭头指向被依赖方）</span>
    <span class="depg__chip"><i class="depg__line depg__line--up"></i>向上依赖（依赖倒置 / 工程引用，属正常）</span>
    <span class="depg__chip"><i class="depg__line depg__line--dash"></i>仅测试 import（勾选后显示）</span>
    <span class="depg__chip"><i class="depg__line depg__line--ghost"></i>规则允许但未用到（域级底线）</span>
    <span class="depg__chip"><i class="depg__line depg__line--bad"></i>越界（红闪）</span>
    <span class="depg__chip"><i class="depg__dot depg__dot--hollow"></i>仅层卡（未实现）</span>
  </div>

  <div class="depg__controls">
    <span class="depg__grp">图层</span>
    <label class="depg__ctl"><input type="checkbox" id="dep-floors" checked> 楼层底板</label>
    <label class="depg__ctl"><input type="checkbox" id="dep-prod" checked> 生产依赖</label>
    <label class="depg__ctl"><input type="checkbox" id="dep-tests"> 仅测试依赖</label>
    <label class="depg__ctl"><input type="checkbox" id="dep-base" checked> 规则底线</label>
    <label class="depg__ctl"><input type="checkbox" id="dep-move" checked> 粒子流动</label>
    <label class="depg__ctl"><input type="checkbox" id="dep-cross"> 只看跨域依赖</label>
    <button type="button" class="depg__btn" id="dep-reset">重置高亮</button>
    <span class="depg__hint">悬停看层名 · 点击某层钉住看它依赖谁、被谁依赖</span>
  </div>
  <div class="depg__doms" id="dep-doms" role="group" aria-label="按域聚焦（点一下只看这个域）">
    <span class="depg__grp">按域聚焦</span>${domChips}
  </div>

  <div class="depg__main">
    <div class="depg__canvas-wrap">
      <canvas id="dep-canvas" role="img" aria-label="分层依赖关系楼层实况图：10 域 ${layers.length} 层按 5F 驱动侧、4F 编排、3F 内核、2F 横切、1F 被驱动侧、0F 平台底座、B1 工程层自上而下排布；带箭头实线为源码里真实存在的跨层 import，灰虚线为门禁允许但未用到的域级方向。明细见下方表格。"></canvas>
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
    <summary>规则底线：门禁允许的域级方向（${base.length} 条，已用到 ${usedBase.length} 条）</summary>
    <div class="table-wrap"><table>
      <thead><tr><th>域</th><th>门禁白名单允许依赖</th><th>实况已用到（生产）</th><th>允许但未用到</th></tr></thead>
      <tbody>${allowRows}</tbody>
    </table></div>
    <p class="su__note">白名单原样读自 <code>检查依赖方向.mjs</code> 的 <code>allowedDomains</code>（唯一源）；另有特例：C05 装配根允许认识所有层、B07 协议契约可被任何域引用——它们不画进灰虚线，判定时按门禁同口径放行。</p>
  </details>

  <p class="su__note">口径：① 方块＝分层标准层表 ${layers.length} 层，按六边形环位归入七个楼层、同楼层按层码横排；② 箭头线＝源码里真实存在的跨层 import（同层内部 import 不算边；外部包不算层间边；absorbed/dist 等跳过清单与门禁一致），箭头指向被依赖方——1F 被驱动适配器有少量指向 3F 内核的箭头，那是实现端口时的依赖倒置，属正常；③ 判定＝门禁 <code>allowedDomains</code> 白名单＋入口封装（跨层相对路径绕过 <code>#别名</code> 判越界）；④ 越界 ${violations} 处。</p>
</div>
<script>window.__DEPGRAPH__=${JSON.stringify(G).replace(/</g, '\\u003c')};</script>
<script>${CLIENT_JS}</script>`;

  return html;
}

/* 端上脚本：零依赖 canvas 绘制楼层式分层图。刻意不用模板字面量（免去在生成器里转义）。 */
const CLIENT_JS = `(function () {
  var G = window.__DEPGRAPH__;
  if (!G) return;
  var cv = document.getElementById('dep-canvas');
  var tip = document.getElementById('dep-tip');
  var side = document.getElementById('dep-side');
  if (!cv || !cv.getContext) return;
  var ctx = cv.getContext('2d');
  var W = G.w, H = G.h;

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
    warn: cvCol('--color-amber-600', 'rgb(211,142,23)'),
    hair: cvCol('--color-border-hairline', 'rgb(214,217,222)'),
    surface: cvCol('--color-bg-surface', 'rgb(255,255,255)')
  };
  var ZC = {};
  for (var zk in G.zones) ZC[zk] = cvCol(G.zones[zk].v, 'rgb(108,119,137)');

  var nodes = G.nodes, edges = G.edges, floors = G.floors;
  var byCode = {};
  for (var i = 0; i < nodes.length; i++) {
    var n0 = nodes[i]; n0.i = i; n0.out = []; n0.inn = []; byCode[n0.c] = i;
  }
  for (var ei = 0; ei < edges.length; ei++) {
    var e0 = edges[ei]; var a0 = byCode[e0.s], b0 = byCode[e0.t];
    if (a0 === undefined || b0 === undefined) continue;
    e0.a = a0; e0.b = b0; nodes[a0].out.push(e0); nodes[b0].inn.push(e0);
    e0.dir = nodes[b0].y > nodes[a0].y + 1 ? 'down' : (nodes[b0].y < nodes[a0].y - 1 ? 'up' : 'same');
  }

  /* 边的三次贝塞尔几何：不同行→上下走 S 形；同一行→从侧边出发、向上拱一道弧 */
  function edgeGeo(e) {
    var a = nodes[e.a], b = nodes[e.b];
    var axc = a.x + a.w / 2, bxc = b.x + b.w / 2;
    if (b.y > a.y + 1) {
      var y0 = a.y + a.h, dy = b.y - y0;
      return [axc, y0, axc, y0 + dy * 0.45, bxc, b.y - dy * 0.45, bxc, b.y];
    }
    if (b.y < a.y - 1) {
      var y1 = a.y, d2 = y1 - (b.y + b.h);
      return [axc, y1, axc, y1 - d2 * 0.45, bxc, b.y + b.h + d2 * 0.45, bxc, b.y + b.h];
    }
    var goR = bxc > axc;
    var px0 = goR ? a.x + a.w : a.x, px1 = goR ? b.x : b.x + b.w, py = a.y + a.h / 2;
    var dx = Math.abs(px1 - px0), dir = goR ? 1 : -1;
    var arc = 9 + Math.min(26, dx * 0.10);
    return [px0, py, px0 + dir * dx * 0.33, py - arc * 2, px1 - dir * dx * 0.33, py - arc * 2, px1, py];
  }
  for (var gi = 0; gi < edges.length; gi++) {
    var ee = edges[gi], na = nodes[ee.a], nb = nodes[ee.b];
    /* 跨 >=4 层且朝上的长边（如工程层→运行时层）：绕右侧通道走，不穿中央楼层 */
    if (nb.y < na.y - 1 && (na.y - nb.y) > 200) {
      ee.pl = [[na.x + na.w, na.y + na.h / 2], [890, na.y + na.h / 2], [890, 6], [nb.x + nb.w / 2, 6], [nb.x + nb.w / 2, nb.y]];
      ee.g = null;
    } else { ee.g = edgeGeo(ee); ee.pl = null; }
  }

  var domBy = {};
  for (var di = 0; di < G.dom.length; di++) domBy[G.dom[di].l] = G.dom[di];
  var baseGeo = [];
  for (var bi = 0; bi < G.base.length; bi++) {
    var pa = domBy[G.base[bi][0]], pb = domBy[G.base[bi][1]];
    if (!pa || !pb) continue;
    baseGeo.push({ pair: G.base[bi], g: [pa.x, pa.y, pa.x + (pb.x - pa.x) * 0.35, pa.y + (pb.y - pa.y) * 0.35, pb.x - (pb.x - pa.x) * 0.35, pb.y - (pb.y - pa.y) * 0.35, pb.x, pb.y] });
  }

  var state = { hover: -1, sel: -1, floors: true, prod: true, tests: false, base: true, move: true, cross: false, dom: '', t: 0 };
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
    fitNames();
    draw();
  }
  function rrect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fitName(s, maxW) {
    if (ctx.measureText(s).width <= maxW) return s;
    var t = s;
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, t.length - 1);
    return t + '…';
  }
  function fitNames() {
    ctx.font = '400 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    for (var i = 0; i < nodes.length; i++) nodes[i].nm = fitName(nodes[i].n, nodes[i].w - 6);
  }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function ptOn(e, u) {
    if (e.pl) {
      var pl = e.pl, seg = [], tot = 0, k;
      for (k = 1; k < pl.length; k++) { var d = Math.hypot(pl[k][0] - pl[k - 1][0], pl[k][1] - pl[k - 1][1]); seg.push(d); tot += d; }
      var d2 = u * tot;
      for (k = 0; k < seg.length; k++) {
        if (d2 <= seg[k] || k === seg.length - 1) {
          var t = seg[k] ? Math.min(1, d2 / seg[k]) : 0;
          return { x: pl[k][0] + (pl[k + 1][0] - pl[k][0]) * t, y: pl[k][1] + (pl[k + 1][1] - pl[k][1]) * t };
        }
        d2 -= seg[k];
      }
    }
    var g = e.g; var v = 1 - u, v2 = v * v, u2 = u * u;
    return {
      x: v2 * v * g[0] + 3 * v2 * u * g[2] + 3 * v * u2 * g[4] + u2 * u * g[6],
      y: v2 * v * g[1] + 3 * v2 * u * g[3] + 3 * v * u2 * g[5] + u2 * u * g[7]
    };
  }
  function labelOf(code) { for (var i = 0; i < nodes.length; i++) if (nodes[i].c === code) return nodes[i]; return null; }

  function draw() {
    if (!ctx) return;
    var f = state.hover >= 0 ? state.hover : state.sel;
    var conn = null, hlE = null, dim = false;
    if (f >= 0) {
      dim = true; conn = {}; conn[f] = 1; hlE = {};
      var fn = nodes[f];
      for (var k1 = 0; k1 < fn.out.length; k1++) { hlE[fn.out[k1].s + '>' + fn.out[k1].t] = 1; conn[fn.out[k1].b] = 1; }
      for (var k2 = 0; k2 < fn.inn.length; k2++) { hlE[fn.inn[k2].s + '>' + fn.inn[k2].t] = 1; conn[fn.inn[k2].a] = 1; }
    } else if (state.dom) {
      dim = true; conn = {}; hlE = {};
      var df = state.dom;
      for (var m1 = 0; m1 < nodes.length; m1++) if (nodes[m1].d === df) conn[m1] = 1;
      for (var m2 = 0; m2 < edges.length; m2++) {
        var me = edges[m2];
        if (me.s[0] === df || me.t[0] === df) { hlE[me.s + '>' + me.t] = 1; conn[me.a] = 1; conn[me.b] = 1; }
      }
    }
    ctx.setTransform(vs, 0, 0, vs, 0, 0);
    ctx.clearRect(0, 0, W, H);

    /* 楼层带与楼层名牌（图层：楼层底板） */
    if (state.floors) {
      for (var fi = 0; fi < floors.length; fi++) {
        var fl = floors[fi]; var zc = ZC[fl.z];
        rrect(4, fl.top, W - 8, fl.bottom - fl.top, 10);
        ctx.fillStyle = rgba(zc, dim ? 0.025 : 0.045); ctx.fill();
        ctx.lineWidth = 1;
        if (fl.dashed) ctx.setLineDash([4, 4]);
        ctx.strokeStyle = rgba(C.text3, 0.28); ctx.stroke();
        ctx.setLineDash([]);
        ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        ctx.font = '700 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = rgba(C.text1, dim ? 0.55 : 0.92);
        ctx.fillText(fl.f + ' ' + fl.t, 12, fl.top + 20);
        ctx.font = '400 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.fillStyle = rgba(C.text3, dim ? 0.5 : 0.9);
        ctx.fillText(fl.s, 12, fl.top + 32);
      }
    }

    /* 规则底线：域级允许但未用到的方向（灰虚线） */
    if (state.base) {
      ctx.lineWidth = 1; ctx.setLineDash([2, 5]);
      for (var b1 = 0; b1 < baseGeo.length; b1++) {
        var bg = baseGeo[b1]; var used = false;
        for (var q = 0; q < edges.length; q++) if (edges[q].n > 0 && edges[q].s[0] === bg.pair[0] && edges[q].t[0] === bg.pair[1]) { used = true; break; }
        if (used) continue;
        ctx.beginPath(); ctx.moveTo(bg.g[0], bg.g[1]); ctx.bezierCurveTo(bg.g[2], bg.g[3], bg.g[4], bg.g[5], bg.g[6], bg.g[7]);
        ctx.strokeStyle = rgba(C.text3, dim ? 0.05 : 0.16); ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    /* 实况依赖边（带箭头，指向被依赖方） */
    for (var e1 = 0; e1 < edges.length; e1++) {
      var e = edges[e1]; if (!e.g && !e.pl) continue;
      var testOnly = !e.n && e.tn > 0;
      if (testOnly ? !state.tests : !state.prod) continue;
      if (state.cross && e.s[0] === e.t[0]) continue;
      var hl = !dim || hlE[e.s + '>' + e.t];
      var col = e.bad ? C.danger : (testOnly ? C.text3 : (e.dir === 'up' ? C.warn : C.brand));
      var pulse = e.bad ? 0.62 + 0.36 * Math.sin(state.t * 6) : 0.62;
      var al = hl ? pulse : pulse * 0.14;
      var lw = (e.bad ? 2 : (testOnly ? 1 : 1.3 + Math.min(e.n, 5) * 0.28)) * (hl ? 1 : 0.75);
      var endx, endy, tx, ty;
      ctx.beginPath();
      if (e.pl) {
        ctx.moveTo(e.pl[0][0], e.pl[0][1]);
        for (var pk = 1; pk < e.pl.length; pk++) ctx.lineTo(e.pl[pk][0], e.pl[pk][1]);
        endx = e.pl[e.pl.length - 1][0]; endy = e.pl[e.pl.length - 1][1]; tx = 0; ty = 1;
      } else {
        var gg = e.g;
        ctx.moveTo(gg[0], gg[1]); ctx.bezierCurveTo(gg[2], gg[3], gg[4], gg[5], gg[6], gg[7]);
        endx = gg[6]; endy = gg[7]; tx = gg[6] - gg[4]; ty = gg[7] - gg[5];
        var tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = rgba(col, al); ctx.lineWidth = lw;
      if (testOnly) ctx.setLineDash([3, 3]);
      ctx.stroke(); ctx.setLineDash([]);
      var bx = endx - tx * 1.5, by = endy - ty * 1.5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - tx * 6 - ty * 3.4, by - ty * 6 + tx * 3.4);
      ctx.lineTo(bx - tx * 6 + ty * 3.4, by - ty * 6 - tx * 3.4);
      ctx.closePath(); ctx.fillStyle = rgba(col, hl ? 0.95 : 0.2); ctx.fill();
    }

    /* 粒子：沿边从「依赖方」流向「被依赖方」 */
    if (state.move && !reduced) {
      for (var e2 = 0; e2 < edges.length; e2++) {
        var e3 = edges[e2]; if (!e3.g && !e3.pl) continue;
        var tOnly3 = !e3.n && e3.tn > 0;
        if (tOnly3 ? !state.tests : !state.prod) continue;
        if (state.cross && e3.s[0] === e3.t[0]) continue;
        if (dim && !hlE[e3.s + '>' + e3.t]) continue;
        var cnt = Math.min(3, 1 + Math.floor((e3.n + e3.tn) / 2));
        var spd = 0.10 + 0.03 * Math.min(e3.n + e3.tn, 4);
        var col2 = e3.bad ? C.danger : (tOnly3 ? C.text3 : (e3.dir === 'up' ? C.warn : C.brand));
        for (var j = 0; j < cnt; j++) {
          var u = (state.t * spd + j / cnt + (e2 * 0.37) % 1) % 1;
          var p = ptOn(e3, u);
          ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, Math.PI * 2); ctx.fillStyle = rgba(col2, 0.20); ctx.fill();
          ctx.beginPath(); ctx.arc(p.x, p.y, 1.4, 0, Math.PI * 2); ctx.fillStyle = rgba(col2, 0.95); ctx.fill();
        }
      }
    }

    /* 层方块与文字 */
    for (var i2 = 0; i2 < nodes.length; i2++) {
      var n = nodes[i2]; var zc2 = ZC[n.z];
      var active = !dim || conn[n.i];
      var isF = n.i === f;
      rrect(n.x, n.y, n.w, n.h, 7);
      if (n.b) {
        ctx.fillStyle = rgba(zc2, active ? 0.16 : 0.04); ctx.fill();
        ctx.lineWidth = isF ? 2 : 1.2;
        ctx.strokeStyle = n.bad ? rgba(C.danger, active ? 0.95 : 0.3) : rgba(zc2, active ? 0.85 : 0.2);
        ctx.stroke();
      } else {
        ctx.fillStyle = rgba(C.surface, active ? 0.6 : 0.2); ctx.fill();
        ctx.lineWidth = isF ? 1.8 : 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = n.bad ? rgba(C.danger, active ? 0.9 : 0.3) : rgba(zc2, active ? 0.6 : 0.18);
        ctx.stroke(); ctx.setLineDash([]);
      }
      ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = isF ? C.text1 : (active ? rgba(C.text1, 0.92) : rgba(C.text3, 0.45));
      ctx.fillText(n.c, n.x + n.w / 2, n.y + 15);
      ctx.font = '400 8.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = active ? rgba(C.text2, 0.95) : rgba(C.text3, 0.4);
      ctx.fillText(n.nm || n.n, n.x + n.w / 2, n.y + 27);
    }
  }

  function pick(p) {
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      if (p.x >= n.x - 3 && p.x <= n.x + n.w + 3 && p.y >= n.y - 3 && p.y <= n.y + n.h + 3) return i;
    }
    return -1;
  }
  function loc(ev) {
    var r = cv.getBoundingClientRect();
    return { x: (ev.clientX - r.left) / r.width * W, y: (ev.clientY - r.top) / r.height * H };
  }

  function sideHtml() {
    var m = G.meta;
    var s = state.sel >= 0 ? nodes[state.sel] : null;
    if (!s) {
      var pct = m.base ? Math.round(m.baseUsed / m.base * 100) : 0;
      var focusHtml = '';
      if (state.dom) {
        var fdom = domBy[state.dom];
        var fcnt = 0; for (var zz = 0; zz < nodes.length; zz++) if (nodes[zz].d === state.dom) fcnt++;
        focusHtml = '<p class="depg__p"><b>已聚焦：' + esc(state.dom) + ' ' + esc(fdom ? fdom.cn : '') + '域</b>（' + fcnt + ' 层；与它直接相关的层和线已高亮，再点一次域标签或「重置高亮」取消）</p>';
      }
      return '<h3>实况概览</h3>' + focusHtml +
        '<div class="depg__kpi">' +
        '<div><b>' + m.layers + '</b><span>层 / ' + m.domains + ' 域</span></div>' +
        '<div><b>' + m.pairs + '</b><span>对实况依赖</span></div>' +
        '<div><b class="' + (m.violations ? 'depg__bad' : '') + '">' + m.violations + '</b><span>处越界</span></div>' +
        '</div>' +
        '<p class="depg__p">扫描 ' + m.files + ' 个源文件（含 ' + m.tests + ' 个测试），跨层 import 语句 ' + m.specCount + ' 处 → 聚合为 ' + m.pairs + ' 对层依赖：生产 ' + m.prodPairs + ' 对 · 仅测试 ' + m.testOnlyPairs + ' 对。</p>' +
        '<p class="depg__p">规则底线（门禁白名单，域级）共 ' + m.base + ' 条方向，实况已用到 ' + m.baseUsed + ' 条（' + pct + '%）。</p>' +
        '<p class="depg__p depg__muted">点任意层：看它在哪一楼层、依赖谁、被谁依赖、规则允许它依赖哪些域。</p>';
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
      '<p class="depg__p depg__muted">' + esc(s.ft) + ' · ' + esc(s.dn) + '域 · ' + esc(s.rg) + (s.b ? '' : ' · 仅层卡（未实现）') + '</p>' +
      '<p class="depg__p"><b>规则允许依赖的域</b>：' + esc(allowText) + '</p>' +
      '<p class="depg__p"><b>它依赖谁</b>（' + s.out.length + ' 对）</p>' + list(s.out, 'out') +
      '<p class="depg__p"><b>谁依赖它</b>（' + s.inn.length + ' 对）</p>' + list(s.inn, 'in');
  }
  function renderSide() { if (side) side.innerHTML = sideHtml(); }

  function showTip(i, ev) {
    if (!tip) return;
    if (i < 0) { tip.hidden = true; return; }
    var n = nodes[i];
    tip.innerHTML = '<b>' + esc(n.c) + '</b> ' + esc(n.n) + '<span>' + esc(n.ft) + ' · ' + esc(n.dn) + '域 · 出 ' + n.out.length + ' 入 ' + n.inn.length + '</span>';
    tip.hidden = false;
    var wrap = cv.parentElement.getBoundingClientRect();
    var x = ev.clientX - wrap.left + 14, y = ev.clientY - wrap.top + 14;
    if (x + 260 > wrap.width) x = Math.max(4, x - 280);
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

  var cbFloors = document.getElementById('dep-floors');
  var cbProd = document.getElementById('dep-prod');
  var cbBase = document.getElementById('dep-base');
  var cbTests = document.getElementById('dep-tests');
  var cbMove = document.getElementById('dep-move');
  var cbCross = document.getElementById('dep-cross');
  var btnReset = document.getElementById('dep-reset');
  var domEl = document.getElementById('dep-doms');
  if (cbFloors) cbFloors.addEventListener('change', function () { state.floors = cbFloors.checked; if (reduced) draw(); });
  if (cbProd) cbProd.addEventListener('change', function () { state.prod = cbProd.checked; if (reduced) draw(); });
  if (cbBase) cbBase.addEventListener('change', function () { state.base = cbBase.checked; if (reduced) draw(); });
  if (cbTests) cbTests.addEventListener('change', function () { state.tests = cbTests.checked; if (reduced) draw(); });
  if (cbMove) cbMove.addEventListener('change', function () { state.move = cbMove.checked; });
  if (cbCross) cbCross.addEventListener('change', function () { state.cross = cbCross.checked; if (reduced) draw(); });
  function syncDomChips() {
    if (!domEl) return;
    var all = domEl.querySelectorAll('.depg__dom');
    for (var i = 0; i < all.length; i++) all[i].classList.toggle('is-on', all[i].getAttribute('data-d') === state.dom);
  }
  if (domEl) domEl.addEventListener('click', function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('.depg__dom') : null;
    if (!b) return;
    var L = b.getAttribute('data-d');
    state.dom = state.dom === L ? '' : L;
    syncDomChips();
    renderSide();
    if (reduced) draw();
  });
  if (btnReset) btnReset.addEventListener('click', function () {
    state.sel = -1; state.hover = -1; state.dom = '';
    syncDomChips();
    if (tip) tip.hidden = true;
    renderSide();
    if (reduced) draw();
  });

  renderSide();
  var last = 0;
  function frame(ts) {
    var dt = Math.min(0.05, ((ts - last) || 16) / 1000); last = ts;
    if (state.move) state.t += dt;
    draw();
    requestAnimationFrame(frame);
  }
  window.addEventListener('resize', resize);
  resize();
  if (reduced) draw(); else { last = performance.now(); requestAnimationFrame(frame); }
})();`;