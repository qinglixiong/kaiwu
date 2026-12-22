import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { indexCatalog, consumerMap, renderCatalog, renderEntry, renderSystemReadme, renderSystemCatalogInfo } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const genRoot = path.resolve(here, '..');
const skeletonRoot = path.resolve(genRoot, '../../../..');
const catalogFile = path.join(skeletonRoot, 'governance/J02_docs/software-catalog/catalog.json');
const catalog = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));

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

test('系统门面：catalog 注解投影到 catalog-info 与 README 怎么用', () => {
  const idx = indexCatalog(catalog);
  const rev = consumerMap(idx.systems);
  for (const name of ['contracts', 'data']) {
    const s = idx.systems.find((x) => x.metadata.name === name);
    assert.ok(s.metadata.annotations?.['kaiwu.dev/system-entry'] === `platform/${name}/index.mjs`);
    const y = renderSystemCatalogInfo(s, idx);
    assert.ok(y.includes('annotations:'));
    assert.ok(y.includes('"kaiwu.dev/system-entry": "platform/' + name + '/index.mjs"'));
    const md = renderSystemReadme(s, idx, rev);
    assert.ok(md.includes('## 怎么用'));
    assert.ok(md.includes(`#platform/${name}`));
  }
  const other = idx.systems.find((x) => !x.metadata.annotations?.['kaiwu.dev/system-entry']);
  assert.ok(renderSystemReadme(other, idx, rev).includes('暂未启用系统级门面'));
});
