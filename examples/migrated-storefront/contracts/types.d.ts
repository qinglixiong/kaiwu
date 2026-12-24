/**
 * 商城前台（独立迁移版）· 项目级共享类型声明（仅声明，无运行时逻辑）。
 * 前端与后端各自实现逻辑，只共同遵守本目录的声明。
 */

export type ErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_FAILED'
  | 'NOT_FOUND'
  | 'BAD_JSON'
  | 'METHOD_NOT_ALLOWED'
  | 'INTERNAL_ERROR';

export type ProductStatus = '在售' | '下架';
export type OrderStatus = '待支付' | '已支付' | '已取消';
export type UserRole = 'admin' | 'viewer';
export type StoreKind = 'file' | 'sqlite';
export type Collection = 'products' | 'orders';

export interface Product {
  id: string;
  name: string;
  sku: string;
  price: number;
  stock: number;
  status: ProductStatus;
  note: string;
}

export interface Order {
  id: string;
  orderNo: string;
  customer: string;
  amount: number;
  status: OrderStatus;
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface UserInfo {
  username: string;
  name: string;
  role: UserRole;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErrorBody {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
  };
}

export interface ProductListData {
  rows: Product[];
}

export interface OrderListData {
  rows: Order[];
}

export interface SaveData {
  message: string;
  row: Product | Order;
}

export interface HealthData {
  status: 'ok';
  service: string;
  backend: StoreKind;
  products: number;
  orders: number;
}

export interface SessionData {
  user: UserInfo | null;
  csrf: string | null;
}

export interface LoginData {
  user: UserInfo;
  csrf: string;
}
