/**
 * 页面布局使用声明的装配期校验。
 *
 * 分工与行业惯例一致：契约只判「声明长什么样、和分区对不对得上」；
 * 这里负责在装配期真的调用它，并让失败可读——错在装配时报，不等到渲染出来才发现错位。
 * 页面没声明分区时视为单栏默认，不做额外要求（单栏的插入点由分区自己提供）。
 */
import {
  checkPageLayoutUsage,
  validatePageLayoutUsage,
  type PageInsertion,
  type PageLayoutUsage,
} from '../public/contracts/page-layout/src/index.ts';
import { pageLayoutById } from './page-layouts.ts';
import type { PageLayoutId } from '../public/contracts/page-layout/src/index.ts';

/** 页面侧需要的最小声明面：分区与插入点都在路由页上写一次。 */
export interface PageLayoutDeclarationLike {
  readonly layout?: PageLayoutId;
  readonly insertions?: readonly PageInsertion[];
}

const DEFAULT_LAYOUT: PageLayoutId = 'single';

/**
 * 页面声明是否成立；不成立即抛错并指出错在哪一条。
 * 单栏是平台默认，未声明插入点时不做要求——否则每个页面都要为一个不存在的选择付代价。
 */
export function assertPageLayoutUsage(page: PageLayoutDeclarationLike | null | undefined, pageName?: string): PageLayoutId {
  const layoutId = page?.layout ?? DEFAULT_LAYOUT;
  if (layoutId === DEFAULT_LAYOUT && page?.insertions === undefined) return layoutId;

  const label = pageName === undefined ? '页面' : `页面 ${pageName}`;
  const layout = pageLayoutById(layoutId);
  const available = layout.insertionPoints.map((point) => `${point.id}（接受 ${point.accepts.join('、')}）`).join('；');

  if (page?.insertions === undefined) {
    throw new Error(
      `${label} 声明了分区 ${layoutId}，但没有声明插入点：该分区提供 ${available || '（无插入点）'}。`
      + '没有内容插入点，内容区无处承载（missing-content-insertion）。',
    );
  }

  const usage: PageLayoutUsage = {
    schema: 'kaiwu.page-layout-usage/1',
    // 契约里的 page 是机读标识（kebab-case），人话名字只进错误信息，两者不混。
    page: pageName !== undefined && /^[a-z0-9][a-z0-9-]*$/.test(pageName) ? pageName : 'page',
    layout: layoutId,
    insertions: page.insertions,
  };

  const shape = validatePageLayoutUsage(usage);
  if (!shape.ok) {
    throw new Error(`${label} 的布局使用声明不成立：${shape.errors.join('；')}`);
  }

  const check = checkPageLayoutUsage(usage, layout);
  if (!check.ok) {
    throw new Error(
      `${label} 的插入点与分区 ${layoutId} 不符（${String(check.code)}）：${check.errors.join('；')}。`
      + `该分区提供的插入点：${available}。`,
    );
  }
  return layoutId;
}
