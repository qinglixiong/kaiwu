import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { DEFAULT_FRONTEND_DIR } from '../../showcase/index.ts';
import { loadAssetProjection } from '../../showcase/model/projection.ts';
import {
  dimensionsOf,
  loadLocalInstances,
  loadTemplateInstances,
  LOCAL_TEMPLATE_DIR,
  resolveTemplateView,
  RESERVED_SOURCE_REASON,
  TEMPLATE_SOURCE_ADAPTERS,
} from '../index.ts';

const projection = loadAssetProjection(DEFAULT_FRONTEND_DIR);
const dimensions = dimensionsOf(projection);

test('封闭维度表从平台现行声明派生，不从实例反推', () => {
  assert.equal(dimensions.shell.size, projection.shells.length, '外壳维度直接来自投影，不额外维护候选表');
  assert.ok(dimensions.shell.has('console') && dimensions.shell.has('topnav'), '两个已实现外壳仍在维度里，实例坐标指向它们');
  assert.equal(projection.shells.filter((shell) => shell.form).length, 13, '13 种布局形态全部登记为可切换形态');
  assert.ok(dimensions.theme.has('cockpit-theme'));
  assert.ok(dimensions.pageTemplate.has('template-list'));
  assert.deepEqual([...dimensions.themeMode], ['light', 'dark']);
  assert.deepEqual([...dimensions.end], ['desktop', 'tablet', 'mobile']);
});

test('local-fs 源装载平台自有样例并通过实例契约校验', () => {
  const result = loadTemplateInstances('local-fs', dimensions);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.instances.map((item) => item.id), ['console-operations', 'topnav-workspace']);
  assert.equal(result.instances[0]?.provenance.license.entitlement, 'preview');
  assert.equal(result.instances[0]?.content.defaultCase, 'overview');
});

test('私有目录与托管目录为保留位：调用即明确拒绝，不静默降级', () => {
  for (const kind of ['private-registry', 'hosted-catalog'] as const) {
    assert.equal(TEMPLATE_SOURCE_ADAPTERS[kind].status, 'reserved');
    assert.throws(() => TEMPLATE_SOURCE_ADAPTERS[kind].load({ dimensions }), new RegExp(RESERVED_SOURCE_REASON[kind].slice(0, 12)));
    const result = loadTemplateInstances(kind, dimensions);
    assert.equal(result.ok, false);
    assert.equal(result.instances.length, 0);
    assert.ok(result.errors[0]?.includes(kind));
  }
});

test('非法实例文件点名报错，不静默丢弃', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-tpl-bad-'));
  try {
    fs.writeFileSync(path.join(dir, 'bad.json'), JSON.stringify({
      schema: 'kaiwu.template-instance/1', id: 'bad', title: '坏实例',
      coordinates: { shell: 'unknown-shell', theme: 'cockpit-theme', themeMode: 'light', pageTemplate: 'template-list', ends: ['desktop'] },
      content: { defaultCase: 'default', cases: [{ id: 'default', title: '默认', values: {} }] },
      provenance: { source: 'local-fs', uri: 'local://bad', license: { owner: 'x', entitlement: 'preview' } },
      contracts: { shellSlots: 'kaiwu.shell-slots/2', assetPreview: 'kaiwu.asset-preview/1' },
    }));
    const result = loadLocalInstances(dir, dimensions);
    assert.equal(result.ok, false);
    assert.equal(result.instances.length, 0);
    assert.ok(result.errors[0]?.includes('bad.json') && result.errors[0]?.includes('coordinates.shell'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('坐标换肤与换案例只改坐标或内容变量，未知坐标明确拒绝', () => {
  const { instances } = loadTemplateInstances('local-fs', dimensions, LOCAL_TEMPLATE_DIR);
  const dark = resolveTemplateView({ instances, dimensions, instanceId: 'console-operations', caseId: 'delivery', coordinatesPatch: { themeMode: 'dark' } });
  assert.equal(dark.ok, true);
  assert.equal(dark.coordinates?.themeMode, 'dark');
  assert.equal(dark.coordinates?.shell, 'console');
  assert.equal(dark.caseItem?.values['title'], '客户交付');
  const bad = resolveTemplateView({ instances, dimensions, instanceId: 'console-operations', coordinatesPatch: { shell: 'ghost' } });
  assert.equal(bad.ok, false);
  assert.equal(bad.coordinates, undefined);
});
