/**
 * sqlite 适配器：Node 24 内置 node:sqlite，零第三方依赖。
 * 以 rowid 保序、payload 存原始行 JSON，保证与 file 适配器快照一致。
 */
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Order, Product } from '../contracts/types.d.ts';
import type { Store, StoreSeed } from './types.d.ts';

type Row = Product | Order;

export function createSqliteStore(dataFile: string): Store {
  mkdirSync(dirname(dataFile), { recursive: true });
  const db = new DatabaseSync(dataFile);
  db.exec('CREATE TABLE IF NOT EXISTS products (id TEXT PRIMARY KEY, payload TEXT NOT NULL)');
  db.exec('CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, payload TEXT NOT NULL)');

  const rows = (table: 'products' | 'orders'): Row[] =>
    db.prepare(`SELECT payload FROM ${table} ORDER BY rowid`).all().map((item) => JSON.parse(String((item as { payload: string }).payload)) as Row);
  const get = (table: 'products' | 'orders', id: string): Row | null => {
    const found = db.prepare(`SELECT payload FROM ${table} WHERE id = ?`).get(id) as { payload: string } | undefined;
    return found ? (JSON.parse(found.payload) as Row) : null;
  };
  const save = (table: 'products' | 'orders', row: Row): void => {
    db.prepare(`INSERT INTO ${table} (id, payload) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET payload = excluded.payload`)
      .run(row.id, JSON.stringify(row));
  };
  const remove = (table: 'products' | 'orders', id: string): boolean =>
    db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes > 0;
  const count = (table: 'products' | 'orders'): number =>
    Number((db.prepare(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c);

  return {
    kind: 'sqlite',
    async init(seed: StoreSeed): Promise<void> {
      if (count('products') !== 0 || count('orders') !== 0) return;
      for (const row of seed.products) save('products', structuredClone(row));
      for (const row of seed.orders) save('orders', structuredClone(row));
    },
    async listProducts(): Promise<Product[]> {
      return rows('products') as Product[];
    },
    async getProduct(id: string): Promise<Product | null> {
      return get('products', id) as Product | null;
    },
    async saveProduct(row: Product): Promise<Product> {
      save('products', structuredClone(row));
      return structuredClone(row);
    },
    async removeProduct(id: string): Promise<boolean> {
      return remove('products', id);
    },
    async listOrders(): Promise<Order[]> {
      return rows('orders') as Order[];
    },
    async getOrder(id: string): Promise<Order | null> {
      return get('orders', id) as Order | null;
    },
    async saveOrder(row: Order): Promise<Order> {
      save('orders', structuredClone(row));
      return structuredClone(row);
    },
    async removeOrder(id: string): Promise<boolean> {
      return remove('orders', id);
    },
    close(): void {
      db.close();
    },
  };
}
