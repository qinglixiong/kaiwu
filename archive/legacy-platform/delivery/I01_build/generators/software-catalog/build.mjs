#!/usr/bin/env node
// software-catalog：将历史 15 System / 83 Layer 迁移数据投影为只读兼容目录与 Backstage legacy annotations。
//   node build.mjs          重建历史投影（目录.md、entries/*.md、platform/<system>/{README.md,catalog-info.yaml}）
//   node build.mjs --check  校验历史投影是否与 catalog.json 一致
// 口径：LEGACY-ONLY。catalog.json 只是旧目录映射的历史数据源，不是当前架构、能力边界或新产品选型的权威。
//   新能力以 ADR-0071、capability manifest、公开契约与 provenance 资产目录为准；不得新增 System/Layer 或 #层码依赖。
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
  const lines = [GENERATED_HEAD, '', '# ' + cell(name) + ' · ' + cell(system.metadata.title) + '（历史系统条目）', '',
    '> LEGACY-ONLY：本页仅记录旧 15 System / 83 Layer 目录映射与存量消费者，不代表当前目标架构、能力目录或新产品选型。', ''];
  lines.push('| 栏 | 内容 |', '|---|---|');
  lines.push('| 历史实体引用 | `' + refOf('System', name) + '` |');
  lines.push('| 历史 Domain | ' + cell(spec.domain) + ' |');
  lines.push('| 历史 Owner | `' + cell(spec.owner) + '` |');
  lines.push('| 历史 Lifecycle | ' + cell(spec.lifecycle) + ' |');
  lines.push(entryIdentityRows(spec));
  lines.push('| 历史职责描述 | ' + cell(system.metadata.description) + ' |');
  lines.push('', '## 历史适用场景记录', '');
  lines.push(bulletSection('whenToUse', spec.whenToUse, '（未登记）'));
  lines.push(bulletSection('whenNotToUse', spec.whenNotToUse, '（未登记）'));
  lines.push(codeBulletSection('examples', spec.examples, '（未登记）'));
  lines.push(renderReleasesSection(spec.releases));
  lines.push(renderFacadeSection(system, namespaces));
  const depSection = renderDeprecationSection(spec.deprecation);
  if (depSection) lines.push(depSection);
  lines.push('', '## 历史契约引用（不作为新 API 入口）', '');
  if (!spec.providesApis?.length) lines.push('（未登记）');
  else {
    lines.push('| API | 名称 | 历史路径 |', '|---|---|---|');
    for (const ref of spec.providesApis) {
      const api = idx.apiByName.get(ref.replace(/^api:/, ''));
      lines.push(api ? '| `' + cell(api.metadata.name) + '` | ' + cell(api.metadata.title) + ' | `' + cell(shortPath(api.spec.path)) + '` |' : '| `' + cell(ref) + '` | — | — |');
    }
  }
  lines.push('', '## 历史依赖记录', '');
  const deps = spec.dependsOn || [];
  if (!deps.length && !(spec.consumesApis || []).length) lines.push('未登记历史依赖。');
  for (const ref of deps) lines.push('- `' + cell(ref) + '`');
  for (const ref of spec.consumesApis || []) lines.push('- 消费历史契约 `' + cell(ref) + '`');
  const users = rev.get(name) || [];
  lines.push('', '## 历史反向引用', '');
  lines.push(users.length ? users.map((u) => '`' + cell(u) + '`').join('、') : '暂无登记。');
  lines.push('', '## 历史 83 Layer 归位映射（仅迁移参考）', '');
  lines.push('| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |', '|---|---|---|---|---|');
  for (const item of layers) lines.push('| ' + cell(item.spec.layer) + ' | ' + cell(item.metadata.title) + ' | ' + cell(item.spec.type) + ' | ' + cell(item.spec.lifecycle) + ' | `' + cell(shortPath(item.spec.path)) + '` |');
  lines.push('', '## 迁移检查', '');
  lines.push('- 仅用于核对旧目录生成物：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。');
  lines.push('- 新能力不得新增 System/Layer、#层码别名或依赖此目录作为公开 API。');
  lines.push('', '[返回历史兼容目录](../目录.md)', '');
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
  const alias = namespaces.length ? '#platform/' + system.metadata.name : '#层码';
  return '- **历史代码入口**：旧代码可能通过 `' + alias + '` / `#层码` 访问本目录；这些别名仅为兼容迁移保留。新代码不得新增层码别名或私有路径依赖，应消费已登记的公开 capability entrypoint / contract。';
}

export function renderSystemReadme(system, idx, rev) {
  const name = system.metadata.name;
  const spec = system.spec;
  const layers = idx.compBySystem.get(name) || [];
  const namespaces = facadeNamespaces(system);
  const lines = [GENERATED_HEAD, '', '# ' + cell(name) + ' · ' + cell(system.metadata.title) + '（历史系统门牌）', '',
    '> LEGACY-ONLY：本 README 是旧 15/83 结构的生成投影，不代表当前目标架构或稳定能力承诺。不得据此为新产品添加 systems 字段、#层码依赖或固定目录。', ''];
  lines.push('> ' + cell(system.metadata.description), '');
  lines.push('| 栏 | 内容 |', '|---|---|');
  lines.push('| 历史 System | `' + cell(name) + '` |');
  lines.push('| 历史 Domain | ' + cell(spec.domain) + ' |');
  lines.push('| 历史 Owner | `' + cell(spec.owner) + '` |');
  lines.push('| 历史 Lifecycle | ' + cell(spec.lifecycle) + ' |');
  lines.push(readmeIdentityRows(spec));
  lines.push('| 历史组件数 | ' + layers.length + ' |');
  lines.push('', '## 迁移说明（不是新项目用法）', '');
  lines.push('- 本页只帮助识别历史目录、旧 import alias 和旧项目装配字段；新产品不得通过 `project.json.systems` 选用旧 System。');
  lines.push('- 新产品通过 `platform/tools/create-product.mjs` 创建独立仓库，按需消费 capability assets、公开契约和明确版本/provenance。');
  lines.push('- 本页中的 lifecycle、version、support 和 API 记录是历史登记，不构成当前支持承诺或安全/兼容保证。');
  lines.push(readmeCodeBullet(system, namespaces));
  lines.push('- 旧目录数据维护仅用于迁移对账；新能力登记到 capability manifest / public contract，不得新增旧 System/Layer。');
  lines.push(bulletSection('历史适用场景', spec.whenToUse, '（未登记）'));
  lines.push(codeBulletSection('历史示例', spec.examples, '（未登记）'));
  lines.push('', '## 历史契约引用', '');
  if (!spec.providesApis?.length) lines.push('（未登记）');
  else {
    lines.push('| API | 名称 | 历史路径 |', '|---|---|---|');
    for (const ref of spec.providesApis) {
      const api = idx.apiByName.get(ref.replace(/^api:/, ''));
      lines.push(api ? '| `' + cell(api.metadata.name) + '` | ' + cell(api.metadata.title) + ' | `' + cell(shortPath(api.spec.path)) + '` |' : '| `' + cell(ref) + '` | — | — |');
    }
  }
  lines.push('', '## 历史依赖记录', '');
  lines.push((spec.dependsOn || []).concat(spec.consumesApis || []).map((x) => '- `' + cell(x) + '`').join('\n') || '未登记。');
  lines.push('', '## 历史 83 Layer 归位映射（仅迁移参考）', '');
  lines.push('| 层码 | 标题 | 类型 | 生命周期 | 历史路径 |', '|---|---|---|---|---|');
  for (const item of layers) {
    const dir = path.basename(item.spec.path);
    lines.push('| ' + cell(item.spec.layer) + ' | ' + cell(item.metadata.title) + ' | ' + cell(item.spec.type) + ' | ' + cell(item.spec.lifecycle) + ' | `' + cell(shortPath(item.spec.path)) + '` | [README](./' + cell(dir) + '/README.md) |');
  }
  lines.push('', '## 迁移检查', '');
  lines.push('- 仅用于历史目录一致性：`node platform/governance/J03_rules/门禁/检查系统装配.mjs`。');
  lines.push('- 旧层码检查不是新架构门禁；新模块边界通过 capability manifest、公开入口和依赖图验证。');
  lines.push('', '[查看历史软件目录条目](../governance/J02_docs/software-catalog/entries/' + cell(name) + '.md)', '');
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
  const annotations = { ...(m.annotations || {}), 'kaiwu.dev/legacy-inventory': 'true', 'kaiwu.dev/not-target-architecture': 'true' };
  if (Object.keys(annotations).length) {
    lines.push('  annotations:');
    for (const [k, v] of Object.entries(annotations)) lines.push(`    ${q(k)}: ${q(v)}`);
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
  domains.forEach((domain, di) => {
    const last = di === domains.length - 1;
    out.push((last ? '└─' : '├─') + ' ' + domain.name + ' · ' + domain.title);
    const systems = idx.systems.filter((system) => system.spec.domain === domain.name);
    systems.forEach((system, si) => {
      const marker = si === systems.length - 1 ? '└─' : '├─';
      const count = (idx.compBySystem.get(system.metadata.name) || []).length;
      out.push((last ? '   ' : '│  ') + marker + ' ' + system.metadata.name + ' · ' + system.metadata.title + '（' + count + ' 条历史映射）');
    });
  });
  return out.join('\n');
}

export function renderCatalog(catalog, idx, rev) {
  const { systems, components, apis } = idx;
  const prod = systems.filter((system) => system.spec.lifecycle === 'production').length;
  const exp = systems.filter((system) => system.spec.lifecycle === 'experimental').length;
  const facadeSystems = systems.filter((system) => system.metadata.annotations?.['kaiwu.dev/system-entry']);
  const facadeList = facadeSystems.map((system) => system.metadata.name).join('、');
  const lines = [GENERATED_HEAD, '', '# Kaiwu 历史软件目录兼容投影（LEGACY-ONLY）', '',
    '> 本目录是旧 15 System / 83 Layer 的兼容迁移索引。System / Component / API 记录仅反映历史目录与存量消费者，不定义当前能力边界、公开 API 或新产品选型。新架构以 ADR-0071、ADR-0070、ADR-0072、TypeScript 优先标准和 capability manifest / public contract 为准。', ''];
  lines.push('## 迁移用途', '');
  lines.push('- 仅用于定位旧目录、旧依赖、旧项目装配声明和历史门禁消费者；不得作为新产品或新 capability 的目录标准。');
  lines.push('- 新产品由 `platform/tools/create-product.mjs` 创建；可移植能力通过 manifest、公开契约、版本与 provenance 安装。');
  lines.push('- 条目页和层卡仅作为历史映射证据；不得据此新增旧 System、Component、层码或 `project.json.systems`。');
  lines.push('- 代码别名 `#platform/<system>` / `#层码` 仅为存量兼容；新代码不得新增此类依赖。');
  lines.push('- 一致性命令：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`（历史投影检查，不是新架构门禁）。', '');
  lines.push('## 历史映射概览', '');
  lines.push('- 历史 Domain ' + (catalog.domains || []).length + ' / System ' + systems.length + ' / Component ' + components.length + ' / API ' + apis.length);
  lines.push('- 历史 lifecycle 标签：production ' + prod + ' / experimental ' + exp + '；这些标签不构成当前支持承诺。');
  lines.push('- 历史门面记录：' + facadeSystems.length + ' 个系统（' + facadeList + '）；仅用于识别旧 `#platform/<system>` 入口。', '');
  lines.push('## 历史 System 映射表', '', '| 历史 Domain | System | 历史名称 | 历史职责 | 原 owner | 原 lifecycle | 原版本 | 旧门面 | 历史组件数 | 层码映射 |', '|---|---|---|---|---|---|---|---|---|---|');
  for (const system of systems) {
    const layers = (idx.compBySystem.get(system.metadata.name) || []).map((item) => item.spec.layer).join(' ');
    const entry = system.metadata.annotations?.['kaiwu.dev/system-entry'];
    const facadeCell = entry ? '`#platform/' + system.metadata.name + '`' : '—';
    lines.push('| ' + cell(system.spec.domain) + ' | [`' + cell(system.metadata.name) + '`](entries/' + cell(system.metadata.name) + '.md) | ' + cell(system.metadata.title) + ' | ' + cell(system.metadata.description) + ' | `' + cell(system.spec.owner) + '` | ' + cell(system.spec.lifecycle) + ' | ' + cell(system.spec.version) + ' | ' + facadeCell + ' | ' + (idx.compBySystem.get(system.metadata.name) || []).length + ' | ' + layers + ' |');
  }
  lines.push('', '## 历史目录树', '', '```', renderTree(catalog, idx), '```', '');
  lines.push('## 历史 83 Layer 归位全表（仅迁移参考）', '');
  for (const system of systems) {
    const layers = idx.compBySystem.get(system.metadata.name) || [];
    lines.push('### ' + cell(system.metadata.name) + ' · ' + cell(system.metadata.title) + '（历史条目）', '');
    lines.push('| 层码 | 历史标题 | 原类型 | 原生命周期 | 历史路径 |', '|---|---|---|---|---|');
    for (const item of layers) lines.push('| ' + cell(item.spec.layer) + ' | ' + cell(item.metadata.title) + ' | ' + cell(item.spec.type) + ' | ' + cell(item.spec.lifecycle) + ' | `' + cell(shortPath(item.spec.path)) + '` |');
    lines.push('');
  }
  lines.push('## 历史反向依赖速览', '');
  for (const system of systems) {
    const users = rev.get(system.metadata.name) || [];
    if (users.length) lines.push('- ' + cell(system.metadata.name) + ' ← ' + users.map((user) => '`' + cell(user) + '`').join('、'));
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
    /* governance/README.md 是人工维护的治理唯一入口导航，不由历史软件目录投影覆盖。 */
    if (s.metadata.name !== 'governance') {
      files.set(path.join(sysDir, 'README.md'), renderSystemReadme(s, idx, rev));
    }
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
