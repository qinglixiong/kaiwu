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
const skeletonRoot = path.resolve(here, '../../../..');
const catalogDir = path.join(skeletonRoot, 'governance/J02_docs/software-catalog');
const catalogFile = path.join(catalogDir, 'catalog.json');
const entriesDir = path.join(catalogDir, 'entries');
const check = process.argv.includes('--check');
const GENERATED_HEAD = '<!-- 自动生成：software-catalog 生成器产出，勿手改；源＝governance/J02_docs/software-catalog/catalog.json；重跑 node platform/delivery/I01_build/generators/software-catalog/build.mjs -->';

export const cell = (v) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ').trim();
const shortPath = (p) => String(p || '').replace(/^platform\//, '');
const refOf = (kind, name) => `${kind.toLowerCase()}:kaiwu/${name}`;
const apiRef = (name) => `api:${name}`;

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
  const lines = [GENERATED_HEAD, '', `# ${cell(name)} · ${cell(system.metadata.title)}`, ''];
  lines.push('| 栏 | 内容 |', '|---|---|');
  lines.push(`| 实体引用 | \`${refOf('System', name)}\` |`);
  lines.push(`| Domain | ${cell(spec.domain)} |`);
  lines.push(`| Owner | \`${cell(spec.owner)}\` |`);
  lines.push(`| Lifecycle | ${cell(spec.lifecycle)} |`);
  lines.push(`| 一句话职责 | ${cell(system.metadata.description)} |`);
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
  lines.push('', `## 归位层（${layers.length} 层，一层一主）`, '');
  lines.push('| 层 | 标题 | 类型 | lifecycle | 路径 |', '|---|---|---|---|---|');
  for (const c of layers) lines.push(`| ${cell(c.spec.layer)} | ${cell(c.metadata.title)} | ${cell(c.spec.type)} | ${cell(c.spec.lifecycle)} | \`${cell(shortPath(c.spec.path))}\` |`);
  lines.push('', '## 验收信号', '');
  lines.push('- 目录门禁：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`');
  lines.push('- 范围测试：按归位层 `tests/` 逐层定向运行；改动本系统先过目录门禁与 `检查全部.mjs`');
  lines.push('', `[返回软件目录](../目录.md)`, '');
  return lines.join('\n');
}

/* 系统门牌：README.md（面向人）+ catalog-info.yaml（Backstage 实体格式，面向机器）。二者只投影 catalog.json，不手改。 */
export function renderSystemReadme(system, idx, rev) {
  const name = system.metadata.name;
  const spec = system.spec;
  const layers = idx.compBySystem.get(name) || [];
  const lines = [GENERATED_HEAD, '', `# ${cell(name)} · ${cell(system.metadata.title)}`, ''];
  lines.push(`> ${cell(system.metadata.description)}`, '');
  lines.push('| 栏 | 内容 |', '|---|---|');
  lines.push(`| System | \`${cell(name)}\` |`);
  lines.push(`| Domain | ${cell(spec.domain)} |`);
  lines.push(`| Owner | \`${cell(spec.owner)}\` |`);
  lines.push(`| Lifecycle | ${cell(spec.lifecycle)} |`);
  lines.push(`| 组件数 | ${layers.length} 层 |`);
  lines.push('', '## 怎么用', '');
  lines.push(`- **项目按需选用**：项目是主体，本系统是可复用平台能力；需要时在 \`projects/<id>/project.json\` 的 \`systems\` 中声明 \`${cell(name)}\`（门禁 R-ARCH-08 校验；源码引用必须声明对应系统；\`runtime: host\`（含缺省）须声明 \`host\`）。`);
  if (spec.lifecycle !== 'production') lines.push(`- **稳定性提示**：本系统 lifecycle=${cell(spec.lifecycle)}，属于实验性能力，不是稳定可选；新项目默认不选用，须显式评估后再声明。`);
  const entry = system.metadata.annotations?.['kaiwu.dev/system-entry'];
  if (entry) lines.push(`- **代码入口（系统门面）**：\`import * as api from '#platform/${cell(name)}'\`，入口 \`${cell(shortPath(entry))}\`；也可按归位层使用 \`#层码\` 正门。`);
  else lines.push('- **代码入口**：按归位层使用 `#层码` 正门（本系统暂未启用系统级门面，准入标准见 ADR-0046）。');
  lines.push('- **改能力**：先改 `governance/J02_docs/software-catalog/catalog.json` 与对应契约，再跑 `node platform/quality/J06_scripts/脚本/检查全部.mjs --fix`。');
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
  lines.push('- 全量门禁：`node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet`');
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
  const list = (key, arr) => {
    if (!arr?.length) return;
    lines.push(`  ${key}:`);
    for (const v of arr) lines.push(`    - ${q(v)}`);
  };
  list('dependsOn', sp.dependsOn);
  list('providesApis', sp.providesApis);
  list('consumesApis', sp.consumesApis);
  return lines.join('\n') + '\n';
}

function renderTree(catalog, idx) {
  const out = ['kaiwu 平台（15 个系统按 Domain 分组，括号内为归位层数）'];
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
  const lines = [GENERATED_HEAD, '', '# kaiwu 平台软件目录（Software Catalog）', ''];
  lines.push('> 顶层看系统，系统内部看层。每个 System 是一件可独立演进的平台资产；Component 是它名下的原分层（83 层全部归位、一层一主）；API 是它对外的契约。实体字段沿用行业通用模型（kind / metadata.name / spec.owner / spec.lifecycle / dependsOn / providesApis / consumesApis）。**项目是主体，平台是可复用能力库：项目按需选用本目录里的 System，装配不代表归属。**', '');
  lines.push('## 怎么用', '');
  lines.push('- 决策与新人：看下面「系统总表」与「层级图」，细节进 `entries/<system>.md`；', '- 项目：项目是主体，按需在 `projects/<id>/project.json` 的 `systems` 选用 System（只写 System 名，写错或漏写由门禁拦；`runtime: host`（含缺省）须声明 `host`）；', '- 代码：默认按归位层的 `#层码` 正门；声明了 `kaiwu.dev/system-entry` 的系统可经 `#platform/<system>` 系统门面（ADR-0046 试点）；', '- 改边界：先改 `catalog.json`，再跑生成器与门禁；本文件与 `entries/` 是投影，不手改；', '- 一条命令：`node platform/governance/J03_rules/门禁/检查软件目录.mjs`。', '');
  lines.push('## 总览', '');
  lines.push(`- Domain ${(catalog.domains || []).length} 个 / System ${systems.length} 个 / Component ${components.length} 个 / API ${apis.length} 个`);
  lines.push(`- System lifecycle：production ${prod} 个（稳定可选） / experimental ${exp} 个（实验性，不是稳定可选，新项目默认不选用）`, '');
  lines.push('## 系统总表', '', '| Domain | System | 中文 | 一句话职责 | owner | lifecycle | 层数 | 归位层 |', '|---|---|---|---|---|---|---|---|');
  for (const s of systems) {
    const layers = (idx.compBySystem.get(s.metadata.name) || []).map((c) => c.spec.layer).join(' ');
    lines.push(`| ${cell(s.spec.domain)} | [\`${cell(s.metadata.name)}\`](entries/${cell(s.metadata.name)}.md) | ${cell(s.metadata.title)} | ${cell(s.metadata.description)} | \`${cell(s.spec.owner)}\` | ${cell(s.spec.lifecycle)} | ${(idx.compBySystem.get(s.metadata.name) || []).length} | ${layers} |`);
  }
  lines.push('', '## 层级图', '', '```', renderTree(catalog, idx), '```', '');
  lines.push('## 归位全表（83 层，一层一主）', '');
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
