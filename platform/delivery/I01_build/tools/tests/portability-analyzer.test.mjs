import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyzeSource, analyzeFiles, analyzeProject, validateContract, reportMarkdown } from '../portability-analyze.mjs';

const toolsDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('analyze 扫本地运行时/依赖方向/环境判断/裸 fetch 副作用/密钥字面量/页面直连/用例元数据/策略覆盖', () => {
  const core = `import fs from 'node:fs';\nimport axios from 'axios';\nconst k = process.env.API_KEY;\nconst apiKey = 'sk-1234567890abcdef';\nexport async function run(id) { await fetch('/x'); return fs; }\nlet cache = new Map();\nsetTimeout(() => {}, 10);\n`;
  const f = analyzeSource(core, 'modules/orders/core/run.mjs');
  const rules = new Set(f.findings.map((x) => x.rule));
  for (const r of ['core-boundary', 'runtime-local', 'env-check', 'bare-fetch-side-effect', 'secret-literal', 'timer', 'module-mutable-state']) assert.ok(rules.has(r), `应命中 ${r}，实际 ${[...rules].join(',')}`);
  const page = `import { store } from '../ports/store';\nif (tier === 'G0') {}\nctx.port('DocumentStore','x');\n`;
  const p = analyzeSource(page, 'modules/orders/pages/List.vue');
  for (const r of ['page-direct-port', 'page-platform-branch']) assert.ok(p.findings.some((x) => x.rule === r), `页面应命中 ${r}`);
  const clean = analyzeSource("export function createOrder(input, ctx) { return ctx.port('DocumentStore','orders').put(input.id, input); }", 'modules/orders/core/create-order.mjs');
  assert.equal(clean.findings.length, 0);
  // adapter/port tests 允许 axios/fetch
  const adapter = analyzeSource("import axios from 'axios'; export const a = () => axios.get('https://x');", 'adapters/http/document-store.mjs');
  assert.equal(adapter.findings.filter((x) => x.severity === 'blocking').length, 0);
});

test('analyzeFiles：HTTP-only 项目建议所有联网档、不因远程 API 扣分；本地 server 依赖建议 G3/G4；评分与报告', () => {
  const httpOnly = analyzeFiles([{ file: 'core/domain.mjs', text: "export class Order { static create(id) { return { id, status: 'pending' }; } }" }, { file: 'adapters/ds.mjs', text: "import axios from 'axios'; export const put = (id, v) => axios.post('https://api.example.com/doc/' + id, v);" }]);
  assert.equal(httpOnly.blocking, 0);
  assert.equal(httpOnly.score, 100);
  assert.ok(httpOnly.suggestedTiers.includes('G1') && httpOnly.suggestedTiers.includes('G4'));
  const server = analyzeFiles([{ file: 'core/srv.mjs', text: "import fs from 'node:fs'; import mysql from 'mysql2'; import http from 'node:http'; export const run = () => http.createServer(() => fs.readFileSync('x')).listen(8080);" }]);
  assert.ok(server.blocking > 0);
  assert.deepEqual(server.suggestedTiers, ['G3', 'G4', 'G5', 'G6']);
  assert.ok(server.score < 100);
  const md = reportMarkdown({ ...server, contract: { issues: [] } }, '/tmp/x');
  assert.match(md, /可移植性分析报告/);
  assert.match(md, /建议目标档/);
  assert.match(md, /G3/);
});

test('validateContract 完整样例通过、缺字段/策略未覆盖/默认拒绝失败、analyzeProject 汇总', () => {
  const manifest = { schemaVersion: 'kaiwu.manifest/1', roles: [{ id: 'clerk', description: '店员' }], modules: [{ id: 'orders', required: true, useCases: ['order.create'] }], entities: ['Order'], useCases: [{ id: 'order.create', module: 'orders', file: 'a.mjs' }], externalServices: [], dataScale: { rows: 1, bytes: 1, growth: 'small' }, consistency: { offline: true, realtime: false, delivery: 'at-least-once' }, trustExpectation: 'shared', devices: ['desktop'] };
  const uc = { id: 'order.create', intent: { actor: 'clerk', goal: '创建' }, io: { input: {}, output: {} }, preconditions: [], stateMachine: { initial: 'draft', states: ['draft', 'synced'], transitions: [{ from: 'draft', to: 'synced', on: 'ack' }] }, authorization: { action: 'order.create', resource: 'order', scope: 'tenant' }, idempotencyKey: { required: true, source: 'client-uuid' }, transactionBoundary: { kind: 'single-store', stores: ['orders'] }, sideEffectDelivery: { semantics: 'at-least-once', targets: ['notify'], ordering: 'per-aggregate' }, conflictPolicy: 'server-rule', events: ['order.created'], errors: [{ code: 'E1', message: 'x' }], performanceBudget: { p95Ms: 100, maxPayloadBytes: 1000 } };
  const entity = { schemaVersion: 1, name: 'Order', fields: { id: { type: 'string' } }, id: 'string', userId: true, tenantId: true, version: true, syncState: true, updatedAt: true, deletedAt: true, sensitiveLevel: 'internal', conflictGranularity: 'row', migration: { strategy: 'expand-contract', from: [] } };
  const policy = { schemaVersion: 'kaiwu.policy/1', defaultDeny: true, subjects: [{ id: 'clerk', claims: {} }], actions: ['order.create'], resources: ['order'], rules: [{ id: 'r', effect: 'allow', subjects: ['clerk'], actions: ['order.create'], resources: ['order'], rowCondition: 'row.tenantId == claims.tenantId', claims: {} }] };
  const clean = analyzeProject({ files: [{ file: 'core/x.mjs', text: 'export const x = 1;' }], manifest, useCases: [uc], entities: [entity], policies: [policy] });
  assert.equal(clean.ok, true, JSON.stringify(clean.contract.issues));
  assert.equal(clean.score, 100);
  const bad = validateContract({ manifest, useCases: [{ ...uc, idempotencyKey: undefined, authorization: { action: 'unknown.action' } }], entities: [{ ...entity, tenantId: undefined }], policies: [{ ...policy, defaultDeny: false }] });
  assert.equal(bad.ok, false);
  assert.ok(bad.issues.some((i) => i.rule === 'use-case-required'));
  assert.ok(bad.issues.some((i) => i.rule === 'policy-coverage'));
  assert.ok(bad.issues.some((i) => i.rule === 'entity-required'));
  assert.ok(bad.issues.some((i) => i.rule === 'policy-default-deny'));
});

test('CLI --json 输出可解析报告，违规退出码非0', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-analyze-'));
  fs.mkdirSync(path.join(dir, 'core'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'core', 'bad.mjs'), "import fs from 'node:fs';\nexport const x = fs;\n");
  const r = spawnSync(process.execPath, [path.join(toolsDir, 'portability-analyze.mjs'), dir, '--json'], { encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  const report = JSON.parse(r.stdout);
  assert.ok(report.blocking >= 1);
  assert.equal(report.findings.some((f) => f.rule === 'runtime-local'), true);
  fs.rmSync(dir, { recursive: true, force: true });
});
