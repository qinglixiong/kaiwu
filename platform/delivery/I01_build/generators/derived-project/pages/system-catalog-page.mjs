/* 平台系统总览：把 software-catalog/catalog.json、各项目 project.json、recipes.json 与系统门面投影成一页，
   让决策者一眼看清 5 Domain / 15 System / 83 Component / API / 项目装配、黄金路径配方与平台运营记分卡。
   只读投影：不新增事实来源，数据变了重跑派生构建即可。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

const ENTRY_KEY = 'kaiwu.dev/system-entry';
const RECIPES_REL = 'governance/J05_assets/recipes/recipes.json';
const FACADE_NS_RE = /export\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+['"]([^'"]+)['"]/g;
const GRADE_A = 80;
const GRADE_B = 60;

function readCatalog(skeleton) {
  return JSON.parse(fs.readFileSync(path.join(skeleton, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
}

function readRecipes(skeleton) {
  const file = path.join(skeleton, RECIPES_REL);
  if (!fs.existsSync(file)) return [];
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')).recipes ?? [];
  } catch { return []; }
}

function readProjects(repoRoot) {
  const root = path.join(repoRoot, 'projects');
  if (!fs.existsSync(root)) return [];
  const out = [];
  for (const e of fs.readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!e.isDirectory()) continue;
    const f = path.join(root, e.name, 'project.json');
    if (!fs.existsSync(f)) continue;
    try {
      const m = JSON.parse(fs.readFileSync(f, 'utf8'));
      out.push({
        id: m.id || e.name,
        title: m.title || m.id || e.name,
        systems: Array.isArray(m.systems) ? m.systems : [],
        recipe: typeof m.recipe === 'string' ? m.recipe : null,
      });
    } catch { /* 非法清单由检查项目门禁拦，这里只跳过 */ }
  }
  return out;
}

// 读 platform/<system>/index.mjs 的按层命名空间导出（export * as ns from '...'）；无门面返回空数组。
function readFacadeNamespaces(skeleton, sysName) {
  const file = path.join(skeleton, sysName, 'index.mjs');
  if (!fs.existsSync(file)) return [];
  const text = fs.readFileSync(file, 'utf8');
  const names = [];
  let m;
  FACADE_NS_RE.lastIndex = 0;
  while ((m = FACADE_NS_RE.exec(text))) names.push(m[1]);
  return names.sort();
}

function consumerMap(systems) {
  const rev = new Map(systems.map((s) => [s.metadata.name, new Set()]));
  for (const s of systems) {
    const deps = new Set([...(s.spec.dependsOn || []), ...(s.spec.consumesApis || [])]);
    for (const ref of deps) {
      const target = ref.startsWith('system:kaiwu/') ? ref.slice('system:kaiwu/'.length) : (ref.match(/^api:([^/]+)\//) || [])[1];
      if (target && rev.has(target) && target !== s.metadata.name) rev.get(target).add(s.metadata.name);
    }
  }
  return new Map([...rev].map(([k, set]) => [k, [...set]]));
}

function buildAdoption(projects) {
  const map = new Map();
  for (const p of projects) for (const name of p.systems) map.set(name, (map.get(name) ?? 0) + 1);
  return map;
}

function buildRecipeCoverage(recipes) {
  const map = new Map();
  for (const r of recipes) {
    for (const name of [...(r.requiredSystems ?? []), ...(r.optionalSystems ?? [])]) {
      map.set(name, (map.get(name) ?? 0) + 1);
    }
  }
  return map;
}

function gradeOf(score) {
  if (score >= GRADE_A) return 'A';
  if (score >= GRADE_B) return 'B';
  return 'C';
}

// 运营记分卡评分（ADR-0048/R-ARCH-14）：生命周期 25/10、门面 15、采用每个项目 5 上限 25、
// 配方每条 5 上限 15、目录完备 20（version/whenToUse/whenNotToUse/examples/support 每缺一项扣 4）。
function scoreSystem(system, ctx) {
  const sp = system.spec;
  const hasFacade = Boolean(system.metadata.annotations?.[ENTRY_KEY]);
  const lifecycle = sp.lifecycle === 'production' ? 25 : sp.lifecycle === 'experimental' ? 10 : 0;
  const facade = hasFacade ? 15 : 0;
  const adoption = Math.min(25, 5 * (ctx.adoption.get(system.metadata.name) ?? 0));
  const recipe = Math.min(15, 5 * (ctx.recipeHits.get(system.metadata.name) ?? 0));
  const missing = [];
  if (!sp.version) missing.push('version');
  if (!sp.whenToUse?.length) missing.push('whenToUse');
  if (!sp.whenNotToUse?.length) missing.push('whenNotToUse');
  if (!sp.examples?.length) missing.push('examples');
  if (!sp.support?.channel) missing.push('support');
  const completeness = 20 - 4 * missing.length;
  const score = lifecycle + facade + adoption + recipe + completeness;
  return { score, grade: gradeOf(score), parts: { lifecycle, facade, adoption, recipe, completeness }, missing };
}

function renderFacadeCell(name, entry, namespaces) {
  if (!entry) return '—';
  const ns = namespaces.length ? `；命名空间：${namespaces.map((n) => `<code>${esc(n)}</code>`).join('、')}` : '';
  return `<code>#platform/${esc(name)}</code>${ns}`;
}

function renderSystemCard(s, ctx) {
  const name = s.metadata.name;
  const layers = ctx.compBySystem.get(name) || [];
  const users = ctx.usersBySystem.get(name) || [];
  const deps = ctx.rev.get(name) || [];
  const entry = s.metadata.annotations?.[ENTRY_KEY];
  const provides = (s.spec.providesApis || []).map((ref) => {
    const a = ctx.apiByName.get(String(ref).replace(/^api:/, ''));
    return a ? a.metadata.title : ref;
  });
  const layerText = layers.map((c) => `${c.spec.layer} ${c.metadata.title}`).join(' · ');
  const score = ctx.scoreById.get(name);
  const firstUse = s.spec.whenToUse?.[0] ?? '—';
  const support = s.spec.support?.channel ?? '—';
  const recipeHits = ctx.recipeHits.get(name) ?? 0;
  return `<article class="card" id="sys-${esc(name)}">
  <div class="card__head">
    <h3>${esc(s.metadata.title)} <code>${esc(name)}</code></h3>
    <span class="chip">v${esc(s.spec.version)}</span>
    <span class="chip">${esc(s.spec.lifecycle)}</span>
    <span class="chip">${esc(s.spec.consumption)}</span>
    <span class="chip score score-${score.grade.toLowerCase()}">${score.grade} · ${score.score} 分</span>
    <span class="chips"><span class="chip">${layers.length} 层</span>${entry ? '<span class="chip">系统门面</span>' : ''}</span>
  </div>
  <p class="depg__p">${esc(s.metadata.description)}</p>
  <ul class="depg__list">
    <li><b>版本 / 生命周期 / 消费类型</b>：<code>${esc(s.spec.version)}</code> · ${esc(s.spec.lifecycle)} · ${esc(s.spec.consumption)}</li>
    <li><b>门面</b>：${renderFacadeCell(name, entry, ctx.facadeNs.get(name) || [])}</li>
    <li><b>适用场景（首条）</b>：${esc(firstUse)}</li>
    <li><b>支持渠道</b>：${esc(support)}</li>
    <li><b>采用项目数</b>：${users.length}${users.length ? `（${users.map((p) => `<code>${esc(p.id)}</code>`).join('、')}）` : ''}</li>
    <li><b>配方覆盖</b>：${recipeHits} 条配方（必选/可选命中）</li>
    <li><b>评分明细</b>：生命周期 ${score.parts.lifecycle} · 门面 ${score.parts.facade} · 采用 ${score.parts.adoption} · 配方 ${score.parts.recipe} · 目录完备 ${score.parts.completeness}${score.missing.length ? `（缺：${score.missing.join('、')}）` : ''}</li>
    <li><b>归位层组件</b>：${esc(layerText) || '—'}</li>
    <li><b>对外契约</b>：${esc(provides.join('、') || '—')}</li>
    <li><b>代码入口</b>：${entry ? `<code>#platform/${esc(name)}</code>（<code>${esc(entry)}</code>）· 也可按层 <code>#层码</code>` : '按层 <code>#层码</code> 正门'}</li>
    <li><b>依赖</b>：${esc((s.spec.dependsOn || []).map((r) => String(r).replace(/^system:kaiwu\//, '')).join('、') || '—')} · <b>被依赖</b>：${esc(deps.join('、') || '—')}</li>
  </ul>
</article>`;
}

function renderRecipeSection(recipes) {
  const cards = recipes.map((r) => {
    const required = (r.requiredSystems ?? []).map((x) => `<code>${esc(x)}</code>`).join('、') || '—';
    const optional = (r.optionalSystems ?? []).map((x) => `<code>${esc(x)}</code>`).join('、') || '—';
    const versions = Object.entries(r.versions ?? {}).map(([k, v]) => `<code>${esc(k)}</code> ${esc(v)}`).join('、') || '—';
    const examples = (r.examples ?? []).map((x) => `<code>${esc(x)}</code>`).join('、') || '—';
    const command = `node platform/quality/J06_scripts/脚本/新建项目.mjs --id &lt;kebab-id&gt; --title "&lt;项目标题&gt;" --recipe ${r.id}`;
    return `<article class="card" id="recipe-${esc(r.id)}">
  <div class="card__head"><h3>${esc(r.title)} <code>${esc(r.id)}</code> <span class="dim">v${esc(r.version)}</span></h3></div>
  <p class="depg__p">${esc(r.description ?? '')}</p>
  <ul class="depg__list">
    <li><b>必选系统</b>：${required}</li>
    <li><b>可选系统</b>：${optional}</li>
    <li><b>版本范围</b>：${versions}</li>
    <li><b>示例项目</b>：${examples}</li>
    <li><b>脚手架命令</b>：<code>${command}</code></li>
  </ul>
</article>`;
  }).join('\n');
  return `<section>
  <h2>黄金路径配方 <small>Golden Path Recipes · 三条标准起步路径</small></h2>
  ${cards}
</section>`;
}

function renderScorecard(systems, scoreById) {
  const rows = systems.map((s) => {
    const score = scoreById.get(s.metadata.name);
    return `<tr id="score-${esc(s.metadata.name)}">
  <th scope="row"><code>${esc(s.metadata.name)}</code></th>
  <td>${esc(s.metadata.title)}</td>
  <td><code>${esc(s.spec.version)}</code></td>
  <td>${esc(s.spec.lifecycle)}</td>
  <td><b>${score.score}</b></td>
  <td><span class="chip score score-${score.grade.toLowerCase()}">${score.grade}</span></td>
</tr>`;
  }).join('');
  const count = { A: 0, B: 0, C: 0 };
  for (const s of systems) count[scoreById.get(s.metadata.name).grade]++;
  return `<section>
  <h2>平台运营记分卡 <small>生命周期 25/10 · 门面 15 · 采用 5/项上限 25 · 配方 5/条上限 15 · 目录完备 20 · A≥80 / B≥60 / C&lt;60</small></h2>
  <div class="depg__kpi" id="score-summary">
    <div><b class="score-a">${count.A}</b><span>A 级系统（≥80）</span></div>
    <div><b class="score-b">${count.B}</b><span>B 级系统（60–79）</span></div>
    <div><b class="score-c">${count.C}</b><span>C 级系统（&lt;60）</span></div>
  </div>
  <div class="table-wrap"><table>
    <thead><tr><th>系统</th><th>名称</th><th>版本</th><th>生命周期</th><th>得分</th><th>等级</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>
</section>`;
}

export function softwareCatalogPage({ skeleton, repoRoot }) {
  const catalog = readCatalog(skeleton);
  const recipes = readRecipes(skeleton);
  const entities = catalog.entities || [];
  const systems = entities.filter((e) => e.kind === 'System');
  const comps = entities.filter((e) => e.kind === 'Component');
  const apis = entities.filter((e) => e.kind === 'API');
  const apiByName = new Map(apis.map((a) => [a.metadata.name, a]));
  const compBySystem = new Map(systems.map((s) => [s.metadata.name, []]));
  for (const c of comps) (compBySystem.get(c.spec.system) || []).push(c);
  for (const list of compBySystem.values()) list.sort((a, b) => a.spec.layer.localeCompare(b.spec.layer));
  const rev = consumerMap(systems);
  const projects = readProjects(repoRoot);
  const usersBySystem = new Map(systems.map((s) => [s.metadata.name, []]));
  for (const p of projects) for (const name of p.systems) (usersBySystem.get(name) || []).push(p);
  const adoption = buildAdoption(projects);
  const recipeHits = buildRecipeCoverage(recipes);
  const facadeNs = new Map(systems.map((s) => [s.metadata.name, readFacadeNamespaces(skeleton, s.metadata.name)]));
  const scoreById = new Map(systems.map((s) => [s.metadata.name, scoreSystem(s, { adoption, recipeHits })]));

  const domains = catalog.domains || [];
  const domainCards = domains.map((d) => {
    const list = systems.filter((s) => s.spec.domain === d.name);
    const cards = list.map((s) => renderSystemCard(s, { compBySystem, rev, usersBySystem, apiByName, facadeNs, scoreById, recipeHits })).join('\n');
    return `<section class="card" id="domain-${esc(d.name)}">
  <div class="card__head"><h3>${esc(d.title)} <code>${esc(d.name)}</code></h3><span class="dim">${list.length} 个 System</span></div>
  ${cards}
</section>`;
  }).join('\n');

  const projectRows = projects.map((p) => `<tr><th scope="row"><code>${esc(p.id)}</code></th><td>${esc(p.title)}</td><td>${p.systems.length ? p.systems.map((s) => `<code>${esc(s)}</code>`).join(' ') : '未声明'}</td><td>${p.recipe ? `<code>${esc(p.recipe)}</code>` : '—'}</td></tr>`).join('');
  const facadeSystems = systems.filter((s) => s.metadata.annotations?.[ENTRY_KEY]);

  return `<article class="page">
  <header class="page__head">
    <h1>平台系统总览 <small>Software Catalog · Domain / System / Component / API</small></h1>
    <p>数据源：<code>governance/J02_docs/software-catalog/catalog.json</code>、各项目 <code>project.json</code> 与 <code>governance/J05_assets/recipes/recipes.json</code>；本页由验收台生成器投影，不手写、不另存副本。</p>
  </header>
  <div class="depg__kpi">
    <div><b>${domains.length}</b><span>Domain 领域</span></div>
    <div><b>${systems.length}</b><span>System 系统</span></div>
    <div><b>${comps.length}</b><span>Component 层组件</span></div>
    <div><b>${projects.length}</b><span>已装配项目</span></div>
    <div><b>${recipes.length}</b><span>黄金路径配方</span></div>
  </div>
  <p class="note">怎么读：项目是主体，平台系统是可复用可选能力库，项目按需选用、装配不代表归属；顶层按 5 个领域分组，每个 System 是独立可演进的平台资产，内部归位 83 个层组件；项目在 <code>project.json.systems</code> 声明选用的 System（门禁 R-ARCH-08 强制；<code>runtime: host</code> 含缺省须声明 <code>host</code>）。lifecycle 为 <code>production</code> 的是稳定可选，<code>experimental</code> 是实验性能力、不是稳定可选，新项目默认不选用。<code>#层码</code> 是层组件正门；带「系统门面」徽标的系统另提供 <code>#platform/&lt;system&gt;</code> 项目级入口（ADR-0046 试点，S62 起 8 个 runtime+production 系统统一门面）。运营记分卡按生命周期、门面、采用、配方与目录完备度评分，A≥80、B≥60、C&lt;60；黄金路径配方是新项目的标准起步装配。</p>
  ${renderRecipeSection(recipes)}
  <section>
    <h2>按领域看系统 <small>共 ${systems.length} 个 System / ${apis.length} 个 API</small></h2>
    ${domainCards}
  </section>
  <section>
    <h2>项目装配 <small>projects/&lt;id&gt;/project.json · 全部 ${projects.length} 个项目已声明</small></h2>
    <div class="table-wrap"><table>
      <thead><tr><th>项目</th><th>标题</th><th>声明的系统</th><th>配方</th></tr></thead>
      <tbody>${projectRows}</tbody>
    </table></div>
  </section>
  ${renderScorecard(systems, scoreById)}
  <section>
    <h2>系统门面试点 <small>${facadeSystems.length} 个系统 · 仅项目可用</small></h2>
    <ul class="depg__list">
      ${facadeSystems.map((s) => `<li><b>${esc(s.metadata.title)}</b> <code>#platform/${esc(s.metadata.name)}</code> → <code>${esc(s.metadata.annotations[ENTRY_KEY])}</code>（命名空间：${(facadeNs.get(s.metadata.name) || []).map((n) => `<code>${esc(n)}</code>`).join('、') || '—'}）</li>`).join('\n')}
    </ul>
    <p class="depg__muted">门面只投影 catalog.json 登记的系统；未登记系统名由 Node 原生拒绝。平台层间依赖仍必须显式走 <code>#层码</code>。</p>
  </section>
</article>`;
}
