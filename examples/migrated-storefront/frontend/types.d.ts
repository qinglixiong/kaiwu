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

export interface OrdersViewModel {
  readonly title: string;
  readonly description: string;
  readonly orders: readonly Order[];
  readonly statusFilter: OrderStatus | '';
  readonly stats: OrderStats;
  readonly canWrite: boolean;
  readonly showForm: boolean;
  readonly editing: Order | null;
  readonly error: string | null;
  readonly notice: string | null;
  readonly user: UserInfo | null;
  readonly backend: string;
}
