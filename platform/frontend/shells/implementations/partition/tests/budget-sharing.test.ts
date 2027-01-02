/**
 * 共享预算与结论强度的口径测试：只用内存里的求值中间态，不碰任何资产文件。
 *
 * 这组用例锁的是「空间证据不够时，第一遍的可行结论不许当成可行性证明」，
 * 以及「谁能进共享组」——成员只来自实际落定的就地占位，候选里有 inline 不算。
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { budgetSharingOf, finalizeEvaluations } from '../src/index.ts';
import type { SlotEvaluationDraft, SlotOutcome } from '../src/index.ts';
import { presentationById } from '../../../../../public/contracts/shell-slots/src/index.ts';

function draft(
  slot: string,
  presentation: string,
  over: Partial<SlotEvaluationDraft> = {},
): SlotEvaluationDraft {
  return {
    slot,
    region: 'side',
    placementSource: 'layout',
    outcome: { kind: 'chosen', presentation },
    section: 'body',
    order: 1,
    floating: false,
    rejected: [],
    share: { width: 240, height: 600 },
    ...over,
  };
}

test('两个就地占位挤同一段：各自 300 与 200 都要 400 宽的容器，结论只能是暂定', () => {
  // nav-tree 要 168×120、action-bar 要 96×32，两个都落成 inline，容器给不了两份独立预算。
  const after = finalizeEvaluations([
    draft('primary-nav', 'nav-tree'),
    draft('project-switcher', 'action-bar', { order: 2 }),
  ]);
  const nav = after.find((item) => item.slot === 'primary-nav')!;
  const switcher = after.find((item) => item.slot === 'project-switcher')!;
  // 第一遍的结论保留：两个都落定了真实形态，一个都没被改成不可承载。
  assert.deepEqual(nav.outcome, { kind: 'chosen', presentation: 'nav-tree' });
  assert.deepEqual(switcher.outcome, { kind: 'chosen', presentation: 'action-bar' });
  // 但空间证据降级：两个都只能是暂定，不许宣称 proven。
  assert.equal(nav.spaceCertainty, 'shared-unknown');
  assert.equal(switcher.spaceCertainty, 'shared-unknown');
  assert.equal(nav.feasibility, 'provisional');
  assert.equal(switcher.feasibility, 'provisional');
  assert.equal(budgetSharingOf([
    draft('primary-nav', 'nav-tree'),
    draft('project-switcher', 'action-bar', { order: 2 }),
  ])[0]?.slots.join(','), 'primary-nav,project-switcher');
});

test('同段一个就地一个入口：入口不占格子，组不成立，就地那条仍是 proven', () => {
  const after = finalizeEvaluations([
    draft('primary-nav', 'nav-tree'),
    draft('account-menu', 'account-avatar', { order: 2 }),
  ]);
  assert.equal(budgetSharingOf([
    draft('primary-nav', 'nav-tree'),
    draft('account-menu', 'account-avatar', { order: 2 }),
  ]).length, 0);
  const nav = after.find((item) => item.slot === 'primary-nav')!;
  const account = after.find((item) => item.slot === 'account-menu')!;
  assert.equal(nav.spaceCertainty, 'certain');
  assert.equal(nav.feasibility, 'proven');
  // 入口形态不占格子，本来就没有可比的预算。
  assert.equal(account.spaceCertainty, 'certain');
  assert.equal(account.feasibility, 'proven');
  assert.equal(presentationById('account-avatar')?.mount, 'trigger');
});

test('候选里有 inline 但落定成入口：不算占位，不凭空造出共享组', () => {
  // search-icon 声明的是 trigger；nav-entry 落成 inline 独占这段，仍是 proven。
  const after = finalizeEvaluations([
    draft('search', 'search-icon'),
    draft('nav-tree-slot', 'nav-tree', { order: 2 }),
  ]);
  assert.equal(budgetSharingOf([
    draft('search', 'search-icon'),
    draft('nav-tree-slot', 'nav-tree', { order: 2 }),
  ]).length, 0);
  assert.equal(after.find((item) => item.slot === 'nav-tree-slot')?.feasibility, 'proven');
});

test('不可承载槽位不进共享组：它没有落定占位，不因此获得 shared-unknown', () => {
  const infeasible: SlotOutcome = {
    kind: 'infeasible',
    nearest: ['action-bar'],
    violations: [{ field: 'minHeight', required: 120, available: 22, scope: 'inline-content' }],
  };
  const drafts = [
    draft('dock-topbar', 'x', { outcome: infeasible, region: 'dock', order: 1 }),
    draft('dock-nav', 'nav-tree', { region: 'dock', order: 2 }),
  ];
  const after = finalizeEvaluations(drafts);
  const hostable = after.find((item) => item.slot === 'dock-nav');
  const unhostable = after.find((item) => item.slot === 'dock-topbar');
  // 只剩一个真占位，组不成立。
  assert.equal(hostable?.spaceCertainty, 'certain');
  assert.equal(hostable?.feasibility, 'proven');
  // 不可承载的结论是它自己的：failed，且没有被别的槽位连带成「共享未知」。
  assert.equal(unhostable?.spaceCertainty, 'certain');
  assert.equal(unhostable?.feasibility, 'failed');
});

test('同区不同段不共享：leading 与 trailing 各自算', () => {
  assert.equal(budgetSharingOf([
    draft('brand', 'action-bar', { section: 'leading' }),
    draft('status', 'status-bar', { section: 'trailing', order: 2 }),
  ]).length, 0);
});

test('装不下的槽位没有可挂载形态：不占共享组，也不假装自己挂上去了', () => {
  const infeasible: SlotOutcome = {
    kind: 'infeasible',
    nearest: ['nav-tree'],
    violations: [{ field: 'minWidth', required: 168, available: 48, scope: 'inline-content' }],
  };
  const drafts = [
    draft('primary-nav', 'nav-tree', { outcome: infeasible }),
    draft('project-switcher', 'action-bar', { order: 2 }),
  ];
  const after = finalizeEvaluations(drafts);
  const rail = after.find((item) => item.slot === 'primary-nav');
  assert.equal(rail?.outcome.kind, 'infeasible');
  assert.equal(rail?.feasibility, 'failed');
  // 只剩一个真占位，共享组不成立：不可承载的槽位不能因为「同区还有别的 inline」就变成共享未知。
  assert.equal(rail?.spaceCertainty, 'certain');
  assert.equal(after.find((item) => item.slot === 'project-switcher')?.feasibility, 'proven');
});

test('浮层不参与共享：空间证据记 unmeasured，结论不升格', () => {
  const after = finalizeEvaluations([
    draft('inspector', 'inspector-drawer', { floating: true }),
    draft('primary-nav', 'nav-tree', { order: 2 }),
  ]);
  const floating = after.find((item) => item.slot === 'inspector');
  assert.equal(floating?.spaceCertainty, 'unmeasured');
  assert.equal(floating?.feasibility, 'unknown');
  assert.equal(after.find((item) => item.slot === 'primary-nav')?.feasibility, 'proven');
});
