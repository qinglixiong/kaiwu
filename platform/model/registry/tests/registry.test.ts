import test from 'node:test';
import assert from 'node:assert/strict';
import { projectRealizationsToPsm, parseSpecRefKey } from '../index.ts';
import type { ModelRealizationEntry } from '../index.ts';
import { specNode, validateModelGraph } from '../../shared/index.ts';
import type { ModelNode } from '../../shared/index.ts';

function entry(id: string, slot: string, status: 'available' | 'reserved'): ModelRealizationEntry {
  return {
    id,
    slot,
    status,
    implements: [`backend/StorageAdapterSpec/${id}`],
    entrypoint: `platform/backend/adapters/${id}/index.ts`,
    summary: `${id} 存储实现`,
  };
}

test('projectRealizationsToPsm projects co-located realizations as PSM nodes with implements-only cross-layer edges', () => {
  const items = [
    { ownerPackage: 'storage-adapters', entry: entry('file-store', 'storage', 'available') },
    { ownerPackage: 'storage-adapters', entry: entry('cloud-store', 'storage', 'reserved') },
  ];
  const psm = projectRealizationsToPsm(items);
  assert.equal(psm.nodes.length, 2);
  assert.equal(psm.edges.length, 2);
  for (const n of psm.nodes) {
    assert.equal(n.meta.layer, 'realization');
    assert.equal(n.meta.ref.group, 'backend');
    assert.match(n.meta.ref.kind, /^[A-Z][A-Za-z0-9]*$/);
    assert.match(n.meta.ref.name, /^[a-z0-9][a-z0-9._-]*$/);
  }
  for (const e of psm.edges) assert.equal(e.relation, 'implements');
});

test('PSM projection passes strict validateModelGraph closure and layer invariants against declared PIM specs', () => {
  const items = [
    { ownerPackage: 'storage-adapters', entry: entry('file-store', 'storage', 'available') },
    { ownerPackage: 'storage-adapters', entry: entry('cloud-store', 'storage', 'reserved') },
  ];
  const psm = projectRealizationsToPsm(items);
  const specs = items.map(({ entry: e }) => parseSpecRefKey(e.implements[0] ?? ''));
  const uniqueSpecs = [...new Map(specs.map((s) => [`${s.group}/${s.kind}/${s.name}`, s])).values()];
  const pimNodes: ModelNode<Record<string, string>>[] = uniqueSpecs.map((ref) =>
    specNode(
      {
        ref,
        label: ref.name,
        summary: '存储适配器规范',
        businessMeaning: '数据保存到哪里',
        useWhen: '选择数据库或文件存储时',
        source: { path: 'platform/model/backend/storage.ts' },
      },
      {},
    ),
  );
  const graph = { nodes: [...pimNodes, ...psm.nodes], edges: [...psm.edges] };
  const diagnostics = validateModelGraph(graph, { strictReferences: true }).filter((d) => d.severity === 'error');
  assert.deepEqual(diagnostics, []);
});
