/** 后端类型声明（纯声明，不产生运行时代码） */
import type { Order, Product, StoreKind } from '../contracts/types.d.ts';

export interface StoreSeed {
  products: readonly Product[];
  orders: readonly Order[];
}

export interface Store {
  readonly kind: StoreKind;
  init(seed: StoreSeed): Promise<void>;
  listProducts(): Promise<Product[]>;
  getProduct(id: string): Promise<Product | null>;
  saveProduct(row: Product): Promise<Product>;
  removeProduct(id: string): Promise<boolean>;
  listOrders(): Promise<Order[]>;
  getOrder(id: string): Promise<Order | null>;
  saveOrder(row: Order): Promise<Order>;
  removeOrder(id: string): Promise<boolean>;
  close(): void;
}

export interface SchemaRule {
  type?: string;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  enum?: string[];
  description?: string;
}

export interface JsonSchema {
  title?: string;
  type?: string;
  required?: string[];
  additionalProperties?: boolean;
  properties?: Record<string, SchemaRule>;
}

export interface ApiContext {
  store: Store;
  auth: AuthGuard;
  backend: StoreKind;
  serviceName: string;
}

export interface AuthGuard {
  login(username: string, password: string): { user: import('../contracts/types.d.ts').UserInfo; csrf: string; sid: string } | null;
  logout(sid: string): void;
  resolve(sid: string): import('../contracts/types.d.ts').UserInfo | null;
  csrfOf(sid: string): string | null;
  requireView(sid: string): import('../contracts/types.d.ts').UserInfo;
  requireWrite(sid: string, csrf: string | undefined): import('../contracts/types.d.ts').UserInfo;
}
