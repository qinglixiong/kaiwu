// I03 跨层契约测试 · 壳槽位契约（App Shell Named Slots + Capability Declaration）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_CONTRACT } from '#a10';
import { createPageModel, validatePageModel, h } from '#a01';
import { validate } from '../../../J_governance/J03_rules/门禁/lib/schema-lite.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const A10 = path.join(skeletonRoot, 'A_client/A10_design_system');
const contractPath = path.join(A10, 'shells/contract/shell-contract.json');
const schemaPath = path.join(A10, 'shells/contract/shell-capabilities.schema.json');

test('槽位契约唯一源：12 个标准槽位、id 唯一、main 必填、无隐式降级', () => {
  const c = SHELL_CONTRACT;
  assert.equal(c.$schema, 'a10/shell-contract@1');
  assert.match(c.version, /^\d+\.\d+\.\d+$/);
  assert.equal(c.slots.length, 12);
  assert.equal(new Set(c.slots.map((s) => s.id)).size, 12);
  assert.deepEqual(c.requiredSlots, ['main']);
  assert.equal(c.policies.unknownSlot, 'error');
  assert.equal(c.policies.implicitFallback, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(contractPath, 'utf8')), c);
});

test('每套已登记壳的能力声明覆盖全部槽位并通过 schema；缺槽/未知槽/隐式降级均被拒', () => {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ids = SHELL_CONTRACT.slots.map((s) => s.id);
  const shellsDir = path.join(A10, 'shells');
  const shells = fs.readdirSync(shellsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
    .map((e) => e.name).sort();
  assert.ok(shells.length >= 2);
  for (const name of shells) {
    const cap = JSON.parse(fs.readFileSync(path.join(shellsDir, name, 'capabilities.json'), 'utf8'));
    assert.deepEqual(validate(cap, schema), [], `${name} 未过能力声明 schema`);
    assert.equal(cap.shell, name);
    assert.equal(cap.contractVersion, SHELL_CONTRACT.version);
    for (const id of ids) assert.ok(id in cap.slots, `${name} 缺槽位声明 ${id}`);
    for (const req of SHELL_CONTRACT.requiredSlots) assert.equal(cap.slots[req].state, 'provided', `${name} 必填槽 ${req} 须 provided`);
    for (const [sid, c] of Object.entries(cap.slots)) {
      if (c.state === 'degraded') {
        assert.ok(c.degradation && ids.includes(c.degradation.target) && c.degradation.target !== sid);
        assert.equal(cap.slots[c.degradation.target].state, 'provided');
      } else {
        assert.equal(c.degradation, undefined);
      }
    }
    assert.ok(validate({ ...cap, slots: { ...cap.slots, unknown: { state: 'provided' } } }, schema).length > 0, '未知槽位应被 schema 拒绝');
    const missing = { ...cap, slots: { ...cap.slots } };
    delete missing.slots.main;
    assert.ok(validate(missing, schema).length > 0, '缺槽位应被 schema 拒绝');
  }
});

test('页面模型可脱离壳构造并通过契约校验；壳布局类一律拒绝', () => {
  const model = createPageModel({
    id: 'demo',
    title: '演示页',
    chrome: 'shell',
    requiredSlots: ['main'],
    content: [h('section', { class: 'app-page' }, [h('p', {}, 'hello')])],
  });
  assert.deepEqual(validatePageModel(model), []);
  assert.ok(validatePageModel({ ...model, content: [h('div', { class: 'hs-canvas' })] }).some((e) => e.includes('壳布局类')));
  assert.ok(validatePageModel({ ...model, content: [h('div', { class: 'hs-page-head' })] }).some((e) => e.includes('壳布局类')));
});
