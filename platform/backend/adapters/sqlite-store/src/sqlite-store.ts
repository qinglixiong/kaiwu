// SQLite 文件存储适配器（零第三方依赖），竖切自 archive/legacy-platform/data/E04_persistence/src/sqlite_file_store.mjs
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import type { RecordStore, StoreOptions, StoredRow } from '../contract.d.ts';

const require = createRequire(import.meta.url);
const SAFE_NAME = /^[a-z0-9][a-z0-9_-]*$/;

function assertCollection(collection: string): void {
  if (typeof collection !== 'string' || !SAFE_NAME.test(collection)) {
    throw new Error('非法集合名：' + String(collection) + '（只允许小写字母、数字、下划线、连字符）');
  }
}

export function createSqliteFileStore({ dir, seed = {}, now = () => new Date().toISOString() }: Partial<StoreOptions> = {}): RecordStore {
  if (typeof dir !== 'string' || !dir) throw new Error('createSqliteFileStore 需要 dir');
  fs.mkdirSync(dir, { recursive: true });
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dir, 'store.sqlite'));
  db.exec('CREATE TABLE IF NOT EXISTS rows (collection TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (collection, id))');

  const selectOne = db.prepare('SELECT data FROM rows WHERE collection = ? AND id = ?');
  const selectAll = db.prepare('SELECT data FROM rows WHERE collection = ? ORDER BY rowid');
  const insertRow = db.prepare('INSERT INTO rows (collection, id, data) VALUES (?, ?, ?)');
  const updateRow = db.prepare('UPDATE rows SET data = ? WHERE collection = ? AND id = ?');
  const deleteRow = db.prepare('DELETE FROM rows WHERE collection = ? AND id = ?');
  const deleteAll = db.prepare('DELETE FROM rows WHERE collection = ?');

  function readRow(collection: string, id: string): StoredRow | null {
    const found = selectOne.get(collection, String(id));
    return found ? JSON.parse(found.data) : null;
  }
  function insert(collection: string, row: StoredRow): void {
    insertRow.run(collection, String(row.id), JSON.stringify(row));
  }
  for (const collection of Object.keys(seed)) {
    assertCollection(collection);
    const existing = db.prepare('SELECT 1 FROM rows WHERE collection = ? LIMIT 1').get(collection);
    if (existing || !Array.isArray(seed[collection])) continue;
    for (const row of seed[collection]) insert(collection, row);
  }
  function list(collection: string): StoredRow[] {
    assertCollection(collection);
    return selectAll.all(collection).map((found: { data: string }) => ({ ...JSON.parse(found.data) }));
  }
  function get(collection: string, id: string): StoredRow | null {
    assertCollection(collection);
    const row = readRow(collection, id);
    return row ? { ...row } : null;
  }
  function save(collection: string, row: StoredRow): StoredRow {
    assertCollection(collection);
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('save 需要对象');
    const stamp = now();
    const next: StoredRow = { ...row };
    if (!next.id) next.id = randomUUID();
    const old = readRow(collection, next.id);
    next.createdAt = old?.createdAt ?? next.createdAt ?? stamp;
    next.updatedAt = stamp;
    if (old) updateRow.run(JSON.stringify(next), collection, String(next.id));
    else insert(collection, next);
    return { ...next };
  }
  function remove(collection: string, id: string): boolean {
    assertCollection(collection);
    return deleteRow.run(collection, String(id)).changes > 0;
  }
  function replace(collection: string, rows: StoredRow[]): StoredRow[] {
    assertCollection(collection);
    if (!Array.isArray(rows)) throw new Error('replace 需要数组');
    db.exec('BEGIN IMMEDIATE');
    try {
      deleteAll.run(collection);
      for (const row of rows) insert(collection, row);
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return list(collection);
  }
  return { dir, list, get, save, remove, replace, read: (c) => list(c), write: replace };
}
