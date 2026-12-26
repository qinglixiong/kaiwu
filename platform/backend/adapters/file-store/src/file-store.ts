// 本地 JSON 文件存储适配器（零第三方依赖），竖切自 archive/legacy-platform/data/E04_persistence/src/json_file_store.mjs
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { RecordStore, StoreOptions, StoredRow } from '../contract.d.ts';

const SAFE_NAME = /^[a-z0-9][a-z0-9_-]*$/;

function assertCollection(collection: string): void {
  if (typeof collection !== 'string' || !SAFE_NAME.test(collection)) {
    throw new Error('非法集合名：' + String(collection) + '（只允许小写字母、数字、下划线、连字符）');
  }
}

function readCollection(collection: string, ctx: { fileOf: (c: string) => string; cache: Map<string, StoredRow[]>; seed: Record<string, StoredRow[]>; write: (c: string, rows: StoredRow[]) => StoredRow[] }): StoredRow[] {
  if (ctx.cache.has(collection)) return ctx.cache.get(collection)!;
  const file = ctx.fileOf(collection);
  let rows: StoredRow[];
  if (fs.existsSync(file)) {
    try {
      rows = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(rows)) rows = [];
    } catch { rows = []; }
  } else if (Array.isArray(ctx.seed[collection])) {
    rows = ctx.seed[collection].map((r) => ({ ...r }));
    ctx.write(collection, rows);
  } else {
    rows = [];
  }
  ctx.cache.set(collection, rows);
  return rows;
}

export function createJsonFileStore({ dir, seed = {}, now = () => new Date().toISOString() }: Partial<StoreOptions> = {}): RecordStore {
  if (typeof dir !== 'string' || !dir) throw new Error('createJsonFileStore 需要 dir');
  const baseDir: string = dir;
  fs.mkdirSync(baseDir, { recursive: true });
  const fileOf = (collection: string): string => { assertCollection(collection); return path.join(baseDir, collection + '.json'); };
  const cache = new Map<string, StoredRow[]>();
  const ctx = { fileOf, cache, seed, write: (_c: string, _rows: StoredRow[]): StoredRow[] => [] };
  const read = (collection: string) => readCollection(collection, ctx);

  function write(collection: string, rows: StoredRow[]): StoredRow[] {
    const file = fileOf(collection);
    fs.mkdirSync(baseDir, { recursive: true });
    const tmp = file + '.' + process.pid + '.' + randomUUID() + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(rows, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
    cache.set(collection, rows);
    return rows;
  }
  ctx.write = write;

  function list(collection: string): StoredRow[] { return read(collection).map((r) => ({ ...r })); }
  function get(collection: string, id: string): StoredRow | null {
    const row = read(collection).find((r) => String(r.id) === String(id));
    return row ? { ...row } : null;
  }
  function save(collection: string, row: StoredRow): StoredRow {
    const rows = read(collection);
    const stamp = now();
    const next: StoredRow = { ...row };
    if (!next.id) next.id = randomUUID();
    const idx = rows.findIndex((r) => String(r.id) === String(next.id));
    if (idx >= 0) {
      next.createdAt = rows[idx]?.createdAt ?? stamp;
      next.updatedAt = stamp;
      rows[idx] = next;
    } else {
      next.createdAt = next.createdAt ?? stamp;
      next.updatedAt = stamp;
      rows.push(next);
    }
    write(collection, rows);
    return { ...next };
  }
  function remove(collection: string, id: string): boolean {
    const rows = read(collection);
    const idx = rows.findIndex((r) => String(r.id) === String(id));
    if (idx < 0) return false;
    rows.splice(idx, 1);
    write(collection, rows);
    return true;
  }
  function replace(collection: string, rows: StoredRow[]): StoredRow[] {
    if (!Array.isArray(rows)) throw new Error('replace 需要数组');
    write(collection, rows.map((r) => ({ ...r })));
    return list(collection);
  }
  return { dir: baseDir, list, get, save, remove, replace, read: (c) => list(c), write: replace };
}
