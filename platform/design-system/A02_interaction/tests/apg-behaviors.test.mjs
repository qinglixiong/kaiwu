// A02 新增 APG 组件行为测试：页签的漫游焦点、工具提示的延迟与 Escape、提示消息的关闭与播报角色。
// 只测纯逻辑：不需要浏览器，也不碰 DOM。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { createDispatcher, createTabs, createTooltip, createToast } from '../behaviors/index.mjs';

const intents = JSON.parse(fs.readFileSync(new URL('../contracts/intents.json', import.meta.url), 'utf8'));

function setup() {
  const log = [];
  const dispatcher = createDispatcher({ intents: intents.intents }, (r) => log.push(r));
  return { dispatcher, log };
}

test('页签：方向键只移动焦点，Enter 才切换选中（自动激活）', () => {
  const { dispatcher, log } = setup();
  const tabs = createTabs({
    id: 'view-tabs',
    items: [{ id: 'overview' }, { id: 'detail' }],
    dispatcher,
  });
  assert.equal(tabs.activeId, 'overview');

  tabs.handleKey({ key: 'ArrowRight' });
  assert.equal(tabs.focusId, 'detail', '焦点应右移');
  assert.equal(tabs.activeId, 'overview', '焦点移动不应改变选中');
  assert.equal(log.at(-1).id, 'tabs.move');
  assert.equal(log.at(-1).payload.direction, 'next');

  tabs.handleKey({ key: 'Enter' });
  assert.equal(tabs.activeId, 'detail', 'Enter 应选中聚焦的页签');
  assert.equal(log.at(-1).id, 'tabs.change');
  assert.equal(log.at(-1).payload.value, 'detail');

  /* 首尾循环：从最后一个再往右回到第一个 */
  tabs.handleKey({ key: 'ArrowRight' });
  assert.equal(tabs.focusId, 'overview');
  tabs.handleKey({ key: 'Home' });
  assert.equal(tabs.focusId, 'overview');
});

test('页签：禁用的页签被跳过，且不能被选中', () => {
  const { dispatcher } = setup();
  const tabs = createTabs({
    id: 't',
    items: [{ id: 'a' }, { id: 'b', disabled: true }, { id: 'c' }],
    dispatcher,
  });
  tabs.handleKey({ key: 'ArrowRight' });
  assert.equal(tabs.focusId, 'c', '禁用的 b 应被跳过');
  assert.equal(tabs.change('b'), null, '禁用页签不可选中');
});

test('页签：ARIA 事实每项都有 panelId，且只有一个 tabIndex=0', () => {
  const { dispatcher } = setup();
  const tabs = createTabs({ id: 't', items: [{ id: 'a' }, { id: 'b' }], dispatcher });
  const facts = tabs.tabs();
  assert.deepEqual(facts.map((f) => f.panelId), ['a-panel', 'b-panel']);
  assert.equal(facts.filter((f) => f.tabIndex === 0).length, 1);
  assert.equal(facts.filter((f) => f.selected).length, 1);
});

test('工具提示：指针悬停有延迟，键盘聚焦立即出现；Escape 关闭', () => {
  const { dispatcher, log } = setup();
  const tip = createTooltip({ id: 'tip-1', dispatcher, delay: 300 });
  tip.intentOpen('pointer');
  assert.equal(tip.open, false, '延迟未到不应显示');
  tip.intentOpen('keyboard');
  assert.equal(tip.open, true, '键盘聚焦应立即显示');
  assert.equal(log.at(-1).id, 'tooltip.open');
  assert.equal(log.at(-1).payload.source, 'keyboard');

  tip.handleKey({ key: 'Escape' });
  assert.equal(tip.open, false);
  assert.equal(log.at(-1).id, 'tooltip.close');
});

test('提示消息：默认 polite+status，错误态升为 assertive+alert，关闭只发一次', () => {
  const { dispatcher, log } = setup();
  const ok = createToast({ id: 'toast-1', dispatcher, tone: 'success' });
  assert.equal(ok.role, 'status');
  assert.equal(ok.live, 'polite');
  ok.close('pointer');
  assert.equal(ok.visible, false);
  assert.equal(log.at(-1).id, 'toast.close');
  assert.equal(ok.close('pointer'), null, '已关闭不应重复播报');

  const bad = createToast({ id: 'toast-2', dispatcher, tone: 'danger' });
  assert.equal(bad.role, 'alert');
  assert.equal(bad.live, 'assertive');
});
