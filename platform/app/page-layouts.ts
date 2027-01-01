import { PAGE_LAYOUT_IDS, validatePageLayoutDeclaration } from '../public/contracts/page-layout/src/index.ts';
import type { PageLayoutDeclaration, PageLayoutId } from '../public/contracts/page-layout/src/index.ts';
import { single } from '../frontend/page-layouts/single/src/index.ts';
import { splitDetail } from '../frontend/page-layouts/split-detail/src/index.ts';
import { twoColumn } from '../frontend/page-layouts/two-column/src/index.ts';

/**
 * 页面分区注册（装配层）：
 * 声明数据归各布局资产（frontend/page-layouts/*），形状、词表与校验归契约（public/contracts/page-layout）。
 * 装配器只认这张表，不认目录——新增一套布局就是新增一个资产并在这里登记一行。
 */
export const PAGE_LAYOUTS: Readonly<Record<PageLayoutId, PageLayoutDeclaration>> = Object.freeze({
  single,
  'split-detail': splitDetail,
  'two-column': twoColumn,
});

export function pageLayoutById(id: PageLayoutId): PageLayoutDeclaration {
  return PAGE_LAYOUTS[id];
}

/** 装配层自检：注册表与封闭枚举数量一致，且每条声明都过契约校验。 */
export function validateRegisteredPageLayouts(): { ok: boolean; errors: readonly string[] } {
  const errors: string[] = [];
  if (Object.keys(PAGE_LAYOUTS).length !== PAGE_LAYOUT_IDS.length) {
    errors.push('PAGE_LAYOUTS 与 PAGE_LAYOUT_IDS 数量不一致');
  }
  for (const id of PAGE_LAYOUT_IDS) {
    const declaration = PAGE_LAYOUTS[id];
    if (!declaration) {
      errors.push(`缺少页面分区声明「${id}」`);
      continue;
    }
    if (declaration.id !== id) errors.push(`PAGE_LAYOUTS.${id} 的 id 与键不一致`);
    errors.push(...validatePageLayoutDeclaration(declaration).errors);
  }
  return { ok: errors.length === 0, errors };
}
