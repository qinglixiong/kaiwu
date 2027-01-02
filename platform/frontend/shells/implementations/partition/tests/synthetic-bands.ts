/**
 * 分类器的构造输入。
 *
 * 真实 87 组合里现在**一处装不下的都没有**：曾经的九处（30/28 高的菜单带塞不下 32 高的搜索入口、
 * 240 高的停靠面板高过横排动作带 88 的上限）已经被结构性修掉——topbar 拿到自己的顶带、菜单带抬到 32、
 * 停靠面板只留 detail-panel。判定逻辑不能跟着一起消失，否则下次再出现就没人认得它。
 *
 * 所以用「同族的声明 + 改窄/改高的一条带」来做构造输入：外壳声明、槽位形态、预算算法全部走真实那份，
 * 只把决定成败的那条轨道改掉。断言的是分类逻辑本身，不是某个资产。
 */

import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { PartitionLayout } from '../src/declaration.ts';
import { partitionLayoutOf } from '../src/declaration.ts';

const FORMS_DIR = path.resolve(import.meta.dirname, '../../../forms');

/**
 * region-6 的声明（含 menu / header / content 等区与全部槽位），作为构造输入的底座。
 * 只把「登记了哪几套算法」收敛成构造的这一套：外壳说的算法必须与传入的算法文件一一对上。
 */
function baseForm(id: string): unknown {
  const record = JSON.parse(readFileSync(path.join(FORMS_DIR, 'region-6', 'form.json'), 'utf8')) as { declaration: Record<string, unknown> };
  return { declaration: { ...record.declaration, layouts: [id], defaultLayout: id } };
}

interface BandDocOptions {
  readonly id: string;
  /** 这条带在区名里的 id（region-6 有 menu、header、content）。 */
  readonly band: 'menu' | 'header';
  /** 带的固定高度。 */
  readonly px: number;
  /** 放这条带里的槽位。 */
  readonly slot: 'search' | 'topbar';
}

function doc(options: BandDocOptions) {
  const { band, px, slot } = options;
  const areas = [band, 'content'];
  const grid = {
    areas,
    columns: [{ kind: 'flex', weight: 1, min: 320 }],
    rows: [{ kind: 'fixed', px }, { kind: 'flex', weight: 1 }],
  };
  return {
    schema: 'kaiwu.shell-layout/3',
    id: options.id,
    title: options.id,
    source: { product: '构造输入', kind: 'chosen', basis: '只压分类器，不指向任何产品', license: 'proprietary' },
    appearance: { profile: 'kaiwu', density: 'standard' },
    mainContainer: 'content',
    grid,
    tablet: grid,
    mobile: grid,
    containers: {
      [band]: [{ slot, section: 'leading', anchor: slot }],
      content: [{ slot: 'main', section: 'body', anchor: 'main' }],
    },
    motion: [{ target: 'content', kind: 'region-resize', token: '--kw-s-motion-duration-normal' }],
  };
}

/** 一条装不下「入口自身尺寸」的带：入口形态还在，但入口本身就放不下 → entry-shortfall。 */
export function tooShortBand(): PartitionLayout {
  return partitionLayoutOf(baseForm('band-tight'), [doc({ id: 'band-tight', band: 'menu', px: 24, slot: 'search' })]);
}

/** 一条高过横排动作带上限的带：这个容器里没有任何属于它的形态 → unhostable。 */
export function tooTallBand(): PartitionLayout {
  return partitionLayoutOf(baseForm('band-tall'), [doc({ id: 'band-tall', band: 'header', px: 240, slot: 'topbar' })]);
}
