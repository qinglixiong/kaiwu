import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELL_CONTRACT } from '#a10';
import { h } from '#a01';
import { PAGE_MODEL_PROTOCOL, SLOT_IDS, SHELL_LAYOUT_CLASSES, validatePageModel, createPageModel } from '../src/index.mjs';

test('槽位词典唯一源来自 A10 契约且包含必填 main', () => {
  assert.equal(PAGE_MODEL_PROTOCOL, 'a01/page-model@1');
  assert.deepEqual([...SLOT_IDS], SHELL_CONTRACT.slots.map((s) => s.id));
  assert.ok(SLOT_IDS.includes('main'));
  assert.deepEqual(SHELL_CONTRACT.requiredSlots, ['main']);
});

test('合法页面模型：shell 页头模式 + 正文数组 + overlay 槽位，构造后冻结', () => {
  const m = createPageModel({
    id: 'projects',
    title: '项目表',
    description: '页面说明',
    icon: 'folder',
    breadcrumb: [{ label: '首页', href: '/' }, { label: '项目' }],
    actions: [h('button', { class: 'hs-btn is-primary', type: 'button' }, '登记项目')],
    requiredSlots: ['main', 'overlay'],
    content: [h('section', { class: 'hs-dash-fragment-x' }, [h('p', {}, '内容')])],
    slots: { overlay: [h('div', { class: 'hs-dialog' }, '对话框')] },
  });
  assert.equal(m.id, 'projects');
  assert.equal('chrome' in m, false);
  assert.ok(Object.isFrozen(m));
  assert.deepEqual(validatePageModel(m), []);
});

test('页面模型一律拒绝壳布局类与页头框架类（无过渡模式）', () => {
  for (const cls of ['hs-shell', 'hs-page', 'hs-page-head', 'hs-dash-page-scroll', 'hs-dash-fragment']) {
    const errs = validatePageModel({ id: 'x', title: 'X', content: h('div', { class: cls }) });
    assert.ok(errs.some((e) => e.includes('壳布局类')), `${cls} 应被拒`);
  }
  assert.ok(SHELL_LAYOUT_CLASSES.includes('hs-page-head'));
});

test('拒绝壳指令属性、壳节点 id、未知槽位、已废弃 chrome 字段与夹带私有字段', () => {
  const base = { id: 'x', title: 'X', content: h('div') };
  assert.ok(validatePageModel({ ...base, content: h('div', { 'data-shell-action': 'rail-toggle' }) }).some((e) => e.includes('壳指令属性')));
  assert.ok(validatePageModel({ ...base, content: h('main', { id: 'hs-main' }) }).some((e) => e.includes('壳节点 id')));
  assert.ok(validatePageModel({ ...base, requiredSlots: ['made-up'] }).some((e) => e.includes('未知槽位')));
  assert.ok(validatePageModel({ ...base, chrome: 'shell' }).some((e) => e.includes('不允许的字段')));
  assert.ok(validatePageModel({ ...base, chrome: 'content' }).some((e) => e.includes('不允许的字段')));
  assert.ok(validatePageModel({ ...base, shellKind: 'console' }).some((e) => e.includes('不允许的字段')));
  assert.throws(() => createPageModel({ ...base, content: h('div', { class: 'hs-rail' }) }), /页面模型不合法/);
});

test('requiredFeatures：能力目录来自 A10 契约；合法保留、未知/重复拒绝', async () => {
  const { FEATURE_IDS } = await import('../src/index.mjs');
  assert.deepEqual([...FEATURE_IDS], SHELL_CONTRACT.features);
  const m = createPageModel({ id: 'tabs-page', title: '页签页', requiredSlots: ['main'], requiredFeatures: ['tabs'], content: h('div', {}, 'x') });
  assert.deepEqual([...m.requiredFeatures], ['tabs']);
  assert.deepEqual(validatePageModel(m), []);
  assert.deepEqual([...createPageModel({ id: 'plain', title: '普通页', content: h('div') }).requiredFeatures], []);
  assert.ok(validatePageModel({ id: 'x', title: 'X', requiredFeatures: ['no-such-feature'], content: h('div') }).some((e) => e.includes('未知壳级能力')));
  assert.ok(validatePageModel({ id: 'x', title: 'X', requiredFeatures: ['tabs', 'tabs'], content: h('div') }).some((e) => e.includes('重复能力')));
  assert.ok(validatePageModel({ id: 'x', title: 'X', requiredFeatures: 'tabs', content: h('div') }).some((e) => e.includes('须为数组')));
});
