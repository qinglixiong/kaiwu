#!/usr/bin/env node
// I03 · "换 store 业务 0 改动"可复跑演示：同一份业务代码跑在 4 种 store 上，打印结果哈希与业务文件哈希。
// 用法：node I_delivery/I03_test/src/swap_store_demo.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createMemoryDataSource, HttpDataSource, createMockFetch } from '../../../A_client/A06_data_access/src/index.mjs';
import { runBusinessFlow } from '../tests/todo_business.mjs';
import { createSqliteDataSource } from '../tests/sqlite_baseline_source.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const businessPath = path.join(here, '../tests/todo_business.mjs');
const FIELDS = ['id', 'title', 'done', 'priority', 'createdAt', 'version'];
const COLUMNS = [
  { field: 'id', type: 'TEXT' }, { field: 'title', type: 'TEXT' }, { field: 'done', type: 'INTEGER', bool: true },
  { field: 'priority', type: 'INTEGER' }, { field: 'createdAt', type: 'INTEGER' }, { field: 'version', type: 'INTEGER' },
];

const stores = [
  ['内存 mock', () => createMemoryDataSource({ fields: FIELDS, versioned: true })],
  ['SQLite 下推', () => createSqliteDataSource({ table: 'todos', columns: COLUMNS })],
  ['remote wire → mock 后端', () => new HttpDataSource({ baseUrl: 'http://b07.mock', resource: 'todos', fetchImpl: createMockFetch({ todos: createMemoryDataSource({ fields: FIELDS, versioned: true }) }) })],
  ['remote wire → SQL 后端', () => new HttpDataSource({ baseUrl: 'http://b07.mock', resource: 'todos', fetchImpl: createMockFetch({ todos: createSqliteDataSource({ table: 'todos', columns: COLUMNS }) }) })],
];

const before = sha256(fs.readFileSync(businessPath, 'utf8'));
const hashes = new Set();
const rows = [];
for (const [name, make] of stores) {
  const result = JSON.parse(JSON.stringify(await runBusinessFlow(make())));
  const resultHash = sha256(JSON.stringify(result));
  hashes.add(resultHash);
  rows.push({ store: name, resultHash: resultHash.slice(0, 12), conflict: result.conflict?.status ?? null, finalTitle: result.afterUpdate.title, finalVersion: result.afterUpdate.version });
}
const after = sha256(fs.readFileSync(businessPath, 'utf8'));
console.log('业务文件：tests/todo_business.mjs');
console.log(`业务文件哈希（执行前/后）：${before.slice(0, 12)} / ${after.slice(0, 12)}  ${before === after ? '一致（0 改动）' : '不一致！'}`);
console.table(rows);
console.log(hashes.size === 1 ? '✓ 4 种 store 业务结果哈希完全一致' : `✗ 结果不一致（${hashes.size} 种）`);
process.exit(hashes.size === 1 && before === after ? 0 : 1);