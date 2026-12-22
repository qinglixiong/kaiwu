/* 平台系统总览：把 software-catalog/catalog.json 与各项目 project.json 投影成一页，
   让决策者一眼看清 5 Domain / 15 System / 83 Component / API / 项目装配关系。
   只读投影：不新增事实来源，数据变了重跑派生构建即可。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

const ENTRY_KEY = 'kaiwu.dev/system-entry';

function readCatalog(skeleton) {
  return JSON.parse(fs.readFileSync(path.join(skeleton, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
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
      out.push({ id: m.id || e.name, title: m.title || m.id || e.name, systems: Array.isArray(m.systems) ? m.systems : [] });
    } catch { /* 非法清单由检查项目门禁拦，这里只跳过 */ }
  }
  return out;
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

export function softwareCatalogPage({ skeleton, repoRoot }) {
  const catalog = readCatalog(skeleton);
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

  const domains = catalog.domains || [];
  const domainCards = domains.map((d) => {
    const list = systems.filter((s) => s.spec.domain === d.name);
    const cards = list.map((s) => {
      const name = s.metadata.name;
      const layers = compBySystem.get(name) || [];
      const entry = s.metadata.annotations?.[ENTRY_KEY];
      const users = usersBySystem.get(name) || [];
      const deps = rev.get(name) || [];
      const provides = (s.spec.providesApis || []).map((ref) => {
        const a = apiByName.get(String(ref).replace(/^api:/, ''));
        return a ? a.metadata.title : ref;
      });
      const layerText = layers.map((c) => `${c.spec.layer} ${c.metadata.title}`).join(' · ');
      return `<article class="card" id="sys-${esc(name)}">
  <div class="card__head">
    <h3>${esc(s.metadata.title)} <code>${esc(name)}</code></h3>
    <span class="dim">${esc(s.spec.lifecycle)}</span>
    <span class="chips"><span class="chip">${layers.length} 层</span>${entry ? '<span class="chip">系统门面</span>' : ''}</span>
  </div>
  <p class="depg__p">${esc(s.metadata.description)}</p>
  <ul class="depg__list">
    <li><b>归位层组件</b>：${esc(layerText) || '—'}</li>
    <li><b>对外契约</b>：${esc(provides.join('、') || '—')}</li>
    <li><b>代码入口</b>：${entry ? `<code>#platform/${esc(name)}</code>（<code>${esc(entry)}</code>）· 也可按层 <code>#层码</code>` : '按层 <code>#层码</code> 正门'}</li>
    <li><b>项目使用</b>：${users.length ? users.map((p) => `<code>${esc(p.id)}</code>`).join('、') : '尚未被项目使用'}</li>
    <li><b>依赖</b>：${esc((s.spec.dependsOn || []).map((r) => String(r).replace(/^system:kaiwu\//, '')).join('、') || '—')} · <b>被依赖</b>：${esc(deps.join('、') || '—')}</li>
  </ul>
</article>`;
    }).join('\n');
    return `<section class="card" id="domain-${esc(d.name)}">
  <div class="card__head"><h3>${esc(d.title)} <code>${esc(d.name)}</code></h3><span class="dim">${list.length} 个 System</span></div>
  ${cards}
</section>`;
  }).join('\n');

  const projectRows = projects.map((p) => `<tr><th scope="row"><code>${esc(p.id)}</code></th><td>${esc(p.title)}</td><td>${p.systems.length ? p.systems.map((s) => `<code>${esc(s)}</code>`).join(' ') : '未声明'}</td></tr>`).join('');
  const facadeSystems = systems.filter((s) => s.metadata.annotations?.[ENTRY_KEY]);

  return `<article class="page">
  <header class="page__head">
    <h1>平台系统总览 <small>Software Catalog · Domain / System / Component / API</small></h1>
    <p>数据源：<code>governance/J02_docs/software-catalog/catalog.json</code> 与各项目 <code>project.json</code>；本页由验收台生成器投影，不手写、不另存副本。</p>
  </header>
  <div class="depg__kpi">
    <div><b>${domains.length}</b><span>Domain 领域</span></div>
    <div><b>${systems.length}</b><span>System 系统</span></div>
    <div><b>${comps.length}</b><span>Component 层组件</span></div>
    <div><b>${projects.length}</b><span>已装配项目</span></div>
  </div>
  <p class="note">怎么读：项目是主体，平台系统是可复用可选能力库，项目按需选用、装配不代表归属；顶层按 5 个领域分组，每个 System 是独立可演进的平台资产，内部归位 83 个层组件；项目在 <code>project.json.systems</code> 声明选用的 System（门禁 R-ARCH-08 强制；<code>runtime: host</code> 含缺省须声明 <code>host</code>）。lifecycle 为 <code>production</code> 的是稳定可选，<code>experimental</code> 是实验性能力、不是稳定可选，新项目默认不选用。<code>#层码</code> 是层组件正门；带「系统门面」徽标的系统另提供 <code>#platform/&lt;system&gt;</code> 项目级入口（ADR-0046 试点）。</p>
  <section>
    <h2>按领域看系统 <small>共 ${systems.length} 个 System / ${apis.length} 个 API</small></h2>
    ${domainCards}
  </section>
  <section>
    <h2>项目装配 <small>projects/&lt;id&gt;/project.json · 全部 ${projects.length} 个项目已声明</small></h2>
    <div class="table-wrap"><table>
      <thead><tr><th>项目</th><th>标题</th><th>声明的系统</th></tr></thead>
      <tbody>${projectRows}</tbody>
    </table></div>
  </section>
  <section>
    <h2>系统门面试点 <small>${facadeSystems.length} 个系统 · 仅项目可用</small></h2>
    <ul class="depg__list">
      ${facadeSystems.map((s) => `<li><b>${esc(s.metadata.title)}</b> <code>#platform/${esc(s.metadata.name)}</code> → <code>${esc(s.metadata.annotations[ENTRY_KEY])}</code></li>`).join('\n')}
    </ul>
    <p class="depg__muted">门面只投影 catalog.json 登记的系统；未登记系统名由 Node 原生拒绝。平台层间依赖仍必须显式走 <code>#层码</code>。</p>
  </section>
</article>`;
}
