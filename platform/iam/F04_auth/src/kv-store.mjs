/**
 * F04 认证 · KV 持久化适配器存储（与内存表存储同接口，写-through 到 KV db）。
 *
 * KV db 形状对齐 E04 热铁盒 KV：`get/listKeys` 异步，`set/delete` 同步；
 * 值一律 JSON 字符串。表：user / account / session / verification / mfa / challenge。
 * 接口与 createMemoryAuthStore 一致，换持久层不改门面与业务规则。
 */

const TABLES = ['user', 'account', 'session', 'verification', 'mfa', 'challenge'];

function keyOf(prefix, table, id) {
  return `${prefix}:${table}:${id}`;
}

/** Map 兜底 KV db（进程内测试/默认件；接口同热铁盒 KV）。 */
export function createMapKvDb() {
  /** @type {Map<string, string>} */
  const map = new Map();
  return {
    async get(key) { return map.has(key) ? map.get(key) : null; },
    set(key, value) { map.set(key, String(value)); },
    delete(key) { map.delete(key); },
    async listKeys() { return [...map.keys()]; },
  };
}

/** 单表 KV 存取：内存热表 + 写-through。 */
class KvTable {
  constructor(db, prefix, table) {
    this.db = db;
    this.prefix = prefix;
    this.table = table;
    this.rows = new Map();
  }

  hydrate(row) {
    if (row && typeof row.id === 'string') this.rows.set(row.id, row);
  }

  insert(row) {
    if (this.rows.has(row.id)) throw new Error(`主键冲突：${this.table}.${row.id}`);
    const copy = { ...row };
    this.rows.set(row.id, copy);
    this.db.set(keyOf(this.prefix, this.table, row.id), JSON.stringify(copy));
    return { ...copy };
  }

  get(id) {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }

  update(id, patch) {
    const cur = this.rows.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch };
    this.rows.set(id, next);
    this.db.set(keyOf(this.prefix, this.table, id), JSON.stringify(next));
    return { ...next };
  }

  remove(id) {
    const existed = this.rows.delete(id);
    if (existed) this.db.delete(keyOf(this.prefix, this.table, id));
    return existed;
  }

  all() {
    return [...this.rows.values()].map((r) => ({ ...r }));
  }

  find(predicate) { return this.all().filter(predicate); }

  findOne(predicate) { return this.all().find(predicate) || null; }

  removeWhere(predicate) {
    let removed = 0;
    for (const row of this.all()) {
      if (predicate(row)) {
        this.rows.delete(row.id);
        this.db.delete(keyOf(this.prefix, this.table, row.id));
        removed += 1;
      }
    }
    return removed;
  }

  clear() {
    for (const id of [...this.rows.keys()]) this.db.delete(keyOf(this.prefix, this.table, id));
    this.rows.clear();
  }
}

function readRow(raw) {
  if (raw == null) return null;
  try {
    const value = JSON.parse(raw);
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

/**
 * @param {{db?: object, prefix?: string}} [options]
 */
export function createKvAuthStore({ db, prefix = 'auth' } = {}) {
  const database = db || createMapKvDb();
  const tables = Object.fromEntries(TABLES.map((t) => [t, new KvTable(database, prefix, t)]));

  /** 启动时从 KV 全量加载到内存热表（KV 无服务端索引，批量读取一次）。 */
  async function hydrate() {
    const keys = await database.listKeys();
    for (const key of keys) {
      const [table, ...rest] = key.slice(prefix.length + 1).split(':');
      if (!TABLES.includes(table)) continue;
      tables[table].hydrate(readRow(await database.get(key)));
    }
  }

  function insert(table, row) { return tables[table].insert(row); }
  function get(table, id) { return tables[table].get(id); }
  function update(table, id, patch) { return tables[table].update(id, patch); }
  function remove(table, id) { return tables[table].remove(id); }
  function all(table) { return tables[table].all(); }
  function find(table, predicate) { return tables[table].find(predicate); }
  function findOne(table, predicate) { return tables[table].findOne(predicate); }
  function removeWhere(table, predicate) { return tables[table].removeWhere(predicate); }

  function snapshot() {
    return Object.fromEntries(TABLES.map((t) => [t, all(t)]));
  }

  function clear() {
    for (const table of TABLES) tables[table].clear();
  }

  return { hydrate, insert, get, update, remove, all, find, findOne, removeWhere, snapshot, clear };
}
