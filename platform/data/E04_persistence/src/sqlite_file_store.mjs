// E04 持久化引擎层 · SQLite 文件存储适配器（node:sqlite，零第三方依赖，同步接口）
// 与 createJsonFileStore 同形状（list/get/save/remove/replace/read/write），供 C05 组合根按
// shell.config.mjs 的 backends.data 切换：换库只换适配器，业务项目代码零改动。
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const SAFE_NAME = /^[a-z0-9][a-z0-9_-]*$/;

function assertCollection(collection) {
  if (typeof collection !== 'string' || !SAFE_NAME.test(collection)) {
    throw new Error(`非法集合名：${String(collection)}（只允许小写字母、数字、下划线、连字符）`);
  }
}

function seedCollection(db, collection, seedRows, insert) {
  const existing = db.prepare('SELECT 1 FROM rows WHERE collection = ? LIMIT 1').get(collection);
  if (existing || !Array.isArray(seedRows)) return;
  for (const row of seedRows) insert(collection, row);
}

export function createSqliteFileStore({ dir, seed = {}, now = () => new Date().toISOString() } = {}) {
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

  function readRow(collection, id) {
    const found = selectOne.get(collection, String(id));
    return found ? JSON.parse(found.data) : null;
  }

  function insert(collection, row) {
    insertRow.run(collection, String(row.id), JSON.stringify(row));
  }

  for (const collection of Object.keys(seed)) {
    assertCollection(collection);
    seedCollection(db, collection, seed[collection], insert);
  }

  function list(collection) {
    assertCollection(collection);
    return selectAll.all(collection).map((found) => ({ ...JSON.parse(found.data) }));
  }

  function get(collection, id) {
    assertCollection(collection);
    const row = readRow(collection, id);
    return row ? { ...row } : null;
  }

  function save(collection, row) {
    assertCollection(collection);
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw new Error('save 需要对象');
    const stamp = now();
    const next = { ...row };
    if (!next.id) next.id = randomUUID();
    const old = readRow(collection, next.id);
    next.createdAt = old?.createdAt ?? next.createdAt ?? stamp;
    next.updatedAt = stamp;
    if (old) updateRow.run(JSON.stringify(next), collection, String(next.id));
    else insert(collection, next);
    return { ...next };
  }

  function remove(collection, id) {
    assertCollection(collection);
    return deleteRow.run(collection, String(id)).changes > 0;
  }

  function replace(collection, rows) {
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
