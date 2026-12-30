import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { collectRealizationCatalog } from '../discover-model-realizations.ts';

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
