/**
 * 资产诊断器：锁住「哪些地方有问题、属于哪一类、该谁修、依据是什么」。
 *
 * 五组断言：
 *  ① 87 组合逐槽诊断与求值器零漂移（诊断器不另算一套）；
 *  ② 10 处 forced 逐条锁定归因、原始声明与缺口，不只锁数量；
 *  ③ 抽屉承载位的预算未知如实标记，不当成「空间够大」；
 *  ④ 落区声明与求值结论的四种关系各自锁定代表案例，不合并成一句 absent；
 *  ⑤ 静态声明错误与「定不出形态」用构造输入证明能定位到槽位，不用真实资产充数。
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

const { partitionLayoutOf, evaluateSlots, diagnoseShell, diagnoseRun, staticChecks } = await import('../src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');
const BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;

function families(): readonly string[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))
    .map((entry) => entry.name)
    .sort();
}

function load(family: string) {
  const base = path.join(FORMS_DIR, family);
  const raw = JSON.parse(readFileSync(path.join(base, 'form.json'), 'utf8')) as unknown;
  const layoutsDir = path.join(base, 'layouts');
  const docs = readdirSync(layoutsDir).filter((name) => name.endsWith('.json')).sort()
    .map((name) => JSON.parse(readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown);
  return partitionLayoutOf(raw, docs);
}

function diagnoseAll() {
  return families().flatMap((family) => diagnoseShell(load(family), {
    runtimeWiring: { requirementsWired: false, declaredRequirements: 0 },
  }));
}

describe('诊断器与求值器同源', () => {
  it('87 组合逐槽诊断不漂移、当前无「定不出形态」的组合', () => {
    let runs = 0;
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        for (const breakpoint of BREAKPOINTS) {
          const run = diagnoseRun(layout, algorithm.id, breakpoint);
          runs += 1;
          assert.deepEqual(run.failures, [], `${family}/${algorithm.id}/${breakpoint} 不该有定不出形态的槽位`);
        }
      }
    }
    assert.equal(runs, 87);
  });

  it('诊断覆盖到每个求值结论：浮层与被迫承载都不漏', () => {
    const items = diagnoseAll();
    const drawer = items.filter((item) => item.code === 'drawer-budget-unknown');
    assert.ok(drawer.length > 0, '抽屉承载位应被诊断到');
    // 浮层（重叠层）不走形态挑选，但仍在求值结论里；这里用「该槽位没有 no-viable 也没被漏掉」间接锁住。
    const floatings = families().flatMap((family) => {
      const layout = load(family);
      return layout.layouts.flatMap((algorithm) => BREAKPOINTS.flatMap((breakpoint) =>
        evaluateSlots(layout, breakpoint, algorithm.id).filter((item) => item.floating)
          .map((item) => ({ family, algorithm: algorithm.id, breakpoint, slot: item.slot }))));
    });
    assert.ok(floatings.length > 0, '应存在浮层槽位');
    for (const item of floatings) {
      const hit = items.find((diagnosis) => diagnosis.code === 'no-viable-presentation'
        && diagnosis.layout === item.family && diagnosis.slot === item.slot && diagnosis.breakpoint === item.breakpoint);
      assert.equal(hit, undefined, `浮层槽位 ${item.slot} 不该被判成没有形态`);
    }
  });
});

describe('forced 逐条归因', () => {
  const expected = [
    // 族 / 算法 / 断点 / 槽位 / 容器 / 归因 / 原始声明 / 来源
    ['region-4', 'vs-code', 'mobile', 'user-menu', 'bottom', 'invalid-declaration', 'rail', 'derived'],
    ['region-5', 'vs-code', 'desktop', 'topbar', 'dock', 'needs-resize-or-reshape', 'dock', 'layout'],
    ['region-5', 'vs-code', 'tablet', 'topbar', 'dock', 'needs-resize-or-reshape', 'dock', 'layout'],
    ['region-5', 'vs-code', 'mobile', 'topbar', 'dock', 'needs-resize-or-reshape', 'dock', 'layout'],
    ['region-6', 'vs-code', 'desktop', 'search', 'menu', 'invalid-declaration', 'menu', 'layout'],
    ['region-6', 'vs-code', 'desktop', 'topbar', 'dock', 'needs-resize-or-reshape', 'dock', 'layout'],
    ['region-6', 'vs-code', 'tablet', 'search', 'menu', 'invalid-declaration', 'menu', 'layout'],
    ['region-6', 'vs-code', 'tablet', 'topbar', 'dock', 'needs-resize-or-reshape', 'dock', 'layout'],
    ['region-6', 'vs-code', 'mobile', 'search', 'menu', 'invalid-declaration', 'menu', 'layout'],
    ['region-6', 'vs-code', 'mobile', 'topbar', 'dock', 'needs-resize-or-reshape', 'dock', 'layout'],
  ] as const;

  it('恰好 10 条，逐条对得上归因、原始声明与来源', () => {
    const forced = diagnoseAll().filter((item) => item.code === 'forced-fit');
    assert.equal(forced.length, expected.length);
    for (const [family, algorithm, breakpoint, slot, region, verdict, declaredRegion, placementSource] of expected) {
      const hit = forced.find((item) => item.layout === family && item.algorithm === algorithm
        && item.breakpoint === breakpoint && item.slot === slot);
      assert.ok(hit, `缺少 ${family}/${algorithm}/${breakpoint}/${slot}`);
      assert.equal(hit.verdict, verdict, `${family}/${algorithm}/${breakpoint}/${slot} 归因`);
      assert.equal(hit.region, region);
      assert.equal(hit.declaredRegion, declaredRegion, `${family}/${algorithm}/${breakpoint}/${slot} 原始声明`);
      assert.equal(hit.placementSource, placementSource);
      assert.ok(hit.evidence.gapPx !== undefined, '必须带缺口证据');
    }
  });

  it('region-4 user-menu：推导把账号入口塞进 22 高底带，且有别的容器装得下', () => {
    const hit = diagnoseAll().find((item) => item.code === 'forced-fit' && item.layout === 'region-4'
      && item.algorithm === 'vs-code' && item.breakpoint === 'mobile' && item.slot === 'user-menu');
    assert.ok(hit);
    assert.deepEqual(hit.evidence.budget, { width: 390, height: 22 });
    assert.equal(hit.evidence.budgetKnown, true);
    assert.ok((hit.evidence.alternatives as readonly unknown[]).length >= 1, '必须证明别处装得下，才敢判错位');
    const gap = hit.evidence.gapPx as { width: number; height: number };
    assert.ok(gap.height > 0, '底带高度确实不够');
  });

  it('region-5/6 topbar：容器形状与形态上限矛盾，但同档没有替代容器，不许判成错位', () => {
    const hits = diagnoseAll().filter((item) => item.code === 'forced-fit' && item.slot === 'topbar');
    assert.equal(hits.length, 6);
    for (const hit of hits) {
      assert.equal(hit.verdict, 'needs-resize-or-reshape');
      assert.equal((hit.evidence.alternatives as readonly unknown[]).length, 0);
      assert.ok((hit.evidence.heightExceedPx as number) > 0, '必须给出超出上限多少像素');
    }
  });

  it('region-6 search：菜单条差 2px，且侧栏装得下', () => {
    const hit = diagnoseAll().find((item) => item.code === 'forced-fit' && item.layout === 'region-6'
      && item.breakpoint === 'desktop' && item.slot === 'search');
    assert.ok(hit);
    assert.equal(hit.verdict, 'invalid-declaration');
    assert.deepEqual(hit.evidence.gapPx, { width: 0, height: 2 });
    assert.ok((hit.evidence.alternatives as readonly unknown[]).length > 0);
  });
});

describe('抽屉承载位：未知预算不是够大', () => {
  it('47 条抽屉槽位全部标未知预算，且多数选了比兜底更丰富的形态', () => {
    const drawer = diagnoseAll().filter((item) => item.code === 'drawer-budget-unknown');
    assert.equal(drawer.length, 47, '当前基线快照；第四批修预算逻辑后此数应自然下降');
    for (const item of drawer) {
      assert.equal(item.evidence.budgetKnown, false);
      assert.equal(item.evidence.budgetSentinel, 'unknown');
      assert.equal(item.repairOwner, 'evaluation-geometry');
    }
    assert.equal(drawer.filter((item) => item.evidence.overOptimistic === true).length, 42);
  });
});

describe('落区声明与求值结论的四种关系', () => {
  const counts = { 'region-absent-from-algorithm': 96, 'collapsed-to-drawer': 0, 'binding-mismatch': 16, 'family-inherited': 9, 'derived-fallback': 32 };

  it('四类分开计数，各有代表案例', () => {
    const absent = diagnoseAll().filter((item) => item.code === 'absent-in-layout');
    // 四类键先置 0：某一类当前为空也要显式出现，避免「没这条」被读成「没查」。
    const reasons: Record<string, number> = {
      'region-absent-from-algorithm': 0, 'collapsed-to-drawer': 0, 'binding-mismatch': 0,
      'family-inherited': 0, 'derived-fallback': 0,
    };
    for (const item of absent) {
      const reason = item.evidence.reason as string;
      reasons[reason] = (reasons[reason] ?? 0) + 1;
    }
    assert.deepEqual(reasons, counts);
    assert.equal(absent.length, 153);

    const derived = absent.find((item) => item.evidence.reason === 'derived-fallback'
      && item.layout === 'region-2' && item.algorithm === 'ant-pro' && item.breakpoint === 'mobile' && item.slot === 'project-switcher');
    assert.ok(derived, '推导兜底要能点名');
    assert.equal(derived.declaredRegion, 'side');
    assert.equal(derived.region, 'content');
    assert.equal(derived.placementSource, 'derived');

    const inherited = absent.find((item) => item.evidence.reason === 'family-inherited'
      && item.layout === 'region-3' && item.algorithm === 'vs-code' && item.breakpoint === 'mobile' && item.slot === 'primary-nav');
    assert.ok(inherited, '档级被过滤后回落族级要单独标出来');
    assert.equal(inherited.declaredRegion, 'rail');
    assert.equal(inherited.region, 'side');
    assert.equal(inherited.placementSource, 'family');

    const mismatch = absent.find((item) => item.evidence.reason === 'binding-mismatch'
      && item.layout === 'region-3' && item.algorithm === 'jira' && item.slot === 'help');
    assert.ok(mismatch, '本档画不出声明容器要报警');
    assert.equal(mismatch.severity, 'warn');

    const notInAlgorithm = absent.find((item) => item.evidence.reason === 'region-absent-from-algorithm'
      && item.layout === 'region-3' && item.algorithm === 'ant-pro' && item.slot === 'tabs');
    assert.ok(notInAlgorithm, '这套布局从不使用的容器要能识别');
    assert.equal(notInAlgorithm.severity, 'info');
  });
});

describe('应用侧三件事分开记', () => {
  it('每族一条全局诊断，声明要求 / 运行时接线 / 声明降级 / 求值授权各记各的', () => {
    const items = diagnoseAll().filter((item) => item.code === 'capability-uncovered');
    assert.equal(items.length, families().length);
    for (const item of items) {
      const evidence = item.evidence as Record<string, unknown>;
      assert.equal(evidence.declaredRequirements, 0, '当前没有应用声明能力要求');
      assert.equal(evidence.runtimeWired, false, '当前生产求值路径没有接 requirements');
      assert.equal(evidence.runtimeGranted, 0, '当前没有授权降级');
      assert.ok((evidence.declaredDegraded as number) > 0, '声明层降级要单独计数');
      assert.equal(evidence.note, '声明层 degraded 与求值层 granted 是两种语义，禁止合并计数');
      assert.equal(item.repairOwner, 'application');
    }
  });
});

describe('构造输入的定位能力', () => {
  it('声明指到不存在的容器：定位到槽位与容器', () => {
    const layout = load('region-4');
    const broken = {
      ...layout,
      slots: {
        ...layout.slots,
        'user-menu': { state: 'provided' as const, binding: { default: { region: 'no-such-region' } } },
      },
    };
    const hits = staticChecks(broken, layout.defaultLayout);
    const hit = hits.find((item) => item.slot === 'user-menu');
    assert.ok(hit);
    assert.equal(hit.code, 'schema-invalid');
    assert.equal(hit.evidence.reason, 'unknown-region');
    assert.equal(hit.repairOwner, 'asset');
  });

  it('所有候选都因轴向不匹配：点名槽位与容器，而不是概括成布局失败', () => {
    const layout = load('region-5');
    const declared = layout.layoutSlots?.['vs-code'] ?? {};
    const topbar = declared.topbar ?? layout.slots.topbar;
    assert.ok(topbar?.binding?.default);
    const broken = {
      ...layout,
      layoutSlots: {
        ...layout.layoutSlots,
        'vs-code': {
          ...declared,
          topbar: { state: 'provided' as const, binding: { default: { region: 'side' } } },
        },
      },
    };
    const run = diagnoseRun(broken, 'vs-code', 'desktop');
    assert.equal(run.failures.length, 1);
    assert.equal(run.failures[0]?.slot, 'topbar');
    assert.equal(run.failures[0]?.region, 'side');
    const hit = run.items.find((item) => item.code === 'no-viable-presentation' && item.slot === 'topbar');
    assert.ok(hit, '必须产出定位到槽位的 no-viable-presentation');
    assert.equal(hit.severity, 'error');
    assert.equal(hit.region, 'side');
  });
});
