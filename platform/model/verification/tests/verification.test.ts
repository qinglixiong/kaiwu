import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  httpProbeVerificationTask,
  runModelVerificationSuite,
  storageTckVerificationTask,
} from '../node.ts';
import { summarizeVerification } from '../index.ts';
import type { ModelVerificationCheck } from '../index.ts';
import { loadPlatformModelGraph } from '../../context-slice/node.ts';
import { modelRef, realizationNode, specNode } from '../../shared/index.ts';
import type { ModelGraph } from '../../shared/index.ts';
import type { ApiOperationSpec } from '../../backend/types.ts';
import { createJsonFileStore } from '../../../backend/adapters/file-store/src/file-store.ts';
import { createSqliteFileStore } from '../../../backend/adapters/sqlite-store/src/sqlite-store.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

const sampleOperation: ApiOperationSpec = {
  operationId: 'listBookings',
  method: 'GET',
  path: '/api/bookings',
  summary: '查询预约列表',
  tags: ['booking'],
  authRequired: false,
  idempotent: true,
  responseSchema: {
    type: 'object',
    required: ['items'],
    properties: { items: { type: 'array' } },
  } as unknown as ApiOperationSpec['responseSchema'],
  statusCodes: [200],
  businessMeaning: '用户查看预约记录',
  useWhen: '打开预约后台时',
};

test('runModelVerificationSuite passes real repo graph validation and real co-located realizations.json files', async () => {
  const graph = loadPlatformModelGraph(REPO_ROOT);
  const report = await runModelVerificationSuite({ graph, scanRepoRoot: REPO_ROOT });
  assert.equal(report.ok, true, `report failures: ${JSON.stringify(report.checks.filter((c) => c.status === 'failed'), null, 2)}`);
  assert.ok(report.counts.passed >= 3);
  assert.equal(report.planItems.length, 0);
});

test('runModelVerificationSuite flags broken graph and broken realizations schema with actionable PlanItems', async () => {
  const pim = specNode(
    {
      ref: modelRef('backend', 'StorageAdapterSpec', 'spec-a'),
      label: '规范A',
      summary: '测试规范',
      businessMeaning: '测试',
      useWhen: '测试',
      source: { path: 'platform/model/backend/storage.ts' },
    },
    {},
  );
  const psm = realizationNode(
    {
      ref: modelRef('backend', 'StorageAdapter', 'adapter-a'),
      status: 'available',
      label: '实现A',
      summary: '测试实现',
      businessMeaning: '测试',
      useWhen: '测试',
      source: { path: 'platform/backend/adapters/file-store/index.ts' },
    },
    {},
  );
  // Broken graph: reserved requirement or dangling edge -> real validateModelGraph diagnostic
  const brokenGraph: ModelGraph = {
    nodes: [pim, psm],
    edges: [{ from: psm.meta.ref, to: modelRef('backend', 'StorageAdapterSpec', 'does-not-exist'), relation: 'implements' }],
  };
  const report = await runModelVerificationSuite({
    graph: brokenGraph,
    includeConformance: false,
    realizationsDocs: [{ schema: 'kaiwu.realizations/1', package: 'bad', realizations: [{ id: 'x', slot: 'storage', status: 'planned', implements: ['backend/StorageAdapterSpec/spec-a'], entrypoint: 'x.ts', summary: 'bad' }] }],
  });
  assert.equal(report.ok, false);
  assert.ok(report.counts.failed >= 2);
  assert.ok(report.planItems.length >= 1, 'failures converted to PlanItems');
  for (const p of report.planItems) {
    assert.ok(p.id && p.title && p.why && p.targetRef);
    assert.ok(['P1', 'P2'].includes(p.priority));
  }
});

test('HTTP probe verification runs against a real local HTTP server (valid + invalid payloads)', async (t) => {
  const server = http.createServer((req, res) => {
    if (req.url === '/api/bookings') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ items: [] }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ wrongField: 123 }));
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); }));
  const port = (server.address() as AddressInfo).port;
  const baseUrl = `http://127.0.0.1:${port}`;

  const report = await runModelVerificationSuite({
    tasks: [
      httpProbeVerificationTask({ id: 'probe-valid', baseUrl, operation: sampleOperation }),
      {
        id: 'probe-invalid-payload',
        target: 'GET /wrong',
        kind: 'probe',
        run: async () => {
          const op = { ...sampleOperation, path: '/wrong' };
          const r = await httpProbeVerificationTask({ id: 'p2', baseUrl, operation: op }).run();
          return r;
        },
      },
      {
        id: 'throwing-task',
        target: 'broken-service',
        kind: 'probe',
        run: async () => {
          throw new Error('simulated network down');
        },
      },
    ],
  });
  assert.equal(report.ok, false);
  assert.equal(report.counts.passed, 1, 'valid probe passed');
  assert.equal(report.counts.failed, 2, 'invalid payload probe + throwing task both failed and captured');
  assert.ok(report.checks.some((c) => c.id === 'throwing-task' && c.status === 'failed' && c.summary.includes('simulated network down')));
});

test('storage TCK verification runs real file-store and sqlite-store suites end-to-end', async () => {
  const report = await runModelVerificationSuite({
    tasks: [
      storageTckVerificationTask('file-store', createJsonFileStore),
      storageTckVerificationTask('sqlite-store', createSqliteFileStore),
    ],
  });
  assert.equal(report.ok, true, JSON.stringify(report.checks, null, 2));
  assert.equal(report.counts.passed, 2);
  for (const c of report.checks) {
    const details = c.details as { total?: number } | undefined;
    assert.ok((details?.total ?? 0) > 5, `${c.target} TCK executed real cases`);
  }
});

test('summarizeVerification sorts checks deterministically', () => {
  const a: ModelVerificationCheck = { id: 'b', kind: 'tck', target: 'z', status: 'passed', summary: 'ok' };
  const b: ModelVerificationCheck = { id: 'a', kind: 'tck', target: 'z', status: 'passed', summary: 'ok' };
  assert.deepEqual(summarizeVerification([a, b]).checks.map((c) => c.id), ['a', 'b']);
});
