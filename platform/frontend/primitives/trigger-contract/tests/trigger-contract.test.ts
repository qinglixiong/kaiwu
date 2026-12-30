import assert from 'node:assert/strict';
import test from 'node:test';
import {
  TRIGGER_STATE_MACHINE,
  decideDismiss,
  decidePointerLeave,
  decideTriggerClick,
  decideTriggerHover,
  decideTriggerOpen,
} from '../src/state-machine.ts';

interface TriggerApi {
  initialTriggerState: () => { mode: string; level: number };
  decideTriggerHover: (s: { mode: string; level: number }, l: number) => { next: { mode: string; level: number }; action: string };
  decideTriggerOpen: (s: { mode: string; level: number }, l: number) => { next: { mode: string; level: number }; action: string };
  decideTriggerClick: (s: { mode: string; level: number }, l: number) => { next: { mode: string; level: number }; action: string };
  decidePointerLeave: (s: { mode: string; level: number }) => { next: { mode: string; level: number }; action: string };
  decideDismiss: (s: { mode: string; level: number }) => { next: { mode: string; level: number }; action: string };
}

const api = new Function(TRIGGER_STATE_MACHINE + '; return { initialTriggerState, decideTriggerHover, decideTriggerOpen, decideTriggerClick, decidePointerLeave, decideDismiss };')() as TriggerApi;

test('平台触发契约：三态迁移覆盖 hover 升级、pinned 稳定与五个显式关闭入口', () => {
  let s = api.initialTriggerState();
  assert.deepEqual(s, { mode: 'closed', level: -1 });
  assert.equal(api.decidePointerLeave(s).action, 'none');
  assert.equal(api.decideDismiss(s).action, 'none');

  // 入口一：hover 打开，仅本地预览
  s = api.decideTriggerHover(s, 1).next;
  assert.deepEqual(s, { mode: 'hover', level: 1 });
  assert.equal(api.decideTriggerHover(s, 0).action, 'none', '已打开时 hover 不重复打开');

  // hover→click 同触发器只升级，绝不关闭
  assert.equal(api.decideTriggerClick(s, 1).action, 'promote');
  s = api.decideTriggerClick(s, 1).next;
  assert.deepEqual(s, { mode: 'pinned', level: 1 });
  assert.equal(api.decidePointerLeave(s).action, 'none', 'pinned 不受指针离开影响');
  assert.equal(api.decidePointerLeave(s).next, s, '隐式离开不得产生新状态对象');

  // 入口二：pinned 再点同触发器显式收起
  assert.equal(api.decideTriggerClick(s, 1).action, 'close');
  assert.deepEqual(api.decideTriggerClick(s, 1).next, { mode: 'closed', level: -1 });

  // 入口五：切换到另一触发器
  s = api.decideTriggerClick(s, 0).next;
  assert.deepEqual(s, { mode: 'pinned', level: 0 });
  assert.equal(api.decideTriggerClick(s, 1).action, 'switch');
  assert.deepEqual(api.decideTriggerClick(s, 1).next, { mode: 'pinned', level: 1 });

  // 入口三/四：点外部与确认候选项统一走 decideDismiss
  assert.equal(api.decideDismiss(s).action, 'close');
  assert.deepEqual(api.decideDismiss(s).next, { mode: 'closed', level: -1 });
});

test('平台触发契约：幂等打开不切换，已钉住同层保持原状态对象', () => {
  const closed = api.initialTriggerState();
  const opened = api.decideTriggerOpen(closed, 0);
  assert.equal(opened.action, 'open');
  assert.deepEqual(opened.next, { mode: 'pinned', level: 0 });
  const again = api.decideTriggerOpen(opened.next, 0);
  assert.equal(again.action, 'none');
  assert.equal(again.next, opened.next, '已钉住时不得产生新状态对象');
  assert.equal(api.decideTriggerOpen(opened.next, 1).action, 'switch');
});

test('平台触发契约是唯一源码：TS 函数与浏览器内联字符串行为一致', () => {
  const states: Array<{ mode: 'closed' | 'hover' | 'pinned'; level: number }> = [
    { mode: 'closed', level: -1 },
    { mode: 'hover', level: 0 },
    { mode: 'hover', level: 1 },
    { mode: 'pinned', level: 0 },
    { mode: 'pinned', level: 1 },
  ];
  for (const state of states) {
    for (const level of [0, 1]) {
      assert.deepEqual(decideTriggerHover(state, level), api.decideTriggerHover(state, level));
      assert.deepEqual(decideTriggerOpen(state, level), api.decideTriggerOpen(state, level));
      assert.deepEqual(decideTriggerClick(state, level), api.decideTriggerClick(state, level));
    }
    assert.deepEqual(decidePointerLeave(state), api.decidePointerLeave(state));
    assert.deepEqual(decideDismiss(state), api.decideDismiss(state));
  }
  assert.match(TRIGGER_STATE_MACHINE, /function initialTriggerState\(\)/);
  assert.match(TRIGGER_STATE_MACHINE, /function decideTriggerClick\(\s*state\s*,\s*level\s*\)/);
  assert.match(TRIGGER_STATE_MACHINE, /function decideTriggerOpen\(\s*state\s*,\s*level\s*\)/);
  assert.match(TRIGGER_STATE_MACHINE, /function decideDismiss\(\s*state\s*\)/);
  assert.doesNotMatch(TRIGGER_STATE_MACHINE, /\bdocument\b|\bwindow\b|addEventListener/);
});
