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
import { createJsonFileStore } from '../src/file-store.ts';

describe('file-store 契约测试', () => {
  it('CRUD 与时间戳、种子初始化', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-file-store-'));
    try {
      const store = createJsonFileStore({ dir, seed: { notes: [{ id: 'n1', title: '种子' }] }, now: () => '2026-12-24T00:00:00.000Z' });
      assert.equal(store.list('notes').length, 1);
      assert.equal(store.get('notes', 'n1')?.title, '种子');
      const created = store.save('notes', { title: '新增' });
      assert.ok(created.id);
      assert.equal(created.createdAt, '2026-12-24T00:00:00.000Z');
      const updated = store.save('notes', { ...created, title: '改动' });
      assert.equal(updated.createdAt, created.createdAt);
      assert.equal(store.get('notes', created.id)?.title, '改动');
      assert.equal(store.remove('notes', created.id), true);
      assert.equal(store.remove('notes', created.id), false);
      assert.deepEqual(store.replace('notes', [{ id: 'x', title: '替换' }]), [{ id: 'x', title: '替换' }]);
      assert.equal(fs.existsSync(path.join(dir, 'notes.json')), true);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
  it('数据目录被移除后写入可自动恢复并持久化', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-file-store-'));
    fs.rmdirSync(dir);
    try {
      const store = createJsonFileStore({ dir });
      const saved = store.save('notes', { id: 'n1', title: '恢复目录' });
      assert.equal(saved.id, 'n1');
      assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'notes.json'), 'utf8'))[0].title, '恢复目录');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });

  it('拒绝非法集合名与非数组 replace', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-file-store-'));
    try {
      const store = createJsonFileStore({ dir });
      assert.throws(() => store.list('../evil'), /非法集合名/);
      assert.throws(() => store.save('../evil', { id: 'x', title: '越界' }), /非法集合名/);
      assert.throws(() => store.get('Upper', 'x'), /非法集合名/);
      assert.throws(() => store.replace('notes', {} as unknown as Parameters<typeof store.replace>[1]), /需要数组/);
      assert.throws(() => store.write('bad/name', []), /非法集合名/);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  });
});
