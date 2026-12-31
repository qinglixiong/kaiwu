/** 页面结果构造：标题 + 视图节点，节点解释权在应用渲染器，构造处不认识任何框架。 */
import type { PageLayoutId } from '../public/contracts/page-layout/src/index.ts';
import type { ModulePageResult } from './types.ts';

export function pageResult(title: string, view: unknown, layout?: PageLayoutId): ModulePageResult {
  return { title, view, ...(layout === undefined ? {} : { layout }) };
}
