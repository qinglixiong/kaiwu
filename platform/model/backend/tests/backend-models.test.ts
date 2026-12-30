import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { modelRef, targetsOf, validateModelGraph } from '../../shared/index.ts';
import { STORAGE_PORT_ID } from '../../../public/contracts/storage-port/src/port.ts';
import { loadBackendModelFragment } from '../load.ts';
import type { StorageAdapterModel } from '../types.ts';
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

test('D3 后端模型片段严格闭合零错误，SourceRef 全部真实存在', () => {
  const fragment = loadBackendModelFragment(repoRoot);
  assert.deepEqual(validateModelGraph({ nodes: fragment.nodes, edges: fragment.edges }), []);
  for (const n of fragment.nodes) {
    assert.equal(n.meta.ref.group, 'backend');
    assert.equal(fs.existsSync(path.join(repoRoot, n.meta.source.path)), true, `缺失来源：${n.meta.source.path}`);
  }
});

test('D3 存储端口与三个存储适配器：方法从契约抽取，机制由源码依赖判定，implements 边连通', () => {
  const fragment = loadBackendModelFragment(repoRoot);
  const graph = { nodes: fragment.nodes, edges: fragment.edges };
  const port = fragment.nodes.find((n) => n.meta.ref.kind === 'Port' && n.meta.ref.name === STORAGE_PORT_ID)?.model as { methods: string[] };
  for (const m of ['list', 'get', 'save', 'remove']) assert.ok(port.methods.includes(m), `端口缺少方法 ${m}`);

  const adapters = fragment.nodes.filter((n) => n.meta.ref.kind === 'StorageAdapter');
  assert.deepEqual(adapters.map((a) => a.meta.ref.name).sort(), ['file-store', 'sqlite-store', 'web-store']);
  for (const a of adapters) {
    const m = a.model as StorageAdapterModel;
    if (m.adapterId === 'sqlite-store') assert.equal(m.mechanism, 'sqlite');
    if (m.adapterId === 'file-store') assert.equal(m.mechanism, 'filesystem');
    if (m.adapterId === 'web-store') assert.equal(m.mechanism, 'web-storage');
    const impl = targetsOf(graph, modelRef('backend', 'StorageAdapter', m.adapterId), 'implements').map((t) => t.meta.ref.name);
    assert.deepEqual(impl, [STORAGE_PORT_ID]);
  }
});

test('D3 结构位留全：目标架构 §6 六个能力端口位为 reserved，AccessControl 本地模式可用 / RBAC 预留', () => {
  const fragment = loadBackendModelFragment(repoRoot);
  const reservedPorts = fragment.nodes.filter((n) => n.meta.ref.kind === 'Port' && n.meta.status === 'reserved').map((n) => n.meta.ref.name).sort();
  assert.deepEqual(reservedPorts, ['ai-model', 'email', 'identity', 'object-storage', 'payment', 'queue']);

  const acLocal = fragment.nodes.find((n) => n.meta.ref.kind === 'AccessControl' && n.meta.ref.name === 'local-anonymous');
  const acRbac = fragment.nodes.find((n) => n.meta.ref.kind === 'AccessControl' && n.meta.ref.name === 'rbac');
  assert.equal(acLocal?.meta.status, 'available');
  assert.equal(acRbac?.meta.status, 'reserved');
});

test('D3 HTTP 接口与宿主能力模型：路由对来自宿主路由源码、能力键来自真实清单', () => {
  const fragment = loadBackendModelFragment(repoRoot);
  const api = fragment.nodes.find((n) => n.meta.ref.kind === 'HttpApi')?.model as { routes: { method: string; path: string }[] };
  assert.ok(api.routes.some((r) => r.method === 'GET' && r.path === '/api/data'));
  assert.ok(api.routes.every((r) => r.path.startsWith('/')));
  assert.ok(api.routes.some((r) => r.path === '/favicon.ico'));

  const hc = fragment.nodes.find((n) => n.meta.ref.kind === 'HostCapability')?.model as { capabilityKeys: string[]; constraintCount: number };
  assert.ok(hc.capabilityKeys.includes('compute.cpuMillis'));
  assert.ok(hc.constraintCount > 0);
});