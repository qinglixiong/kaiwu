import test from 'node:test';
import assert from 'node:assert/strict';
import { generateUuidV7 } from '../src/node/identity.ts';
import { validateProjectManifest } from '../src/core/validate.ts';
import { validateWorkspaceManifest } from '../src/core/workspace-manifest.ts';

const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('generateUuidV7 encodes the timestamp, version and variant deterministically', () => {
  const now = 0x018f3a1b2c3d;
  const random = new Uint8Array(16).fill(0xff);
  const id = generateUuidV7({ now, random: () => random });
  assert.equal(id, ['018f3a1b', '2c3d', '7fff', 'bfff', 'ffffffffffff'].join('-'));
  assert.match(id, UUID_V7_PATTERN);
  const timestamp = Number.parseInt(id.replaceAll('-', '').slice(0, 12), 16);
  assert.equal(timestamp, now);
});

test('generateUuidV7 produces unique, schema-valid identifiers across calls', () => {
  const ids = new Set<string>();
  for (let index = 0; index < 2000; index += 1) {
    const id = generateUuidV7();
    assert.match(id, UUID_V7_PATTERN);
    assert.equal(ids.has(id), false);
    ids.add(id);
  }
  assert.equal(ids.size, 2000);
});

test('generated IDs satisfy the shared Project and Workspace identity schemas', () => {
  const project = validateProjectManifest({
    schema: 'kaiwu.project/1',
    projectId: generateUuidV7(),
    name: 'Identity probe',
    kind: 'application',
    modules: [],
    packages: [],
    locations: [],
    sourcePolicy: { languages: [] },
    profileRefs: [],
    targetRefs: [],
    projectContracts: [],
    capabilityRefs: [],
    assetRefs: [],
    commands: [],
    environment: [],
    instructionRefs: [],
  });
  assert.equal(project.ok, true);

  const workspace = validateWorkspaceManifest({
    schema: 'kaiwu.workspace/1',
    workspaceId: generateUuidV7(),
    name: 'Identity probe workspace',
    members: [{
      memberId: 'probe',
      ref: { kind: 'project', projectId: generateUuidV7() },
      path: 'projects/probe',
    }],
  });
  assert.equal(workspace.ok, true);
});

test('generateUuidV7 rejects out-of-range timestamps and malformed random sources', () => {
  assert.throws(() => generateUuidV7({ now: -1 }), /timestamp/);
  assert.throws(() => generateUuidV7({ now: 2 ** 48 }), /timestamp/);
  assert.throws(() => generateUuidV7({ now: 1.5 }), /timestamp/);
  assert.throws(() => generateUuidV7({ random: () => new Uint8Array(15) }), /16 bytes/);
});
