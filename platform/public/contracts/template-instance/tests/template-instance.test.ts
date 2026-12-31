import assert from 'node:assert/strict';
import test from 'node:test';
import {
  allowsEntitlement,
  recomposeCoordinates,
  SUPPORTED_TEMPLATE_CONTRACTS,
  TEMPLATE_INSTANCE_SCHEMA_ID,
  templateViewKey,
  validateTemplateCoordinates,
  validateTemplateInstance,
  type TemplateDimensions,
  type TemplateInstance,
} from '../src/index.ts';

const dimensions: TemplateDimensions = {
  shell: new Set(['console', 'topnav']),
  theme: new Set(['cockpit-theme']),
  themeMode: new Set(['light', 'dark']),
  pageLayout: new Set(['single', 'split-detail', 'two-column']),
  pageTemplate: new Set(['template-list']),
  end: new Set(['desktop', 'tablet', 'mobile']),
};

function validInstance(): TemplateInstance {
  return {
    schema: TEMPLATE_INSTANCE_SCHEMA_ID,
    id: 'console-overview',
    title: '驾驶舱概览',
    coordinates: { shell: 'console', theme: 'cockpit-theme', themeMode: 'light', pageLayout: 'single', pageTemplate: 'template-list', ends: ['desktop', 'tablet', 'mobile'] },
    content: {
      defaultCase: 'default',
      cases: [{ id: 'default', title: '默认案例', values: { title: '概览' } }],
    },
    provenance: {
      source: 'local-fs',
      uri: 'local://platform/app/template-catalog/data/console-overview.json',
      license: { owner: 'Kaiwu 平台样例', entitlement: 'preview' },
    },
    contracts: { ...SUPPORTED_TEMPLATE_CONTRACTS },
  };
}

test('合法实例通过封闭维度与契约版本校验', () => {
  const result = validateTemplateInstance(validInstance(), dimensions);
  assert.deepEqual(result.errors, []);
});

test('坐标必须落在平台封闭维度内，实例不得反向扩充维度', () => {
  const instance = validInstance();
  const bad = { ...instance, coordinates: { ...instance.coordinates, shell: 'unknown-shell' } };
  const result = validateTemplateInstance(bad, dimensions);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some((error) => error.includes('coordinates.shell')));
  assert.equal(validateTemplateCoordinates({ ...instance.coordinates, ends: ['desktop', 'desktop'] }, dimensions).ok, false);
});

test('契约版本不兼容、授权分级与内容寻址不合法时明确拒绝', () => {
  const instance = validInstance();
  const badContract = validateTemplateInstance({ ...instance, contracts: { ...instance.contracts, shellSlots: 'kaiwu.shell-slots/2' } }, dimensions);
  assert.equal(badContract.ok, false);
  assert.ok(badContract.errors.some((error) => error.includes('contracts.shellSlots')));
  const badHash = validateTemplateInstance({
    ...instance, provenance: { ...instance.provenance, hash: 'sha256:not-hex' },
  }, dimensions);
  assert.equal(badHash.ok, false);
  assert.equal(allowsEntitlement('metadata', 'preview'), false);
  assert.equal(allowsEntitlement('preview', 'metadata'), true);
  assert.equal(allowsEntitlement('export', 'preview'), true);
});

test('单维重组只换坐标，非法组合明确拒绝且不静默降级', () => {
  const base = validInstance().coordinates;
  const retheme = recomposeCoordinates(base, { themeMode: 'dark' }, dimensions);
  assert.equal(retheme.ok, true);
  assert.equal(retheme.coordinates?.themeMode, 'dark');
  assert.equal(retheme.coordinates?.shell, 'console');
  assert.equal(retheme.coordinates?.pageTemplate, 'template-list');
  const bad = recomposeCoordinates(base, { shell: 'not-registered' }, dimensions);
  assert.equal(bad.ok, false);
  assert.equal(bad.coordinates, undefined);
  assert.equal(templateViewKey(base, 'default'), templateViewKey({ ...base, ends: ['mobile', 'desktop', 'tablet'] }, 'default'));
});
