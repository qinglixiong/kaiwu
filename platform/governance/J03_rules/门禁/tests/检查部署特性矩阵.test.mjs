/**
 * R-DEP-01 部署特性矩阵门禁单测（schema v2：拓扑 × 载体 provides × 实例模板与组合规则）：真源正例通过、坏例必红。
 * 运行：node --test platform/governance/J03_rules/门禁/tests/检查部署特性矩阵.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FEATURE_IDS, MATRIX_REL, REPO_ROOT, TOPOLOGY_IDS, TOPOLOGY_EXPECTED,
  loadRepoFacts, validateMatrix, runRepoCheck, selfTest, compatibilityFor,
  evaluateCombination, selectorMatches,
} from '../检查部署特性矩阵.mjs';

const readMatrix = () => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, MATRIX_REL), 'utf8'));
const compatOf = (m, form, port, id) => m.compatibility.instanceCompatibility.find((c) => c.form === form && c.port === port && c.adapter === id).verdict;
const adapterOf = (m, port, id) => m.adapters.find((a) => a.port === port && a.id === id);
const checkOf = (m, id) => m.compatibility.ruleChecks.find((c) => c.id === id);

test('真实部署特性矩阵通过校验：6 载体 × 5 拓扑 × 22 实例模板，兼容性与组合规则由规则算出', async () => {
  const { errors, stats } = await runRepoCheck(REPO_ROOT);
  assert.deepEqual(errors, []);
  assert.equal(stats.forms, 6);
  assert.equal(stats.topologies, 5);
  assert.equal(stats.adapters, 22);
  assert.equal(stats.compatible, 98);
  assert.equal(stats.incompatible, 18);
  assert.equal(stats.unknown, 16);
  assert.equal(stats.rules, 5);
  assert.equal(stats.ruleChecks, 9);
  assert.equal(stats.verifiedFeatures + stats.plannedFeatures, 9);
  assert.ok(stats.verifiedFeatures >= 7, '至少 7 项已验证特性');
  const m = readMatrix();
  assert.equal(m.schema, 'kaiwu.deploy-matrix/2');
  assert.deepEqual(m.topologies.map((t) => t.id).sort(), [...TOPOLOGY_IDS].sort());
  for (const t of m.topologies) {
    const exp = TOPOLOGY_EXPECTED[t.id];
    assert.equal(t.hasServer, exp.hasServer, `${t.id} hasServer`);
    assert.equal(t.serverKind, exp.serverKind, `${t.id} serverKind`);
    assert.equal(t.frontendPairing, exp.frontendPairing, `${t.id} frontendPairing`);
  }
  assert.deepEqual(Object.keys(m.features).sort(), [...FEATURE_IDS].sort());
  for (const id of FEATURE_IDS) {
    const f = m.features[id];
    assert.ok(['verified', 'planned'].includes(f.status), `${id} 状态非法`);
    if (f.status === 'verified') assert.ok(f.tests.length > 0, `${id} verified 必须挂测试`);
    if (f.status === 'planned') assert.ok(f.notes && f.notes.length > 0, `${id} planned 必须写未验证说明`);
  }
});

test('实例兼容口径：provides ⊇ requires，不写死 kind→requiredAdapters 绑定', () => {
  const m = readMatrix();
  const staticForm = m.hostingForms.find((f) => f.id === 'static');
  const vmForm = m.hostingForms.find((f) => f.id === 'vm');
  const serverless = m.hostingForms.find((f) => f.id === 'serverless');
  assert.equal(compatibilityFor(staticForm.provides, { browser: true }), 'compatible', '静态托管可跑浏览器适配器 local');
  assert.equal(compatibilityFor(vmForm.provides, { browser: true }), 'incompatible', '整机自托管无浏览器环境');
  assert.equal(compatibilityFor(serverless.provides, { outboundHttp: true }), 'unknown', '热铁盒云函数出站 HTTP 未核实 → unknown');
  assert.equal(compatibilityFor(serverless.provides, { outboundTcp: true }), 'unknown', '热铁盒云函数出站 TCP 未核实 → unknown');
  assert.equal(compatibilityFor(serverless.provides, { websocket: true }), 'compatible', '官方 FAQ 明确支持 WebSocket 长连接');
  assert.equal(compatOf(m, 'static', 'store', 'local'), 'compatible');
  assert.equal(compatOf(m, 'vm', 'store', 'local'), 'incompatible');
  assert.equal(compatOf(m, 'serverless', 'store', 'turso'), 'unknown');
  // serverless 不绑定内置 KV：remote store 出站 HTTP unknown，不是 incompatible 而是 unknown
  assert.equal(compatOf(m, 'serverless', 'store', 'remote'), 'unknown');
  assert.equal(compatOf(m, 'serverless', 'store', 'kv'), 'compatible');
});

test('组合规则引擎：5 条规则按 selection + topology 求值，正负样例与矩阵 ruleChecks 一致', () => {
  const m = readMatrix();
  const rules = m.compatibility.combinationRules;
  const topo = (id) => m.topologies.find((t) => t.id === id);
  const sel = (refs) => refs.map((r) => { const [port, id] = r.split(':'); return adapterOf(m, port, id); });

  assert.equal(selectorMatches(adapterOf(m, 'store', 'local'), { port: 'store', kind: 'primary', requiresBrowser: true }), true);
  assert.deepEqual(evaluateCombination(rules, topo('client-only'), sel(['store:local'])), []);
  assert.deepEqual(evaluateCombination(rules, topo('client-only'), sel(['store:memory', 'auth:memory'])), ['COMBO-04']);
  assert.deepEqual(evaluateCombination(rules, topo('full-integrated'), sel(['store:remote', 'auth:memory'])), []);
  assert.deepEqual(evaluateCombination(rules, topo('full-integrated'), sel(['store:local', 'auth:memory'])), ['COMBO-03', 'COMBO-05']);
  assert.deepEqual(evaluateCombination(rules, topo('full-integrated'), sel(['auth:memory'])), ['COMBO-01', 'COMBO-05']);
  assert.deepEqual(evaluateCombination(rules, topo('full-integrated'), sel(['store:sqlite_file', 'event:outbox'])), []);
  assert.deepEqual(evaluateCombination(rules, topo('full-integrated'), sel(['store:json_file', 'event:outbox'])), ['COMBO-02']);

  for (const c of m.compatibility.ruleChecks) {
    const actual = evaluateCombination(rules, topo(c.topology), sel(c.selection));
    assert.deepEqual([...actual].sort(), [...c.expectViolations].sort(), `ruleCheck ${c.id} 对账`);
  }
  assert.ok(checkOf(m, 'integrated-outbox-with-json-file-violation').expectViolations.includes('COMBO-02'));
});

test('正负自测：正例通过，全部坏例逐条判红', async () => {
  const { failures, badCases } = await selfTest(REPO_ROOT);
  assert.equal(failures.length, 0, failures.join('\n'));
  assert.ok(badCases >= 45);
});

test('坏例定位：形态 label 不一致 / 拓扑越界 / 组合规则写错 / verified 挂假测试 / 实例兼容性不一致均被点名', async () => {
  const facts = await loadRepoFacts(REPO_ROOT);
  const base = readMatrix();
  {
    const m = structuredClone(base);
    m.hostingForms.find((f) => f.id === 'vm').label = '自造形态名';
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('hostingForms[2](vm).label')), `应报 label 不一致：${errors.join(';')}`);
  }
  {
    const m = structuredClone(base);
    m.topologies.find((t) => t.id === 'full-separated').hasServer = false;
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('topologies') && e.includes('与拓扑口径不一致')), `拓扑口径不一致应红：${errors.join(';')}`);
  }
  {
    const m = structuredClone(base);
    m.features.mfa = { label: 'MFA', status: 'verified', tests: ['platform/not-real.test.mjs'] };
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('引用路径不存在')), `应报测试路径不存在：${errors.join(';')}`);
  }
  {
    const m = structuredClone(base);
    const smtp = m.adapters.find((a) => a.port === 'mail' && a.id === 'smtp');
    smtp.status = 'verified';
    smtp.contractTest = 'platform/integration/F06_notification/tests/smtp-not-yet.test.mjs';
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('contractTest')), `planned 冒充 verified 应红：${errors.join(';')}`);
  }
  {
    const m = structuredClone(base);
    m.compatibility.instanceCompatibility.find((c) => c.form === 'static' && c.port === 'store' && c.adapter === 'local').verdict = 'incompatible';
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('verdict 与规则计算结果不一致')), `手写兼容性不一致应红：${errors.join(';')}`);
  }
  {
    const m = structuredClone(base);
    m.compatibility.ruleChecks.find((c) => c.id === 'integrated-browser-local-only-violation').expectViolations = [];
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('规则计算结果与 expectViolations 不一致')), `组合规则样例写错应红：${errors.join(';')}`);
  }
  {
    const m = structuredClone(base);
    m.compatibility.combinationRules.push({
      id: 'COMBO-99', label: '空置规则', appliesWhen: { topologyWhere: { hasServer: true } },
      requiresSelection: { port: 'store', kind: 'primary', tagsAll: ['writable'], min: 1 },
    });
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('COMBO-99') && e.includes('未被任何 ruleChecks')), `规则空置应红：${errors.join(';')}`);
  }
});