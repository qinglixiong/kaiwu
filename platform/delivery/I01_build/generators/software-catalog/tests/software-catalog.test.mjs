import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { indexCatalog, consumerMap, facadeNamespaces, renderCatalog, renderEntry, renderSystemReadme, renderSystemCatalogInfo } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const genRoot = path.resolve(here, '..');
const skeletonRoot = path.resolve(genRoot, '../../../..'); // platform/
const repoRoot = path.resolve(skeletonRoot, '..');
const catalogFile = path.join(skeletonRoot, 'governance/J02_docs/software-catalog/catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));

const SEMVER_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

test('catalog：15 个 System、83 个 Component，引用与归位自洽', () => {
  const idx = indexCatalog(catalog);
  assert.equal(idx.systems.length, 15);
  assert.equal(idx.components.length, 83);
  const sysNames = new Set(idx.systems.map((s) => s.metadata.name));
  for (const c of idx.components) assert.ok(sysNames.has(c.spec.system), `未知 system：${c.spec.system}`);
  const layers = idx.components.map((c) => c.spec.layer).sort();
  assert.equal(new Set(layers).size, 83);
  const names = new Set([...idx.systems, ...idx.components, ...idx.apis].map((e) => `${e.kind}:${e.metadata.name}`));
  assert.equal(names.size, idx.systems.length + idx.components.length + idx.apis.length);
});

test('catalog v2：schema=software-catalog/2，System 必填字段、版本阈值与门面策略自洽', () => {
  assert.equal(catalog.schema, 'software-catalog/2');
  const idx = indexCatalog(catalog);
  for (const s of idx.systems) {
    const sp = s.spec;
    assert.match(sp.version, SEMVER_RE, `${s.metadata.name} spec.version`);
    assert.ok(['runtime', 'tooling'].includes(sp.consumption), `${s.metadata.name} consumption`);
    assert.equal(sp.compatibility, 'semver', `${s.metadata.name} compatibility`);
    assert.ok(typeof sp.support?.channel === 'string' && sp.support.channel.trim(), `${s.metadata.name} support.channel`);
    assert.ok(typeof sp.support?.response === 'string' && sp.support.response.trim(), `${s.metadata.name} support.response`);
    for (const k of ['whenToUse', 'whenNotToUse']) {
      assert.ok(Array.isArray(sp[k]) && sp[k].length > 0, `${s.metadata.name} ${k} 非空数组`);
      assert.ok(sp[k].every((x) => typeof x === 'string' && x.trim()), `${s.metadata.name} ${k} 项非空字符串`);
    }
    assert.ok(Array.isArray(sp.examples) && sp.examples.length > 0, `${s.metadata.name} examples 非空`);
    for (const ex of sp.examples) assert.ok(fs.existsSync(path.join(repoRoot, ex)), `${s.metadata.name} example 存在：${ex}`);
    assert.ok(Array.isArray(sp.releases) && sp.releases.length > 0, `${s.metadata.name} releases 非空`);
    assert.equal(sp.releases[0].version, sp.version, `${s.metadata.name} 最新发布版本等于 spec.version`);
    for (const r of sp.releases) {
      assert.match(r.version, SEMVER_RE, `${s.metadata.name} release.version`);
      assert.match(r.date, DATE_RE, `${s.metadata.name} release.date`);
      assert.ok(typeof r.summary === 'string' && r.summary.trim(), `${s.metadata.name} release.summary`);
    }
    if (sp.lifecycle === 'production') assert.ok(Number(sp.version.split('.')[0]) >= 1, `${s.metadata.name} production ≥1.0.0`);
    if (sp.lifecycle === 'experimental') assert.ok(Number(sp.version.split('.')[0]) < 1, `${s.metadata.name} experimental <1.0.0`);
    const expectedFacade = sp.consumption === 'runtime' && sp.lifecycle === 'production';
    const hasAnnotation = Boolean(s.metadata.annotations?.['kaiwu.dev/system-entry']);
    assert.equal(hasAnnotation, expectedFacade, `${s.metadata.name} 门面注解当且仅当 runtime+production`);
    if (expectedFacade) {
      assert.equal(s.metadata.annotations['kaiwu.dev/system-entry'], `platform/${s.metadata.name}/index.mjs`);
      assert.ok(fs.existsSync(path.join(repoRoot, `platform/${s.metadata.name}/index.mjs`)));
    }
  }
});

test('渲染：目录含系统总表与全部系统名；条目含实体引用与归位层', () => {
  const idx = indexCatalog(catalog);
  const rev = new Map(idx.systems.map((s) => [s.metadata.name, []]));
  const md = renderCatalog(catalog, idx, rev);
  assert.ok(md.includes('系统总表'));
  assert.ok(md.includes('归位全表'));
  for (const s of idx.systems) assert.ok(md.includes(s.metadata.name), `目录缺系统 ${s.metadata.name}`);
  const first = idx.systems[0];
  const entry = renderEntry(catalog, first, idx, rev);
  assert.ok(entry.includes(`system:kaiwu/${first.metadata.name}`));
  assert.ok(entry.includes('归位层'));
});

test('目录.md：系统总表含版本/门面列、版本口径小节与 ADR-0048 门面说法', () => {
  const idx = indexCatalog(catalog);
  const rev = consumerMap(idx.systems);
  const md = renderCatalog(catalog, idx, rev);
  assert.ok(md.includes('| 版本 | 门面 |'));
  assert.ok(md.includes('版本与生命周期口径'));
  assert.ok(md.includes('ADR-0048'));
  assert.ok(md.includes('`#platform/app-shell`'));
  assert.ok(md.includes('`#platform/design-system`'));
  assert.ok(!md.includes('ADR-0046 试点'), '旧门面试点说法应已移除');
  const deliveryRow = md.split('\n').find((l) => l.includes('[`delivery`](entries/delivery.md)'));
  assert.ok(deliveryRow, '总表含 delivery 行');
  assert.ok(deliveryRow.includes('| 1.0.0 | — |'), 'tooling 系统门面列显示 —');
  const clientRow = md.split('\n').find((l) => l.includes('[`client-runtime`](entries/client-runtime.md)'));
  assert.ok(clientRow, '总表含 client-runtime 行');
  assert.ok(clientRow.includes('| 0.1.0 | — |'), 'experimental 系统门面列显示 —');
});

test('entries：条目投影版本/消费/兼容/场景/示例/支持/发布记录/门面命名空间', () => {
  const idx = indexCatalog(catalog);
  const rev = consumerMap(idx.systems);
  const app = idx.systems.find((s) => s.metadata.name === 'app-shell');
  const e = renderEntry(catalog, app, idx, rev);
  assert.ok(e.includes('| 版本 | 1.0.0 |'));
  assert.ok(e.includes('| 消费类型 | runtime |'));
  assert.ok(e.includes('| 兼容策略 | semver |'));
  assert.ok(e.includes('| 支持渠道 |'));
  assert.ok(e.includes('适用场景（whenToUse）'));
  assert.ok(e.includes('不适用场景（whenNotToUse）'));
  assert.ok(e.includes('示例（examples）'));
  assert.ok(e.includes('发布记录（releases）'));
  assert.ok(e.includes('系统门面命名空间'));
  assert.ok(e.includes('`view`'));
  assert.ok(e.includes('platform/app-shell/A01_view/src/index.mjs'));
  assert.ok(e.includes('2026-12-22'));
  assert.ok(e.includes('projects/cockpit'));

  const delivery = idx.systems.find((s) => s.metadata.name === 'delivery');
  const ed = renderEntry(catalog, delivery, idx, rev);
  assert.ok(ed.includes('| 消费类型 | tooling |'));
  assert.ok(ed.includes('本系统未开门面'));
  assert.ok(!ed.includes('`#platform/delivery`'), '无门面条目不得出现 #platform/delivery');
});

test('系统门牌 README：15 个系统均有标题/职责/归位组件/契约区块', () => {
  const idx = indexCatalog(catalog);
  const rev = new Map(idx.systems.map((s) => [s.metadata.name, []]));
  for (const s of idx.systems) {
    const md = renderSystemReadme(s, idx, rev);
    assert.ok(md.includes(`# ${s.metadata.name} · ${s.metadata.title}`));
    assert.ok(md.includes('归位组件'));
    assert.ok(md.includes('对外契约'));
    for (const c of idx.compBySystem.get(s.metadata.name)) assert.ok(md.includes(c.spec.layer));
  }
});

test('系统门牌 README：版本/适用场景/示例/支持渠道与门面分流用法', () => {
  const idx = indexCatalog(catalog);
  const rev = consumerMap(idx.systems);
  const app = idx.systems.find((s) => s.metadata.name === 'app-shell');
  const md = renderSystemReadme(app, idx, rev);
  assert.ok(md.includes('1.0.0（兼容策略 semver）'));
  assert.ok(md.includes('| 消费类型 | runtime |'));
  assert.ok(md.includes('| 支持渠道 |'));
  assert.ok(md.includes('## 适用场景'));
  assert.ok(md.includes('## 示例'));
  assert.ok(md.includes("import { view } from " + "'#platform/app-shell'"));
  assert.ok(md.includes('platform/app-shell/index.mjs'));

  const delivery = idx.systems.find((s) => s.metadata.name === 'delivery');
  const mdD = renderSystemReadme(delivery, idx, rev);
  assert.ok(mdD.includes('## 适用场景'));
  assert.ok(mdD.includes('## 示例'));
  assert.ok(mdD.includes('不提供 `#platform/delivery` 门面'));
  assert.ok(!mdD.includes('import {'), '无门面系统 README 不得给门面 import 示例');

  const client = idx.systems.find((s) => s.metadata.name === 'client-runtime');
  const mdC = renderSystemReadme(client, idx, rev);
  assert.ok(mdC.includes('不提供 `#platform/client-runtime` 门面'));
});

test('catalog-info.yaml：Backstage System 实体字段由 catalog.json 原样投影', () => {
  const idx = indexCatalog(catalog);
  for (const s of idx.systems) {
    const y = renderSystemCatalogInfo(s, idx);
    assert.ok(y.includes('apiVersion: backstage.io/v1alpha1'));
    assert.ok(y.includes('kind: System'));
    assert.ok(y.includes(`name: ${JSON.stringify(s.metadata.name)}`));
    assert.ok(y.includes(`owner: ${JSON.stringify(s.spec.owner)}`));
    assert.ok(y.includes(`lifecycle: ${JSON.stringify(s.spec.lifecycle)}`));
    for (const d of s.spec.dependsOn || []) assert.ok(y.includes(`- ${JSON.stringify(d)}`));
    for (const a of s.spec.providesApis || []) assert.ok(y.includes(`- ${JSON.stringify(a)}`));
  }
});

test('catalog-info.yaml：投影 v2 字段 version/consumption/compatibility/support/场景/示例/releases', () => {
  const idx = indexCatalog(catalog);
  for (const s of idx.systems) {
    const sp = s.spec;
    const y = renderSystemCatalogInfo(s, idx);
    assert.ok(y.includes(`version: ${JSON.stringify(sp.version)}`));
    assert.ok(y.includes(`consumption: ${JSON.stringify(sp.consumption)}`));
    assert.ok(y.includes(`compatibility: ${JSON.stringify(sp.compatibility)}`));
    assert.ok(y.includes('support:'));
    assert.ok(y.includes(`channel: ${JSON.stringify(sp.support.channel)}`));
    assert.ok(y.includes(`response: ${JSON.stringify(sp.support.response)}`));
    for (const k of ['whenToUse', 'whenNotToUse', 'examples']) {
      assert.ok(y.includes(`${k}:`), `${s.metadata.name} yaml ${k}`);
      for (const v of sp[k]) assert.ok(y.includes(`- ${JSON.stringify(v)}`));
    }
    assert.ok(y.includes('releases:'));
    for (const r of sp.releases) {
      assert.ok(y.includes(`- version: ${JSON.stringify(r.version)}`));
      assert.ok(y.includes(`date: ${JSON.stringify(r.date)}`));
      assert.ok(y.includes(`summary: ${JSON.stringify(r.summary)}`));
    }
  }
});

test('facadeNamespaces：从门面 index.mjs 解析按层命名空间，无门面返回空数组', () => {
  const idx = indexCatalog(catalog);
  const app = idx.systems.find((s) => s.metadata.name === 'app-shell');
  assert.deepEqual(facadeNamespaces(app), [{ ns: 'view', source: 'platform/app-shell/A01_view/src/index.mjs' }]);
  const ds = idx.systems.find((s) => s.metadata.name === 'design-system');
  assert.deepEqual(facadeNamespaces(ds).map((x) => x.ns), ['interaction', 'rendering', 'designSystem']);
  const host = idx.systems.find((s) => s.metadata.name === 'host');
  assert.deepEqual(facadeNamespaces(host).map((x) => x.ns), ['compositionRoot', 'scheduler', 'transaction', 'kernel']);
  const delivery = idx.systems.find((s) => s.metadata.name === 'delivery');
  assert.deepEqual(facadeNamespaces(delivery), []);
});

test('生成物与正本一致（--check 通过）', () => {
  const r = spawnSync(process.execPath, [path.join(genRoot, 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});

test('反向依赖按系统去重：同一系统被多条契约引用只列一次', () => {
  const fake = [
    { kind: 'System', metadata: { name: 'a' }, spec: { dependsOn: [], consumesApis: ['api:b/x', 'api:b/y'] } },
    { kind: 'System', metadata: { name: 'b' }, spec: { dependsOn: [], consumesApis: [] } },
  ];
  const rev = consumerMap(fake);
  assert.deepEqual(rev.get('b'), ['a']);
  const idx = indexCatalog(catalog);
  for (const [target, users] of consumerMap(idx.systems)) {
    assert.equal(new Set(users).size, users.length, `${target} 反向依赖有重复`);
  }
});

test('系统门面：8 个 runtime+production 系统注解投影到 catalog-info 与 README 怎么用；其余系统无门面', () => {
  const idx = indexCatalog(catalog);
  const rev = consumerMap(idx.systems);
  const facadeNames = ['app-shell', 'design-system', 'iam', 'contracts', 'resource-engine', 'data', 'host', 'cross-cutting'];
  for (const name of facadeNames) {
    const s = idx.systems.find((x) => x.metadata.name === name);
    assert.ok(s, `缺系统 ${name}`);
    assert.equal(s.metadata.annotations?.['kaiwu.dev/system-entry'], `platform/${name}/index.mjs`);
    const y = renderSystemCatalogInfo(s, idx);
    assert.ok(y.includes('annotations:'));
    assert.ok(y.includes(`"kaiwu.dev/system-entry": "platform/${name}/index.mjs"`));
    const md = renderSystemReadme(s, idx, rev);
    assert.ok(md.includes(`#platform/${name}`));
    assert.ok(md.includes('系统门面'));
  }
  for (const s of idx.systems.filter((x) => !x.metadata.annotations?.['kaiwu.dev/system-entry'])) {
    const md = renderSystemReadme(s, idx, rev);
    assert.ok(md.includes(`不提供 \`#platform/${s.metadata.name}\` 门面`));
  }
});
