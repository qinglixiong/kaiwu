/**
 * E04 持久化引擎层 · 内存适配器（测试与演示假面，全环境可用）
 *
 * 层内标准：J_governance/J02_docs/层内结构/E04_持久化引擎层层内结构标准.md
 * 契约：D_domain/D08_port/contracts/data-source.md
 * 迁移源：foundation/backends/memory/data.ts
 * 能力：CRUD、list、版本比较写（表声明 version 列时）、transaction（串行＋失败回滚快照）。
 * 不实现可选查询下推（select/selectGrouped/selectKeys/aggregate 不挂）——由 D04 querySource 显式走内存求值。
 */
import { hasVersionColumn } from '../../E02_orm/src/index.mjs';
import { assertWritableEntity, planVersionedSave } from './versioning.mjs';
import { fieldsOfTable, runList } from './list.mjs';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export function createMemoryDataSource(options = {}) {
  const { table } = options;
  const versioned = table ? hasVersionColumn(table) : Boolean(options.versioned);
  const fields = fieldsOfTable(table);
  const rows = new Map();

  const source = {
    ...(fields ? { fields: Object.freeze(fields) } : {}),
    ...(options.name ? { name: options.name } : {}),

    async get(id) {
      const row = rows.get(id);
      return row === undefined ? null : clone(row);
    },

    async list(query) {
      const all = [...rows.values()].map(clone);
      return runList(all, query);
    },

    async save(entity, saveOptions = {}) {
      assertWritableEntity(entity);
      const copy = clone(entity);
      if (versioned) {
        const next = planVersionedSave(rows.get(entity.id) ?? null, saveOptions);
        copy.version = next;
        entity.version = next;
      }
      rows.set(entity.id, copy);
    },

    async remove(id) {
      rows.delete(id);
    },

    async transaction(work) {
      if (typeof work !== 'function') throw new TypeError('transaction 需要回调 work(source)');
      const snapshot = new Map(rows);
      try {
        return await work(source);
      } catch (error) {
        rows.clear();
        for (const [id, row] of snapshot) rows.set(id, row);
        throw error;
      }
    },
  };
  return Object.freeze(source);
}