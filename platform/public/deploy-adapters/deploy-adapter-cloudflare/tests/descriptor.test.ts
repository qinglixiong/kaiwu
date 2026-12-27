import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  computeStepPlanDigest,
  validateDeployAdapterDescriptor,
  validateDeploymentManifest,
} from '../../../contracts/deployment/src/index.ts';
import {
  validateHostCapabilityProfile,
  verifyHostCapabilityProfileDigest,
} from '../../../contracts/host-capability/src/index.ts';
import {
  ACCEPTS_ARTIFACT_KINDS,
  ADAPTER_ID,
  ADAPTER_VERSION,
  CREDENTIAL_REQUIREMENTS,
  HOST_KIND,
  PERMISSION_CATALOG,
  cliMain,
  getAdapterDescriptor,
  getCredentialNamesForPermission,
  plan,
  planCleanup,
} from '../src/index.ts';
import type { AdapterDiagnostic, AdapterEnvConfig, CliIo, CleanupResourceInput } from '../src/index.ts';
import {
  ASSET_ROOT,
  cleanupResourcesFixture,
  fullEnvConfig,
  fullPlanFixture,
  makeManifest,
  profile,
  profileView,
  readJsonAsset,
} from './helpers.ts';

function captureIo(): { io: CliIo; stdout: string[]; stderr: string[] } {
  const stdout: string[] = [];
  const stderr: string[] = [];
  return {
    stdout,
    stderr,
    io: {
      stdout: (text) => { stdout.push(text); },
      stderr: (text) => { stderr.push(text); },
    },
  };
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

function hasCode(diagnostics: readonly AdapterDiagnostic[] | undefined, code: string): boolean {
  return diagnostics?.some((item) => item.code === code) ?? false;
}

test('描述资产与目录常量一致并通过契约校验', () => {
  const descriptor = readJsonAsset<unknown>('adapter.json');
  const validated = validateDeployAdapterDescriptor(descriptor);
  assert.equal(validated.ok, true);
  const fromConstants = getAdapterDescriptor();
  assert.deepEqual(descriptor, JSON.parse(JSON.stringify(fromConstants)));
  assert.equal(fromConstants.adapterId, ADAPTER_ID);
  assert.equal(fromConstants.version, ADAPTER_VERSION);
  assert.equal(fromConstants.hostKind, HOST_KIND);
  assert.deepEqual(fromConstants.acceptsArtifactKinds, ACCEPTS_ARTIFACT_KINDS);
  assert.deepEqual(fromConstants.permissionCatalog, PERMISSION_CATALOG);
  assert.deepEqual(fromConstants.credentialRequirements, CREDENTIAL_REQUIREMENTS);
  assert.equal(fromConstants.supportsDryRun, true);
  assert.equal(fromConstants.supportsCancel, true);

  const catalogIds = PERMISSION_CATALOG.map((item) => item.id);
  assert.equal(new Set(catalogIds).size, catalogIds.length);
  for (const permission of PERMISSION_CATALOG) {
    assert.ok(getCredentialNamesForPermission(permission.id).length > 0, `权限 ${permission.id} 必须有凭据覆盖`);
  }
  assert.deepEqual(getCredentialNamesForPermission('cf.resource.delete'), ['CLOUDFLARE_API_TOKEN']);
});

test('Host Capability Profile 通过契约校验、摘要重算且未实测项保持 unmeasured', () => {
  const raw = readJsonAsset<unknown>('host-capability.json');
  const validated = validateHostCapabilityProfile(raw);
  assert.equal(validated.ok, true);
  assert.equal(verifyHostCapabilityProfileDigest(raw as Readonly<Record<string, unknown>>), true);
  assert.equal(profile.measuredAt, null);
  assert.equal(profile.schema, 'kaiwu.host-capability/1');
  assert.equal(profile.hostKind, HOST_KIND);
  assert.equal(profile.adapter.assetId, ADAPTER_ID);
  assert.equal(profile.adapter.version, ADAPTER_VERSION);
  const unmeasured = profile.provides.find((item) => item.state === 'unmeasured');
  assert.ok(unmeasured !== undefined, '必须显式保留 unmeasured 项');
  assert.equal(unmeasured.state === 'unmeasured' ? unmeasured.basis : undefined, 'unmeasured');
});

test('运行时依赖闭包自包含：无平台路径导入、无网络/子进程/环境变量读取', () => {
  const manifest = readJsonAsset<{
    dependencyClosure: { policy: string; runtime: string; files: string[] };
  }>('manifest.json');
  assert.equal(manifest.dependencyClosure.policy, 'self-contained-source-copy');
  assert.equal(manifest.dependencyClosure.runtime, 'zero-platform-runtime');
  for (const required of ['adapter.json', 'host-capability.json', 'src/plan.ts', 'src/execute.ts', 'src/cli.ts', 'src/index.ts']) {
    assert.ok(manifest.dependencyClosure.files.includes(required), `依赖闭包缺少 ${required}`);
  }
  for (const file of manifest.dependencyClosure.files) {
    const abs = path.join(ASSET_ROOT, file);
    assert.equal(fs.existsSync(abs), true, `依赖闭包文件不存在：${file}`);
  }
  const tsFiles = manifest.dependencyClosure.files.filter((file) => file.endsWith('.ts'));
  const forbidden = [/\bfetch\s*\(/, /node:https?\b/, /\bchild_process\b/, /process\.env\b/, /XMLHttpRequest/, /\bWebSocket\b/];
  for (const file of tsFiles) {
    const text = fs.readFileSync(path.join(ASSET_ROOT, file), 'utf8');
    assert.equal(/from\s+['"][^'"]*platform\//.test(text), false, `${file} 引用了平台路径`);
    assert.equal(/from\s+['"]\.\.\/\.\./.test(text), false, `${file} 发生了越界相对导入`);
    for (const pattern of forbidden) {
      assert.equal(pattern.test(text), false, `${file} 命中禁止模式 ${String(pattern)}`);
    }
  }
  for (const file of manifest.dependencyClosure.files.filter((item) => item.endsWith('.ts'))) {
    const text = fs.readFileSync(path.join(ASSET_ROOT, file), 'utf8');
    assert.equal(/['"]node:crypto['"]/.test(text), false, `${file} 不应自带摘要实现`);
  }
});

test('遍历 fixtures/valid/plan-*.json：步骤 op 全部在权限目录内且凭据覆盖所有非只读权限', () => {
  const fixturesDir = path.join(ASSET_ROOT, 'fixtures/valid');
  const planFiles = fs.readdirSync(fixturesDir).filter((name) => /^plan-.*\.json$/.test(name)).sort();
  assert.ok(planFiles.length >= 4);
  const seenOps = new Set<string>();
  const catalog = new Map(PERMISSION_CATALOG.map((item) => [item.id, item]));

  for (const file of planFiles) {
    const fixture = readJsonAsset<typeof fullPlanFixture>(`fixtures/valid/${file}`);
    const validated = validateDeploymentManifest(fixture.manifest);
    assert.equal(validated.ok, true, `${file} manifest 必须通过 deployment 契约校验`);
    const frozenManifest = deepFreeze(JSON.parse(JSON.stringify(fixture.manifest)));
    const frozenEnv = deepFreeze(JSON.parse(JSON.stringify(fixture.envConfig)));
    const frozenProfile = deepFreeze(JSON.parse(JSON.stringify(profileView)));
    const first = plan(frozenManifest, frozenProfile, frozenEnv);
    const second = plan(frozenManifest, frozenProfile, frozenEnv);
    assert.equal(first.ok, true, `${file} 规划应成功`);
    if (!first.ok || !second.ok) continue;
    assert.deepEqual(first.value, second.value, `${file} 规划必须确定`);
    assert.equal(first.value.adapter.assetId, ADAPTER_ID);
    assert.equal(first.value.adapter.version, ADAPTER_VERSION);
    assert.equal(first.value.dryRun, true);
    assert.ok(first.value.steps.length > 0);
    assert.deepEqual(first.value.destructiveOps, []);
    for (const step of first.value.steps) {
      assert.equal(catalog.has(step.op), true, `${file} 步骤 op ${step.op} 不在权限目录`);
      assert.equal(catalog.get(step.op)?.destructive, false);
      assert.ok(step.stepId.length > 0);
      seenOps.add(step.op);
    }
    assert.equal(new Set(first.value.steps.map((step) => step.stepId)).size, first.value.steps.length);
    assert.deepEqual(
      first.value.permissions,
      [...new Set(first.value.steps.map((step) => step.op))],
    );
    assert.deepEqual(first.value.requiredCredentials, ['CLOUDFLARE_API_TOKEN']);
    assert.match(computeStepPlanDigest(first.value.steps), /^sha256:[0-9a-f]{64}$/);
    for (const permission of PERMISSION_CATALOG) {
      if (first.value.permissions.includes(permission.id as never)) {
        for (const credentialName of getCredentialNamesForPermission(permission.id)) {
          assert.ok(first.value.requiredCredentials.includes(credentialName));
        }
      }
    }
  }
  assert.ok(seenOps.has('cf.pages.deploy'));
  assert.ok(seenOps.has('cf.worker.deploy'));
  assert.ok(seenOps.has('cf.route.write'));
});

test('清理规划夹具：只产生破坏性删除步骤，资源归属标签保留', () => {
  const catalog = new Map(PERMISSION_CATALOG.map((item) => [item.id, item]));
  const result = planCleanup(cleanupResourcesFixture);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.value.mode, 'cleanup');
  assert.deepEqual(result.value.permissions, ['cf.resource.delete']);
  assert.deepEqual(result.value.destructiveOps, ['cf.resource.delete']);
  assert.equal(result.value.steps.length, cleanupResourcesFixture.length);
  for (const step of result.value.steps) {
    assert.equal(step.op, 'cf.resource.delete');
    assert.equal(catalog.get(step.op)?.destructive, true);
    assert.ok(result.value.resources.some((resource) => resource.resourceId === step.resourceId));
  }
  assert.ok(result.value.resources.every((resource) => resource.deploymentIdLabel.length > 0));
  assert.match(computeStepPlanDigest(result.value.steps), /^sha256:[0-9a-f]{64}$/);
});

test('规划拒绝清单：适配器身份、画像摘要、envConfig 与清理资源非法输入 fail-closed', () => {
  const wrongAdapter = plan(makeManifest({ adapterId: 'other-adapter' }), profileView, fullEnvConfig);
  assert.equal(wrongAdapter.ok, false);
  assert.equal(hasCode(wrongAdapter.ok ? [] : wrongAdapter.diagnostics, 'ADAPTER_MISMATCH'), true);

  const wrongVersion = plan(makeManifest({ adapterVersion: '9.9.9' }), profileView, fullEnvConfig);
  assert.equal(wrongVersion.ok, false);
  assert.equal(hasCode(wrongVersion.ok ? [] : wrongVersion.diagnostics, 'ADAPTER_MISMATCH'), true);

  const wrongProfileDigest = plan(makeManifest({ profileDigest: 'sha256:' + 'a'.repeat(64) }), profileView, fullEnvConfig);
  assert.equal(wrongProfileDigest.ok, false);
  assert.equal(hasCode(wrongProfileDigest.ok ? [] : wrongProfileDigest.diagnostics, 'PROFILE_DIGEST_MISMATCH'), true);

  const wrongHostKind = { ...profileView, hostKind: 'other/host' };
  const wrongHost = plan(makeManifest(), wrongHostKind, fullEnvConfig);
  assert.equal(wrongHost.ok, false);
  assert.equal(hasCode(wrongHost.ok ? [] : wrongHost.diagnostics, 'HOST_KIND_MISMATCH'), true);

  const badEnvCases: Array<{ name: string; env: unknown; code?: string }> = [
    { name: 'empty artifactKinds', env: { artifactKinds: [] } },
    { name: 'unknown artifact kind', env: { artifactKinds: ['docker-image'] } },
    { name: 'duplicate artifact kind', env: { artifactKinds: ['static-bundle', 'static-bundle'], paths: { staticBundle: 'dist' }, projects: { pagesProject: 'site' } } },
    { name: 'missing staticBundle path', env: { artifactKinds: ['static-bundle'], projects: { pagesProject: 'site' } } },
    { name: 'invalid pagesProject name', env: { artifactKinds: ['static-bundle'], paths: { staticBundle: 'dist' }, projects: { pagesProject: 'Bad_Name' } } },
    { name: 'missing workerBundle path', env: { artifactKinds: ['worker-bundle'], projects: { workerName: 'worker' } } },
    { name: 'invalid workerName', env: { artifactKinds: ['worker-bundle'], paths: { workerBundle: 'dist/index.js' }, projects: { workerName: 'Bad_Worker' } } },
    { name: 'routes without worker', env: { artifactKinds: ['static-bundle'], routes: ['app.example.com/*'], paths: { staticBundle: 'dist' }, projects: { pagesProject: 'site' } } },
    { name: 'route with whitespace', env: { artifactKinds: ['worker-bundle'], routes: ['app example.com/*'], paths: { workerBundle: 'dist/index.js' }, projects: { workerName: 'worker' } } },
    { name: 'duplicate route', env: { artifactKinds: ['worker-bundle'], routes: ['app.example.com/*', 'app.example.com/*'], paths: { workerBundle: 'dist/index.js' }, projects: { workerName: 'worker' } } },
  ];
  for (const item of badEnvCases) {
    const result = plan(makeManifest(), profileView, item.env as AdapterEnvConfig);
    assert.equal(result.ok, false, `${item.name} 必须被拒绝`);
    assert.equal(hasCode(result.ok ? [] : result.diagnostics, item.code ?? 'INVALID_ENV_CONFIG'), true, `${item.name} 错误码应为 INVALID_ENV_CONFIG`);
  }

  const invalidCleanup: unknown[] = [
    [],
    [{ resourceId: 'database:main', kind: 'worker', deploymentIdLabel: 'dep_1' }],
    [{ resourceId: 'worker:ok', kind: 'pages', deploymentIdLabel: 'dep_1' }],
    [{ resourceId: 'pages:site', kind: 'pages', deploymentIdLabel: '' }],
    [
      { resourceId: 'pages:site', kind: 'pages', deploymentIdLabel: 'dep_1' },
      { resourceId: 'pages:site', kind: 'pages', deploymentIdLabel: 'dep_1' },
    ],
  ];
  for (const value of invalidCleanup) {
    const result = planCleanup(value as CleanupResourceInput[]);
    assert.equal(result.ok, false);
    assert.equal(hasCode(result.ok ? [] : result.diagnostics, 'INVALID_CLEANUP_RESOURCES'), true);
  }
});

test('无网络 CLI：describe / plan / plan-cleanup 正常返回 JSON，错误参数退出码正确', () => {
  const describe = captureIo();
  assert.equal(cliMain(['describe'], describe.io), 0);
  const described = JSON.parse(describe.stdout.join('')) as { ok: boolean; value: { adapter: { adapterId: string } } };
  assert.equal(described.ok, true);
  assert.equal(described.value.adapter.adapterId, ADAPTER_ID);

  const planIo = captureIo();
  assert.equal(cliMain(['plan', '--request', path.join(ASSET_ROOT, 'fixtures/valid/plan-full.json')], planIo.io), 0);
  const planOutput = JSON.parse(planIo.stdout.join('')) as { ok: boolean; value: { steps: unknown[] } };
  assert.equal(planOutput.ok, true);
  assert.equal(planOutput.value.steps.length, 3);

  const cleanupIo = captureIo();
  assert.equal(cliMain(['plan-cleanup', '--resources', path.join(ASSET_ROOT, 'fixtures/valid/cleanup-resources.json')], cleanupIo.io), 0);
  const cleanupOutput = JSON.parse(cleanupIo.stdout.join('')) as { ok: boolean; value: { steps: unknown[] } };
  assert.equal(cleanupOutput.ok, true);
  assert.equal(cleanupOutput.value.steps.length, 3);

  const missing = captureIo();
  assert.equal(cliMain(['plan', '--request', path.join(ASSET_ROOT, 'fixtures/valid/does-not-exist.json')], missing.io), 1);
  assert.equal(missing.stderr.join('').includes('CLI_READ_FAILED'), true);

  const badArgs = captureIo();
  assert.equal(cliMain(['plan'], badArgs.io), 2);
  const unknown = captureIo();
  assert.equal(cliMain(['deploy'], unknown.io), 2);

  const subprocess = spawnSync(process.execPath, [
    path.join(ASSET_ROOT, 'src/cli.ts'),
    'plan',
    '--request',
    path.join(ASSET_ROOT, 'fixtures/valid/plan-full.json'),
  ], { encoding: 'utf8' });
  assert.equal(subprocess.status, 0, subprocess.stderr);
  const parsed = JSON.parse(subprocess.stdout) as { ok: boolean; value: { mode: string } };
  assert.equal(parsed.ok, true);
  assert.equal(parsed.value.mode, 'deploy');
});