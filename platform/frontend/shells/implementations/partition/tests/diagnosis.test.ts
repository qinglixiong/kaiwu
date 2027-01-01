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
import type { ShellLayoutAlgorithm } from '../../../../../public/contracts/shell-layout/src/index.ts';
import assert from 'node:assert/strict';

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

const { partitionLayoutOf, evaluateSlots, diagnoseShell, diagnoseRun, staticChecks, probeRun, assertNoDrift, alternativesOf } = await import('../src/index.ts');
const { regionTrackBudget } = await import('../src/geometry.ts');
const { SHELL_SLOT_PRESENTATIONS } = await import('../../../../../public/contracts/shell-slots/src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');
const BREAKPOINTS = ['desktop', 'tablet', 'mobile'] as const;
/** 空间装不下的三类静态分类：互斥，一个诊断事件只落在其中一类。 */
const SHORTFALL_CODES: readonly string[] = ['entry-shortfall', 'unhostable', 'space-short-unclassified'];

function families(): readonly string[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))
    .map((entry) => entry.name)
    .sort();
}

function loadRaw(family: string): { raw: unknown; docs: readonly unknown[] } {
  const base = path.join(FORMS_DIR, family);
  const raw = JSON.parse(readFileSync(path.join(base, 'form.json'), 'utf8')) as unknown;
  const layoutsDir = path.join(base, 'layouts');
  const docs = readdirSync(layoutsDir).filter((name) => name.endsWith('.json')).sort()
    .map((name) => JSON.parse(readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown);
  return { raw, docs };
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
    let compared = 0;
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        for (const breakpoint of BREAKPOINTS) {
          const run = diagnoseRun(layout, algorithm.id, breakpoint);
          runs += 1;
          assert.deepEqual(run.failures, [], `${family}/${algorithm.id}/${breakpoint} 不该有定不出形态的槽位`);
          // 逐组合证明「诊断结论与求值结论一一对应」，不只证明两边都没抛：
          // 集合一致 + 每个字段一致（assertNoDrift 已在 diagnoseRun 内执行，这里再取一次证据）。
          const baseline = evaluateSlots(layout, breakpoint, algorithm.id);
          assertNoDrift(probeRun(layout, algorithm, breakpoint, {}), baseline, `${family}/${algorithm.id}/${breakpoint}`);
          compared += baseline.length;
        }
      }
    }
    assert.equal(runs, 87);
    assert.ok(compared > 500, `87 组合逐槽比对应覆盖全部槽位，实际 ${compared}`);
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
    // 族 / 算法 / 断点 / 槽位 / 容器 / 分类 / 原始声明 / 来源
    // 分类只看「非尺寸过滤后还剩谁」：入口还在就只能是 entry-shortfall，一个都不剩才是 unhostable。
    ['region-4', 'vs-code', 'mobile', 'user-menu', 'bottom', 'entry-shortfall', 'rail', 'derived'],
    ['region-5', 'vs-code', 'desktop', 'topbar', 'dock', 'unhostable', 'dock', 'layout'],
    ['region-5', 'vs-code', 'tablet', 'topbar', 'dock', 'unhostable', 'dock', 'layout'],
    ['region-5', 'vs-code', 'mobile', 'topbar', 'dock', 'unhostable', 'dock', 'layout'],
    ['region-6', 'vs-code', 'desktop', 'search', 'menu', 'entry-shortfall', 'menu', 'layout'],
    ['region-6', 'vs-code', 'desktop', 'topbar', 'dock', 'unhostable', 'dock', 'layout'],
    ['region-6', 'vs-code', 'tablet', 'search', 'menu', 'entry-shortfall', 'menu', 'layout'],
    ['region-6', 'vs-code', 'tablet', 'topbar', 'dock', 'unhostable', 'dock', 'layout'],
    ['region-6', 'vs-code', 'mobile', 'search', 'menu', 'entry-shortfall', 'menu', 'layout'],
    ['region-6', 'vs-code', 'mobile', 'topbar', 'dock', 'unhostable', 'dock', 'layout'],
  ] as const;

  it('恰好 10 条，逐条对得上分类、原始声明与来源', () => {
    const forced = diagnoseAll().filter((item) => SHORTFALL_CODES.includes(item.code));
    assert.equal(forced.length, expected.length);
    for (const [family, algorithm, breakpoint, slot, region, verdict, declaredRegion, placementSource] of expected) {
      const hit = forced.find((item) => item.layout === family && item.algorithm === algorithm
        && item.breakpoint === breakpoint && item.slot === slot);
      assert.ok(hit, `缺少 ${family}/${algorithm}/${breakpoint}/${slot}`);
      assert.equal(hit.code, verdict, `${family}/${algorithm}/${breakpoint}/${slot} 分类`);
      assert.equal(hit.region, region);
      assert.equal(hit.declaredRegion, declaredRegion, `${family}/${algorithm}/${breakpoint}/${slot} 原始声明`);
      assert.equal(hit.placementSource, placementSource);
      assert.ok(hit.evidence.gapPx !== undefined, '必须带缺口证据');
    }
  });

  it('region-4 user-menu：账号入口塞进 24 高底带，入口自己就放不下', () => {
    const hit = diagnoseAll().find((item) => item.code === 'entry-shortfall' && item.layout === 'region-4'
      && item.algorithm === 'vs-code' && item.breakpoint === 'mobile' && item.slot === 'user-menu');
    assert.ok(hit);
    assert.deepEqual(hit.evidence.budget, { width: 390, height: 24 });
    assert.equal(hit.evidence.budgetKnown, true);
    assert.ok((hit.evidence.eligibleTrigger as readonly string[]).length >= 1, '还能收成入口，所以只能是入口不足，不是无承载');
    // 错位事实（别处装得下）继续留在证据里，但分类只回答「为什么这个容器放不下」，两件事不混。
    assert.deepEqual(hit.evidence.alternatives, [{ region: 'content', presentation: 'account-avatar' }]);
    const gap = hit.evidence.gapPx as { width: number; height: number };
    assert.ok(gap.height > 0, '底带高度确实不够');
  });

  it('region-5/6 topbar：没有属于这个容器的形态（无入口、只超高度上限）→ unhostable', () => {
    const hits = diagnoseAll().filter((item) => item.code === 'unhostable' && item.slot === 'topbar');
    assert.equal(hits.length, 6);
    for (const hit of hits) {
      assert.deepEqual(hit.evidence.eligibleTrigger, [], 'topbar 形态表里没有入口形态，不能算入口不足');
      assert.equal(hit.evidence.outcome, 'infeasible', '只用 maxHeight 违约，结论是不可承载而不是硬塞');
      assert.equal((hit.evidence.alternatives as readonly unknown[]).length, 0);
      assert.ok((hit.evidence.heightExceedPx as number) > 0, '必须给出超出上限多少像素');
    }
  });

  it('region-6 search：菜单条差 2px，入口形态还在，所以是入口不足', () => {
    const hit = diagnoseAll().find((item) => item.code === 'entry-shortfall' && item.layout === 'region-6'
      && item.breakpoint === 'desktop' && item.slot === 'search');
    assert.ok(hit);
    assert.deepEqual(hit.evidence.gapPx, { width: 0, height: 2 });
    assert.ok((hit.evidence.eligibleTrigger as readonly string[]).length > 0);
    assert.ok((hit.evidence.alternatives as readonly unknown[]).length > 0, '侧栏装得下，错位事实仍要留在证据里');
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
      assert.match(String(evidence.note), /禁止合并计数/);
      assert.deepEqual(evidence.declaredDegradedUndecidable, [], '当前没有求不出来的档，未兑现一律可判定');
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

describe('诊断证据可复现：未知不算已知，缺失不算通过', () => {
  const wiring = { runtimeWiring: { requirementsWired: false, declaredRequirements: 0 } } as const;

  it('漂移自检覆盖 section 与 order：任一字段不同都当场失败', () => {
    const layout = load('region-4');
    const algorithm = layout.layouts.find((item) => item.id === 'vs-code');
    assert.ok(algorithm);
    const probes = probeRun(layout, algorithm, 'desktop', {});
    const baseline = evaluateSlots(layout, 'desktop', 'vs-code');
    assertNoDrift(probes, baseline, 'region-4/vs-code/desktop');
    const tamper = (patch: (item: { section: string; order: number }) => Record<string, unknown>) =>
      probes.map((item) => item.evaluation === undefined
        ? item
        : { evaluation: { ...item.evaluation, ...patch({ section: item.evaluation.section, order: item.evaluation.order }) } });
    assert.throws(
      () => assertNoDrift(tamper((item) => ({ section: item.section === 'footer' ? 'header' : 'footer' })), baseline, '篡改 section'),
      /section/,
    );
    assert.throws(() => assertNoDrift(tamper((item) => ({ order: item.order + 1 })), baseline, '篡改 order'), /order/);
  });

  it('probe 的 order 取声明值，不是固定 0', () => {
    const layout = load('region-4');
    const declared = layout.layoutSlots?.['vs-code'] ?? {};
    const withOrder = {
      ...layout,
      layoutSlots: {
        ...layout.layoutSlots,
        'vs-code': { ...declared, 'user-menu': { state: 'provided' as const, binding: { default: { region: 'bottom', order: 77 } } } },
      },
    };
    const algorithm = layout.layouts.find((item) => item.id === 'vs-code');
    assert.ok(algorithm);
    const probeItem = probeRun(withOrder, algorithm, 'desktop', {})
      .find((item) => item.evaluation?.slot === 'user-menu')?.evaluation;
    assert.equal(probeItem?.order, 77);
  });

  it('替代落区与求值器同口径：主内容区只认触发形态，未知预算区不算可行', () => {
    const layout = load('region-4');
    const alternatives = alternativesOf(layout, 'vs-code', 'mobile', 'user-menu');
    const inMain = alternatives.find((item) => item.region === 'content');
    assert.ok(inMain, 'content 是主内容区，按契约可放触发入口，仍算替代');
    const triggers = (SHELL_SLOT_PRESENTATIONS['user-menu'] ?? []).filter((definition) => definition.mount === 'trigger').map((definition) => definition.id);
    assert.ok(triggers.includes(inMain.presentation), '主内容区的替代必须是触发形态，不能拿占位形态充数');

    for (const family of families()) {
      const shell = load(family);
      for (const algorithm of shell.layouts) {
        for (const breakpoint of BREAKPOINTS) {
          for (const item of diagnoseRun(shell, algorithm.id, breakpoint, wiring).items) {
            if (!SHORTFALL_CODES.includes(item.code)) continue;
            for (const alternative of item.evidence.alternatives as readonly { region: string }[]) {
              const budget = regionTrackBudget(shell, algorithm, alternative.region, breakpoint);
              assert.notEqual(budget.width, Number.MAX_SAFE_INTEGER, `${family}/${algorithm.id}/${breakpoint} 把预算未知的 ${alternative.region} 当成了可行替代`);
            }
          }
        }
      }
    }
  });

  it('某档求值失败不吞掉整族诊断，授权降级标为不可判定', () => {
    const layout = load('region-5');
    const declared = layout.layoutSlots?.['vs-code'] ?? {};
    const broken = {
      ...layout,
      layoutSlots: {
        ...layout.layoutSlots,
        'vs-code': { ...declared, topbar: { state: 'provided' as const, binding: { default: { region: 'side' } } } },
      },
    };
    const items = diagnoseShell(broken, wiring);
    assert.ok(items.some((item) => item.code === 'no-viable-presentation' && item.slot === 'topbar'), '逐槽定位结果不能丢');
    const capability = items.find((item) => item.code === 'capability-uncovered');
    assert.ok(capability);
    assert.equal(capability.evidence.runtimeGranted, null, '求值不可得时不能报 0');
    assert.match(String(capability.evidence.evaluationUnavailable), /求值失败/);
  });

  it('加载阶段抛出记加载层问题，不混进「声明非法」', async () => {
    const { mkdtempSync, cpSync, readdirSync: readDir, writeFileSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const root = mkdtempSync(path.join(tmpdir(), 'shell-assets-'));
    const target = path.join(root, 'shells/forms/region-1');
    cpSync(path.join(FORMS_DIR, 'region-1'), target, { recursive: true });
    const layoutsDir = path.join(target, 'layouts');
    const victim = readDir(layoutsDir).filter((name) => name.endsWith('.json'))[0];
    assert.ok(victim);
    writeFileSync(path.join(layoutsDir, victim), '{');
    const { checkShellAssets } = await import('../../../../../tools/check-shell-assets.ts');
    const report = checkShellAssets({ family: 'region-1', frontendDir: root });
    rmSync(root, { recursive: true, force: true });
    const hit = report.items.find((item) => item.code === 'loader-failure');
    assert.ok(hit, '解析中断必须报 loader-failure');
    assert.equal(hit.repairOwner, 'loader');
    assert.equal(report.counts['schema-invalid'] ?? 0, 0, '加载中断时不能顺手报一堆声明非法');
  });

  it('钉形态的声明能被静态检查看见', () => {
    const layout = load('region-4');
    const declared = layout.layoutSlots?.['vs-code'] ?? {};
    const good = declared['primary-nav'] ?? layout.slots['primary-nav'];
    assert.ok(good?.binding?.default);
    const broken = {
      ...layout,
      layoutSlots: {
        ...layout.layoutSlots,
        'vs-code': {
          ...declared,
          'primary-nav': { ...good, binding: { ...good.binding, default: { ...good.binding.default, presentation: 'floating-layer' } } },
        },
      },
    };
    const hit = staticChecks(broken, 'vs-code').find((item) => item.slot === 'primary-nav' && item.evidence.reason === 'unknown-presentation');
    assert.ok(hit, '声明了它没有的形态要当场报，不能静默忽略');
    assert.equal(hit.severity, 'error');
  });

  it('降级声明按本档读取，不拿默认档顶替', () => {
    const layout = load('region-4');
    assert.equal(layout.defaultLayout, 'ant-pro', '这条锁定的前提是 vs-code 不是默认档');
    const declared = layout.layoutSlots?.['vs-code'] ?? {};
    const broken = {
      ...layout,
      layoutSlots: {
        ...layout.layoutSlots,
        'vs-code': {
          ...declared,
          'user-menu': {
            state: 'provided' as const,
            binding: { default: { region: 'bottom' } },
            degradation: { target: 'no-such-slot', mode: 'replace' as const },
          },
        },
      },
    };
    const forced = diagnoseRun(broken, 'vs-code', 'mobile', wiring).items.find((item) => SHORTFALL_CODES.includes(item.code) && item.slot === 'user-menu');
    assert.ok(forced);
    assert.equal(forced.evidence.degradationTarget, 'no-such-slot');
    assert.equal(forced.evidence.degradationRealized, false, '本档声明的降级目标不存在就谈不上兑现');
    assert.equal(forced.verdict, undefined, '只有应用写了放弃授权才有 verdict；声明了降级链不等于这条链接上了');
  });
});

describe('加载层与声明层的边界：读到声明之前不算声明问题', () => {
  const wiring = { runtimeWiring: { requirementsWired: false, declaredRequirements: 0 } } as const;

  async function withTempFamily(mutate: (dir: string) => void): Promise<Awaited<ReturnType<typeof import('../../../../../tools/check-shell-assets.ts').checkShellAssets>>> {
    const { mkdtempSync, cpSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const root = mkdtempSync(path.join(tmpdir(), 'shell-assets-'));
    cpSync(path.join(FORMS_DIR, 'region-1'), path.join(root, 'shells/forms/region-1'), { recursive: true });
    mutate(path.join(root, 'shells/forms/region-1'));
    const { checkShellAssets } = await import('../../../../../tools/check-shell-assets.ts');
    const report = checkShellAssets({ family: 'region-1', frontendDir: root });
    rmSync(root, { recursive: true, force: true });
    return report;
  }

  it('form.json 坏 JSON 记加载层失败，不记声明非法', async () => {
    const { writeFileSync } = await import('node:fs');
    const report = await withTempFamily((dir) => writeFileSync(path.join(dir, 'form.json'), '{ not json'));
    assert.equal(report.counts['schema-invalid'] ?? 0, 0);
    assert.ok((report.counts['loader-failure'] ?? 0) > 0);
    assert.equal(report.items[0]?.repairOwner, 'loader');
    assert.equal(report.items[0]?.evidence.phase, 'parse', '坏 JSON 是解析这一层，不是读取');
  });

  it('文件读不到记 read，不与「内容不是 JSON」混成一个阶段', async () => {
    const { mkdtempSync, mkdirSync, rmSync } = await import('node:fs');
    const { tmpdir } = await import('node:os');
    const root = mkdtempSync(path.join(tmpdir(), 'shell-assets-'));
    mkdirSync(path.join(root, 'shells/forms'), { recursive: true });
    const { checkShellAssets } = await import('../../../../../tools/check-shell-assets.ts');
    const report = checkShellAssets({ family: 'ghost-family', frontendDir: root });
    rmSync(root, { recursive: true, force: true });
    const hit = report.items.find((item) => item.code === 'loader-failure');
    assert.ok(hit);
    assert.equal(hit.evidence.phase, 'read', '文件不存在属读取失败');
    assert.equal(report.counts['schema-invalid'] ?? 0, 0);
  });

  it('读到声明之后才发现不合法，才记 schema-invalid', async () => {
    const { readFileSync, writeFileSync } = await import('node:fs');
    const report = await withTempFamily((dir) => {
      const raw = JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as Record<string, unknown>;
      const declaration = raw.declaration as Record<string, unknown>;
      writeFileSync(path.join(dir, 'form.json'), JSON.stringify({ declaration: { ...declaration, layout: 'another-family' } }));
    });
    assert.ok((report.counts['schema-invalid'] ?? 0) > 0, '分数不符要算声明问题');
    assert.equal(report.counts['loader-failure'] ?? 0, 0);
    assert.equal(report.items[0]?.evidence.phase, 'declaration');
  });

  it('算法级降级进入全局能力汇总', () => {
    const { raw, docs } = loadRaw('region-4');
    const declaration = JSON.parse(JSON.stringify(raw)) as { declaration: Record<string, unknown> };
    const layoutSlots = declaration.declaration.layoutSlots as Record<string, Record<string, unknown>>;
    const perLayout = layoutSlots['vs-code'] as Record<string, unknown>;
    const family = (declaration.declaration.slots as Record<string, Record<string, unknown>>)['user-menu'];
    perLayout['user-menu'] = { ...family, state: 'degraded', degradation: { target: 'main', mode: 'replace' } };
    // 族级不含这条降级：只有 vs-code 档声明了，汇总必须按算法统计才看得见。
    const familyState = (declaration.declaration.slots as Record<string, Record<string, unknown>>)['user-menu']?.state;
    assert.notEqual(familyState, 'degraded');
    const layout = partitionLayoutOf(declaration, docs);
    const capability = diagnoseShell(layout, wiring).find((item) => item.code === 'capability-uncovered');
    assert.ok(capability);
    const byAlgorithm = capability.evidence.declaredDegradedByAlgorithm as Record<string, string[]>;
    assert.ok(byAlgorithm['vs-code']?.includes('user-menu'), '档级声明的降级要出现在该档汇总里');
    assert.ok(!byAlgorithm['ant-pro']?.includes('user-menu'), '没声明这一档就不该计入');
    assert.equal(capability.evidence.declaredDegraded,
      Object.values(byAlgorithm).reduce((total, slots) => total + slots.length, 0), '总数必须等于按算法统计之和');
  });

  it('钉形态经过真正的解析入口仍被保留', () => {
    const { raw, docs } = loadRaw('region-4');
    const declaration = JSON.parse(JSON.stringify(raw)) as { declaration: Record<string, unknown> };
    const layoutSlots = declaration.declaration.layoutSlots as Record<string, Record<string, unknown>>;
    const perLayout = layoutSlots['vs-code'] as Record<string, Record<string, unknown>>;
    const primary = perLayout['primary-nav'] as { binding?: { default?: Record<string, unknown> } } | undefined;
    assert.ok(primary?.binding?.default, '前提：vs-code 档声明了 primary-nav 的落区');
    primary.binding.default.presentation = 'floating-layer';
    const layout = partitionLayoutOf(declaration, docs);
    assert.equal(
      (layout.layoutSlots?.['vs-code']?.['primary-nav']?.binding?.default as { presentation?: string } | undefined)?.presentation,
      'floating-layer',
      '解析入口必须保留 presentation，否则静态检查永远看不到它',
    );
    const hit = staticChecks(layout, 'vs-code').find((item) => item.slot === 'primary-nav' && item.evidence.reason === 'unknown-presentation');
    assert.ok(hit);
  });
});

describe('容器结构：主内容区、几何类别、插入单元', () => {
  const STRUCTURE_CODES: readonly string[] = ['main-container-missing', 'main-container-not-largest', 'geometry-mismatch', 'insert-unit-short'];
  const structureOf = (layout: ReturnType<typeof load>, algorithmId: string) =>
    staticChecks(layout, algorithmId).filter((item) => STRUCTURE_CODES.includes(item.code));

  it('6 族 29 套真实布局对三条结构检查零违规（结构约束不制造新噪音）', () => {
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        assert.deepEqual(
          structureOf(layout, algorithm.id).map((item) => item.message),
          [],
          `${family}/${algorithm.id} 不该有容器结构问题`,
        );
      }
    }
  });

  it('主内容区没声明：报 undeclared，绝不按面积替它选一个', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [{ ...base, mainContainer: '' }] }, base.id);
    assert.equal(hits.length, 1);
    assert.equal(hits[0]?.code, 'main-container-missing');
    assert.equal(hits[0]?.evidence.reason, 'undeclared');
    assert.equal(hits[0]?.severity, 'error');
  });

  it('声明的主内容区不是本外壳的容器：报 not-a-container 并列出已知容器', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [{ ...base, mainContainer: 'nowhere' }] }, base.id);
    assert.equal(hits[0]?.code, 'main-container-missing');
    assert.equal(hits[0]?.evidence.reason, 'not-a-container');
    assert.ok((hits[0]?.evidence.knownRegions as readonly string[]).includes('content'));
  });

  it('主内容区在某档没被摆出来：逐个断点报 absent-from-grid，而不是只说「布局坏了」', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [{ ...base, mainContainer: 'panel' }] }, base.id);
    const absent = hits.filter((item) => item.evidence.reason === 'absent-from-grid');
    assert.equal(absent.length, BREAKPOINTS.length, '三档都不摆 panel，就该三条都报出来');
    assert.deepEqual(absent.map((item) => item.breakpoint).sort(), [...BREAKPOINTS].sort());
  });

  it('声明的主内容区不是面积最大：warn 并把两边几何一起给出，让人自己判断是不是轨道写反了', () => {
    const layout = load('region-5');
    const algorithm = layout.layouts.find((item) => item.id === 'vs-code') as ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [{ ...algorithm, mainContainer: 'dock' }] }, 'vs-code');
    const warn = hits.find((item) => item.code === 'main-container-not-largest' && item.breakpoint === 'desktop');
    assert.ok(warn);
    assert.equal(warn.severity, 'warn');
    const evidence = warn.evidence as { declared: { container: string }; largest: { container: string } };
    assert.equal(evidence.declared.container, 'dock');
    assert.equal(evidence.largest.container, 'content');
  });

  it('非主容器是方的：报 unclassifiable，不硬塞进横向或纵向', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const probe = {
      ...base,
      id: 'square-probe',
      mainContainer: 'content',
      grid: {
        areas: ['panel content'],
        columns: [{ kind: 'fixed', px: 300 }, { kind: 'flex', weight: 1, min: 320 }],
        rows: [{ kind: 'fixed', px: 300 }],
      },
    } satisfies ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [probe] }, 'square-probe');
    const hit = hits.find((item) => item.region === 'panel' && item.evidence.reason === 'unclassifiable');
    assert.ok(hit);
    assert.equal(hit.breakpoint, 'desktop');
    assert.equal(hit.evidence.ratio, 1);
    assert.equal(hits.some((item) => item.region === 'content' && item.code === 'geometry-mismatch'), false, '主内容区不参与形状分类');
  });

  it('形状与声明走向相反：报 axis-disagreement 并同时给出声明与实测', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const rows = layout.regions.map((region) => (region.id === 'panel' ? { ...region, axis: 'row' as const } : region));
    const probe = {
      ...base,
      id: 'axis-probe',
      mainContainer: 'content',
      grid: {
        areas: ['panel content'],
        columns: [{ kind: 'fixed', px: 240 }, { kind: 'flex', weight: 1, min: 320 }],
        rows: [{ kind: 'flex', weight: 1 }],
      },
    } satisfies ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, regions: rows, layouts: [probe] }, 'axis-probe');
    const hit = hits.find((item) => item.region === 'panel' && item.evidence.reason === 'axis-disagreement');
    assert.ok(hit);
    assert.equal(hit.evidence.declaredAxis, 'row');
    assert.equal(hit.evidence.measuredGeometry, 'vertical');
  });

  it('容器行高不足一个插入单元：报 insert-unit-short，并说清只有多少、单元是 24', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const probe = {
      ...base,
      id: 'short-probe',
      mainContainer: 'content',
      grid: {
        areas: ['content', 'bottom'],
        columns: [{ kind: 'flex', weight: 1, min: 320 }],
        rows: [{ kind: 'flex', weight: 1 }, { kind: 'fixed', px: 20 }],
      },
    } satisfies ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [probe] }, 'short-probe');
    const hit = hits.find((item) => item.region === 'bottom' && item.code === 'insert-unit-short');
    assert.ok(hit);
    assert.equal(hit.evidence.insertAxisSize, 20);
    assert.equal(hit.evidence.insertUnit, 24);
    assert.equal(hit.evidence.axis, 'row');
  });

  it('主内容区与 main 槽位落区不是同一个容器：当场报两份声明打架', () => {
    const layout = load('region-5');
    const base = layout.layouts.find((item) => item.id === layout.defaultLayout) as ShellLayoutAlgorithm;
    const hits = structureOf({ ...layout, layouts: [{ ...base, mainContainer: 'side' }] }, base.id);
    const hit = hits.find((item) => item.evidence.reason === 'disagrees-with-main-slot');
    assert.ok(hit);
    assert.equal(hit.code, 'main-container-missing');
    assert.equal(hit.slot, 'main');
    assert.equal(hit.evidence.mainContainer, 'side');
    assert.equal(hit.evidence.mainSlotRegion, 'content');
  });
});
