/**
 * R-DEP-01 部署特性矩阵门禁单测（两轴+兼容性判定）：真源正例通过、坏例必红。
 * 运行：node --test platform/governance/J03_rules/门禁/tests/检查部署特性矩阵.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FEATURE_IDS, MATRIX_REL, REPO_ROOT,
  loadRepoFacts, validateMatrix, runRepoCheck, selfTest, compatibilityFor,
} from '../检查部署特性矩阵.mjs';

const readMatrix = () => JSON.parse(fs.readFileSync(path.join(REPO_ROOT, MATRIX_REL), 'utf8'));
const compatOf = (m, form, port, id) => m.compatibility.find((c) => c.form === form && c.port === port && c.adapter === id).verdict;

test('真实部署特性矩阵通过校验：6 宿主形态 × 18 适配器，兼容性由规则算出', async () => {
  const { errors, stats } = await runRepoCheck(REPO_ROOT);
  assert.deepEqual(errors, []);
  assert.equal(stats.forms, 6);
  assert.equal(stats.adapters, 18);
  assert.equal(stats.compatible, 74);
  assert.equal(stats.incompatible, 18);
  assert.equal(stats.unknown, 16);
  assert.equal(stats.verifiedFeatures + stats.plannedFeatures, 9);
  assert.ok(stats.verifiedFeatures >= 7, '至少 7 项已验证特性');
  assert.ok(stats.plannedFeatures >= 0);
  const m = readMatrix();
  assert.deepEqual(Object.keys(m.features).sort(), [...FEATURE_IDS].sort());
  for (const id of FEATURE_IDS) {
    const f = m.features[id];
    assert.ok(['verified', 'planned'].includes(f.status), `${id} 状态非法`);
    if (f.status === 'verified') assert.ok(f.tests.length > 0, `${id} verified 必须挂测试`);
    if (f.status === 'planned') assert.ok(f.notes && f.notes.length > 0, `${id} planned 必须写未验证说明`);
  }
});

test('兼容性口径：provides ⊇ requires，不写死形态→适配器绑定', () => {
  const staticForm = readMatrix().hostingForms.find((f) => f.id === 'static');
  const vmForm = readMatrix().hostingForms.find((f) => f.id === 'vm');
  const serverless = readMatrix().hostingForms.find((f) => f.id === 'serverless');
  assert.equal(compatibilityFor(staticForm.provides, { browser: true }), 'compatible', '静态托管可跑浏览器适配器 local');
  assert.equal(compatibilityFor(vmForm.provides, { browser: true }), 'incompatible', '整机自托管无浏览器环境');
  assert.equal(compatibilityFor(serverless.provides, { outboundHttp: true }), 'unknown', '热铁盒云函数出站 HTTP 未核实 → unknown');
  assert.equal(compatibilityFor(serverless.provides, { outboundTcp: true }), 'unknown', '热铁盒云函数出站 TCP 未核实 → unknown');
  assert.equal(compatibilityFor(serverless.provides, { websocket: true }), 'compatible', '官方 FAQ 明确支持 WebSocket 长连接');
});

test('正负自测：正例通过，全部坏例逐条判红', async () => {
  const { failures, badCases } = await selfTest(REPO_ROOT);
  assert.equal(failures.length, 0, failures.join('\n'));
  assert.ok(badCases >= 25);
});

test('坏例定位：形态 label 不一致 / verified 挂假测试 / planned 冒充 verified / 手写兼容性不一致均被点名', async () => {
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
    m.compatibility.find((c) => c.form === 'static' && c.port === 'store' && c.adapter === 'local').verdict = 'incompatible';
    const { errors } = validateMatrix(m, facts);
    assert.ok(errors.some((e) => e.includes('verdict 与规则计算结果不一致')), `手写兼容性不一致应红：${errors.join(';')}`);
  }
  assert.equal(compatOf(base, 'static', 'store', 'local'), 'compatible');
  assert.equal(compatOf(base, 'vm', 'store', 'local'), 'incompatible');
  assert.equal(compatOf(base, 'serverless', 'store', 'turso'), 'unknown');
});
