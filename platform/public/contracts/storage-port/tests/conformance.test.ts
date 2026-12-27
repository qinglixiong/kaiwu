import test from 'node:test';
import assert from 'node:assert/strict';
import {
  runNodeStoragePortConformance,
  STORAGE_PORT_CONFORMANCE_SCHEMA,
  STORAGE_PORT_CONFORMANCE_VERSION,
} from '../src/index.ts';
import type { RecordStore, StoreOptions } from '../src/index.ts';

// 契约包只证明「suite 自身能判红」，不 import 任何具体适配器：
// 适配器是否合规由各适配器自己的 tests/conformance.test.ts 证明（依赖方向：适配器 → 契约）。
test('conformance suite fails an adapter that violates the Port instead of reporting a false green', () => {
  const rows = new Map<string, Record<string, unknown>[]>();
  const broken = (options: StoreOptions = { dir: '/unused' }): RecordStore => {
    const read = (collection: string): Record<string, unknown>[] => rows.get(collection) ?? [];
    return {
      dir: options.dir,
      list: (collection) => read(collection) as never,
      get: (collection, id) => (read(collection).find((row) => row.id === id) as never) ?? null,
      save: (collection, row) => {
        const list = read(collection);
        list.push({ ...row, id: row.id ?? 'generated' });
        rows.set(collection, list);
        return { ...row, id: row.id ?? 'generated' };
      },
      remove: () => false,
      replace: (collection, next) => {
        rows.set(collection, next as never);
        return next;
      },
      read: (collection) => read(collection) as never,
      write: (collection, next) => {
        rows.set(collection, next as never);
        return next;
      },
    };
  };
  const report = runNodeStoragePortConformance('broken-fake', broken);
  assert.equal(report.schema, STORAGE_PORT_CONFORMANCE_SCHEMA);
  assert.equal(report.suiteVersion, STORAGE_PORT_CONFORMANCE_VERSION);
  assert.equal(report.ok, false);
  assert.ok(report.failed > 0);
  assert.ok(report.checks.some((check) => !check.ok && check.id === 'remove-semantics'));
  assert.ok(report.checks.some((check) => !check.ok && check.id === 'invalid-collection'));
});
