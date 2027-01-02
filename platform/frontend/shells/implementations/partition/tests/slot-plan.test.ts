/**
 * 槽位落区与容器分工：每族每档逐个区核对「这里面装了什么、各在哪一段」。
 *
 * 守的是三件事：
 *  1. 没有空着的常驻容器：给了宽高的区必须装着东西，否则就是白占版面；
 *  2. 一个槽位只在一个区出现一次：导航既在图标条又在侧栏，就是两处各说一遍；
 *  3. 容器分工符合行业口径：图标条只接图标级入口、横带最多 6 项可点、主内容区独占 main。
 *
 * 这些是声明的事实，不是渲染的观感，所以读装配后的模型就能判，不需要浏览器。
 */
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createPartitionModel, partitionLayoutOf, type PartitionLayout } from '../src/index.ts';
import { BASELINE_SLOTS, SHELL_SLOT_PRESENTATIONS } from '../../../../../public/contracts/shell-slots/src/index.ts';

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

function algorithmsOf(dir: string): unknown[] {
  const layoutsDir = path.join(dir, 'layouts');
  if (!existsSync(layoutsDir)) return [];
  return readdirSync(layoutsDir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(path.join(layoutsDir, name), 'utf8')) as unknown);
}

const SHELLS: readonly PartitionLayout[] = readdirSync(FORMS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => path.join(FORMS_DIR, entry.name))
  .filter((dir) => existsSync(path.join(dir, 'form.json')))
  .sort()
  .map((dir) => partitionLayoutOf(JSON.parse(readFileSync(path.join(dir, 'form.json'), 'utf8')) as unknown, algorithmsOf(dir)));

/** 图标条里合法的形态：只有图标或头像，不出现带文字的树/列表。 */
const RAIL_PRESENTATIONS = new Set(['nav-rail', 'switcher-icon', 'account-avatar', 'search-icon', 'notifications-dot', 'help-icon', 'settings-icon', 'tab-trigger', 'nav-entry']);

/** 一条横带上明面最多留几项：行业可点区域上限，底栏 5、顶区 6。 */
const BAND_ITEM_LIMIT = 6;

function eachModel(visit: (layout: PartitionLayout, algorithmId: string, model: ReturnType<typeof createPartitionModel>) => void): void {
  for (const layout of SHELLS) {
    for (const algorithm of layout.layouts) {
      visit(layout, algorithm.id, createPartitionModel(layout, 'desktop', algorithm.id));
    }
  }
}

describe('容器分工：每个区装什么，行业口径说了算', () => {
  it('没有空着的常驻容器：给了宽高的区必须装着东西', () => {
    // 空容器不是「留白」，是这套布局白画了一块：VS Code 档的图标条曾经空着、
    // Atlassian 档的右侧面板曾经空着，都是槽位没落进去。
    eachModel((layout, algorithmId, model) => {
      for (const cell of [...model.cells, ...model.drawers]) {
        assert.ok(
          cell.slots.length > 0,
          `${layout.id}/${algorithmId} 的 ${cell.regionId} 区一个槽位都没有：要么给它槽位，要么这套布局不该画这个容器`,
        );
      }
    });
  });

  it('一个槽位在一个区里只出现一次：不许两处各说一遍', () => {
    eachModel((layout, algorithmId, model) => {
      const seen = new Map<string, string>();
      for (const cell of [...model.cells, ...model.drawers, ...model.floating.map((slot) => ({ regionId: 'floating', slots: [slot] }))]) {
        for (const slot of cell.slots) {
          const previous = seen.get(slot.id);
          assert.equal(previous, undefined, `${layout.id}/${algorithmId} 的 ${slot.id} 同时出现在 ${String(previous)} 与 ${cell.regionId}`);
          seen.set(slot.id, cell.regionId);
        }
      }
    });
  });

  it('图标条只接图标级入口：48 宽的条装不下树与列表', () => {
    eachModel((layout, algorithmId, model) => {
      for (const cell of [...model.cells, ...model.drawers]) {
        if (cell.axis !== 'column') continue;
        const width = Number.parseInt(cell.regionCss.match(/width:\s*(\d+)px/)?.[1] ?? '', 10);
        if (!Number.isFinite(width) || width > 56) continue;
        for (const slot of cell.slots) {
          // 不可承载的槽位不冒充形态：它不参与这条形态断言，由诊断单独计入 unhostable。
          if (slot.presentation === undefined) continue;
          assert.ok(
            RAIL_PRESENTATIONS.has(slot.presentation),
            `${layout.id}/${algorithmId} 的 ${cell.regionId}（${width}px）里 ${slot.id} 用了 ${slot.presentation}：图标条只放图标级入口`,
          );
        }
      }
    });
  });

  it('一条横带最多 6 项：超过就不是一条带了', () => {
    eachModel((layout, algorithmId, model) => {
      for (const cell of [...model.cells, ...model.drawers]) {
        if (cell.axis !== 'row') continue;
        assert.ok(
          cell.slots.length <= BAND_ITEM_LIMIT,
          `${layout.id}/${algorithmId} 的 ${cell.regionId} 一条带塞了 ${cell.slots.length} 项（${cell.slots.map((slot) => slot.id).join('、')}）：把次要项并进账号或收进承载位`,
        );
      }
    });
  });

  it('主内容区独占 main，导航不进主内容区占位', () => {
    eachModel((layout, algorithmId, model) => {
      const mainCells = [...model.cells, ...model.drawers].filter((cell) => cell.slots.some((slot) => slot.id === 'main'));
      assert.equal(mainCells.length, 1, `${layout.id}/${algorithmId} 的主内容区必须恰好一个`);
      const mainCell = mainCells[0]!;
      for (const slot of mainCell.slots) {
        // 主内容区里除 main 之外的槽位只能是入口（trigger）：否则会把页面挤成半幅。
        if (slot.id === 'main' || slot.id === 'page-header') continue;
        assert.equal(slot.mount, 'trigger', `${layout.id}/${algorithmId} 的 ${slot.id} 在主内容区里就地展开，会切走页面空间`);
      }
    });
  });

  it('五个基线槽位每套都有归属：主内容、账号、主导航、浮层、品牌（并进项目切换）', () => {
    for (const layout of SHELLS) {
      const declared = { ...layout.slots, ...(layout.layoutSlots[layout.defaultLayout] ?? {}) };
      for (const slot of BASELINE_SLOTS) {
        if (slot === 'main' || slot === 'overlay' || slot === 'page-header' || slot === 'footer' || slot === 'topbar') {
          assert.ok(declared[slot] !== undefined, `${layout.id} 缺 ${slot} 的落区声明`);
          continue;
        }
        // 降级（并进别的入口）本身是合法落法，例如 brand 叠进项目切换；
        // 判的是这条降级链最终能走到 provided，而不是 unsupported 或无出口。
        let cursor: string | undefined = slot;
        let landed = false;
        for (let hop = 0; hop < 4 && cursor !== undefined; hop += 1) {
          const capability: { state?: string; degradation?: { target?: string } } | undefined = (declared as Record<string, { state?: string; degradation?: { target?: string } } | undefined>)[cursor];
          if (capability === undefined) break;
          if (capability.state === 'provided') {
            landed = true;
            break;
          }
          if (capability.state !== 'degraded') break;
          cursor = capability.degradation?.target;
        }
        assert.ok(landed, `${layout.id} 的基线槽位 ${slot} 没有落处：降级链走不到 provided（${JSON.stringify(declared[slot])}）`);
      }
    }
  });

  it('全形态真实性：每个输出的形态都能追回声明，挂载方式与承载位也逐字段等于声明', () => {
    const unhostable: string[] = [];
    eachModel((layout, algorithmId, model) => {
      for (const cell of [...model.cells, ...model.drawers, ...model.floating.map((slot) => ({ regionId: 'floating', slots: [slot] }))]) {
        for (const slot of cell.slots) {
          const definitions = SHELL_SLOT_PRESENTATIONS[slot.id as keyof typeof SHELL_SLOT_PRESENTATIONS] ?? [];
          // 没有形态 = 不可承载。它不许带着某个形态名出现，也不许悄悄消失（装配仍保留这条占位）。
          if (slot.presentation === undefined) {
            unhostable.push(`${layout.id}/${algorithmId} ${slot.id}`);
            assert.equal(slot.outcome.kind, 'infeasible', `${layout.id}/${algorithmId} 的 ${slot.id} 没有形态却不是不可承载`);
            assert.equal(slot.mount, undefined, `${layout.id}/${algorithmId} 的 ${slot.id} 不可承载却带了挂载方式`);
            continue;
          }
          const declared = definitions.find((definition) => definition.id === slot.presentation);
          assert.ok(declared, `${layout.id}/${algorithmId} 的 ${slot.id} 用了不存在的形态 ${slot.presentation}`);
          // 挂载方式与承载位只从声明读：求值器不写这两个字段，也就不可能伪造一个没声明过的承载方式。
          assert.equal(slot.mount, declared!.mount, `${layout.id}/${algorithmId} 的 ${slot.id} 挂载方式与声明不一致`);
          assert.equal(slot.surface, declared!.surface, `${layout.id}/${algorithmId} 的 ${slot.id} 承载位与声明不一致`);
        }
      }
    });
    // 曾经放不下的是这三处：240/192 高的停靠面板放不下横排动作带、30/28 高的菜单带放不下 32 高的搜索入口。
    // 已按产品真实几何修掉（topbar 有自己的 32 顶带、菜单带抬到 32、停靠面板只留 detail-panel），所以这里是空。
    // 再出现任何一处就是新回归：这条判定链（没形态 ⇒ 不可承载 ⇒ 不许带挂载方式）本身一直生效。
    assert.deepEqual([...new Set(unhostable)].sort(), []);
  });
});
