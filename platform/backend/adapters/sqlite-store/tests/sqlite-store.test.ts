import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { readFileSync } from 'node:fs';
registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('.ts')) {
      return { format: 'module', shortCircuit: true, source: stripTypeScriptTypes(readFileSync(new URL(url), 'utf8'), { mode: 'strip' }) };
    }
    return nextLoad(url, context);
  },
});

import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createSqliteFileStore } from '../src/sqlite-store.ts';

describe('sqlite-store 契约测试', () => {
  it('CRUD/种子/事务替换与 file-store 同形状', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-sqlite-store-'));
    try {
      const store = createSqliteFileStore({ dir, seed: { notes: [{ id: 'n1', title: '种子' }] }, now: () => '2026-12-24T00:00:00.000Z' });
      assert.equal(store.get('notes', 'n1')?.title, '种子');
      const created = store.save('notes', { title: '新增' });
      assert.ok(created.id);
      const updated = store.save('notes', { ...created, title: '改动' });
      assert.equal(updated.createdAt, created.createdAt);
      assert.equal(store.list('notes').length, 2);
      assert.equal(store.remove('notes', created.id), true);
      assert.deepEqual(store.replace('notes', [{ id: 'x', title: '替换' }]), [{ id: 'x', title: '替换' }]);
      assert.equal(fs.existsSync(path.join(dir, 'store.sqlite')), true);
      assert.throws(() => store.replace('notes', {} as unknown as Parameters<typeof store.replace>[1]), /需要数组/);
      assert.throws(() => store.list('../evil'), /非法集合名/);
      assert.deepEqual(Object.keys(store).sort(), ['dir', 'get', 'list', 'read', 'remove', 'replace', 'save', 'write']);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
