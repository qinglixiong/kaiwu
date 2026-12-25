#!/usr/bin/env node
// software-catalog：把平台软件目录正本 catalog.json 投影成 目录.md、entries/<system>.md，以及每个 System 门牌 README.md + catalog-info.yaml。
//   node build.mjs          重建（目录.md、entries/*.md、platform/<system>/{README.md,catalog-info.yaml}）
//   node build.mjs --check  只比对：缺失或过期即退出 1
// 口径：软件目录（Backstage Software Catalog 实体模型：Domain / System / Component / API）。
//   catalog.json 是唯一正本，目录.md 与 entries/ 是投影，不手改；改边界先改正本再重跑。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../../..'); // platform/
const repoRoot = path.resolve(skeletonRoot, '..'); // 仓库根
const catalogDir = path.join(skeletonRoot, 'governance/J02_docs/software-catalog');
const catalogFile = path.join(catalogDir, 'catalog.json');
const entriesDir = path.join(catalogDir, 'entries');
const check = process.argv.includes('--check');
const GENERATED_HEAD = '<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->';

export const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
const shortPath = (p) => String(p || '').replace(/^platform\//, '');
const refOf = (kind, name) => `${kind.toLowerCase()}:kaiwu/${name}`;
const apiRef = (name) => `api:${name}`;

/* 解析系统门面 platform/<system>/index.mjs 里的 `export * as <ns> from './<layerDir>/...'`，
   供条目页与系统门牌投影命名空间清单；无门面或文件缺失时返回空数组。 */
export function facadeNamespaces(system) {
  const entry = system.metadata?.annotations?.['kaiwu.dev/system-entry'];
  if (!entry) return [];
  const abs = path.join(repoRoot, entry);
  if (!fs.existsSync(abs)) return [];
  const text = fs.readFileSync(abs, 'utf8');
  const out = [];
  const re = /export\s+\*\s+as\s+([A-Za-z_$][\w$]*)\s+from\s+['"]([^'"]+)['"]/g;
  for (const m of text.matchAll(re)) {
    const source = m[2].replace(/^\.\//, '');
    out.push({ ns: m[1], source: path.posix.join('platform', system.metadata.name, source) });
  }
  return out;
}

function bulletSection(title, items, emptyText) {
  const lines = ['', `## ${title}`, ''];
  if (!Array.isArray(items) || !items.length) lines.push(emptyText);
  else for (const it of items) lines.push(`- ${cell(it)}`);
  return lines.join('\n');
}

function codeBulletSection(title, items, emptyText) {
  const lines = ['', `## ${title}`, ''];
  if (!Array.isArray(items) || !items.length) lines.push(emptyText);
  else for (const it of items) lines.push(`- \`${cell(it)}\``);
  return lines.join('\n');
}

function renderReleasesSection(releases) {
  const lines = ['', '## 发布记录（releases）', ''];
  if (!Array.isArray(releases) || !releases.length) { lines.push('（暂未登记发布记录）'); return lines.join('\n'); }
  lines.push('| 版本 | 日期 | 摘要 |', '|---|---|---|');
  for (const r of releases) lines.push(`| ${cell(r.version)} | ${cell(r.date)} | ${cell(r.summary)} |`);
  return lines.join('\n');
}

function renderFacadeSection(system, namespaces) {
  const name = system.metadata.name;
  const lines = ['', '## 系统门面命名空间', ''];
  if (!namespaces.length) {
    lines.push(`本系统未开门面：门面仅面向 \`consumption=runtime\` 且 \`lifecycle=production\` 的系统；按归位层 \`#层码\` 正门使用。`);
    return lines.join('\n');
  }
  lines.push(`入口 \`platform/${name}/index.mjs\`，按层命名空间导出（不做扁平合并，避免同名导出碰撞）：`, '');
  lines.push('| 命名空间 | 来源模块 |', '|---|---|');
  for (const n of namespaces) lines.push(`| \`${cell(n.ns)}\` | \`${cell(n.source)}\` |`);
  return lines.join('\n');
}

function renderDeprecationSection(dep) {
  if (!dep) return '';
  return ['', '## 弃用说明（deprecation）', '',
    `- 宣布版本：${cell(dep.since)}`,
    `- 替代系统：${cell(dep.successor)}`,
    `- 迁移指南：\`${cell(dep.guide)}\``].join('\n');
}

function entryIdentityRows(spec) {
  return [
    `| 版本 | ${cell(spec.version)} |`,
    `| 消费类型 | ${cell(spec.consumption)} |`,
    `| 兼容策略 | ${cell(spec.compatibility)} |`,
    `| 支持渠道 | ${cell(spec.support?.channel)}（响应口径：${cell(spec.support?.response)}） |`,
  ].join('\n');
}

export function indexCatalog(catalog) {
  const entities = Array.isArray(catalog?.entities) ? catalog.entities : [];
  const systems = entities.filter((e) => e.kind === 'System');
  const components = entities.filter((e) => e.kind === 'Component');
  const apis = entities.filter((e) => e.kind === 'API');
  const apiByName = new Map(apis.map((a) => [a.metadata.name, a]));
  const compBySystem = new Map(systems.map((s) => [s.metadata.name, []]));
  for (const c of components) {
    if (!compBySystem.has(c.spec.system)) compBySystem.set(c.spec.system, []);
    compBySystem.get(c.spec.system).push(c);
  }
  for (const list of compBySystem.values()) list.sort((a, b) => a.spec.layer.localeCompare(b.spec.layer));
  return { systems, components, apis, apiByName, compBySystem };
}

export function consumerMap(systems) {
  const rev = new Map(systems.map((s) => [s.metadata.name, new Set()]));
  for (const s of systems) {
    const deps = new Set([...(s.spec.dependsOn || []), ...(s.spec.consumesApis || [])]);
    for (const ref of deps) {
      const target = ref.startsWith('system:kaiwu/') ? ref.slice('system:kaiwu/'.length) : (ref.match(/^api:([^/]+)\//) || [])[1];
      if (target && rev.has(target) && target !== s.metadata.name) rev.get(target).add(s.metadata.name);
    }
  }
  const out = new Map();
  for (const [k, set] of rev) out.set(k, [...set]);
  return out;
}

export function renderEntry(catalog, system, idx, rev) {
  const name = system.metadata.name;
  const spec = system.spec;
  const layers = idx.compBySystem.get(name) || [];
  const namespaces = facadeNamespaces(system);
  const lines = [GENERATED_HEAD, '', `# ${cell(name)} · ${cell(system.metadata.title)}（历史系统门牌）`, '',
    '> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。',
  ];
    '> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者。它不是当前能力目录、不是新模块边界，也不是新产品选型入口。新产品使用独立产品脚手架与可移植能力资产/公开契约。',
  ];
  lines.push('| 栏 | 内容 |', '|---|---|');
  lines.push(`| 实体引用 | \`${refOf('System', name)}\` |`);
  lines.push(`| Domain | ${cell(spec.domain)} |`);
  lines.push(`| Owner | \`${cell(spec.owner)}\` |`);
  lines.push(`| Lifecycle | ${cell(spec.lifecycle)} |`);
  lines.push(entryIdentityRows(spec));
  lines.push(`| 一句话职责 | ${cell(system.metadata.description)} |`);
  lines.push(bulletSection('适用场景（whenToUse）', spec.whenToUse, '（暂未登记适用场景）'));
  lines.push(bulletSection('不适用场景（whenNotToUse）', spec.whenNotToUse, '（暂未登记不适用场景）'));
  lines.push(codeBulletSection('示例（examples）', spec.examples, '（暂未登记示例）'));
  lines.push(renderReleasesSection(spec.releases));
  lines.push(renderFacadeSection(system, namespaces));
  const depSection = renderDeprecationSection(spec.deprecation);
  if (depSection) lines.push(depSection);
  lines.push('', '## 对外契约（providesApis）', '');
  if (!spec.providesApis?.length) lines.push('（暂未声明对外契约）');
  else {
    lines.push('| API | 名称 | 路径 |', '|---|---|---|');
    for (const ref of spec.providesApis) {
      const a = idx.apiByName.get(ref.replace(/^api:/, ''));
      lines.push(a ? `| \`${cell(a.metadata.name)}\` | ${cell(a.metadata.title)} | \`${cell(shortPath(a.spec.path))}\` |` : `| \`${cell(ref)}\` | — | — |`);
    }
  }
  lines.push('', '## 依赖（dependsOn / consumesApis）', '');
  const deps = spec.dependsOn || [];
  if (!deps.length && !(spec.consumesApis || []).length) lines.push('不依赖其他系统。');
  for (const ref of deps) lines.push(`- 依赖 \`${cell(ref)}\`（[${cell(ref.replace(/^system:kaiwu\//, ''))}](./${cell(ref.replace(/^system:kaiwu\//, ''))}.md)）`);
  for (const ref of spec.consumesApis || []) lines.push(`- 消费契约 \`${cell(ref)}\``);
  lines.push('', '## 被依赖（反向）', '');
  const users = rev.get(name) || [];
  lines.push(users.length ? users.map((u) => `[${cell(u)}](./${cell(u)}.md)`).join('、') : '暂无其他系统依赖本系统。');
  lines.push('', `## 历史归位层映射（${layers.length} 条；仅迁移参考）`, '');
  lines.push('| 层 | 标题 | 类型 | lifecycle | 路径 |', '|---|---|---|---|---|');
  for (const c of layers) lines.push(`| ${cell(c.spec.layer)} | ${cell(c.metadata.title)} | ${cell(c.spec.type)} | ${cell(c.spec.lifecycle)} | \`${cell(shortPath(c.spec.path))}\` |`);
  lines.push('', '## 验收信号', '');
  lines.push('- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`');
  lines.push('- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`');
  lines.push('', `[返回软件目录](../目录.md)`, '');
  return lines.join('\n');
}

/* 系统门牌：README.md（面向人）+ catalog-info.yaml（Backstage 实体格式，面向机器）。二者只投影 catalog.json，不手改。 */
function readmeIdentityRows(spec) {
  return [
    `| 版本 | ${cell(spec.version)}（兼容策略 ${cell(spec.compatibility)}） |`,
    `| 消费类型 | ${cell(spec.consumption)} |`,
    `| 支持渠道 | ${cell(spec.support?.channel)}（响应口径：${cell(spec.support?.response)}） |`,
  ].join('\n');
}

function readmeCodeBullet(system, namespaces) {
  const legacyAliases = namespaces.length ? `#platform/${system.metadata.name}` : '#层码';
  return `- **历史代码入口**：旧代码可能通过 ${legacyAliases} / #层码 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。`;
}
  const name = system.metadata.name;
  if (namespaces.length) {
    const ns = namespaces.map((n) => n.ns).join(', ');
    return `- **代码入口（系统门面）**：项目经 \`#platform/${name}\` 按层命名空间取用，例如 \`import { ${ns} } from '#platform/${name}'\`；门面入口 \`platform/${name}/index.mjs\`，平台层间依赖仍走 \`#层码\` 正门。`;
  }
  return `- **代码入口**：本系统不提供 \`#platform/${name}\` 门面（门面仅面向 runtime 且 production 的系统）；按归位层使用 \`#层码\` 正门。`;
}

export function renderSystemReadme(system, idx, rev) {
  const name = system.metadata.name;
  const spec = system.spec;
  const layers = idx.compBySystem.get(name) || [];
  const namespaces = facadeNamespaces(system);
  const lines = [GENERATED_HEAD, '', `# ${cell(name)} · ${cell(system.metadata.title)}`, ''];
  lines.push(`> ${cell(system.metadata.description)}`, '');
  lines.push('| 栏 | 内容 |', '|---|---|');
  lines.push(`| System | \`${cell(name)}\` |`);
  lines.push(`| Domain | ${cell(spec.domain)} |`);
  lines.push(`| Owner | \`${cell(spec.owner)}\` |`);
  lines.push(`| Lifecycle | ${cell(spec.lifecycle)} |`);
  lines.push(readmeIdentityRows(spec));
  lines.push(`| 组件数 | ${layers.length} 层 |`);
  lines.push('', '## 迁移说明（不是新项目用法）', '');
  lines.push('- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。');
  lines.push('- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。');
  // Legacy project.systems is migration metadata only; do not generate new-product instructions.
  if (spec.lifecycle !== 'production') lines.push(`- **稳定性提示**：本系统 lifecycle=${cell(spec.lifecycle)}，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。`);
  lines.push(readmeCodeBullet(system, namespaces));
  lines.push('- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node kaiwu.mjs check --scope <受影响层码>`（局部验证；阶段性验收才用 `node kaiwu.mjs verify --full`）。');
  lines.push(bulletSection('适用场景', spec.whenToUse, '（暂未登记适用场景）'));
  lines.push(codeBulletSection('示例', spec.examples, '（暂未登记示例）'));
  lines.push('', '## 对外契约（providesApis）', '');
  if (!spec.providesApis?.length) lines.push('（暂未声明对外契约）');
  else {
    lines.push('| API | 名称 | 路径 |', '|---|---|---|');
    for (const ref of spec.providesApis) {
      const a = idx.apiByName.get(ref.replace(/^api:/, ''));
      lines.push(a ? `| \`${cell(a.metadata.name)}\` | ${cell(a.metadata.title)} | \`${cell(shortPath(a.spec.path))}\` |` : `| \`${cell(ref)}\` | — | — |`);
    }
  }
  lines.push('', '## 消费契约（consumesApis）', '');
  lines.push(spec.consumesApis?.length ? spec.consumesApis.map((r) => `- \`${cell(r)}\``).join('\n') : '不消费其他系统的对外契约。');
  lines.push('', '## 依赖系统（dependsOn）', '');
  lines.push(spec.dependsOn?.length ? spec.dependsOn.map((r) => `- \`${cell(r)}\`（[${cell(r.replace(/^system:kaiwu\//, ''))}](../${cell(r.replace(/^system:kaiwu\//, ''))}/README.md)）`).join('\n') : '不依赖其他系统。');
  lines.push('', '## 被依赖（反向）', '');
  const users = rev.get(name) || [];
  lines.push(users.length ? users.map((u) => `[${cell(u)}](../${cell(u)}/README.md)`).join('、') : '暂无其他系统依赖本系统。');
  lines.push('', `## 归位组件（${layers.length} 层，一层一主）`, '');
  lines.push('| 层 | 标题 | 类型 | lifecycle | 路径 | 层卡 |', '|---|---|---|---|---|---|');
  for (const c of layers) {
    const dir = path.basename(c.spec.path);
    lines.push(`| ${cell(c.spec.layer)} | ${cell(c.metadata.title)} | ${cell(c.spec.type)} | ${cell(c.spec.lifecycle)} | \`${cell(shortPath(c.spec.path))}\` | [README](./${cell(dir)}/README.md) |`);
  }
  lines.push('', '## 验收信号', '');
  lines.push('- 系统门牌一致：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`');
  lines.push('- 局部验证：`node kaiwu.mjs check --scope <层码>`（默认不跑全量；全量用 `node kaiwu.mjs verify --full`）');
  lines.push('', '[查看软件目录条目](../governance/J02_docs/software-catalog/entries/' + cell(name) + '.md)', '');
  return lines.join('\n');
}

export function renderSystemCatalogInfo(system, idx) {
  const m = system.metadata;
  const sp = system.spec;
  const q = (v) => JSON.stringify(String(v ?? ''));
  const lines = ['# 自动生成：software-catalog 生成器产出（Backstage 实体格式），勿手改；源＝governance/J02_docs/software-catalog/catalog.json'];
  lines.push('apiVersion: backstage.io/v1alpha1', 'kind: System', 'metadata:');
  lines.push(`  name: ${q(m.name)}`);
  lines.push(`  title: ${q(m.title)}`);
  lines.push(`  description: ${q(m.description)}`);
  if (m.tags?.length) {
    lines.push('  tags:');
    for (const t of m.tags) lines.push(`    - ${q(t)}`);
  }
  if (m.annotations && Object.keys(m.annotations).length) {
    lines.push('  annotations:');
    for (const [k, v] of Object.entries(m.annotations)) lines.push(`    ${q(k)}: ${q(v)}`);
  }
  lines.push('spec:');
  lines.push(`  owner: ${q(sp.owner)}`);
  lines.push(`  lifecycle: ${q(sp.lifecycle)}`);
  lines.push(`  version: ${q(sp.version)}`);
  lines.push(`  consumption: ${q(sp.consumption)}`);
  lines.push(`  compatibility: ${q(sp.compatibility)}`);
  if (sp.support && typeof sp.support === 'object') {
    lines.push('  support:');
    lines.push(`    channel: ${q(sp.support.channel)}`);
    lines.push(`    response: ${q(sp.support.response)}`);
  }
  const list = (key, arr) => {
    if (!arr?.length) return;
    lines.push(`  ${key}:`);
    for (const v of arr) lines.push(`    - ${q(v)}`);
  };
  list('whenToUse', sp.whenToUse);
  list('whenNotToUse', sp.whenNotToUse);
  list('examples', sp.examples);
  if (Array.isArray(sp.releases) && sp.releases.length) {
    lines.push('  releases:');
    for (const r of sp.releases) {
      lines.push(`    - version: ${q(r.version)}`);
      lines.push(`      date: ${q(r.date)}`);
      lines.push(`      summary: ${q(r.summary)}`);
    }
  }
  list('dependsOn', sp.dependsOn);
  list('providesApis', sp.providesApis);
  list('consumesApis', sp.consumesApis);
  return lines.join('\n') + '\n';
}

function renderTree(catalog, idx) {
  const out = ['LEGACY-ONLY：历史 15 System / 83 Layer 迁移映射（不代表当前目标架构）'];
  const domains = [...(catalog.domains || [])];
  domains.forEach((d, di) => {
    const last = di === domains.length - 1;
    out.push(`${last ? '└─' : '├─'} ${d.name} · ${d.title}`);
    const sys = idx.systems.filter((s) => s.spec.domain === d.name);
    sys.forEach((s, si) => {
      const sl = si === sys.length - 1 ? '└─' : '├─';
      const n = (idx.compBySystem.get(s.metadata.name) || []).length;
      out.push(`${last ? '   ' : '│  '}${sl} ${s.metadata.name} · ${s.metadata.title}（${n} 层，${s.spec.lifecycle}）`);
    });
  });
  return out.join('\n');
}

export function renderCatalog(catalog, idx, rev) {
  const { systems, components, apis } = idx;
  const prod = systems.filter((s) => s.spec.lifecycle === 'production').length;
  const exp = systems.filter((s) => s.spec.lifecycle === 'experimental').length;
  const facadeSystems = systems.filter((s) => s.metadata.annotations?.['kaiwu.dev/system-entry']);
  const facadeList = facadeSystems.map((s) => s.metadata.name).join('、');
  const lines = [GENERATED_HEAD, '', '# Kaiwu 历史软件目录兼容投影（LEGACY-ONLY）', ''];
  lines.push('> 本目录是旧 15 System / 83 Layer 的兼容迁移索引。System / Component / API 记录仅反映历史目录与存量消费者，不定义当前能力边界、公开 API 或新产品选型。新架构以 ADR-0071、ADR-0070、ADR-0072、TypeScript 优先标准和 capability manifest / public contract 为准。', '');
  lines.push('## 迁移用途', '');
  lines.push('- 仅用于定位旧目录、旧依赖、旧项目装配声明和历史门禁消费者；不得作为新产品或新 capability 的目录标准。');
  lines.push('- 新产品由 `platform/tools/create-product.mjs` 创建；可移植能力通过 manifest、公开契约、版本与 provenance 安装。');
  lines.push('- 决策与新人：看下面「系统总表」与「层级图」，细节进 `entries/<system>.md`；', '- 项目：项目是主体，按需在 `projects/<id>/project.json` 的 `systems` 选用 System（只写 System 名，写错或漏写由门禁拦；`runtime: host`（含缺省）须声明 `host`）；');
  lines.push(`- 历史代码：曾有 ${facadeSystems.length} 个系统使用 #platform/<system> 门面，其余通过 #层码；仅用于识别和迁移，不得新增这些别名依赖。`);
  lines.push('- 改边界：先改 `catalog.json`，再跑生成器与门禁；本文件与 `entries/` 是投影，不手改；', '- 一条命令：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。', '');
  lines.push('## 总览', '');
  lines.push(`- 历史映射：Domain ${(catalog.domains || []).length} 个 / System ${systems.length} 个 / Component ${components.length} 个 / API ${apis.length} 个`);
  lines.push(`- System lifecycle：production ${prod} 个（稳定可选） / experimental ${exp} 个（实验性，不是稳定可选，新项目默认不选用）`);
  lines.push(`- System 门面：${facadeSystems.length} 个 runtime+production 系统提供 \`#platform/<system>\` 门面，其余系统不开门面`, '');
  lines.push('## 版本与生命周期口径', '');
  lines.push('- **版本**：每个 System 登记 SemVer 版本与固定兼容策略 `semver`；production 系统版本 ≥1.0.0，experimental 系统为 0.x；同一 major 内 minor/patch 只增不改，破坏性变更升 major 并在发布记录写明升级路径。');
  lines.push('- **生命周期**：production 为稳定可选；experimental 为评估性能力，新项目默认不选用；deprecated 进入兼容窗口，须登记宣布版本、替代系统与迁移指南。');
  lines.push('- **系统门面**：仅 `consumption=runtime` 且 `lifecycle=production` 的系统提供 `#platform/<system>` 门面，注解与 `platform/<system>/index.mjs` 一一对应，门面按层命名空间导出；tooling 与 experimental 系统不开门面。');
  lines.push('- **支持渠道**：每个系统在条目页登记 `support.channel` 与响应口径，使用问题先查对应条目与发布记录。', '');
  lines.push('## 系统总表', '', '| Domain | System | 中文 | 一句话职责 | owner | lifecycle | 版本 | 门面 | 层数 | 归位层 |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const s of systems) {
    const layers = (idx.compBySystem.get(s.metadata.name) || []).map((c) => c.spec.layer).join(' ');
    const entry = s.metadata.annotations?.['kaiwu.dev/system-entry'];
    const facadeCell = entry ? `\`#platform/${s.metadata.name}\`` : '—';
    lines.push(`| ${cell(s.spec.domain)} | [\`${cell(s.metadata.name)}\`](entries/${cell(s.metadata.name)}.md) | ${cell(s.metadata.title)} | ${cell(s.metadata.description)} | \`${cell(s.spec.owner)}\` | ${cell(s.spec.lifecycle)} | ${cell(s.spec.version)} | ${facadeCell} | ${(idx.compBySystem.get(s.metadata.name) || []).length} | ${layers} |`);
  }
  lines.push('', '## 层级图', '', '```', renderTree(catalog, idx), '```', '');
  lines.push('## 历史 83 Layer 归位全表（仅迁移参考）', '');
  for (const s of systems) {
    const layers = idx.compBySystem.get(s.metadata.name) || [];
    lines.push(`### ${cell(s.metadata.name)} · ${cell(s.metadata.title)}（[条目](entries/${cell(s.metadata.name)}.md)）`, '');
    lines.push('| 层 | 标题 | 类型 | lifecycle | 路径 |', '|---|---|---|---|---|');
    for (const c of layers) lines.push(`| ${cell(c.spec.layer)} | ${cell(c.metadata.title)} | ${cell(c.spec.type)} | ${cell(c.spec.lifecycle)} | \`${cell(shortPath(c.spec.path))}\` |`);
    lines.push('');
  }
  lines.push('## 反向依赖速览', '');
  for (const s of systems) {
    const users = rev.get(s.metadata.name) || [];
    if (users.length) lines.push(`- ${cell(s.metadata.name)} ← 被 ${users.map((u) => `\`${cell(u)}\``).join('、')} 使用`);
  }
  lines.push('');
  return lines.join('\n');
}

function buildAll() {
  const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
  const idx = indexCatalog(catalog);
  const rev = consumerMap(idx.systems);
  const files = new Map();
  files.set(path.join(catalogDir, '目录.md'), renderCatalog(catalog, idx, rev));
  for (const s of idx.systems) {
    files.set(path.join(entriesDir, `${s.metadata.name}.md`), renderEntry(catalog, s, idx, rev));
    const sysDir = path.join(skeletonRoot, s.metadata.name);
    files.set(path.join(sysDir, 'README.md'), renderSystemReadme(s, idx, rev));
    files.set(path.join(sysDir, 'catalog-info.yaml'), renderSystemCatalogInfo(s, idx));
  }
  return files;
}

function main() {
  const files = buildAll();
  if (check) {
    const problems = [];
    for (const [f, want] of files) {
      if (!fs.existsSync(f)) { problems.push(`缺生成物：${path.relative(skeletonRoot, f)}`); continue; }
      if (fs.readFileSync(f, 'utf8') !== want) problems.push(`生成物过期：${path.relative(skeletonRoot, f)}`);
    }
    if (fs.existsSync(entriesDir)) {
      for (const n of fs.readdirSync(entriesDir).filter((x) => x.endsWith('.md'))) {
        if (!files.has(path.join(entriesDir, n))) problems.push(`多余条目：${path.relative(skeletonRoot, path.join(entriesDir, n))}`);
      }
    }
    if (problems.length) { console.error(`✗ software-catalog 生成物不一致（${problems.length} 项）：\n- ${problems.join('\n- ')}`); process.exit(1); }
    console.log(`software-catalog 生成物一致：${files.size} 个文件`);
    return;
  }
  fs.mkdirSync(entriesDir, { recursive: true });
  for (const n of fs.readdirSync(entriesDir).filter((x) => x.endsWith('.md'))) {
    if (!files.has(path.join(entriesDir, n))) fs.rmSync(path.join(entriesDir, n));
  }
  for (const [f, text] of files) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); }
  console.log(`software-catalog 已重建：${files.size} 个文件`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
