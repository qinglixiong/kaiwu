/**
 * I05 两段部署计划校验测试：拓扑分段、目标引用、CORS 衔接规则。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { validateTargetPlan } from '../src/target-plan.mjs';

test('full-separated 商城：web 静态目标 + api 常驻服务目标，显式 CORS', () => {
  const plan = {
    id: 'storefront',
    topology: 'full-separated',
    segments: [
      { id: 'web', kind: 'static', target: 'static/官网' },
      { id: 'api', kind: 'server', target: 'vm/商城后端' },
    ],
    cors: true,
  };
  const r = validateTargetPlan(plan);
  assert.equal(r.ok, true, r.errors.join('; '));
});

test('separate 配对缺 CORS 声明拒绝；same-origin 声明 CORS 拒绝', () => {
  const noCors = validateTargetPlan({
    id: 'storefront',
    topology: 'full-separated',
    segments: [
      { id: 'web', kind: 'static', target: 'static/官网' },
      { id: 'api', kind: 'server', target: 'vm/商城后端' },
    ],
  });
  assert.equal(noCors.ok, false);
  assert.ok(noCors.errors.some((e) => e.includes('cors: true')));

  const integratedCors = validateTargetPlan({
    id: 'backend-office',
    topology: 'full-integrated',
    segments: [{ id: 'server', kind: 'server', target: 'container/后台' }],
    cors: true,
  });
  assert.equal(integratedCors.ok, false);
  assert.ok(integratedCors.errors.some((e) => e.includes('同源') || e.includes('CORS')));
});

test('缺段 / 目标引用非法 / 未知拓扑拒绝', () => {
  const missingApi = validateTargetPlan({
    id: 'storefront',
    topology: 'full-separated',
    segments: [{ id: 'web', kind: 'static', target: 'static/官网' }],
    cors: true,
  });
  assert.equal(missingApi.ok, false);
  assert.ok(missingApi.errors.some((e) => e.includes('缺分段 api')));

  const badTarget = validateTargetPlan({
    id: 'storefront',
    topology: 'function',
    segments: [
      { id: 'web', kind: 'static', target: 'static/官网' },
      { id: 'api', kind: 'function', target: '函数服务' },
    ],
    cors: true,
  });
  assert.equal(badTarget.ok, false);
  assert.ok(badTarget.errors.some((e) => e.includes('target')));

  assert.equal(validateTargetPlan({ topology: 'monolith', segments: [] }).ok, false);
});

test('function 拓扑：web 静态 + api 函数入口，跨域 CORS', () => {
  const r = validateTargetPlan({
    id: 'first-public',
    topology: 'function',
    segments: [
      { id: 'web', kind: 'static', target: 'static/热铁盒' },
      { id: 'api', kind: 'function', target: 'serverless/函数入口' },
    ],
    cors: true,
  });
  assert.equal(r.ok, true, r.errors.join('; '));
});
