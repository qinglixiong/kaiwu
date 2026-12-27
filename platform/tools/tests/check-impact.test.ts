import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeImpact } from '../check-impact.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('文档与治理文本变更只触发 L0', () => {
  for (const files of [
    ['README.md'],
    ['platform/governance/workflows/AI研发流程.md'],
    ['platform/governance/architecture/authority-registry.json'],
    ['.claude/rules/tools.md'],
    ['docs/evidence/a.png'],
    ['CHANGELOG.md'],
  ]) {
    const r = computeImpact(REPO_ROOT, files);
    assert.equal(r.docsOnly, true, files.join(','));
    assert.equal(r.fallbackFull, false);
    assert.equal(r.typecheck, false);
    assert.deepEqual(r.capabilityTests, []);
    assert.equal(r.platformToolTests, false);
    assert.deepEqual(r.toolingTests, []);
  }
});

test('button 变更只选 button 自己的测试', () => {
  const r = computeImpact(REPO_ROOT, ['platform/frontend/components/button/src/component.ts']);
  assert.equal(r.docsOnly, false);
  assert.equal(r.fallbackFull, false);
  assert.equal(r.typecheck, true);
  assert.equal(r.platformToolTests, false);
  assert.ok(r.capabilityTests.some((f) => f.includes('/button/tests/button.test.ts')));
  assert.ok(!r.capabilityTests.some((f) => f.includes('/select/')));
});

test('storage-port 变更沿静态导入影响全部存储实现', () => {
  const r = computeImpact(REPO_ROOT, ['platform/public/contracts/storage-port/src/index.ts']);
  assert.equal(r.contracts, true);
  for (const expected of [
    'platform/public/contracts/storage-port/tests/conformance.test.ts',
    'platform/backend/adapters/file-store/tests/conformance.test.ts',
    'platform/backend/adapters/sqlite-store/tests/conformance.test.ts',
    'platform/backend/adapters/web-store/tests/conformance.test.ts',
  ]) {
    assert.ok(r.capabilityTests.includes(expected), `缺少 ${expected}`);
  }
  assert.ok(!r.capabilityTests.some((f) => f.includes('/project-model/')));
});

test('project-model 变更影响工具与 workspace 消费者', () => {
  const r = computeImpact(REPO_ROOT, ['platform/public/contracts/project-model/src/index.ts']);
  assert.equal(r.contracts, true);
  assert.equal(r.platformToolTests, true);
  assert.ok(r.capabilityTests.some((f) => f.includes('/project-model/tests/')));
  assert.ok(r.toolingTests.some((f) => f.startsWith('tooling/workspace/tests/')));
});

test('platform/tools 变更只跑平台工具测试和真实消费者', () => {
  const r = computeImpact(REPO_ROOT, ['platform/tools/check-all.ts']);
  assert.equal(r.typecheck, true);
  assert.equal(r.platformToolTests, true);
  assert.deepEqual(r.capabilityTests, []);
  assert.ok(r.toolingTests.every((f) => f.startsWith('tooling/workspace/tests/')));
  assert.equal(r.contracts, false);
});

test('tooling/workspace 变更影响读取 workspace 的平台工具测试', () => {
  const r = computeImpact(REPO_ROOT, ['tooling/workspace/workspace.ts']);
  assert.equal(r.typecheck, true);
  assert.equal(r.platformToolTests, true);
  assert.ok(r.toolingTests.length > 0);
  assert.ok(r.toolingTests.every((f) => f.startsWith('tooling/workspace/tests/')));
  assert.equal(r.fallbackFull, false);
});

test('templates 变更影响读取模板的测试', () => {
  const r = computeImpact(REPO_ROOT, ['templates/standalone/package.json.tpl']);
  assert.equal(r.typecheck, false);
  assert.equal(r.platformToolTests, true);
  assert.ok(r.toolingTests.some((f) => f === 'tooling/workspace/tests/autonomy.test.ts'));
  assert.deepEqual(r.capabilityTests, []);
});

test('未登记的新能力包、根配置或非文档配置文件回退完整 L1', () => {
  for (const files of [
    ['platform/backend/adapters/new-adapter/src/index.ts'],
    ['package.json'],
    ['.github/workflows/pr-checks.yml'],
    ['.claude/settings.json'],
  ]) {
    const r = computeImpact(REPO_ROOT, files);
    assert.equal(r.fallbackFull, true, files.join(','));
    assert.equal(r.platformToolTests, true);
    assert.ok(r.capabilityTests.length > 50);
    assert.equal(r.toolingTests.length, 8);
    assert.equal(r.contracts, true);
  }
});

test('混合变更不会因为包含文档而漏掉代码影响', () => {
  const r = computeImpact(REPO_ROOT, ['README.md', 'platform/frontend/components/button/src/component.ts']);
  assert.equal(r.docsOnly, false);
  assert.equal(r.typecheck, true);
  assert.ok(r.capabilityTests.length > 0);
});