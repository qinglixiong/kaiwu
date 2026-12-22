/**
 * E09 数据同步与复制层 · 共享错误、规范序列化、校验和与内存检查点存储
 * 层内标准：J_governance/J02_docs/层内结构/E09_数据同步与复制层层内结构标准.md
 */

export class SyncError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'SyncError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

export function assertDataSourceLike(source, label) {
  if (!source || typeof source !== 'object'
    || typeof source.list !== 'function'
    || typeof source.get !== 'function'
    || typeof source.save !== 'function'
    || typeof source.remove !== 'function') {
    throw new SyncError('SOURCE_INVALID', `${label} 不符合 DataSource 形状（需要 get/list/save/remove）`);
  }
}

/** 稳定序列化（对象键递归排序），用于内容比较与校验和。 */
export function canonical(value) {
  if (value === undefined) return 'undefined';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

/** FNV-1a 32 位稳定哈希（与 H03 同族），返回 8 位十六进制。 */
export function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function createMemorySyncCheckpointStore() {
  const map = new Map();
  return Object.freeze({
    async load(name) {
      return map.has(name) ? structuredClone(map.get(name)) : null;
    },
    async save(name, checkpoint) {
      if (!checkpoint || typeof checkpoint !== 'object') {
        throw new SyncError('CHECKPOINT_INVALID', '同步检查点必须是对象');
      }
      map.set(name, structuredClone(checkpoint));
    },
    async delete(name) { map.delete(name); },
    snapshot() { return Object.fromEntries(map); },
  });
}

export async function listPage(dataSource, { cursor, limit }) {
  const query = {
    orderBy: { field: 'id', direction: 'asc' },
    limit,
    ...(cursor ? { cursor } : {}),
  };
  const page = await dataSource.list(query);
  if (!page || !Array.isArray(page.rows)) {
    throw new SyncError('SOURCE_INVALID', 'DataSource.list 必须返回 { rows, nextCursor? }');
  }
  return page;
}
