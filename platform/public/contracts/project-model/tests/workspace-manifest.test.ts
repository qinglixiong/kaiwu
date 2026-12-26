import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { WorkspaceManifest } from '../types/index.js';
import { readContractFixture } from '../../test-utils/registry.ts';
import {
  analyzeWorkspaceManifest,
  parseWorkspaceManifest,
  validateWorkspaceManifest,
} from '../src/core/workspace-manifest.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../../../../../');

function makeProjectId(suffix: string): string {
  return ['018f0000', '0000', '7000', '8000', suffix.padStart(12, '0')].join('-');
}

function workspace(): WorkspaceManifest {
  return readContractFixture<WorkspaceManifest>(
    REPO,
    'platform/public/contracts/project-model/fixtures/valid/workspace-monorepo.json',
  );
}

test('Workspace parser and structural validator accept the normative fixture', () => {
  const parsed = parseWorkspaceManifest(JSON.stringify(workspace()));
  assert.equal(parsed.ok, true);
  if (parsed.ok) assert.equal(validateWorkspaceManifest(parsed.value).ok, true);
});

test('Workspace parser rejects malformed JSON without echoing source', () => {
  const result = parseWorkspaceManifest('{ invalid private input');
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.diagnostics[0]?.code, 'INVALID_WORKSPACE_JSON');
    assert.equal(result.diagnostics[0]?.message.includes('private'), false);
  }
});

test('Workspace analyzer accepts project members and multiple package members for one Project root', () => {
  const manifest = workspace();
  manifest.members = [
    {
      memberId: 'core-package',
      ref: { kind: 'engineering-package', projectId: manifest.members[0]!.ref.projectId, packageId: 'core' },
      path: '.',
    },
    {
      memberId: 'web-package',
      ref: { kind: 'engineering-package', projectId: manifest.members[0]!.ref.projectId, packageId: 'web' },
      path: '.',
    },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.equal(result.value.projects.length, 1);
    assert.deepEqual(result.value.projects[0]?.packageIds, ['core', 'web']);
  }
});

test('Workspace analyzer rejects duplicate member IDs and package IDs', () => {
  const manifest = workspace();
  manifest.members = [
    { memberId: 'same', ref: { kind: 'engineering-package', projectId: manifest.members[0]!.ref.projectId, packageId: 'core' }, path: '.' },
    { memberId: 'same', ref: { kind: 'engineering-package', projectId: manifest.members[0]!.ref.projectId, packageId: 'core' }, path: '.' },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((item) => item.code === 'DUPLICATE_WORKSPACE_MEMBER_ID'
      && item.pointer === '/members/1/memberId' && item.subjectRef === 'same'));
    assert.ok(result.diagnostics.some((item) => item.code === 'DUPLICATE_WORKSPACE_PACKAGE_MEMBER'
      && item.pointer === '/members/1/ref/packageId' && item.subjectRef === 'same'));
  }
});

test('Workspace analyzer rejects mixed project and package membership and inconsistent paths', () => {
  const manifest = workspace();
  const projectId = manifest.members[0]!.ref.projectId;
  manifest.members = [
    { memberId: 'all', ref: { kind: 'project', projectId }, path: '.' },
    { memberId: 'one-package', ref: { kind: 'engineering-package', projectId, packageId: 'core' }, path: 'packages/core' },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.some((item) => item.code === 'INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP'
      && item.pointer === '/members/1' && item.subjectRef === 'one-package'));
    assert.ok(result.diagnostics.some((item) => item.code === 'INCONSISTENT_WORKSPACE_PROJECT_MEMBERSHIP'
      && item.pointer === '/members/1/path' && item.subjectRef === 'one-package'));
  }
});

test('Workspace analyzer rejects duplicate project roots and non-normalized paths', () => {
  const manifest = workspace();
  const projectId = manifest.members[0]!.ref.projectId;
  manifest.members = [
    { memberId: 'one', ref: { kind: 'project', projectId }, path: 'apps//one' },
    { memberId: 'two', ref: { kind: 'project', projectId: makeProjectId('2') }, path: 'apps/one' },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'INVALID_WORKSPACE_MEMBER_PATH'));
});

test('Workspace analyzer rejects different Project identities at the same path', () => {
  const manifest = workspace();
  manifest.members = [
    { memberId: 'one', ref: { kind: 'project', projectId: makeProjectId('1') }, path: '.' },
    { memberId: 'two', ref: { kind: 'project', projectId: makeProjectId('2') }, path: '.' },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'DUPLICATE_WORKSPACE_PROJECT_PATH'
    && item.pointer === '/members/1/path' && item.subjectRef === 'two'));
});

test('Workspace analyzer requires one repository pin across repeated package members', () => {
  const manifest = workspace();
  const projectId = manifest.members[0]!.ref.projectId;
  manifest.members = [
    { memberId: 'one', ref: { kind: 'engineering-package', projectId, packageId: 'core', repository: { canonicalUrl: 'https://github.com/acme/app', commit: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' } }, path: '.' },
    { memberId: 'two', ref: { kind: 'engineering-package', projectId, packageId: 'web', repository: { canonicalUrl: 'https://github.com/acme/app', commit: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb' } }, path: '.' },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'WORKSPACE_REPOSITORY_PIN_CONFLICT'
    && item.pointer === '/members/1/ref/repository' && item.subjectRef === 'two'));
});


test('Workspace analyzer rejects duplicate full-Project members', () => {
  const manifest = workspace();
  const projectId = manifest.members[0]!.ref.projectId;
  manifest.members = [
    { memberId: 'full-a', ref: { kind: 'project', projectId }, path: '.' },
    { memberId: 'full-b', ref: { kind: 'project', projectId }, path: '.' },
  ];
  const result = analyzeWorkspaceManifest(manifest);
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(result.diagnostics.some((item) => item.code === 'DUPLICATE_WORKSPACE_PROJECT_MEMBER'
    && item.pointer === '/members/1' && item.subjectRef === 'full-b'));
});

test('Workspace member path Schema errors carry the declared memberId as subjectRef', () => {
  const manifest = workspace() as unknown as Record<string, unknown>;
  const member = (manifest.members as Record<string, unknown>[])[0]!;
  member.path = '';

  const result = validateWorkspaceManifest(manifest);

  assert.equal(result.ok, false);
  if (!result.ok) {
    const diagnostic = result.diagnostics.find((item) => item.pointer === '/members/0/path');
    assert.equal(diagnostic?.code, 'INVALID_WORKSPACE_SCHEMA');
    assert.equal(diagnostic?.severity, 'error');
    assert.equal(diagnostic?.subjectRef, 'kaiwu-platform');
    assert.ok(diagnostic?.remediation);
  }
});

test('Workspace member ref Schema errors stay attributed to the owning member', () => {
  const manifest = workspace() as unknown as Record<string, unknown>;
  const member = (manifest.members as Record<string, unknown>[])[0]!;
  member.ref = { kind: 'project', projectId: 'not-a-uuid', extra: true };

  const result = validateWorkspaceManifest(manifest);

  assert.equal(result.ok, false);
  if (!result.ok) {
    const affected = result.diagnostics.filter((item) => (item.pointer ?? '').startsWith('/members/0/ref'));
    assert.ok(affected.length > 0);
    assert.ok(affected.every((item) => item.code === 'INVALID_WORKSPACE_SCHEMA'));
    assert.ok(affected.every((item) => item.subjectRef === 'kaiwu-platform'));
  }
});

test('Workspace root Schema errors carry no subjectRef', () => {
  const manifest = workspace() as unknown as Record<string, unknown>;
  manifest.name = 42;

  const result = validateWorkspaceManifest(manifest);

  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.ok(result.diagnostics.length > 0);
    assert.ok(result.diagnostics.every((item) => item.pointer === '/name'));
    assert.ok(result.diagnostics.every((item) => item.subjectRef === undefined));
  }
});

test('Workspace member Schema errors never fabricate subjectRef without a usable memberId', () => {
  const withoutId = workspace() as unknown as Record<string, unknown>;
  const withoutIdMembers = withoutId.members as Record<string, unknown>[];
  withoutIdMembers[0] = { ref: withoutIdMembers[0]!.ref, path: '' };

  const missingResult = validateWorkspaceManifest(withoutId);

  assert.equal(missingResult.ok, false);
  if (!missingResult.ok) {
    assert.ok(missingResult.diagnostics.some((item) => item.pointer === '/members/0/path'));
    assert.ok(missingResult.diagnostics.every((item) => item.subjectRef === undefined));
  }

  const wrongType = workspace() as unknown as Record<string, unknown>;
  const wrongTypeMembers = wrongType.members as Record<string, unknown>[];
  wrongTypeMembers[0] = { memberId: 42, ref: wrongTypeMembers[0]!.ref, path: '' };

  const wrongTypeResult = validateWorkspaceManifest(wrongType);

  assert.equal(wrongTypeResult.ok, false);
  if (!wrongTypeResult.ok) {
    assert.ok(wrongTypeResult.diagnostics.some((item) => item.pointer === '/members/0/path'));
    assert.ok(wrongTypeResult.diagnostics.every((item) => item.subjectRef === undefined));
  }
});

test('Workspace member identity must satisfy the identifier pattern before it becomes subjectRef', () => {
  const identities: Array<[string, boolean]> = [
    ['', false],
    ['   ', false],
    ['app web', false],
    ['-app', false],
    ['app/web', false],
    ['app-web:1.0', true],
    ['kaiwu-platform', true],
  ];

  for (const [memberId, attributed] of identities) {
    const manifest = workspace() as unknown as Record<string, unknown>;
    const members = manifest.members as Record<string, unknown>[];
    members[0] = { memberId, ref: members[0]!.ref, path: '' };

    const result = validateWorkspaceManifest(manifest);

    assert.equal(result.ok, false, memberId);
    if (result.ok) continue;
    const pathDiagnostic = result.diagnostics.find((item) => item.pointer === '/members/0/path');
    assert.ok(pathDiagnostic, memberId);
    assert.equal(pathDiagnostic.subjectRef, attributed ? memberId : undefined, memberId);
    assert.ok(
      result.diagnostics.every((item) => item.subjectRef === (attributed ? memberId : undefined)),
      memberId,
    );
  }
});
