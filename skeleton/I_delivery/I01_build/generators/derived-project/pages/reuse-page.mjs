/* 复用类别视图：新项目启动（内核/选型/业务三栏）＋状态与类别解读。
   数据唯一源：J02_docs/复用类别.json（投影，不手抄）＋分层标准 §十四 状态词表。
   语义＝换项目时的预期调整量（相对，不是判决）：交付的是成熟整源，业务类现成实现也成熟可用。 */
const CAT = {
  u: { glyph: '内核', label: '内核', verb: '基本不用动', desc: '跨项目稳定的地基：换项目基本不用动，直接沿用' },
  s: { glyph: '选型', label: '选型', verb: '挑一套即可', desc: '已有多套成熟实现：挑一套或加一套即可，业务不动' },
  b: { glyph: '业务', label: '业务', verb: '通常要调', desc: '跟本项目业务关联高：换项目通常要调，但现成实现成熟、直接可用' },
};

export function startupPage({ layerMap, cats }) {
  const cols = ['u', 's', 'b'].map((k) => {
    const layers = layerMap.layers.filter((l) => cats[l.code] === k);
    const items = layers
      .map((l) => `<li><span class="su__code">${l.code}</span><span class="su__name">${l.name}</span></li>`)
      .join('');
    return `<section class="su__col" data-col="${{ u: 'keep', s: 'pick', b: 'write' }[k]}">
      <header><span class="su__glyph cat--${k}">${CAT[k].glyph}</span><b>${CAT[k].verb}</b><span>${layers.length} 层</span></header>
      <p>${CAT[k].desc}</p><ul>${items}</ul></section>`;
  });
  return `<div class="page startup-wrap">
    <h2>新项目启动 · 最小代价清单</h2>
    <p class="su__lead">拿到的是已经在上面长出来的<b>成熟整源</b>，不是空骨架。三栏只说换项目时通常要动多少：左栏内核基本不用动、中栏选型挑一套即可、右栏业务通常要调——但右栏现成实现同样成熟、直接可用。换一套业务零改动是硬验收。</p>
    <div class="startup">${cols.join('')}</div>
    <p class="su__entry"><a href="#/${encodeURIComponent('skeleton/J_governance/J02_docs/~依赖关系图')}" target="_top">看各层之间的依赖关系 · 实况图 →</a></p>
    <p class="su__note">类别唯一源：J02_docs/复用类别.json；判据＝换这一套业务改动行数是否为 0。多源并存（一个应用挂多种存储）属中栏能力，组合契约见 D08 multi-source。</p>
  </div>`;
}

export function legendPage() {
  const states = [
    ['ok', '已实现 · 全绿', '层内与全局门禁都过，可以信这一层'],
    ['fail', '有门禁红', '层内或全局门禁有红，这一层现在不可信'],
    ['todo', '仅层卡', '还没实现，不算债'],
    ['none', '无层内门禁', '已实现未纳管，属治理债'],
  ];
  const cats = Object.entries(CAT).map(([k, v]) =>
    `<div class="lg__row"><span class="lg__glyph cat--${k}" aria-hidden="true">${v.glyph}</span><b>${v.label}</b><span>${v.desc}</span></div>`).join('');
  return `<div class="page">
    <h2>状态与类别解读</h2>
    <p class="su__lead">两个正交维度：成熟度（做没做完、绿不绿，决定能不能信）× 复用类别（换项目时通常要动多少，是相对调整量、不是能不能用的判决）。中文语义＋颜色双线索，不只看颜色。</p>
    <h3>成熟度四态（封闭词表）</h3>
    <div class="lg__rows">${states.map(([s, t, d]) => `<div class="lg__row"><span class="tw__badge" data-s="${s}" aria-hidden="true">A01</span><b>${t}</b><span>${d}</span></div>`).join('')}</div>
    <h3>复用类别三类（封闭词表）</h3>
    <div class="lg__rows">${cats}</div>
    <p class="su__note">徽标无底色＝状态没取到或与产物不一致，不做猜测。类别来自 复用类别.json，视图只投影不改词。类别是相对调整量：业务类≠不能用，现成实现成熟可用，只是换项目通常要调。</p>
  </div>`;
}