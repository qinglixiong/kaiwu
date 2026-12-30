/** 品类目录装载（服务端）：只负责读盘与校验，纯模型与判定在 `category-model.ts`。
 *
 * 数据源唯一：`platform/governance/standards/品类目录.json`（kaiwu.category-catalog/1）。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { memoized, trackReadText } from '../../fs-track.ts';
import { parseCategory, type CategoryCatalog, type CategoryDef } from '../model/category-model.ts';

export type { CategoryClosedItem, CategoryCatalog, CategoryDef, CategoryGate, CategoryVariant } from '../model/category-model.ts';
export { findCategory } from '../model/category-model.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CATALOG_PATH = path.resolve(HERE, '../../../governance/standards/品类目录.json');

/** 按运行资源根解析品类目录：仓库内为源目录，CLI 发布包内为 resources/ 镜像。 */
export function categoryCatalogPath(resourcesRoot?: string): string {
  return resourcesRoot === undefined ? CATALOG_PATH : path.join(resourcesRoot, 'platform/governance/standards/品类目录.json');
}

/** 读取并校验品类目录；结构不合法直接抛错，不静默降级。 */
export function loadCategoryCatalog(file: string = CATALOG_PATH): CategoryCatalog {
  return memoized(`category-catalog:${file}`, () => {
    const raw = JSON.parse(trackReadText(file)) as unknown;
    if (typeof raw !== 'object' || raw === null || (raw as Record<string, unknown>)['schema'] !== 'kaiwu.category-catalog/1' || !Array.isArray((raw as Record<string, unknown>)['categories'])) {
      throw new Error('品类目录 schema 必须是 kaiwu.category-catalog/1 且含 categories 数组');
    }
    const record = raw as Record<string, unknown>;
    return { schema: String(record['schema']), categories: (record['categories'] as unknown[]).map(parseCategory) };
  });
}
