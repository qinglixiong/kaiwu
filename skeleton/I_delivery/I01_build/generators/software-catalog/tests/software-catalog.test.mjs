import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { indexCatalog, renderCatalog, renderEntry } from '../build.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const genRoot = path.resolve(here, '..');
const skeletonRoot = path.resolve(genRoot, '../../../..');
const catalogFile = path.join(skeletonRoot, 'J_governance/J02_docs/software-catalog/catalog.json');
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

test('生成物与正本一致（--check 通过）', () => {
  const r = spawnSync(process.execPath, [path.join(genRoot, 'build.mjs'), '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr || r.stdout);
});
