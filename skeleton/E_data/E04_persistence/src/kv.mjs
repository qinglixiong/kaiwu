/**
 * 热铁盒 KV 数据适配器（E04 · kv）：实现 DataSource 端口。
 *
 * 平台语义照单全收：值是字符串（≤65535 字符，实体 JSON 化）；get/listKeys 异步，set/delete 同步；
 * 键名只允许 ASCII 字母/数字/_/- → keyPart 把非法字符转成 `-`。
 * 查询受 KV 无服务端索引约束，在适配器内按 E02 纯函数等价求值并如实标注 engine='memory'。
 * 不支持事务：不提供 transaction，调用方必须判空。
 */
import { ConflictError, initialVersion, nextVersion } from '../../E02_orm/src/consistency.mjs';
import {
  runAggregateInMemory,
  runGroupedQueryInMemory,
  runKeyQueryInMemory,
  runListInMemory,
  runQueryInMemory,
} from '../../E02_orm/src/query-model.mjs';

export const KV_MAX_VALUE_CHARS = 65535;

/** 读取平台注入的热铁盒全局 Database；不在云函数里时明确报错。 */
export function getHotboxDatabase(name) {
  const ctor = globalThis.Database;
  if (!ctor) throw new Error('热铁盒 Database 全局不存在（只能在热铁盒云函数中运行）');
  return new ctor(name);
}

/** 键名片段：只保留 ASCII 字母/数字/_/-，其余转 `-`（如 `status:p1` → `status-p1`）。 */
export function keyPart(id) {
  return String(id).replace(/[^A-Za-z0-9_-]/g, '-');
}

export class HotboxDataSource {
  /**
   * @param {{ get(k:string):Promise<string|null>, set(k:string,v:string):void, delete(k:string):void, listKeys():Promise<string[]>, getMany?(keys:string[]):Promise<Map<string,string|null>> }} db
   * @param {string} collection
   * @param {{ versioned?: boolean, fields?: readonly string[] }} [options]
   */
  constructor(db, collection, options = {}) {
    this.db = db;
    this.prefix = `hs_${collection}_`;
    this.versioned = options.versioned === true;
    if (options.fields) this.fields = Object.freeze([...options.fields]);
  }

  _key(id) {
    return this.prefix + keyPart(id);
  }

  async get(id) {
    const raw = await this.db.get(this._key(id));
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  async _loadAll() {
    const allKeys = await this.db.listKeys();
    const keys = allKeys.filter((key) => key.startsWith(this.prefix));
    let entries;
    if (this.db.getMany) {
      const map = await this.db.getMany(keys);
      entries = keys.map((key) => map.get(key) ?? null);
    } else {
      entries = [];
      for (let i = 0; i < keys.length; i += 20) {
        const chunk = keys.slice(i, i + 20);
        const values = await Promise.all(chunk.map((key) => this.db.get(key)));
        entries.push(...values);
      }
    }
    const rows = [];
    for (const raw of entries) {
      if (raw == null) continue;
      try { rows.push(JSON.parse(raw)); } catch { /* 跳过非本集合 JSON 的脏键 */ }
    }
    return rows;
  }

  async list(query = {}) {
    const page = runListInMemory(await this._loadAll(), query, { fields: this.fields });
    return page.nextCursor !== undefined ? page : { rows: page.rows };
  }

  async select(spec = {}) {
    return runQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async selectGrouped(spec) {
    return runGroupedQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async selectKeys(spec = {}) {
    return runKeyQueryInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async aggregate(spec) {
    return runAggregateInMemory(await this._loadAll(), spec, { fields: this.fields });
  }

  async save(entity, options = {}) {
    let stored = { ...entity };
    if (this.versioned) {
      const existing = await this.get(entity.id);
      const current = existing ? (Number.isFinite(existing.version) ? Math.trunc(existing.version) : initialVersion()) : null;
      if (options?.expectVersion !== undefined && existing && current !== options.expectVersion) {
        throw new ConflictError(
          `记录已被其他写入更新（期望版本 ${options.expectVersion}，当前 ${current}），请重读后再改`,
          options.expectVersion,
          current,
        );
      }
      stored.version = existing ? nextVersion(current) : initialVersion();
      entity.version = stored.version;
    }
    const raw = JSON.stringify(stored);
    if (raw.length > KV_MAX_VALUE_CHARS) {
      throw new Error(`KV 值超过平台上限 ${KV_MAX_VALUE_CHARS} 字符（${raw.length}），请在领域层拆分实体`);
    }
    this.db.set(this._key(entity.id), raw);
  }

  async remove(id) {
    this.db.delete(this._key(id));
  }
}

export function createHotboxDataSource(db, collection, options) {
  return new HotboxDataSource(db, collection, options);
}