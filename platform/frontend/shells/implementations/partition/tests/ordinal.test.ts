/**
 * 容器序位：由 `grid.areas` 行优先扫描派生，只决定「形态能不能进候选集」。
 *
 * 锁六件事：派生规则稳定（行优先、跨格只算一次、单容器首末同真）、与 id/名字/声明顺序无关、
 * 序位不匹配时空间再够也排除、序位匹配后仍要过能力与空间、钉位形态在全量资产里只出现在对应位置。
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

const { partitionLayoutOf, evaluateSlots, containerPositionsOf } = await import('../src/index.ts');
const { presentationChoiceFor, presentationFor } = await import('../../../../../public/contracts/shell-slots/src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

function families(): string[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))
    .map((entry) => entry.name);
}

function layoutOf(family: string) {
  const dir = path.join(FORMS_DIR, family);
  const algorithms = readdirSync(path.join(dir, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as Record<string, unknown>);
  return { layout: partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithms), algorithms };
}

describe('容器序位：布局事实，只当候选资格', () => {
  it('行优先、行内按列：第一行最左的是首个，最后一行最右的是末个', () => {
    const positions = containerPositionsOf(['menu toolbar', 'side content', 'side content']);
    assert.deepEqual([...positions.entries()].map(([id, pos]) => `${id}:${pos.isFirst ? 'F' : ''}${pos.isLast ? 'L' : ''}`), ['menu:F', 'toolbar:', 'side:', 'content:L']);
  });

  it('容器跨多个格子只算一次，跨多少行都不改变它的位置', () => {
    const single = containerPositionsOf(['side content']);
    const tall = containerPositionsOf(['side content', 'side content', 'side content']);
    assert.deepEqual([...tall.entries()], [...single.entries()], '同一容器占三行与占一行，序位相同');
  });

  it('只有一个容器时它既是首个也是末个，所以钉末位的形态在单容器外壳里同样成立', () => {
    const only = containerPositionsOf(['content']).get('content');
    assert.equal(only?.isFirst, true);
    assert.equal(only?.isLast, true);
  });

  it('与 id、显示名、候选池声明顺序都无关：只认 areas 里出现的位置', () => {
    const a = containerPositionsOf(['header header', 'panel content']);
    const b = containerPositionsOf(['x x', 'y z']);
    assert.deepEqual([...a.values()], [...b.values()], '换一套 id 序位不变');
  });

  it('序位不匹配时，空间完全够也不选；序位匹配时仍要过空间与能力', () => {
    const middle = { isFirst: false, isLast: false };
    // nav-bar 要 360×32，这里给足空间，但它在中间容器——必须排除。
    const blocked = presentationChoiceFor('primary-nav', 'row', { width: 1440, height: 48 }, middle);
    assert.notEqual(blocked.resolution.presentation, 'nav-bar', '中间容器不许出横排导航');
    assert.equal(blocked.rejected.find((item) => item.id === 'nav-bar')?.reason, 'ordinal');

    const first = { isFirst: true, isLast: true };
    assert.equal(presentationFor('primary-nav', 'row', { width: 1440, height: 48 }, first).presentation, 'nav-bar');
    // 序位对了但空间不够：还是不许出带字的横排导航。
    const tight = presentationChoiceFor('primary-nav', 'row', { width: 320, height: 48 }, first);
    assert.notEqual(tight.resolution.presentation, 'nav-bar');
    // 序位与空间都过了，能力不够照样出局——B 不绕过能力契约（横带里没有能兑现多级的形态，直接报错）。
    assert.throws(
      () => presentationChoiceFor('primary-nav', 'row', { width: 1440, height: 48 }, first, {
        requires: ['interaction.navigation.multi-level'],
      }),
      /interaction\.navigation\.multi-level/,
      '序位匹配也不能把丢能力的形态放进来',
    );
  });

  it('全量资产：钉首位的形态只出现在首个容器，钉末位的只出现在末个容器', () => {
    const pinned: Record<string, 'first' | 'last'> = { 'nav-bar': 'first', 'nav-bar-icons': 'last' };
    const wrong: string[] = [];
    for (const family of families()) {
      const { layout, algorithms } = layoutOf(family);
      for (const algorithm of algorithms) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
          for (const evaluation of evaluateSlots(layout, breakpoint, algorithm.id as string)) {
            const presentation = evaluation.outcome.kind === 'infeasible' ? undefined : evaluation.outcome.presentation;
            const rule = presentation === undefined ? undefined : pinned[presentation];
            if (rule === undefined) continue;
            const positions = containerPositionsOf((layout.layouts.find((item) => item.id === algorithm.id) as { breakpoints?: Record<string, { areas: readonly string[] }> } | undefined)?.breakpoints?.[breakpoint]?.areas ?? (algorithm.grid as { areas: readonly string[] }).areas);
            const position = positions.get(evaluation.region);
            const ok = rule === 'first' ? position?.isFirst === true : position?.isLast === true;
            if (!ok) wrong.push(`${family}/${algorithm.id}/${breakpoint} ${presentation}@${evaluation.region}`);
          }
        }
      }
    }
    assert.deepEqual(wrong, [], `钉位形态跑到了别的容器：${wrong.slice(0, 5).join('；')}`);
  });
});
