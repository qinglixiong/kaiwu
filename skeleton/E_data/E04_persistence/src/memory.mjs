/**
 * 内存数据适配器（E04 持久化 · memory 假面）：实现 DataSource 端口，零依赖，测试/演示用。
 * 支持完整契约：get/list/save/remove、版本 CAS（声明 versioned）、事务回滚、查询下推等价求值（engine='memory'）。
 */
import { ConflictError, initialVersion, nextVersion } from '../../E02_orm/src/consistency.mjs';
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runListInMemory,
  runQueryInMemory,
} from '../../E02_orm/src/query-model.mjs';

const clone = (value) => (typeof structuredClone === 'function' ? structuredClone(value) : JSON.parse(JSON.stringify(value)));

export class MemoryDataSource {
  /** @param {{ versioned?: boolean, fields?: readonly string[], seed?: object[] }} [options] */
  constructor(options = {}) {
    this.versioned = options.versioned === true;
    if (options.fields) this.fields = Object.freeze([...options.fields]);
    this.rows = new Map();
    for (const row of options.seed ?? []) this.rows.set(row.id, clone(row));
    this._txQueue = Promise.resolve();
  }

  _all() {
    return [...this.rows.values()].map(clone);
  }

  async get(id) {
    const row = this.rows.get(id);
    return row === undefined ? null : clone(row);
  }

  async list(query = {}) {
    const page = runListInMemory(this._all(), query, { fields: this.fields });
    return page.nextCursor !== undefined ? page : { rows: page.rows };
  }

  async save(entity, options = {}) {
    if (!this.versioned) {
      this.rows.set(entity.id, clone(entity));
      return;
    }
    const existing = this.rows.get(entity.id);
    const current = existing ? (Number.isFinite(existing.version) ? Math.trunc(existing.version) : initialVersion()) : null;
    if (options?.expectVersion !== undefined && existing && current !== options.expectVersion) {
      throw new ConflictError(
        `记录已被其他写入更新（期望版本 ${options.expectVersion}，当前 ${current}），请重读后再改`,
        options.expectVersion,
        current,
      );
    }
    const version = existing ? nextVersion(current) : initialVersion();
    const stored = clone(entity);
    stored.version = version;
    this.rows.set(entity.id, stored);
    entity.version = version;
  }

  async remove(id) {
    this.rows.delete(id);
  }

  async select(spec = {}) {
    return runQueryInMemory(this._all(), spec, { fields: this.fields });
  }

  async selectGrouped(spec) {
    return runGroupedQueryInMemory(this._all(), spec, { fields: this.fields });
  }

  async selectKeys(spec = {}) {
    return runKeyQueryInMemory(this._all(), spec, { fields: this.fields });
  }

  async aggregate(spec) {
    return runAggregateInMemory(this._all(), spec, { fields: this.fields });
  }

  /** 事务：串行排队执行；回调抛错整步回滚到快照。 */
  async transaction(work) {
    const run = this._txQueue.then(async () => {
      const snapshot = new Map(this.rows);
      try {
        return await work(this);
      } catch (error) {
        this.rows = snapshot;
        throw error;
      }
    });
    this._txQueue = run.then(() => undefined, () => undefined);
    return run;
  }
}

export function createMemoryDataSource(options) {
  return new MemoryDataSource(options);
}