/**
 * file 适配器：项目自带 JSON 文件持久化，零外部依赖。
 * 与 sqlite 适配器实现同一后端 Store 契约；业务层不感知持久化形态。
 */
import { existsSync } from 'node:fs';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import type { Order, Product } from '../contracts/types.d.ts';
import type { Store, StoreSeed } from './types.d.ts';

interface DataFile {
  products: Product[];
  orders: Order[];
}

const locks = new Map<string, Promise<void>>();

function withLock<T>(file: string, run: () => Promise<T>): Promise<T> {
  const prev = locks.get(file) ?? Promise.resolve();
  const current = prev.then(run, run);
  locks.set(file, current.then(() => undefined, () => undefined));
  return current;
}

async function readData(dataFile: string): Promise<DataFile> {
  try {
    const parsed: unknown = JSON.parse(await readFile(dataFile, 'utf8'));
    const record = parsed as Partial<DataFile>;
    return {
      products: Array.isArray(record.products) ? structuredClone(record.products) : [],
      orders: Array.isArray(record.orders) ? structuredClone(record.orders) : [],
    };
  } catch (error) {
    if ((error as { code?: string }).code === 'ENOENT') return { products: [], orders: [] };
    throw error;
  }
}

async function writeData(dataFile: string, data: DataFile): Promise<void> {
  await mkdir(dirname(dataFile), { recursive: true });
  const tmp = `${dataFile}.${process.pid}.tmp`;
  await writeFile(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  await rename(tmp, dataFile);
}

export function createFileStore(dataFile: string): Store {
  const guard = <T>(run: () => Promise<T>): Promise<T> => withLock(dataFile, run);

  return {
    kind: 'file',
    async init(seed: StoreSeed): Promise<void> {
      await guard(async () => {
        if (existsSync(dataFile)) return;
        await writeData(dataFile, {
          products: structuredClone(seed.products) as Product[],
          orders: structuredClone(seed.orders) as Order[],
        });
      });
    },
    listProducts(): Promise<Product[]> {
      return guard(async () => (await readData(dataFile)).products);
    },
    getProduct(id: string): Promise<Product | null> {
      return guard(async () => (await readData(dataFile)).products.find((row) => row.id === id) ?? null);
    },
    async saveProduct(row: Product): Promise<Product> {
      return guard(async () => {
        const data = await readData(dataFile);
        const index = data.products.findIndex((item) => item.id === row.id);
        if (index >= 0) data.products[index] = structuredClone(row);
        else data.products.push(structuredClone(row));
        await writeData(dataFile, data);
        return structuredClone(row);
      });
    },
    async removeProduct(id: string): Promise<boolean> {
      return guard(async () => {
        const data = await readData(dataFile);
        const next = data.products.filter((item) => item.id !== id);
        if (next.length === data.products.length) return false;
        data.products = next;
        await writeData(dataFile, data);
        return true;
      });
    },
    listOrders(): Promise<Order[]> {
      return guard(async () => (await readData(dataFile)).orders);
    },
    getOrder(id: string): Promise<Order | null> {
      return guard(async () => (await readData(dataFile)).orders.find((row) => row.id === id) ?? null);
    },
    async saveOrder(row: Order): Promise<Order> {
      return guard(async () => {
        const data = await readData(dataFile);
        const index = data.orders.findIndex((item) => item.id === row.id);
        if (index >= 0) data.orders[index] = structuredClone(row);
        else data.orders.push(structuredClone(row));
        await writeData(dataFile, data);
        return structuredClone(row);
      });
    },
    async removeOrder(id: string): Promise<boolean> {
      return guard(async () => {
        const data = await readData(dataFile);
        const next = data.orders.filter((item) => item.id !== id);
        if (next.length === data.orders.length) return false;
        data.orders = next;
        await writeData(dataFile, data);
        return true;
      });
    },
    close(): void {
      // JSON 文件无持久连接
    },
  };
}
