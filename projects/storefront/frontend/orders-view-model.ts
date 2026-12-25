/**
 * 订单列表视图模型：纯函数，无 DOM / 网络 / 平台依赖。
 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { Order, OrderStatus, UserInfo } from '../contracts/types.d.ts';
import type { OrdersTableState, OrderStats, OrdersViewModel } from './types.d.ts';

export interface OrdersOptions {
  readonly tableState?: OrdersTableState | undefined;
  readonly statusFilter?: OrderStatus | '';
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

export function dateShort(iso: string | undefined | null): string {
  return iso ? String(iso).slice(0, 10) : '—';
}

export function selectOrders(
  orders: readonly Order[],
  statusFilter: OrderStatus | '' = '',
  keyword = '',
): Order[] {
  const sorted = [...orders].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
  const filtered = statusFilter ? sorted.filter((row) => row.status === statusFilter) : sorted;
  const needle = String(keyword ?? '').trim().toLowerCase();
  if (!needle) return filtered;
  return filtered.filter((row) => [row.orderNo, row.customer, row.note].some((field) => String(field ?? '').toLowerCase().includes(needle)));
}

export function orderStats(orders: readonly Order[]): OrderStats {
  const paid = orders.filter((row) => row.status === '已支付');
  const pending = orders.filter((row) => row.status === '待支付').length;
  return {
    total: orders.length,
    paidAmount: paid.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    paidCount: paid.length,
    pending,
    averageAmount: orders.length
      ? orders.reduce((sum, row) => sum + Number(row.amount || 0), 0) / orders.length
      : 0,
  };
}

export function validateOrderStatus(status: unknown): string | null {
  if (!CONSTANTS.ORDER_STATUSES.includes(String(status))) return '无效的订单状态';
  return null;
}

export function createOrdersViewModel(orders: readonly Order[], options: OrdersOptions = {}): OrdersViewModel {
  const statusFilter = options.statusFilter ?? '';
  const keyword = options.keyword ?? '';
  const rows = selectOrders(orders, statusFilter, keyword);
  const editing = options.editingId ? rows.find((row) => row.id === options.editingId) ?? null : null;
  const canWrite = options.canWrite ?? false;
  return {
    tableState: options.tableState ?? {},
    title: CONSTANTS.ORDERS_TITLE,
    description: '订单增删改、状态流转与筛选；可按客户、订单号或备注搜索。',
    orders: rows,
    statusFilter,
    keyword,
    stats: orderStats(rows),
    canWrite,
    showForm: canWrite && Boolean(options.showForm || editing),
    editing,
    error: options.error ?? null,
    notice: options.notice ?? null,
    user: options.user ?? null,
    backend: options.backend ?? CONSTANTS.DEFAULT_BACKEND,
  };
}
