import test from 'node:test';
import assert from 'node:assert/strict';
import { createJsonFileStore } from '../../../../backend/adapters/file-store/src/file-store.ts';
import { createSqliteFileStore } from '../../../../backend/adapters/sqlite-store/src/sqlite-store.ts';
import {
  runNodeStoragePortConformance,
  STORAGE_PORT_CONFORMANCE_SCHEMA,
  STORAGE_PORT_CONFORMANCE_VERSION,
} from '../src/index.ts';
import type { RecordStore, RecordStoreFactory, StoreOptions } from '../src/index.ts';

// Compile-time proof: both adapters are assignable to the Storage Port factory surface.
const ADAPTERS: ReadonlyArray<readonly [string, RecordStoreFactory]> = [
  ['file-store', createJsonFileStore],
  ['sqlite-store', createSqliteFileStore],
];

test('file-store and sqlite-store both pass the same Storage Port conformance suite', () => {
  for (const [name, factory] of ADAPTERS) {
    const report = runNodeStoragePortConformance(name, factory);
    assert.equal(report.schema, STORAGE_PORT_CONFORMANCE_SCHEMA, name);
    assert.equal(report.suiteVersion, STORAGE_PORT_CONFORMANCE_VERSION, name);
    assert.equal(report.adapter, name, name);
    assert.equal(report.failed, 0, `${name}: ${JSON.stringify(report.checks.filter((check) => !check.ok))}`);
    assert.equal(report.ok, true, name);
    assert.equal(report.passed, report.total, name);
    assert.equal(report.checks.length >= 10, true, name);
    assert.ok(report.checks.some((check) => check.id === 'persistence'), name);
    assert.ok(report.checks.some((check) => check.id === 'invalid-collection'), name);
  }
});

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
  assert.equal(report.ok, false);
  assert.ok(report.failed > 0);
  assert.ok(report.checks.some((check) => !check.ok && check.id === 'remove-semantics'));
  assert.ok(report.checks.some((check) => !check.ok && check.id === 'invalid-collection'));
});
