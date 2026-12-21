import test from 'node:test';
import assert from 'node:assert/strict';
import { SHELL_CONTRACT } from '#a10';
import { h } from '#a01';
import { PAGE_MODEL_PROTOCOL, SLOT_IDS, validatePageModel, createPageModel } from '../src/index.mjs';

test('槽位词典唯一源来自 A10 契约且包含必填 main', () => {
  assert.equal(PAGE_MODEL_PROTOCOL, 'a01/page-model@1');
  assert.deepEqual([...SLOT_IDS], SHELL_CONTRACT.slots.map((s) => s.id));
  assert.ok(SLOT_IDS.includes('main'));
  assert.deepEqual(SHELL_CONTRACT.requiredSlots, ['main']);
});

test('合法页面模型：只交描述与内容 VNode，可冻结', () => {
  const m = createPageModel({
    id: 'projects',
    title: '项目表',
    icon: 'folder',
    breadcrumb: [{ label: '首页', href: '/' }, { label: '项目' }],
    actions: [{ id: 'create', label: '登记项目', intent: 'primary' }],
    requiredSlots: ['main', 'detail-panel'],
    content: h('section', { class: 'hs-dash-fragment' }, [h('p', {}, '内容')]),
    slots: { 'detail-panel': [h('div', { class: 'hs-dash-card' }, '详情')] },
  });
  assert.equal(m.id, 'projects');
  assert.ok(Object.isFrozen(m));
  assert.deepEqual(validatePageModel(m), []);
});

test('拒绝壳布局类、壳指令属性与壳节点 id', () => {
  const badClass = createPageModelSafe({ content: h('div', { class: 'hs-shell hs-dash-fragment' }) });
  assert.match(badClass.join('；'), /壳布局类 hs-shell/);
  const badAttr = createPageModelSafe({ content: h('div', { 'data-shell-action': 'rail-toggle' }) });
  assert.match(badAttr.join('；'), /壳指令属性 data-shell-action/);
  const badId = createPageModelSafe({ content: h('main', { id: 'hs-main' }) });
  assert.match(badId.join('；'), /壳节点 id hs-main/);
});

test('拒绝未知槽位、缺失必填字段与夹带壳私有字段', () => {
  assert.ok(validatePageModel({ id: 'x', title: 'X', content: h('div'), requiredSlots: ['made-up'] }).some((e) => e.includes('未知槽位')));
  assert.ok(validatePageModel({ id: 'x', content: h('div') }).some((e) => e.includes('title')));
  assert.ok(validatePageModel({ id: 'x', title: 'X', content: h('div'), shellKind: 'console' }).some((e) => e.includes('不允许的字段')));
  assert.throws(() => createPageModel({ id: 'x', title: 'X', content: h('div', { class: 'hs-rail' }) }), /页面模型不合法/);
});

function createPageModelSafe(overrides) {
  return validatePageModel({ id: 'x', title: 'X', ...overrides });
}
