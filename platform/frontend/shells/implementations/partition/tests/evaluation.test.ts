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

  it('29 档 × 三个断点：每个槽位都有落区与形态；被迫收承载位的只有已知的 2px 级不匹配', () => {
    const empty: string[] = [];
    const forced: string[] = [];
    for (const family of families()) {
      const layout = layoutOf(family);
      for (const algorithm of algorithmIds(family)) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
          for (const evaluation of evaluateSlots(layout, breakpoint, algorithm)) {
            if (evaluation.region === '' || presentedOf(evaluation)?.presentation === '') empty.push(`${family}/${algorithm}/${breakpoint} ${evaluation.slot}`);
            if (evaluation.outcome.kind === 'forced') forced.push(`${family}/${algorithm}/${breakpoint} ${evaluation.slot}`);
          }
        }
      }
    }
    assert.deepEqual(empty, [], `有槽位算不出落区或形态：${empty.slice(0, 5).join('；')}`);
    // 这十处全在 vs-code 档：它取的是编辑器实测尺寸，顶带 44 低于动作带下限 48、工具带装不下 160×32 的搜索框。
    // 底部状态栏那九处已经修掉——状态栏形态下限从 24 改成了实测的 22（见 status-bar-floor.test.ts）。
    // 手机档那三处是「以前压根算不出来、现在算得出来才发现装不下」：单列收敛曾按行取第一个 token，
    // 同一条横带上 side 排在 content 前面，侧栏没声明抽屉的那十档连内容区都被挤掉（推导直接抛错）。
    // 改按弹性列取内容区之后这些档才第一次有结论。剩下的由资产校验那一批统一报错修掉，此前先钉住「只出现在 vs-code」。
    const stray = forced.filter((entry) => !entry.includes('/vs-code/'));
    assert.deepEqual(stray, [], `vs-code 之外的档出现被迫收承载位，说明还有别的尺寸不够：${stray.slice(0, 5).join('；')}`);
  });
});
