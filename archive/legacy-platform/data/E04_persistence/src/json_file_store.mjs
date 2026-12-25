// E04 持久化引擎层 · 本地 JSON 文件存储适配器（零依赖，Node 内置 fs）
// 一个目录一个数据仓：<dir>/<collection>.json 存数组；写入走「临时文件 + 原子改名」。
// 项目只通过公开面 #e04 使用它；换 sqlite/远端时替换适配器，不改业务代码。
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';

const SAFE_NAME = /^[a-z0-9][a-z0-9_-]*$/;

function assertCollection(collection) {
  if (typeof collection !== 'string' || !SAFE_NAME.test(collection)) {
    throw new Error(`非法集合名：${String(collection)}（只允许小写字母、数字、下划线、连字符）`);
  }
}

function readCollection(collection, { fileOf, cache, seed, write }) {
  if (cache.has(collection)) return cache.get(collection);
  const file = fileOf(collection);
  let rows;
  if (fs.existsSync(file)) {
    try {
      rows = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (!Array.isArray(rows)) rows = [];
    } catch {
      rows = [];
    }
  } else if (Array.isArray(seed[collection])) {
    rows = seed[collection].map((r) => ({ ...r }));
    write(collection, rows);
  } else {
    rows = [];
  }
  cache.set(collection, rows);
  return rows;
}

export function createJsonFileStore({ dir, seed = {}, now = () => new Date().toISOString() } = {}) {
  if (typeof dir !== 'string' || !dir) throw new Error('createJsonFileStore 需要 dir');
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = (collection) => {
    assertCollection(collection);
    return path.join(dir, `${collection}.json`);
  };
  const cache = new Map();
  const ctx = { fileOf, cache, seed, write };
  const read = (collection) => readCollection(collection, ctx);

  function write(collection, rows) {
    const file = fileOf(collection);
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rows, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, file);
    cache.set(collection, rows);
    return rows;
  }
  ctx.write = write;

  function list(collection) {
    return read(collection).map((r) => ({ ...r }));
  }

  function get(collection, id) {
    const row = read(collection).find((r) => String(r.id) === String(id));
    return row ? { ...row } : null;
  }

  function save(collection, row) {
    const rows = read(collection);
    const stamp = now();
    const next = { ...row };
    if (!next.id) next.id = randomUUID();
    const idx = rows.findIndex((r) => String(r.id) === String(next.id));
    if (idx >= 0) {
      next.createdAt = rows[idx].createdAt ?? stamp;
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

  function remove(collection, id) {
    const rows = read(collection);
    const idx = rows.findIndex((r) => String(r.id) === String(id));
    if (idx < 0) return false;
    rows.splice(idx, 1);
    write(collection, rows);
    return true;
  }

  function replace(collection, rows) {
    if (!Array.isArray(rows)) throw new Error('replace 需要数组');
    write(collection, rows.map((r) => ({ ...r })));
    return list(collection);
  }

  return { dir, list, get, save, remove, replace, read: (c) => list(c), write: replace };
}
