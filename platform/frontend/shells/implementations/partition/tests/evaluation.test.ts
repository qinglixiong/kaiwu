/**
 * 槽位求值：一次给出「落哪个容器 + 用什么形态 + 为什么」，且与装配结果逐项一致。
 *
 * 三条断言分别锁：① 求值结论与装配零漂移；② 轨迹能解释「为什么不是另一种样子」；
 * ③ 29 档 × 三个断点没有哑掉的槽位、没有被迫收承载位的情况。
 */

import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

const { partitionLayoutOf, createPartitionModel, evaluateSlots, presentedOf } = await import('../src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

function families() {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))
    .map((entry) => entry.name);
}

function layoutOf(id: string) {
  const dir = path.join(FORMS_DIR, id);
  const algorithms = readdirSync(path.join(dir, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as Record<string, unknown>);
  return partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithms);
}

function algorithmIds(id: string): string[] {
  return readdirSync(path.join(FORMS_DIR, id, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(FORMS_DIR, id, 'layouts', name), 'utf8') as string).id as string);
}

describe('槽位求值：结论可解释，且与装配一致', () => {
  it('每族每档 × 三个断点：求值的落区与形态和装配出来的逐项相同', () => {
    for (const family of families()) {
      const layout = layoutOf(family);
      for (const algorithm of algorithmIds(family)) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
        const model = createPartitionModel(layout, breakpoint, algorithm);
        const assembled = new Map<string, { region: string; presentation: string; mount: string }>();
        for (const cell of [...model.cells, ...model.drawers]) {
          for (const slot of cell.slots) {
            if (slot.presentation === undefined) continue;
            assembled.set(slot.id, { region: cell.regionId, presentation: slot.presentation, mount: slot.mount ?? '' });
          }
        }
        for (const evaluation of evaluateSlots(layout, breakpoint, algorithm)) {
          const hit = assembled.get(evaluation.slot);
          if (hit === undefined) continue; // 被 scoped 收窄掉的（这套档没画出来的容器）
          const presented = presentedOf(evaluation);
          assert.deepEqual(
            { region: evaluation.region, presentation: presented?.presentation ?? '', mount: presented?.mount ?? '' },
            hit,
            `${family}/${algorithm}/${breakpoint} 的 ${evaluation.slot} 求值与装配不一致`,
          );
        }
        }
      }
    }
  });

  it('手机档必须还有承载主内容的区：单列收敛不许把内容挤成侧栏', () => {
    const lost: string[] = [];
    for (const family of families()) {
      const layout = layoutOf(family);
      for (const algorithm of algorithmIds(family)) {
        const slots = evaluateSlots(layout, 'mobile', algorithm);
        if (!slots.some((item) => item.slot === 'main')) lost.push(`${family}/${algorithm}`);
      }
    }
    assert.deepEqual(lost, [], `这些档的手机单列没有内容区：${lost.slice(0, 5).join('；')}`);
  });

  it('轨迹能解释被排除的形态：232 侧栏里导航给出完整树，横排形态记明因走向被排除', () => {
    const layout = layoutOf('region-5');
    const nav = evaluateSlots(layout, 'desktop', 'standard').find((item) => item.slot === 'primary-nav');
    assert.ok(nav, '导航槽位必须出现在求值结果里');
    assert.equal(nav!.outcome.kind === 'infeasible' ? undefined : nav!.outcome.presentation, 'nav-tree', '232 侧栏里导航是完整树');
    const reasons = new Map(nav!.rejected.map((item) => [item.id, item.reason]));
    assert.equal(reasons.get('nav-bar'), 'axis', '横排形态在竖条里应记「走向」被排除');
  });

  it('全档 × 三个断点：每个槽位都有落区；放不了的槽位正好是已知那十处，一处不多', () => {
    const empty: string[] = [];
    const unhostable: string[] = [];
    for (const family of families()) {
      const layout = layoutOf(family);
      for (const algorithm of algorithmIds(family)) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
          for (const evaluation of evaluateSlots(layout, breakpoint, algorithm)) {
            if (evaluation.region === '') empty.push(`${family}/${algorithm}/${breakpoint} ${evaluation.slot}`);
            // 装不下的槽位没有形态，但必须仍然有落区：它不能悄悄消失。
            if (evaluation.outcome.kind === 'infeasible') {
              unhostable.push(`${family}/${algorithm}/${breakpoint} ${evaluation.slot}`);
              assert.equal(presentedOf(evaluation), undefined, `${evaluation.slot} 放不了却仍有可挂载形态`);
            }
          }
        }
      }
    }
    assert.deepEqual(empty, [], `有槽位算不出落区：${empty.slice(0, 5).join('；')}`);
    // 今天放不了的正好这十处，全部在 vs-code 档：22 高的底带装不下 28 高的账号入口、
    // 30 高的菜单条装不下 32 高的搜索入口、240 高的停靠区高过动作带 88 的上限。
    // 清单钉死而不是「只许出现在 vs-code」：多一处、少一处都要重新判断，不许无声扩散。
    assert.deepEqual(unhostable.sort(), [
      'region-4/vs-code/mobile user-menu',
      'region-5/vs-code/desktop topbar',
      'region-5/vs-code/mobile topbar',
      'region-5/vs-code/tablet topbar',
      'region-6/vs-code/desktop search',
      'region-6/vs-code/desktop topbar',
      'region-6/vs-code/mobile search',
      'region-6/vs-code/mobile topbar',
      'region-6/vs-code/tablet search',
      'region-6/vs-code/tablet topbar',
    ].sort());
  });
});
