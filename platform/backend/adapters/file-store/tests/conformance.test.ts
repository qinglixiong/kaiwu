import test from 'node:test';
import assert from 'node:assert/strict';
import { createJsonFileStore } from '../src/file-store.ts';
import {
  runNodeStoragePortConformance,
  STORAGE_PORT_CONFORMANCE_SCHEMA,
  STORAGE_PORT_CONFORMANCE_VERSION,
} from '../../../../public/contracts/storage-port/src/index.ts';

test('file-store passes the Storage Port conformance suite', () => {
  const report = runNodeStoragePortConformance('file-store', createJsonFileStore);
  assert.equal(report.schema, STORAGE_PORT_CONFORMANCE_SCHEMA);
  assert.equal(report.suiteVersion, STORAGE_PORT_CONFORMANCE_VERSION);
  assert.equal(report.adapter, 'file-store');
  assert.equal(report.failed, 0, JSON.stringify(report.checks.filter((check) => !check.ok)));
  assert.equal(report.ok, true);
  assert.equal(report.passed, report.total);
  assert.ok(report.checks.length >= 10);
  assert.ok(report.checks.some((check) => check.id === 'persistence'));
  assert.ok(report.checks.some((check) => check.id === 'invalid-collection'));
});
