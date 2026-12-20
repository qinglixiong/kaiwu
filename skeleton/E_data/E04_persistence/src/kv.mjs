/**
 * E04 持久化引擎层 · 热铁盒 KV 适配器（云函数里跑；数据库实例由平台注入）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 平台约束（https://docs.retiehe.com/host/database.html）：
 *  - 值是字符串、≤65535 字符 → 实体一律 JSON.stringify；
 *  - get / listKeys 异步，set / delete 同步；
 *  - 键名只允许 ASCII 字母/数字/_/- → keyPart 把冒号等非法字符转成 `-`。
 * 迁移源：foundation/backends/kv/data.ts
 *
 * 能力：CRUD、list、版本比较写（表声明 version 列时）、select/selectGrouped/selectKeys/aggregate
 * （KV 无服务端索引：单次批量读取后在适配器内按 D04 内核等价求值，engine='memory'，不伪称下推）。
 * 不实现 transaction（KV 无事务，调用方判空）。
 */
import { runAggregateInMemory, runGroupedQueryInMemory, runKeyQueryInMemory, runQueryInMemory } from '../../../D_domain/D04_value_object/src/query-kernel.mjs';
import { hasVersionColumn } from '../../E02_orm/src/index.mjs';
import { runList, fieldsOfTable } from './list.mjs';
import { assertWritableEntity, planVersionedSave } from './versioning.mjs';

/** 键名片段：只保留 ASCII 字母/数字/_/-，其余转 `-`（如 `status:p1` → `status-p1`）。 */
export function keyPart(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '-');
}

function parseEntity(raw) {
  if (raw == null) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/**
 * @param {{ db: { get: Function, set: Function, delete: Function, listKeys: Function, getMany?: Function }, collection: string, table?: object }} deps
 */
export function createKvDataSource({ db, collection, table } = {}) {
  if (!db || typeof db.get !== 'function' || typeof db.set !== 'function' || typeof db.delete !== 'function' || typeof db.listKeys !== 'function') {
    throw new TypeError('createKvDataSource 需要热铁盒 Database 形状（get/set/delete/listKeys）');
  }
  if (typeof collection !== 'string' || !collection) throw new TypeError('createKvDataSource 需要 collection 名');
  const prefix = `hs_${collection}_`;
  const versioned = table ? hasVersionColumn(table) : false;
  const fields = fieldsOfTable(table);
  const scope = fields ? { fields } : undefined;
  const keyOf = (id) => prefix + keyPart(id);

  async function loadAll() {
    const allKeys = await db.listKeys();
    const keys = (allKeys ?? []).filter((key) => key.startsWith(prefix));
    let entries;
    if (typeof db.getMany === 'function') {
      const map = await db.getMany(keys);
      entries = keys.map((key) => map.get(key) ?? null);
    } else {
      // 平台未提供 getMany 时小并发批量读，仍远快于逐键串行往返
      entries = [];
      for (let i = 0; i < keys.length; i += 20) {
        const chunk = keys.slice(i, i + 20);
        const values = await Promise.all(chunk.map((key) => db.get(key)));
        entries.push(...values);
      }
    }
    const rows = [];
    for (const raw of entries) {
      const entity = parseEntity(raw);
      if (entity && typeof entity.id === 'string') rows.push(entity);
    }
    return rows;
  }

  async function get(id) {
    return parseEntity(await db.get(keyOf(id)));
  }

  return Object.freeze({
    ...(fields ? { fields: Object.freeze(fields) } : {}),

    get,

    async list(query) {
      return runList(await loadAll(), query);
    },

    async save(entity, saveOptions = {}) {
      assertWritableEntity(entity);
      const copy = structuredClone(entity);
      if (versioned) {
        const existing = await get(entity.id);
        const next = planVersionedSave(existing, saveOptions);
        copy.version = next;
        entity.version = next;
      }
      db.set(keyOf(entity.id), JSON.stringify(copy));
    },

    async remove(id) {
      db.delete(keyOf(id));
    },

    async select(spec = {}) {
      return runQueryInMemory(await loadAll(), spec, scope);
    },

    async selectGrouped(spec) {
      return runGroupedQueryInMemory(await loadAll(), spec, scope);
    },

    async selectKeys(spec = {}) {
      return runKeyQueryInMemory(await loadAll(), spec, scope);
    },

    async aggregate(spec) {
      return runAggregateInMemory(await loadAll(), spec, scope);
    },
  });
}