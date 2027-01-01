/**
 * 落区只有一个来源：布局档（`layouts/<id>.json` 的 `containers`）。
 *
 * 旧模型在外壳里写 `slots[].binding`，再叠一层 `desktop/tablet/mobile` 覆盖——
 * 于是同一件事有「族级默认 + 档级覆盖 + 断点覆盖 + 代码里的推导」四份说法。
 * 现在只剩档里那一份，断点只改尺寸与形态，不改落区。
 *
 * 四组断言：
 *  ① 落区读取没有断点入参：读到的就是档里写的那一份；
 *  ② 29 档合并后每个槽位的 binding 只有 `default`，写断点键直接判非法；
 *  ③ 同一档三个断点求值出的落区完全一致（区别只在派生几何里这个区还在不在）；
 *  ④ 诊断探针与求值读同一份声明，同一槽位同一个区。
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

const { partitionLayoutOf, evaluateSlots, probeRun, placementAt } = await import('../src/index.ts');
const { algorithmOfLayout } = await import('../src/declaration.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');
const BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;

function loadRaw(family: string): { raw: any; docs: readonly unknown[] } {
  const base = path.join(FORMS_DIR, family);
  const raw = JSON.parse(readFileSync(path.join(base, 'form.json'), 'utf8')) as any;
  const layoutsDir = path.join(base, 'layouts');
  const docs = readdirSync(layoutsDir).filter((name) => name.endsWith('.json')).sort()
    .map((name) => JSON.parse(readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown);
  return { raw, docs };
}

function families(): string[] {
  return readdirSync(FORMS_DIR).filter((name) => name.startsWith('region-'));
}

function load(family: string) {
  const { raw, docs } = loadRaw(family);
  return partitionLayoutOf(raw, docs);
}

const capability = (binding: Record<string, unknown>) => ({ state: 'provided' as const, binding: binding as never });

describe('落区只由布局档决定', () => {
  it('读到的就是档里那一份：没有断点参数，也没有断点分支', () => {
    const base = capability({ default: { region: 'rail', anchor: 'user-menu', order: 40 } });
    assert.deepEqual(placementAt(base as never), { region: 'rail', anchor: 'user-menu', order: 40 });
    // 没有落区就没有落区：降级槽位自己不带绑定，它复用目标的。
    assert.equal(placementAt({ state: 'degraded' } as never), undefined);
  });

  it('每族每档的槽位绑定里只有 default：断点键写进去就是非法', () => {
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        for (const [slot, entry] of Object.entries(layout.layoutSlots[algorithm.id] ?? {})) {
          const binding = (entry as unknown as { binding?: Record<string, unknown> }).binding;
          if (binding === undefined) continue;
          assert.deepEqual(Object.keys(binding), ['default'], `${family}/${algorithm.id} ${slot} 的落区不该有断点分支`);
        }
      }
    }
  });

  it('同一档三个断点落在同一个区：断点只改尺寸与形态', () => {
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        const regionsAt = new Map<string, Set<string>>();
        for (const breakpoint of BREAKPOINTS) {
          for (const item of evaluateSlots(layout, breakpoint, algorithm.id)) {
            if (item.region === undefined) continue;
            const seen = regionsAt.get(item.slot) ?? new Set<string>();
            seen.add(item.region);
            regionsAt.set(item.slot, seen);
          }
        }
        for (const [slot, regions] of regionsAt) {
          assert.equal(regions.size, 1, `${family}/${algorithm.id} 的 ${slot} 在不同断点落到了不同区：${[...regions].join(' / ')}`);
        }
      }
    }
  });

  it('诊断探针与求值读同一份声明：同一档同一槽位给出同一个区', () => {
    const layout = load('region-4');
    for (const breakpoint of BREAKPOINTS) {
      const probe = probeRun(layout, algorithmOfLayout(layout, 'vs-code'), breakpoint, {});
      const evaluation = evaluateSlots(layout, breakpoint, 'vs-code');
      for (const item of evaluation) {
        const probed = probe.find((entry) => entry.evaluation?.slot === item.slot)?.evaluation;
        if (probed === undefined) continue;
        assert.equal(probed.region, item.region, `${item.slot}@${breakpoint} 探针与求值给出的区必须一致`);
      }
    }
  });
});
