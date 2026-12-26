import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { CapabilityContract } from '../../capability-contract/types/index.js';
import { validateProjectCapabilityLinks } from '../src/core/capability-links.ts';
import type { ProjectManifest } from '../types/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

function loadCapability(relativePath: string): CapabilityContract {
  return JSON.parse(readFileSync(path.join(REPO, 'platform/public/contracts/capability-contract', relativePath), 'utf8')) as CapabilityContract;
}

const ECHO = loadCapability('fixtures/valid/capability-stateless.json');
const SESSION = loadCapability('fixtures/valid/capability-stateful.json');

const PROJECT_ID = '__KAIWU_FIXTURE_PROJECT_ID__';

interface ManifestOptions {
  readonly capabilityRefs?: readonly Record<string, unknown>[];
  readonly modules?: readonly Record<string, unknown>[];
}

function manifest(projectOrOptions: ManifestOptions = {}): ProjectManifest {
  const options = projectOrOptions;
  return {
    schema: 'kaiwu.project/1',
    projectId: PROJECT_ID,
    name: 'Capability Link Example',
    kind: 'platform',
    modules: options.modules ?? [],
    packages: [],
    locations: [
      {
        locationId: 'src',
        kind: 'source',
        path: 'src',
        required: true,
        include: ['**/*.ts'],
        exclude: [],
      },
    ],
    sourcePolicy: {
      languages: [
        {
          languageRefId: 'ts',
          language: 'TypeScript',
          moduleSystem: 'ESM',
          locationIds: ['src'],
          extensions: ['.ts'],
        },
      ],
    },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: options.capabilityRefs ?? [],
    assetRefs: [],
    commands: [],
    environment: [],
    instructionRefs: [],
  } as unknown as ProjectManifest;
}

function module(moduleId: string, capabilities: { provides?: string[]; consumes?: string[] }): Record<string, unknown> {
  return {
    moduleId,
    name: moduleId,
    kind: 'library',
    responsibility: `${moduleId} 的职责。`,
    locationIds: ['src'],
    entrypoints: [],
    publicExports: [],
    publicInterfaces: [],
    dependencies: [],
    projectContractRefs: [],
    provides: capabilities.provides ?? [],
    consumes: capabilities.consumes ?? [],
    targetRefIds: [],
    tags: [],
  };
}

test('同时 provides 与 consumes 两个真实能力契约时全部 resolved', () => {
  const result = validateProjectCapabilityLinks(manifest({
    capabilityRefs: [
      { refId: 'provides-session', capabilityId: SESSION.capabilityId, contractVersion: SESSION.contractVersion, role: 'provides' },
      { refId: 'consumes-echo', capabilityId: ECHO.capabilityId, contractVersion: ECHO.contractVersion, role: 'consumes' },
    ],
    modules: [
      module('session-service', { provides: ['provides-session'] }),
      module('echo-client', { consumes: ['consumes-echo'] }),
    ],
  }), { contracts: [ECHO, SESSION] });

  assert.equal(result.ok, true, JSON.stringify(result.diagnostics));
  if (!result.ok) return;
  assert.equal(result.value.projectId, PROJECT_ID);
  assert.deepEqual(result.value.provides, [SESSION.capabilityId]);
  assert.deepEqual(result.value.consumes, [ECHO.capabilityId]);
  assert.deepEqual(result.value.references.map((reference) => reference.refId), ['consumes-echo', 'provides-session']);
  assert.deepEqual(result.value.references.map((reference) => reference.status), ['resolved', 'resolved']);
  assert.deepEqual(result.value.references[0]?.moduleIds, ['echo-client']);
  assert.deepEqual(result.value.references[1]?.moduleIds, ['session-service']);
  assert.equal(Object.isFrozen(result.value), true);
});

test('缺失能力契约返回 missing 诊断并标记 status', () => {
  const result = validateProjectCapabilityLinks(manifest({
    capabilityRefs: [
      { refId: 'provides-unknown', capabilityId: 'kaiwu.example.unknown', contractVersion: '1.0.0', role: 'provides' },
    ],
    modules: [module('unknown-service', { provides: ['provides-unknown'] })],
  }), { contracts: [ECHO] });

  assert.equal(result.ok, false);
  const diagnostic = result.diagnostics.find((item) => item.code === 'CAPABILITY_LINK_CONTRACT_MISSING');
  assert.equal(diagnostic?.pointer, '/capabilityRefs/0');
  assert.equal(diagnostic?.subjectRef, 'provides-unknown');
  assert.equal(diagnostic?.severity, 'error');
});

test('版本不匹配返回 version-mismatch 诊断并列出可用版本', () => {
  const result = validateProjectCapabilityLinks(manifest({
    capabilityRefs: [
      { refId: 'provides-session', capabilityId: SESSION.capabilityId, contractVersion: '9.9.9', role: 'provides' },
    ],
    modules: [module('session-service', { provides: ['provides-session'] })],
  }), { contracts: [ECHO, SESSION] });

  assert.equal(result.ok, false);
  const diagnostic = result.diagnostics.find((item) => item.code === 'CAPABILITY_LINK_VERSION_MISMATCH');
  assert.equal(diagnostic?.subjectRef, 'provides-session');
  assert.equal(diagnostic?.message.includes('9.9.9'), true);
  assert.equal(diagnostic?.message.includes(SESSION.contractVersion), true);
});

test('module 方向错误由 analyzeProjectManifest 统一报告，不新增第二套规则', () => {
  const result = validateProjectCapabilityLinks(manifest({
    capabilityRefs: [
      { refId: 'consumes-echo', capabilityId: ECHO.capabilityId, contractVersion: ECHO.contractVersion, role: 'consumes' },
    ],
    modules: [module('wrong-direction', { provides: ['consumes-echo'] })],
  }), { contracts: [ECHO] });

  assert.equal(result.ok, false);
  const codes = result.diagnostics.map((item) => item.code);
  assert.deepEqual(codes, ['INVALID_CAPABILITY_ROLE']);
});

test('重复的 (capabilityId, contractVersion) 输入被拒绝', () => {
  const result = validateProjectCapabilityLinks(manifest({
    capabilityRefs: [
      { refId: 'consumes-echo', capabilityId: ECHO.capabilityId, contractVersion: ECHO.contractVersion, role: 'consumes' },
    ],
    modules: [module('echo-client', { consumes: ['consumes-echo'] })],
  }), { contracts: [ECHO, structuredClone(ECHO)] });

  assert.equal(result.ok, false);
  const diagnostic = result.diagnostics.find((item) => item.code === 'DUPLICATE_CAPABILITY_CONTRACT_INPUT');
  assert.equal(diagnostic?.pointer, '/contracts/1');
  assert.equal(diagnostic?.subjectRef, ECHO.capabilityId);
});

test('输出只含引用元数据，不复制契约正文', () => {
  const result = validateProjectCapabilityLinks(manifest({
    capabilityRefs: [
      { refId: 'provides-session', capabilityId: SESSION.capabilityId, contractVersion: SESSION.contractVersion, role: 'provides' },
    ],
    modules: [module('session-service', { provides: ['provides-session'] })],
  }), { contracts: [SESSION] });

  assert.equal(result.ok, true);
  if (!result.ok) return;
  const serialized = JSON.stringify(result.value);
  for (const bodyField of ['operations', 'stateModel', 'types', 'effects', 'ports', 'invariants']) {
    assert.equal(serialized.includes(`"${bodyField}"`), false, `报告不应包含 ${bodyField}`);
  }
  assert.deepEqual(Object.keys(result.value).sort(), ['consumes', 'projectId', 'provides', 'references']);
});

test('未声明任何 capabilityRefs 时返回空报告', () => {
  const result = validateProjectCapabilityLinks(manifest({ modules: [] }), { contracts: [] });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.value.references, []);
  assert.deepEqual(result.value.provides, []);
  assert.deepEqual(result.value.consumes, []);
});
