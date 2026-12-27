import test from 'node:test';
import assert from 'node:assert/strict';
import { createSqliteFileStore } from '../src/sqlite-store.ts';
import {
  runNodeStoragePortConformance,
  STORAGE_PORT_CONFORMANCE_SCHEMA,
  STORAGE_PORT_CONFORMANCE_VERSION,
} from '../../../../public/contracts/storage-port/src/index.ts';

test('sqlite-store passes the Storage Port conformance suite', () => {
  const report = runNodeStoragePortConformance('sqlite-store', createSqliteFileStore);
  assert.equal(report.schema, STORAGE_PORT_CONFORMANCE_SCHEMA);
  assert.equal(report.suiteVersion, STORAGE_PORT_CONFORMANCE_VERSION);
  assert.equal(report.adapter, 'sqlite-store');
  assert.equal(report.failed, 0, JSON.stringify(report.checks.filter((check) => !check.ok)));
  assert.equal(report.ok, true);
  assert.equal(report.passed, report.total);
  assert.ok(report.checks.length >= 10);
  assert.ok(report.checks.some((check) => check.id === 'persistence'));
  assert.ok(report.checks.some((check) => check.id === 'invalid-collection'));
});
