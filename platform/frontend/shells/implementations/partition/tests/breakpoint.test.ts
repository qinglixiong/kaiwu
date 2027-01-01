/**
 * 断点与迟滞：阈值从每套布局自己的轨道派生，缩小立即降档、放大带迟滞。
 *
 * 这里钉四件事：
 * 1. 派生值取到完整几何输入（与 `minTracksSize` 同一口径，不是另写一套加法）；
 * 2. 已知三套的最小宽与手算一致（atlassian 960、vs-code 668、jira 640）；
 * 3. 硬判定边界：等于宽算装得下，差一点就降档；
 * 4. 非对称迟滞：缩小零延迟，放大要越过目标档最小宽 + 迟滞带。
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

const { partitionLayoutOf, algorithmOfLayout } = await import('../src/declaration.ts');
const { gridAt } = await import('../src/geometry.ts');
const {
  SHELL_BREAKPOINT_HYSTERESIS_PX,
  minWidthAt,
  minWidthOfGrid,
  nextBreakpoint,
  resolveBreakpointForWidth,
} = await import('../src/index.ts');
const { LAYOUT_GAP_PX, minTracksSize } = await import('../../../../../public/contracts/layout-tracks/src/index.ts');

const FORMS = path.resolve(import.meta.dirname, '../../../forms');

function families(): string[] {
  return readdirSync(FORMS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS, entry.name, 'form.json')))
    .map((entry) => entry.name);
}

function layoutOf(family: string) {
  const dir = path.join(FORMS, family);
  const records = readdirSync(path.join(dir, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as { id: string });
  return partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, records);
}

function algorithmOf(family: string, id: string) {
  const layout = layoutOf(family);
  return { layout, algorithm: algorithmOfLayout(layout, id) };
}

describe('最小可用宽：从轨道派生，取到完整输入', () => {
  it('派生公式与轨道基础尺寸同一口径（固定列 + 各列下限 + 列间距）', () => {
    for (const family of families()) {
      const layout = layoutOf(family);
      for (const algorithm of layout.layouts) {
        for (const breakpoint of ['desktop', 'tablet', 'mobile'] as const) {
          const grid = gridAt(layout, algorithm, breakpoint);
          const expected = minTracksSize(grid.columns) + LAYOUT_GAP_PX * Math.max(0, grid.columns.length - 1);
          assert.equal(minWidthOfGrid(grid), expected, `${family}/${algorithm.id}/${breakpoint} 派生值与轨道不符`);
        }
      }
    }
  });

  it('三套已知布局的手算值成立', () => {
    assert.equal(minWidthAt(algorithmOf('region-4', 'atlassian').layout, algorithmOf('region-4', 'atlassian').algorithm, 'desktop'), 960);
    assert.equal(minWidthAt(algorithmOf('region-3', 'vs-code').layout, algorithmOf('region-3', 'vs-code').algorithm, 'desktop'), 668);
    assert.equal(minWidthAt(algorithmOf('region-2', 'jira').layout, algorithmOf('region-2', 'jira').algorithm, 'desktop'), 640);
  });

  it('没有第二份手写阈值：改轨道，派生值跟着改', () => {
    const { layout, algorithm } = algorithmOf('region-2', 'jira');
    const widened = {
      ...algorithm,
      grid: {
        ...algorithm.grid,
        columns: [{ kind: 'fixed', px: 400 } as const, ...algorithm.grid.columns.slice(1)],
      },
    };
    assert.equal(minWidthAt(layout, algorithm, 'desktop'), 640);
    assert.equal(minWidthAt(layout, widened as typeof algorithm, 'desktop'), 720, '轨道改了派生值必须自动变，说明没有另一份阈值');
  });
});

describe('硬判定：装得下就宽档，差一点就降档', () => {
  it('等于最小宽算装得下', () => {
    const { layout, algorithm } = algorithmOf('region-4', 'atlassian');
    assert.equal(resolveBreakpointForWidth(layout, algorithm, 960), 'desktop');
    assert.equal(resolveBreakpointForWidth(layout, algorithm, 959.99), 'mobile', '平板档没有独立轨道时与桌面同宽，装不下就直接落到单列');
  });

  it('浮点宽不因误差被判成装不下', () => {
    const { layout, algorithm } = algorithmOf('region-4', 'atlassian');
    assert.equal(resolveBreakpointForWidth(layout, algorithm, 959.999), 'desktop');
  });

  it('宽 0 不崩：兜底落到单列', () => {
    const { layout, algorithm } = algorithmOf('region-4', 'atlassian');
    assert.equal(resolveBreakpointForWidth(layout, algorithm, 0), 'mobile');
  });

  it('同宽不同套各判各的：700 宽下 jira 还是桌面，atlassian 已落单列', () => {
    const jira = algorithmOf('region-2', 'jira');
    const atlassian = algorithmOf('region-4', 'atlassian');
    assert.equal(resolveBreakpointForWidth(jira.layout, jira.algorithm, 700), 'desktop');
    assert.equal(resolveBreakpointForWidth(atlassian.layout, atlassian.algorithm, 700), 'mobile');
  });
});

describe('迟滞：缩立即、放延迟', () => {
  const { layout, algorithm } = algorithmOf('region-4', 'atlassian');
  const H = SHELL_BREAKPOINT_HYSTERESIS_PX;

  it('冷启动不继承历史：首次直接硬判定', () => {
    assert.equal(nextBreakpoint(layout, algorithm, 700, null), 'mobile');
    assert.equal(nextBreakpoint(layout, algorithm, 1200, null), 'desktop');
  });

  it('缩小时零延迟：跨过最小宽那一像素就降档', () => {
    assert.equal(nextBreakpoint(layout, algorithm, 960, 'desktop'), 'desktop');
    assert.equal(nextBreakpoint(layout, algorithm, 959, 'desktop'), 'mobile');
  });

  it('放大要越过 最小宽 + 迟滞带 才恢复', () => {
    assert.equal(nextBreakpoint(layout, algorithm, 970, 'mobile'), 'mobile', `970 还在 ${960 + H} 以内，应保持单列`);
    assert.equal(nextBreakpoint(layout, algorithm, 979, 'mobile'), 'mobile');
    assert.equal(nextBreakpoint(layout, algorithm, 980, 'mobile'), 'desktop');
  });

  it('在边界来回抖不会反复切档', () => {
    let current: 'desktop' | 'tablet' | 'mobile' | null = 'desktop';
    const widths = [958, 962, 957, 963, 959, 961, 958, 962];
    const visits: string[] = [];
    for (const width of widths) {
      const next = nextBreakpoint(layout, algorithm, width, current);
      if (next !== current) visits.push(`${width}->${next}`);
      current = next;
    }
    assert.deepEqual(visits, ['958->mobile'], '第一次跌破就降档，之后在迟滞带里涨跌都不该再切');
  });
});

describe('迟滞带本身', () => {
  it('候选值是 20，且只有这一处定义', () => {
    assert.equal(SHELL_BREAKPOINT_HYSTERESIS_PX, 20);
  });

  it('注入不同迟滞带会改变恢复点，说明它是可测参数不是常量陷阱', () => {
    const { layout, algorithm } = algorithmOf('region-4', 'atlassian');
    assert.equal(nextBreakpoint(layout, algorithm, 975, 'mobile', 10), 'desktop');
    assert.equal(nextBreakpoint(layout, algorithm, 975, 'mobile', 30), 'mobile');
  });
});
