/* scaffold-master 内化演示 · 酷炫可视化（GSAP 驱动，数据取自真实内核）。
   六图：PermissionTrace 权限链路 / MenuStarMap 菜单星图 / PostLadder 岗位阶梯 /
        DictSwatchbook 字典色板 / GeneratorPipeline 生成管线 / NeuralNet 决策神经网络。
   GSAP 仅在此表现层（CDN），D09 内核禁 gsap。 */

const G = () => window.gsap;
const SVGNS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(SVGNS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
const CAT = ['#236de9', '#58a021', '#5b4597', '#7a5a16', '#94384c'];

async function pageViz(c) {
  c.innerHTML = pageHead('酷炫图谱', '用 GSAP 把 RBAC 权限、菜单、岗位、字典、代码生成与数据范围决策可视化。数据全部来自后端 D09 内核。') + `
  <div class="viz-hero" id="heroNet"><canvas id="netCanvas" style="width:100%;height:100%"></canvas>
    <div style="position:absolute;left:24px;top:20px;color:#fff"><div class="eyebrow" style="color:#82dd2d">DATA SCOPE ENGINE</div><div style="font-size:22px;font-weight:700;margin-top:4px">数据范围决策神经网络</div><div style="font-size:12px;color:#99a2a5;margin-top:4px">用户 → 角色 → 数据范围 → 行过滤，脉冲实时演示裁决路径</div></div>
  </div>
  <div class="chart-grid" style="margin-top:16px">
    <div class="viz-card"><h3>权限链路追踪</h3><div class="vd">用户 → 角色 → 菜单 → 权限码</div><div id="vTrace"></div></div>
    <div class="viz-card"><h3>菜单星图</h3><div class="vd">目录 / 菜单 / 按钮的星座拓扑</div><div id="vStar"></div></div>
    <div class="viz-card"><h3>岗位阶梯</h3><div class="vd">按排序的岗位层级</div><div id="vLadder"></div></div>
    <div class="viz-card"><h3>字典色板</h3><div class="vd">字典色调样本册</div><div id="vSwatch"></div></div>
    <div class="viz-card" style="grid-column:1/-1"><h3>代码生成管线</h3><div class="vd">一张表 → 7 个文件的生成流水线</div><div id="vPipe"></div></div>
  </div>`;
  const [nav, rolesRes, postsRes, dictRes, genRes] = await Promise.all([
    api('/nav'), api('/roles').catch(() => ({ roles: [] })), api('/posts').catch(() => ({ posts: [] })),
    api('/dict/types').catch(() => ({ types: [] })), api('/tool/gen/tables').catch(() => ({ tables: [] })),
  ]);
  renderNeuralNet($('#netCanvas'), nav);
  renderPermissionTrace($('#vTrace'), nav, rolesRes.roles);
  renderMenuStarMap($('#vStar'), nav.nav);
  renderPostLadder($('#vLadder'), postsRes.posts);
  renderDictSwatchbook($('#vSwatch'), dictRes.types);
  renderGeneratorPipeline($('#vPipe'), genRes.tables);
}

/* ── 神经网络（canvas + GSAP 脉冲）── */
function renderNeuralNet(canvas, nav) {
  const ctx = canvas.getContext('2d');
  const resize = () => { canvas.width = canvas.clientWidth * devicePixelRatio; canvas.height = canvas.clientHeight * devicePixelRatio; };
  resize();
  const W = () => canvas.width, H = () => canvas.height;
  const layers = [
    { label: '用户', n: Math.max(3, nav.perms.length > 0 ? 5 : 3) },
    { label: '角色', n: 4 },
    { label: '数据范围', n: 5 },
    { label: '可见行', n: 6 },
  ];
  const nodes = [];
  layers.forEach((L, li) => {
    for (let i = 0; i < L.n; i++) nodes.push({ layer: li, idx: i, x: (li + 0.5) / layers.length, y: (i + 0.5) / L.n, r: 0 });
  });
  const edges = [];
  nodes.forEach((a) => nodes.filter((b) => b.layer === a.layer + 1).forEach((b) => { if (Math.random() > 0.35) edges.push([a, b]); }));
  const pulses = edges.map((e) => ({ e, t: Math.random(), speed: 0.004 + Math.random() * 0.006 }));
  const draw = () => {
    ctx.clearRect(0, 0, W(), H());
    const px = (n) => n.x * W(), py = (n) => 60 * devicePixelRatio + n.y * (H() - 90 * devicePixelRatio);
    edges.forEach(([a, b]) => { ctx.strokeStyle = 'rgba(255,255,255,.07)'; ctx.lineWidth = devicePixelRatio; ctx.beginPath(); ctx.moveTo(px(a), py(a)); ctx.lineTo(px(b), py(b)); ctx.stroke(); });
    pulses.forEach((p) => {
      p.t += p.speed; if (p.t > 1) p.t = 0;
      const [a, b] = p.e; const x = px(a) + (px(b) - px(a)) * p.t, y = py(a) + (py(b) - py(a)) * p.t;
      const grad = ctx.createRadialGradient(x, y, 0, x, y, 8 * devicePixelRatio);
      grad.addColorStop(0, 'rgba(130,221,45,.9)'); grad.addColorStop(1, 'rgba(130,221,45,0)');
      ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, 8 * devicePixelRatio, 0, 7); ctx.fill();
    });
    nodes.forEach((n) => {
      const x = px(n), y = py(n), r = (5 + n.r * 4) * devicePixelRatio;
      ctx.fillStyle = n.layer === 2 ? '#82dd2d' : n.layer === 0 ? '#236de9' : 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(130,221,45,.3)'; ctx.lineWidth = devicePixelRatio; ctx.beginPath(); ctx.arc(x, y, r + 4 * devicePixelRatio, 0, 7); ctx.stroke();
    });
    ctx.fillStyle = 'rgba(255,255,255,.5)'; ctx.font = `${11 * devicePixelRatio}px sans-serif`; ctx.textAlign = 'center';
    layers.forEach((L, li) => ctx.fillText(L.label, ((li + 0.5) / layers.length) * W(), H() - 16 * devicePixelRatio));
    requestAnimationFrame(draw);
  };
  if (G()) nodes.forEach((n, i) => G().to(n, { r: 1, duration: 0.6, delay: i * 0.03, ease: 'back.out(2)', yoyo: true, repeat: -1, repeatDelay: 1.5 }));
  draw();
}

/* ── 权限链路追踪（SVG 流动路径）── */
function renderPermissionTrace(el, nav, roles) {
  const perms = nav.perms.slice(0, 5);
  const role = roles[0] || { name: '超级管理员' };
  const w = el.clientWidth || 320, h = 200;
  const svg = svgEl('svg', { width: '100%', height: h, viewBox: `0 0 ${w} ${h}` });
  const cols = [
    { x: 40, label: USER?.nickname || '用户', color: '#236de9' },
    { x: w / 2 - 30, label: role.name, color: '#5b4597' },
    { x: w - 50, label: '权限码', color: '#58a021' },
  ];
  const targets = perms.map((p, i) => ({ p, y: 30 + i * 36 }));
  targets.forEach((t) => {
    const path = svgEl('path', { d: `M40 ${h / 2} C ${w / 3} ${h / 2}, ${w / 2} ${t.y}, ${w - 50} ${t.y}`, fill: 'none', stroke: 'rgba(35,109,233,.25)', 'stroke-width': 1.5 });
    svg.appendChild(path);
    const dot = svgEl('circle', { r: 3.5, fill: '#82dd2d' });
    svg.appendChild(dot);
    if (G()) { const len = path.getTotalLength(); const obj = { t: 0 }; G().to(obj, { t: 1, duration: 2, repeat: -1, ease: 'none', delay: Math.random(), onUpdate: () => { const pt = path.getPointAtLength(obj.t * len); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); } }); }
    const txt = svgEl('text', { x: w - 46, y: t.y + 3, 'font-size': 9, fill: '#7e888c', 'font-family': 'monospace' }); txt.textContent = t.p.split(':').slice(-1)[0]; svg.appendChild(txt);
  });
  cols.forEach((c) => {
    const g = svgEl('g'); const rect = svgEl('rect', { x: c.x - 26, y: h / 2 - 14, width: 52, height: 28, rx: 8, fill: c.color, opacity: 0.9 });
    const tx = svgEl('text', { x: c.x, y: h / 2 + 3, 'font-size': 9, fill: '#fff', 'text-anchor': 'middle' }); tx.textContent = c.label.slice(0, 6);
    g.appendChild(rect); g.appendChild(tx); svg.appendChild(g);
    if (G()) G().from(g, { scale: 0, transformOrigin: 'center', duration: 0.5, ease: 'back.out(2)' });
  });
  el.appendChild(svg);
}

/* ── 菜单星图（SVG 星座）── */
function renderMenuStarMap(el, nav) {
  const w = el.clientWidth || 320, h = 220;
  const svg = svgEl('svg', { width: '100%', height: h, viewBox: `0 0 ${w} ${h}` });
  const nodes = [];
  const walk = (ns, depth, parent) => ns.forEach((n, i) => {
    const node = { n, x: 40 + depth * 80 + Math.random() * 20, y: 30 + nodes.length * 26 % (h - 50), depth };
    nodes.push(node);
    if (parent) svg.appendChild(svgEl('line', { x1: parent.x, y1: parent.y, x2: node.x, y2: node.y, stroke: 'rgba(35,109,233,.15)', 'stroke-width': 1 }));
    if (n.children) walk(n.children, depth + 1, node);
  });
  walk(nav, 0, null);
  nodes.forEach((node, i) => {
    const color = CAT[node.depth % CAT.length];
    const star = svgEl('circle', { cx: node.x, cy: node.y, r: node.depth === 0 ? 6 : 4, fill: color });
    const halo = svgEl('circle', { cx: node.x, cy: node.y, r: 10, fill: color, opacity: 0.12 });
    svg.appendChild(halo); svg.appendChild(star);
    if (G()) { G().from(star, { scale: 0, transformOrigin: 'center', duration: 0.5, delay: i * 0.05, ease: 'back.out(3)' }); G().to(halo, { attr: { r: 14 }, opacity: 0.05, duration: 1.5, repeat: -1, yoyo: true, delay: i * 0.1 }); }
  });
  el.appendChild(svg);
}

/* ── 岗位阶梯（SVG 阶梯条）── */
function renderPostLadder(el, posts) {
  const w = el.clientWidth || 320, h = 200;
  const svg = svgEl('svg', { width: '100%', height: h, viewBox: `0 0 ${w} ${h}` });
  const sorted = [...posts].sort((a, b) => a.sort - b.sort);
  const bw = (w - 40) / Math.max(1, sorted.length);
  sorted.forEach((p, i) => {
    const bh = 30 + i * 22, x = 20 + i * bw, y = h - 20 - bh;
    const rect = svgEl('rect', { x: x + 4, y: h - 20, width: bw - 8, height: 0, rx: 6, fill: CAT[i % CAT.length], opacity: 0.85 });
    svg.appendChild(rect);
    const tx = svgEl('text', { x: x + bw / 2, y: h - 6, 'font-size': 9, fill: '#7e888c', 'text-anchor': 'middle' }); tx.textContent = p.name.slice(0, 4); svg.appendChild(tx);
    if (G()) G().to(rect, { attr: { y, height: bh }, duration: 0.7, delay: i * 0.1, ease: 'power3.out' });
    else { rect.setAttribute('y', y); rect.setAttribute('height', bh); }
  });
  el.appendChild(svg);
}

/* ── 字典色板（色块翻牌）── */
const TONE_HEX = { info: '#236de9', purple: '#5b4597', neutral: '#99a2a5', ok: '#58a021', danger: '#e0443b' };
async function renderDictSwatchbook(el, types) {
  const all = [];
  for (const t of types.slice(0, 3)) { const { data } = await api('/dict/data?type=' + encodeURIComponent(t.type)).catch(() => ({ data: [] })); data.forEach((d) => all.push(d)); }
  const swatches = all.slice(0, 12);
  el.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(70px,1fr));gap:10px">${swatches.map((d, i) => `<div class="swatch" style="background:${TONE_HEX[d.tone] || '#ccc'};border-radius:12px;height:64px;display:flex;align-items:flex-end;padding:8px;color:#fff;font-size:11px;font-weight:600;box-shadow:var(--e1)">${esc(d.label)}</div>`).join('')}</div>`;
  if (G()) G().from($$('.swatch', el), { scale: 0, rotationY: 90, duration: 0.5, stagger: 0.06, ease: 'back.out(1.7)' });
}

/* ── 代码生成管线（SVG 流水线）── */
function renderGeneratorPipeline(el, tables) {
  const w = el.clientWidth || 600, h = 150;
  const svg = svgEl('svg', { width: '100%', height: h, viewBox: `0 0 ${w} ${h}` });
  const files = ['entity', 'mapper', 'service', 'controller', 'api.ts', 'index.vue', 'menu.sql'];
  const table = tables[0] || { tableName: 'biz_product', className: 'BizProduct' };
  const srcX = 50, outX = w - 60, midY = h / 2;
  const src = svgEl('rect', { x: srcX - 34, y: midY - 18, width: 68, height: 36, rx: 8, fill: '#236de9' });
  const srcTx = svgEl('text', { x: srcX, y: midY + 3, 'font-size': 9, fill: '#fff', 'text-anchor': 'middle', 'font-family': 'monospace' }); srcTx.textContent = table.tableName;
  svg.appendChild(src); svg.appendChild(srcTx);
  files.forEach((f, i) => {
    const y = 18 + i * 18;
    const path = svgEl('path', { d: `M${srcX + 34} ${midY} C ${w / 2} ${midY}, ${w / 2} ${y}, ${outX - 40} ${y}`, fill: 'none', stroke: 'rgba(88,160,33,.25)', 'stroke-width': 1.5 });
    svg.appendChild(path);
    const box = svgEl('rect', { x: outX - 40, y: y - 8, width: 80, height: 16, rx: 4, fill: '#58a021', opacity: 0.85 });
    const tx = svgEl('text', { x: outX, y: y + 3, 'font-size': 8, fill: '#fff', 'text-anchor': 'middle', 'font-family': 'monospace' }); tx.textContent = f;
    svg.appendChild(box); svg.appendChild(tx);
    const dot = svgEl('circle', { r: 3, fill: '#82dd2d' }); svg.appendChild(dot);
    if (G()) { const len = path.getTotalLength(); const obj = { t: 0 }; G().to(obj, { t: 1, duration: 1.6, repeat: -1, ease: 'none', delay: i * 0.2, onUpdate: () => { const pt = path.getPointAtLength(obj.t * len); dot.setAttribute('cx', pt.x); dot.setAttribute('cy', pt.y); } }); G().from(box, { opacity: 0, x: 20, duration: 0.4, delay: i * 0.1 }); }
  });
  el.appendChild(svg);
}

Object.assign(window, { pageViz });
