/**
 * 槽位形态层：同一套外壳下，区给的空间变化会让槽位自己换形态，外壳一个字都不用改。
 *
 * 这三条断言覆盖用户要的整条链：
 *  - 宽够 → 就地展开（详情栏 240 给 inspector）
 *  - 收窄一档 → 自动落承载位（208 给 inspector-drawer，走抽屉）
 *  - 再收到放不下 → 落入口按钮（导航树 168 以下依次换图标轨、入口）
 * 最后一条证明「槽位绝不允许无声消失」。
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

const { partitionLayoutOf, createPartitionModel } = await import('../src/index.ts');
const { presentationFor } = await import('../../../../../public/contracts/shell-slots/src/index.ts');

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

function layoutOf(id: string) {
  const dir = path.join(FORMS_DIR, id);
  const algorithms = readdirSync(path.join(dir, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .map((name) => JSON.parse(readFileSync(path.join(dir, 'layouts', name), 'utf8')) as Record<string, unknown>);
  return partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithms);
}

/**
 * 造一套探针档：只换栅格里的尺寸，落区抄默认档。
 *
 * 探针必须是一套**完整的档**（有 mainContainer、每个容器收谁），因为它要证明的是「同一份落区声明，
 * 空间变了形态就跟着变」；少写落区就等于换了一份声明，那就证明不了。
 */
function withProbe(base: Record<string, unknown>, id: string, grid: unknown, sourceId?: string) {
  const layouts = base.layouts as Array<Record<string, unknown>>;
  const layoutSlots = base.layoutSlots as Record<string, unknown>;
  const from = sourceId ?? (base.defaultLayout as string);
  const source = layouts.find((item) => item.id === from)!;
  return {
    ...base,
    layouts: [...layouts, { ...source, id, title: `探针 ${id}`, grid }],
    layoutSlots: { ...layoutSlots, [id]: layoutSlots[from] },
  };
}

/** 找槽位落在哪个格子、被定成了哪种形态；没有落位就是没落位，不编一个出来。 */
function slotOf(layout: unknown, algorithmId: string, slotId: string) {
  const model = createPartitionModel(layout as never, 'desktop', algorithmId);
  const cells = [...model.cells, ...model.drawers];
  const cell = cells.find((item) => item.slots.some((slot) => slot.id === slotId));
  const slot = cell?.slots.find((item) => item.id === slotId);
  return slot === undefined ? null : { presentation: slot.presentation, mount: slot.mount, surface: slot.surface, regionId: cell!.regionId };
}

describe('槽位形态：空间决定长相，外壳只声明落区', () => {
  it('详情槽位：240 宽就地铺开，收窄到 208 自动落抽屉', () => {
    // 探针算法：只换 panel 的宽度，外壳一个字不动——形态变了是因为空间变了，不是因为在壳里写死了。
    // 用真把详情栏放在 panel 上的族（region-4/atlassian），只把 panel 收窄：测的是「空间 → 形态」。
    const base = layoutOf('region-4') as unknown as Record<string, unknown>;
    const probe = (px: number) => {
      const grid = { areas: ['side header panel', 'side content panel'], columns: [{ kind: 'fixed', px: 320 }, { kind: 'flex', weight: 1, min: 320 }, { kind: 'fixed', px }], rows: [{ kind: 'fixed', px: 56 }, { kind: 'flex', weight: 1 }] };
      return withProbe(base, `panel-${px}`, grid, 'atlassian');
    };

    const standard = slotOf(probe(240), 'panel-240', 'detail-panel');
    assert.deepEqual(
      { presentation: standard?.presentation, mount: standard?.mount, regionId: standard?.regionId },
      { presentation: 'inspector', mount: 'inline', regionId: 'panel' },
      '标准档 panel 240 宽应该就地渲染详情检查器',
    );

    const compact = slotOf(probe(208), 'panel-208', 'detail-panel');
    assert.deepEqual(
      { presentation: compact?.presentation, mount: compact?.mount, surface: compact?.surface },
      { presentation: 'inspector-drawer', mount: 'trigger', surface: 'drawer' },
      '紧凑档 panel 208 宽不够就地，必须自己收成抽屉，而不是挤成 208 的窄条',
    );
  });

  it('横底面板不算详情栏：4 区的 dock 是横带，detail-panel 不挂进去', () => {
    const layout = layoutOf('region-4');
    assert.equal(slotOf(layout, 'vs-code', 'detail-panel'), null, '横底面板方向与详情栏不符，不该硬挂进去');
  });

  it('主导航三级收敛：同一个落区从 232 一路收到 40，形态依次降级且始终在', () => {
    const base = layoutOf('region-2') as unknown as Record<string, unknown>;
    const probe = (px: number) => {
      const grid = { areas: ['side content'], columns: [{ kind: 'fixed', px }, { kind: 'flex', weight: 1, min: 320 }], rows: [{ kind: 'flex', weight: 1 }] };
      return slotOf(withProbe(base, `probe-${px}`, grid), `probe-${px}`, 'primary-nav');
    };

    assert.equal(probe(232)?.presentation, 'nav-tree', '标准侧栏放完整树');
    assert.equal(probe(160)?.presentation, 'nav-rail', '168 以下树放不下，自己收成图标轨');
    const narrow = probe(40);
    assert.equal(narrow?.presentation, 'nav-entry', '40 宽连图标轨都放不下，收成一个入口');
    assert.equal(narrow?.mount, 'trigger', '入口形态必须走承载位，不能原地挤');
  });

  it('图标条 48 里的文字槽位退成图标，不把文字裁在区外', () => {
    // 探针：把项目切换器与账号放进一条 48 宽的条里，看它们自己怎么退——不依赖哪一族恰好这么排。
    const base = layoutOf('region-2') as unknown as Record<string, unknown>;
    const probe = (px: number) => {
      const grid = { areas: ['side content'], columns: [{ kind: 'fixed', px }, { kind: 'flex', weight: 1, min: 320 }], rows: [{ kind: 'flex', weight: 1 }] };
      return withProbe(base, `icon-${px}`, grid);
    };
    const icon = probe(48);
    assert.equal(slotOf(icon, 'icon-48', 'project-switcher')?.presentation, 'switcher-icon', '48 宽里项目切换器只留图标入口');
    assert.equal(slotOf(icon, 'icon-48', 'user-menu')?.presentation, 'account-avatar', '48 宽里账号只留头像');

    // 同一批槽位在宽侧栏里仍是完整形态：形态跟着区宽走，不是按外壳写死。
    const wide = layoutOf('region-2');
    assert.equal(slotOf(wide, 'jira', 'project-switcher')?.presentation, 'switcher', '320 侧栏里项目切换器带名字');
    assert.equal(slotOf(wide, 'jira', 'user-menu')?.presentation, 'account-menu', '320 侧栏里账号是完整菜单');
  });

  it('六族里至少有一套真的提供就地详情栏', () => {
    const providers = readdirSync(FORMS_DIR, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((id) => existsSync(path.join(FORMS_DIR, id, 'form.json')))
      .filter((id) => {
        const declaration = (JSON.parse(readFileSync(path.join(FORMS_DIR, id, 'form.json'), 'utf8')) as { declaration: { slots?: Record<string, { state?: string }>; layoutSlots?: Record<string, Record<string, { state?: string }>> } }).declaration;
        // 族级或任一档级提供了都算：详情栏是否出现是每套排法自己的事。
        if (declaration.slots?.['detail-panel']?.state === 'provided') return true;
        return Object.values(declaration.layoutSlots ?? {}).some((override) => override['detail-panel']?.state === 'provided');
      });
    assert.ok(providers.length >= 1, `没有任何外壳提供 detail-panel：${providers.join('、')}`);
  });
});
