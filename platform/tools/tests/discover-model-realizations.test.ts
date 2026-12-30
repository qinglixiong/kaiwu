import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectRealizationCatalog } from '../discover-model-realizations.ts';
import { buildRealizationCatalog } from '../../public/contracts/model-system/src/index.ts';
import { buildPlatformModelGraph } from '../../model/graph.ts';
import { modelRefKey, validateModelGraph } from '../../model/shared/index.ts';
import { projectRealizationsToPsm } from '../../model/registry/index.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

function writeDoc(root: string, rel: string, doc: unknown): void {
  const dir = path.join(root, rel);
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, 'realizations.json'), JSON.stringify(doc), 'utf8');
}

function doc(pkg: string, id: string, slot = 'storage', status: 'available' | 'reserved' = 'available') {
  return {
    schema: 'kaiwu.realizations/1',
    package: pkg,
    realizations: [
      {
        id,
        slot,
        status,
        implements: [`backend/StorageAdapterSpec/${id}`],
        entrypoint: `${relEntry(pkg, id)}`,
        summary: `${id} storage`,
      },
    ],
  };
}

function relEntry(pkg: string, id: string): string {
  return `platform/backend/adapters/${pkg}/index.ts`;
}

test('collectRealizationCatalog discovers co-located manifests across folders, sorts deterministically, includes reserved as reserved', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'kaiwu-realizations-'));
  try {
    writeDoc(tmp, 'platform/backend/adapters/sqlite', doc('sqlite-store', 'sqlite-store'));
    writeDoc(tmp, 'platform/backend/adapters/cloud', doc('cloud-store', 'cloud-store', 'storage', 'reserved'));
    writeDoc(tmp, 'platform/fixtures/demo', doc('fixture-pkg', 'fixture-item'));
    const cat = collectRealizationCatalog(tmp);
    assert.equal(cat.schema, 'kaiwu.realization-catalog/1');
    assert.deepEqual(cat.items.map((i) => i.realization.id), ['cloud-store', 'sqlite-store']);
    assert.equal(cat.items[0]?.realization.status, 'reserved');
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('collectRealizationCatalog rejects cross-package slot id collisions instead of silently overwriting', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'kaiwu-realizations-'));
  try {
    writeDoc(tmp, 'platform/a', doc('pkg-a', 'shared-id'));
    writeDoc(tmp, 'platform/b', doc('pkg-b', 'shared-id'));
    assert.throws(() => collectRealizationCatalog(tmp), /Duplicate realization id/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test('real repository co-located realizations cover all 8 target dimensions and bind real PIM specs and entrypoints', () => {
  const catalog = collectRealizationCatalog(REPO_ROOT);
  assert.ok(catalog.items.length >= 20, `expected at least 20 realizations, got ${catalog.items.length}`);
  const slots = new Set(catalog.items.map((i) => i.realization.slot));
  for (const dim of ['framework', 'renderMode', 'storage', 'deployTarget', 'host', 'client', 'shellAdapter', 'buildPreset']) {
    assert.ok(slots.has(dim), `missing slot ${dim}`);
  }

  const graph = buildPlatformModelGraph(REPO_ROOT);
  const specKeys = new Set(graph.nodes.filter((n) => n.meta.layer === 'specification').map((n) => modelRefKey(n.meta.ref)));
  for (const item of catalog.items) {
    for (const ref of item.realization.implements) {
      assert.ok(specKeys.has(ref), `${item.realization.slot}:${item.realization.id} dangling implements ${ref}`);
    }
    assert.ok(item.realization.entrypoint.endsWith('.ts'), item.realization.entrypoint);
    assert.ok(existsSync(path.join(REPO_ROOT, item.realization.entrypoint)), `entrypoint missing: ${item.realization.entrypoint}`);
  }

  const built = buildRealizationCatalog(catalog.items.map((i) => ({
    schema: 'kaiwu.realizations/1',
    package: i.ownerPackage,
    realizations: [i.realization],
  })));
  assert.equal(built.ok, true, built.errors.join('; '));

  // PSM projection of real declarations merges cleanly with PIM specs and validates strict closure.
  const projection = projectRealizationsToPsm(catalog.items.map((i) => ({ ownerPackage: i.ownerPackage, entry: i.realization })));
  assert.equal(projection.nodes.length, catalog.items.length);
  assert.equal(projection.edges.length, catalog.items.reduce((n, i) => n + i.realization.implements.length, 0));
  const pimOnly = graph.nodes.filter((n) => n.meta.layer === 'specification');
  const diagnostics = validateModelGraph(
    { nodes: [...pimOnly, ...projection.nodes], edges: projection.edges },
    { strictReferences: true },
  ).filter((d) => d.severity === 'error');
  assert.deepEqual(diagnostics, []);
});
