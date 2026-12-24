/**
 * 商品目录视图模型：纯函数，无 DOM / 网络 / 平台依赖。
 * 业务规则与后端各自实现（AHA），只共同遵守 contracts/ 声明。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { Product, ProductStatus, UserInfo } from '../contracts/types.d.ts';
import type { CatalogStats, CatalogViewModel } from './types.d.ts';

export interface CatalogOptions {
  readonly statusFilter?: ProductStatus | '';
  readonly keyword?: string;
  readonly canWrite?: boolean;
  readonly showForm?: boolean;
  readonly editingId?: string;
  readonly error?: string | null;
  readonly notice?: string | null;
  readonly user?: UserInfo | null;
  readonly backend?: string;
}

export function money(value: number | string | undefined | null): string {
  return `¥ ${Number(value || 0).toFixed(2)}`;
}

export function selectProducts(
  products: readonly Product[],
  statusFilter: ProductStatus | '' = '',
  keyword = '',
): Product[] {
  const needle = String(keyword ?? '').trim().toLowerCase();
  return products.filter((row) => {
    if (statusFilter && row.status !== statusFilter) return false;
    if (!needle) return true;
    return [row.name, row.sku, row.note].some((field) => String(field ?? '').toLowerCase().includes(needle));
  });
}

export function catalogStats(products: readonly Product[]): CatalogStats {
  const onSale = products.filter((row) => row.status === '在售');
  const lowStock = onSale.filter((row) => Number(row.stock || 0) <= CONSTANTS.LOW_STOCK_THRESHOLD);
  const averagePrice = onSale.length
    ? onSale.reduce((sum, row) => sum + Number(row.price || 0), 0) / onSale.length
    : 0;
  return { total: products.length, onSale: onSale.length, lowStock: lowStock.length, averagePrice };
}

/** 前端表单即时校验，与后端校验规则同源声明但实现独立。 */
export function validateProductInput(raw: Record<string, unknown>): string | null {
  const name = String(raw.name ?? '').trim();
  if (!name) return '商品名称必填';
  if (name.length > CONSTANTS.MAX_NAME_LENGTH) return `商品名称不能超过 ${CONSTANTS.MAX_NAME_LENGTH} 字`;
  const price = Number(raw.price);
  if (!Number.isFinite(price) || price < 0) return '价格需为不小于 0 的数字';
  return null;
}

export function createCatalogViewModel(products: readonly Product[], options: CatalogOptions = {}): CatalogViewModel {
  const statusFilter = options.statusFilter ?? '';
  const keyword = options.keyword ?? '';
  const rows = selectProducts(products, statusFilter, keyword);
  const editing = options.editingId ? rows.find((row) => row.id === options.editingId) ?? null : null;
  const canWrite = options.canWrite ?? false;
  return {
    title: CONSTANTS.CATALOG_TITLE,
    description: '商品增删改查、库存预警与在售状态管理。',
    products: rows,
    statusFilter,
    keyword,
    stats: catalogStats(rows),
    canWrite,
    showForm: canWrite && Boolean(options.showForm || editing),
    editing,
    error: options.error ?? null,
    notice: options.notice ?? null,
    user: options.user ?? null,
    backend: options.backend ?? CONSTANTS.DEFAULT_BACKEND,
  };
}
