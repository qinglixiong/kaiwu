/**
 * 断点覆盖（`binding.desktop/tablet/mobile`）的落区读取。
 *
 * 契约里这三个字段是对 `default` 的字段级覆盖。此前求值、诊断探针、替代落区、主内容区定位
 * 全都直接读 `binding.default`，覆盖写了也不生效——声明在契约里存在、在行为里不存在。
 *
 * 四组断言：
 *  ① 没写覆盖时读 `default`；
 *  ② 写了覆盖时只换区、`anchor`/`order` 从 `default` 回落（不是整块替换）；
 *  ③ 真实资产里唯一写过覆盖的槽位（region-5 / vs-code / primary-nav）与不写时等价，不引入漂移；
 *  ④ 构造出「只在 mobile 换区」的声明，求值与诊断给出同一个答案，且诊断不再把它记成落区漂移。
 */

import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync, readdirSync } from 'node:fs';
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

const { partitionLayoutOf, evaluateSlots, diagnoseRun, probeRun, placementAt } = await import('../src/index.ts');
const { algorithmOfLayout } = await import('../src/declaration.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

function loadRaw(family: string): { raw: any; docs: readonly unknown[] } {
  const base = path.join(FORMS_DIR, family);
  const raw = JSON.parse(readFileSync(path.join(base, 'form.json'), 'utf8')) as any;
  const layoutsDir = path.join(base, 'layouts');
  const docs = readdirSync(layoutsDir).filter((name) => name.endsWith('.json')).sort()
    .map((name) => JSON.parse(readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown);
  return { raw, docs };
}

function load(family: string) {
  const { raw, docs } = loadRaw(family);
  return partitionLayoutOf(raw, docs);
}

const capability = (binding: Record<string, unknown>) => ({ state: 'provided' as const, binding: binding as never });

describe('断点覆盖的落区读取', () => {
  it('没写覆盖时读 default，写了只换区、其余字段回落 default', () => {
    const base = capability({ default: { region: 'rail', anchor: 'user-menu', order: 40 } });
    assert.deepEqual(placementAt(base as never, 'desktop'), { region: 'rail', anchor: 'user-menu', order: 40 });
    assert.deepEqual(placementAt(base as never, 'tablet'), { region: 'rail', anchor: 'user-menu', order: 40 });

    const overridden = capability({
      default: { region: 'rail', anchor: 'user-menu', order: 40 },
      mobile: { region: 'content' },
    });
    // 只写区：锚点与序位必须从 default 回落，否则覆盖会把锚点丢掉、渲染对着一个空锚点挂。
    assert.deepEqual(placementAt(overridden as never, 'mobile'), { region: 'content', anchor: 'user-menu', order: 40 });
    assert.deepEqual(placementAt(overridden as never, 'desktop'), { region: 'rail', anchor: 'user-menu', order: 40 });

    const noBinding = capability({ default: { region: 'rail' } });
    assert.equal(placementAt({ state: 'degraded' } as never, 'mobile'), undefined);
    assert.ok(placementAt(noBinding as never, 'mobile') !== undefined);
  });

  it('真实资产里唯一写过覆盖的槽位与不写时等价', () => {
    const layout = load('region-5');
    const { raw, docs } = loadRaw('region-5');
    const plain = structuredClone(raw);
    delete plain.declaration.layoutSlots['vs-code']['primary-nav'].binding.mobile;
    const withoutOverride = partitionLayoutOf(plain, docs);
    for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
      // 比完整 SlotEvaluation（含 rejected 排除轨迹）：只抹掉轨迹会漏掉「候选排除顺序变了」这类漂移。
      assert.deepEqual(
        evaluateSlots(layout, breakpoint, 'vs-code'),
        evaluateSlots(withoutOverride, breakpoint, 'vs-code'),
        `region-5/vs-code/${breakpoint} 覆盖与默认必须完全等价`,
      );
    }
  });

  it('只在某个断点换区：求值按该档落区，跨档不受影响', () => {
    const { raw, docs } = loadRaw('region-4');
    const layout = partitionLayoutOf(raw, docs);
    const mobileBefore = evaluateSlots(layout, 'mobile', 'vs-code').find((item) => item.slot === 'user-menu');
    assert.equal(mobileBefore?.region, 'bottom', '现状：mobile 收窄后按优先级推导落到状态栏');

    const patched = structuredClone(raw);
    patched.declaration.layoutSlots['vs-code']['user-menu'].binding.mobile = { region: 'content' };
    const changed = partitionLayoutOf(patched, docs);
    const at = (breakpoint: 'desktop' | 'tablet' | 'mobile') =>
      evaluateSlots(changed, breakpoint, 'vs-code').find((item) => item.slot === 'user-menu');
    assert.equal(at('mobile')?.region, 'content', '写了覆盖的这一档按覆盖走');
    assert.equal(at('desktop')?.region, 'rail', '没写的档必须保持原落区');
    assert.equal(at('tablet')?.region, 'rail');
    assert.equal(at('mobile')?.outcome.kind, 'chosen', '换到装得下的容器后不该再是空间不足');
  });

  it('诊断探针与求值读同一份覆盖，落区漂移不再误报', () => {
    const { raw, docs } = loadRaw('region-4');
    const patched = structuredClone(raw);
    patched.declaration.layoutSlots['vs-code']['user-menu'].binding.mobile = { region: 'content' };
    const layout = partitionLayoutOf(patched, docs);

    const probe = probeRun(layout, algorithmOfLayout(layout, 'vs-code'), 'mobile', {});
    const evaluation = evaluateSlots(layout, 'mobile', 'vs-code').find((item) => item.slot === 'user-menu');
    assert.equal(probe.find((item) => item.evaluation?.slot === 'user-menu')?.evaluation?.region, evaluation?.region);

    const run = diagnoseRun(layout, 'vs-code', 'mobile');
    const absent = run.items.filter((item) => item.code === 'absent-in-layout' && item.slot === 'user-menu');
    assert.deepEqual(absent, [], '本档声明与求值结论一致时不该报落区漂移');
    const shortfall = run.items.filter((item) => ['entry-shortfall', 'unhostable', 'space-short-unclassified'].includes(item.code) && item.slot === 'user-menu');
    assert.deepEqual(shortfall, [], '换到装得下的容器后不该再报空间不足');
  });
});
