/** 前端视图模型类型声明（纯声明，不产生运行时代码） */
import type { Order, OrderStatus, Product, ProductStatus, UserInfo } from '../contracts/types.d.ts';

export interface CatalogStats {
  readonly total: number;
  readonly onSale: number;
  readonly lowStock: number;
  readonly averagePrice: number;
}

export interface OrderStats {
  readonly total: number;
  readonly paidAmount: number;
  readonly paidCount: number;
  readonly pending: number;
  readonly averageAmount: number;
}

export interface CatalogViewModel {
  readonly title: string;
  readonly description: string;
  readonly products: readonly Product[];
  readonly statusFilter: ProductStatus | '';
  readonly keyword: string;
  readonly stats: CatalogStats;
  readonly canWrite: boolean;
  readonly showForm: boolean;
  readonly editing: Product | null;
  readonly error: string | null;
  readonly notice: string | null;
  readonly user: UserInfo | null;
  readonly backend: string;
}

export interface OrdersTableState {
  readonly sorting?: Array<{ field: string; dir: 'asc' | 'desc' }>;
  readonly pagination?: { pageIndex: number; pageSize: number };
  readonly rowSelection?: { mode?: 'single' | 'multiple'; selectedKeys?: string[]; anchorKey?: string | null };
}

export interface OrdersViewModel {
  readonly tableState: OrdersTableState;
  readonly title: string;
  readonly description: string;
  readonly orders: readonly Order[];
  readonly statusFilter: OrderStatus | '';
  readonly keyword: string;
  readonly stats: OrderStats;
  readonly canWrite: boolean;
  readonly showForm: boolean;
  readonly editing: Order | null;
  readonly error: string | null;
  readonly notice: string | null;
  readonly user: UserInfo | null;
  readonly backend: string;
}

export interface ElementLike {
  innerHTML: string;
  addEventListener(type: string, listener: (event: EventLike) => void): void;
}

export interface EventLike {
  target: { value?: string; dataset?: Record<string, string | undefined>; matches?: (selector: string) => boolean; closest?: (selector: string) => ElementLike | null } | null;
  shiftKey?: boolean;
  preventDefault(): void;
}

export interface ResponseLike {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

declare global {
  const document: {
    getElementById(id: string): ElementLike | null;
    body: { dataset: Record<string, string | undefined> };
  };
  const location: { pathname: string };
  const window: { confirm(message: string): boolean };
  function fetch(
    input: string,
    init?: { method?: string; headers?: Record<string, string>; body?: string },
  ): Promise<ResponseLike>;
}
