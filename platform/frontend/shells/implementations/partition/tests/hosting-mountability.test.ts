/**
 * 可挂载性：求值结果说的「放得了 / 放不了」必须一路传到渲染，不许在中间被抹平。
 *
 * 这一组用例钉的是审查提出的那条阻塞路径：
 * 所有候选都装不下时，不许取一个「最接近」的真实形态正常挂载——那等于把裁掉的内容或交互目标
 * 当成正常界面。放不了就渲染成明确的标记节点，并把原因如实报在诊断里。
 */
import { test } from 'node:test';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createPartitionModel,
  diagnoseRun,
  evaluateSlots,
  partitionLayoutOf,
  presentedOf,
} from '../src/index.ts';
import type { PartitionSlotEntry } from '../src/index.ts';
import { createPartitionShellBinding } from '../src/bindings/react.ts';
import { presentationChoiceFor } from '../../../../../public/contracts/shell-slots/src/index.ts';

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');
const PartitionShell = createPartitionShellBinding(React as never);

function layoutOf(family: string): { layout: ReturnType<typeof partitionLayoutOf>; algorithms: string[] } {
  const dir = path.join(FORMS_DIR, family);
  const algorithms = readdirSync(path.join(dir, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as { id: string });
  const layout = partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithms);
  return { layout, algorithms: algorithms.map((algorithm) => algorithm.id) };
}

/**
 * 渲染一次外壳，返回 DOM 字符串与「真的被要求灌内容」的槽位。
 * 这是运行时唯一的挂载决定点：谁在这里被 renderSlot 叫到，谁就等于被当成正常形态挂上去了。
 */
function renderOf(family: string, algorithm: string, breakpoint: 'desktop' | 'tablet' | 'mobile'): {
  readonly html: string;
  readonly mounted: readonly string[];
} {
  const { layout } = layoutOf(family);
  const mounted: string[] = [];
  const html = renderToStaticMarkup(
    PartitionShell({
      layout,
      algorithm,
      breakpoint,
      renderSlot: (context) => {
        mounted.push(context.slot.id);
        return null;
      },
    }) as never,
  );
  return { html, mounted };
}

class HostingCase {
  readonly family: string;
  readonly algorithm: string;
  readonly breakpoint: 'desktop' | 'tablet' | 'mobile';
  readonly slot: string;
  readonly expectedCode: 'entry-shortfall' | 'unhostable';
  constructor(family: string, algorithm: string, breakpoint: 'desktop' | 'tablet' | 'mobile', slot: string, expectedCode: 'entry-shortfall' | 'unhostable') {
    this.family = family;
    this.algorithm = algorithm;
    this.breakpoint = breakpoint;
    this.slot = slot;
    this.expectedCode = expectedCode;
  }
}

const CASES = [
  // 入口自己就放不下：22 高的底带 vs 28 高的账号入口。
  // 入口自己就放不下：30 高的菜单条 vs 32 高的搜索入口。
  new HostingCase('region-6', 'vs-code', 'desktop', 'search', 'entry-shortfall'),
  // 这里根本没有属于它的形状：240 高的停靠区，动作带上限 88。
  new HostingCase('region-5', 'vs-code', 'desktop', 'topbar', 'unhostable'),
  new HostingCase('region-6', 'vs-code', 'mobile', 'topbar', 'unhostable'),
] as const;

/**
 * 窄屏缺位由承载位接住，不是靠推导补假落区。
 *
 * 旧模型会在窄屏把它推导/覆盖进底带再判装不下；现在落区只由档决定，rail 在窄屏单列里不存在，
 * 但 rail 声明了抽屉承载位——账号入口跟着 rail 进抽屉，渲染层必须真的给出抽屉与开合入口。
 * 反向事实仍要能说出口：把抽屉声明拿掉，它就回到「这一档没有容器」并被点名，两种结论不许互相掩盖。
 */
test('region-4/vs-code/mobile user-menu：rail 进抽屉后有位置，拿掉抽屉声明才缺席', () => {
  const { layout } = layoutOf('region-4');
  const evaluation = evaluateSlots(layout, 'mobile', 'vs-code').find((entry) => entry.slot === 'user-menu');
  assert.ok(evaluation, '抽屉给了它位置，求值必须在结果里');
  assert.equal(evaluation!.region, 'rail');
  const run = diagnoseRun(layout, 'vs-code', 'mobile');
  assert.equal(run.items.find((entry) => entry.slot === 'user-menu' && entry.code === 'absent-in-layout'), undefined, '抽屉承载位不是缺席');
  assert.equal(run.items.find((entry) => entry.slot === 'user-menu' && entry.code === 'drawer-budget-unknown'), undefined, '抽屉盒子已声明，预算不是未知');

  const rendered = renderOf('region-4', 'vs-code', 'mobile');
  assert.ok(rendered.html.includes('data-kw-drawer'), '渲染层必须真的给出抽屉');
  assert.ok(rendered.html.includes('data-kw-drawer-open'), '抽屉没有开合入口等于功能不可达');
  assert.ok(rendered.mounted.includes('user-menu'), '进了抽屉也是被真的挂载');

  const withoutDrawer = diagnoseRun({ ...layout, surfaces: {} }, 'vs-code', 'mobile');
  const hit = withoutDrawer.items.find((entry) => entry.slot === 'user-menu' && entry.code === 'absent-in-layout');
  assert.ok(hit, '没有承载位又没有容器，就必须点名');
  assert.equal(hit.evidence.reason, 'region-absent-at-breakpoint');
});

for (const item of CASES) {
  test(`${item.family}/${item.algorithm}/${item.breakpoint} ${item.slot}：${item.expectedCode} 不许正常挂载`, () => {
    const { layout } = layoutOf(item.family);
    const evaluation = evaluateSlots(layout, item.breakpoint, item.algorithm).find((entry) => entry.slot === item.slot);
    assert.ok(evaluation !== undefined, `${item.slot} 必须仍在求值结果里：放不了不等于不存在`);
    assert.equal(evaluation!.outcome.kind, 'infeasible');
    assert.equal(presentedOf(evaluation!), undefined, '装不下就没有可挂载形态');

    const entries: readonly PartitionSlotEntry[] = createPartitionModel(layout, item.breakpoint, item.algorithm)
      .cells.flatMap((cell) => cell.slots)
      .filter((entry) => entry.id === item.slot);
    assert.equal(entries.length, 1);
    assert.equal(entries[0]!.presentation, undefined, '装配不许给装不下的槽位补一个形态名');
    assert.equal(entries[0]!.mount, undefined, '装配不许给装不下的槽位补一个挂载方式');

    const run = diagnoseRun(layout, item.algorithm, item.breakpoint);
    const hit = run.items.find((entry) => entry.slot === item.slot && entry.code === item.expectedCode);
    assert.ok(hit, `${item.slot} 的归因应是 ${item.expectedCode}，实际：${run.items.filter((entry) => entry.slot === item.slot).map((entry) => entry.code).join(' / ')}`);

    // 运行时：这个槽位不许被当成正常形态灌内容，页面里只能出现「放不了」的标记节点。
    const rendered = renderOf(item.family, item.algorithm, item.breakpoint);
    assert.equal(rendered.mounted.includes(item.slot), false, `${item.slot} 放不下却被当成正常形态挂载了`);
    assert.match(rendered.html, new RegExp(`data-kw-slot="${item.slot}" data-kw-unhostable=""`));
    assert.doesNotMatch(rendered.html, new RegExp(`data-kw-slot="${item.slot}" data-kw-presentation=`), '标记节点不许同时声称自己有个形态');
  });
}

test('放得下的槽位照旧正常挂载：可挂载性只排除装不下的，不会把正常槽位一起砍掉', () => {
  const { layout } = layoutOf('region-5');
  const nav = evaluateSlots(layout, 'desktop', 'standard').find((entry) => entry.slot === 'primary-nav');
  assert.equal(nav?.outcome.kind, 'chosen');
  assert.equal(presentedOf(nav!)?.presentation, 'nav-tree');
  const rendered = renderOf('region-5', 'standard', 'desktop');
  assert.equal(rendered.mounted.includes('primary-nav'), true, '装得下的导航必须真的被挂上');
});

test('契约层：任何一条尺寸硬约束被违反，结论就是不可挂载——没有「差得不多就先挂着」', () => {
  // 22 高的底带里，账号入口要 28：入口自己放不下。
  const entryShort = presentationChoiceFor('user-menu', 'row', { width: 390, height: 22 });
  assert.deepEqual(entryShort.violations.map((item) => [item.field, item.required, item.available, item.scope]), [
    ['minHeight', 28, 22, 'entry'],
  ]);
  assert.equal(entryShort.infeasible, true);

  // 240 高的停靠区里，顶栏动作带上限 88：这不是它的形状。
  const tooTall = presentationChoiceFor('topbar', 'column', { width: 300, height: 240 });
  assert.deepEqual(tooTall.violations.map((item) => [item.field, item.required, item.available]), [['maxHeight', 88, 240]]);
  assert.equal(tooTall.infeasible, true);

  // 宽不够同样是装不下：搜索框最小 160 宽，40 宽的竖条连它都放不下。
  const tooNarrow = presentationChoiceFor('search', 'column', { width: 40, height: 760 });
  assert.deepEqual(tooNarrow.violations.map((item) => [item.field, item.required, item.available]), [['minWidth', 160, 40]]);
  assert.equal(tooNarrow.infeasible, true);
});

test('全量资产：不可挂载 ⇔ 有违约，且两态之间没有第三条路', () => {
  const seen: string[] = [];
  for (const entry of readdirSync(FORMS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory() || !existsSync(path.join(FORMS_DIR, entry.name, 'form.json'))) continue;
    const { layout, algorithms } = layoutOf(entry.name);
    for (const algorithm of algorithms) {
      for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
        for (const evaluation of evaluateSlots(layout, breakpoint, algorithm)) {
          seen.push(`${entry.name}/${algorithm}/${breakpoint} ${evaluation.slot}`);
          const outcome = evaluation.outcome;
          const presented = presentedOf(evaluation);
          if (outcome.kind === 'chosen') {
            assert.ok(presented !== undefined, `${evaluation.slot} 选了形态却没有可挂载结论`);
            assert.equal('violations' in outcome, false, '选了形态就不该同时带违约记录');
            continue;
          }
          assert.equal(presented, undefined);
          assert.ok(evaluation.feasibility === 'failed', '装不下就是 failed，不许降成 unknown 蒙过去');
          assert.ok(outcome.violations.length > 0, '不可挂载必须说清差在哪个字段、差多少');
        }
      }
    }
  }
  assert.equal(seen.length > 0, true);
});
