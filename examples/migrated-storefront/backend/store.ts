/** 后端适配器工厂：只由项目自身配置选择持久化形态，不读平台配置。 */
import type { StoreKind } from '../contracts/types.d.ts';
import type { Store } from './types.d.ts';
import { createFileStore } from './file-store.ts';
import { createSqliteStore } from './sqlite-store.ts';

export function createStore(kind: StoreKind, target: string): Store {
  if (kind === 'sqlite') return createSqliteStore(target);
  if (kind === 'file') return createFileStore(target);
  throw new Error(`未知数据后端：${String(kind)}`);
}
