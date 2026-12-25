/**
 * J07 测试夹具与数据层 · 统一出口。
 * 开发期测试支持包：确定性 clock/id、内存 KV 假库、四种 DataSource 假实现工厂。
 * 不被业务运行时依赖；跨层测试（I03）与各层层内测试按需注入。
 */
export { FixedClock } from './clock.mjs';
export { FixedIdGenerator } from './id.mjs';
export { createInMemoryKvDb } from './kv-db.mjs';
export {
  createMemoryFixtureSource,
  createKvFixtureSource,
  createRemoteFixtureSource,
  createSqlFixtureSource,
} from './sources.mjs';

import { FixedClock } from './clock.mjs';
import { FixedIdGenerator } from './id.mjs';

/**
 * 一次性打包确定性基础假件（时钟 + ID 生成器）。
 * @param {{clockStart?: number, idPrefix?: string, idStart?: number}} [opts]
 */
export function createFixtureDoubles({ clockStart = 0, idPrefix = 'id', idStart = 0 } = {}) {
  return {
    clock: new FixedClock(clockStart),
    ids: new FixedIdGenerator({ prefix: idPrefix, start: idStart }),
  };
}
