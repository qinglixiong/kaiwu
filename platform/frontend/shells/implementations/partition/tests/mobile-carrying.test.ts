/**
 * 手机档：缺的容器由抽屉承载位接住，接住之后要真的成立。
 *
 * 三组断言：
 *  ① 六族每一档在手机档都不丢槽位：桌面有位置的槽位，窄屏要么还在容器里，要么在承载位里；
 *  ② 抽屉盒子与样式是同一份尺寸（契约常量 vs `appearance/shell.css`），任何一边单独改都当场报；
 *  ③ 抽屉里的槽位按盒子评估：预算已知、无被迫承载、导航能长成完整树。
 */

import { readFileSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateSlots, partitionLayoutOf } from '../src/index.ts';
import { regionTrackBudget } from '../src/geometry.ts';
import { SHELL_DRAWER_BOX, SHELL_SURFACES } from '../../../../../public/contracts/shell-slots/src/index.ts';
import { LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT } from '../../../../../public/contracts/layout-tracks/src/index.ts';

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');
const SHELL_CSS = path.resolve(import.meta.dirname, '../appearance/shell.css');

function families(): readonly string[] {
  return readdirSync(FORMS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(path.join(FORMS_DIR, entry.name, 'form.json')))
    .map((entry) => entry.name)
    .sort();
}

function load(family: string) {
  const base = path.join(FORMS_DIR, family);
  const raw = JSON.parse(readFileSync(path.join(base, 'form.json'), 'utf8')) as unknown;
  const docs = readdirSync(path.join(base, 'layouts'))
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => JSON.parse(readFileSync(path.join(base, 'layouts', name), 'utf8')) as unknown);
  return partitionLayoutOf(raw, docs);
}

describe('手机档不丢槽位', () => {
  it('每一族每一档：桌面有位置的槽位，手机档都在（容器里或承载位里）', () => {
    const lost: string[] = [];
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        const mobile = new Set(evaluateSlots(layout, 'mobile', algorithm.id).map((item) => item.slot));
        for (const item of evaluateSlots(layout, 'desktop', algorithm.id)) {
          if (!mobile.has(item.slot)) lost.push(`${family}/${algorithm.id}/${item.slot}`);
        }
      }
    }
    assert.deepEqual(lost, [], '手机档缺的容器必须由承载位接住，不允许槽位凭空消失');
  });

  it('被收进承载位的容器都声明在外壳的 surfaces 里，不是运行时猜的', () => {
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        const desktop = new Set(evaluateSlots(layout, 'desktop', algorithm.id).map((item) => item.region));
        const mobile = new Set(evaluateSlots(layout, 'mobile', algorithm.id).map((item) => item.region));
        const gone = [...desktop].filter((region) => !mobile.has(region));
        for (const region of gone) {
          assert.ok(
            SHELL_SURFACES.some((surface) => (layout.surfaces?.[surface] ?? []).includes(region)),
            `${family}/${algorithm.id} 的 ${region} 在窄屏消失，却没有声明承载位`,
          );
        }
      }
    }
  });
});

describe('抽屉盒子与样式同源', () => {
  it('契约常量与 shell.css 的抽屉宽度、上下内边距一致', () => {
    const css = readFileSync(SHELL_CSS, 'utf8');
    const drawerBlock = css.slice(css.indexOf('.kw-pt-drawer {'));
    const width = /width:\s*min\(([\d.]+)px,\s*([\d.]+)%\)/.exec(drawerBlock);
    assert.ok(width, '抽屉宽度必须仍是 min(像素上限, 百分比) 形式');
    assert.equal(Number(width![1]), SHELL_DRAWER_BOX.maxWidthPx);
    assert.equal(Number(width![2]), SHELL_DRAWER_BOX.maxWidthRatio * 100);

    // 内边距走令牌，令牌链两级：--kw-s-space-inline → --kw-p-space-1 → 像素。
    assert.match(drawerBlock, /padding-block:\s*var\(--kw-s-space-inline\)/);
    const tokens = readFileSync(path.resolve(import.meta.dirname, '../../../../tokens/cockpit-tokens/appearance/tokens.css'), 'utf8');
    assert.match(tokens, /--kw-s-space-inline:\s*var\(--kw-p-space-1\)/);
    const primitive = /--kw-p-space-1:\s*([\d.]+)px/.exec(tokens);
    assert.ok(primitive);
    assert.equal(Number(primitive![1]), SHELL_DRAWER_BOX.paddingBlockPx);
  });
});

describe('承载位里的槽位按盒子评估', () => {
  const viewport = LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT.mobile;
  const box = {
    width: Math.min(SHELL_DRAWER_BOX.maxWidthPx, Math.floor(viewport.width * SHELL_DRAWER_BOX.maxWidthRatio)),
    height: viewport.height - SHELL_DRAWER_BOX.paddingBlockPx * 2,
  };

  it('窄屏抽屉区的预算就是抽屉盒子，桌面仍读轨道', () => {
    const layout = load('region-5');
    const algorithm = layout.layouts.find((item) => item.id === 'vs-code');
    assert.ok(algorithm);
    assert.deepEqual(regionTrackBudget(layout, algorithm!, 'rail', 'mobile'), box);
    assert.notDeepEqual(regionTrackBudget(layout, algorithm!, 'rail', 'desktop'), box);
  });

  it('没有一条被迫承载，导航在 280 宽里长成完整树', () => {
    for (const family of families()) {
      const layout = load(family);
      for (const algorithm of layout.layouts) {
        const carried = evaluateSlots(layout, 'mobile', algorithm.id)
          .filter((item) => SHELL_SURFACES.some((surface) => (layout.surfaces?.[surface] ?? []).includes(item.region)));
        const forced = carried.filter((item) => item.outcome.kind !== 'chosen');
        assert.deepEqual(forced.map((item) => `${family}/${algorithm.id}/${item.slot}`), []);
      }
    }
    const layout = load('region-5');
    const nav = evaluateSlots(layout, 'mobile', 'vs-code').find((item) => item.slot === 'primary-nav');
    assert.equal(nav?.outcome.kind === 'chosen' ? nav.outcome.presentation : undefined, 'nav-tree');
  });
});
