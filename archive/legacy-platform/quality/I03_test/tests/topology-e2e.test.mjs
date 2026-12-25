/**
 * I03 拓扑端到端（纯脚本，无 DOM、不连真实云）：
 *  - full-separated / full-integrated：跨域配对 vs 同源配对，CORS 衔接判定；
 *  - client-only：无服务端进程，不装配应用根；
 *  - serverless / 静态：载体 × 适配器兼容性判定与部署特性矩阵记录对账（不手写形态绑定）。
 * 口径唯一源：host/C05 deployment.mjs 拓扑画像；governance/J02_docs/部署特性矩阵.json。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  TOPOLOGY_PROFILES,
  topologyFor,
  resolveAssemblyTopology,
} from '#c05';
import { compatibilityFor, REPO_ROOT, MATRIX_REL } from '../../../governance/J03_rules/门禁/检查部署特性矩阵.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const matrixPath = path.join(REPO_ROOT, MATRIX_REL);

function readMatrix() {
  return JSON.parse(fs.readFileSync(matrixPath, 'utf8'));
}

test('full-separated 跨域配对：两段产物 + CORS；full-integrated 同源单包', () => {
  const separated = topologyFor('full-separated');
  assert.equal(separated.hasServer, true);
  assert.equal(separated.frontendPairing, 'separate');
  assert.equal(separated.serverKind, 'always-on');
  assert.equal(resolveAssemblyTopology('separated').cors, true);

  const integrated = topologyFor('full-integrated');
  assert.equal(integrated.frontendPairing, 'same-origin');
  assert.equal(resolveAssemblyTopology('integrated').cors, false);

  /* 装配别名与拓扑画像一一对应，不存在第三套口径 */
  assert.equal(resolveAssemblyTopology('separated').id, 'full-separated');
  assert.equal(resolveAssemblyTopology('integrated').id, 'full-integrated');
});

test('client-only 无服务端：不装配应用根，无后端配对', () => {
  const client = topologyFor('client-only');
  assert.equal(client.hasServer, false);
  assert.equal(client.serverKind, 'none');
  assert.equal(client.frontendPairing, 'none');
});

test('function / edge-function 均为跨域请求级入口，与常驻服务端区分', () => {
  for (const id of ['function', 'edge-function']) {
    const profile = topologyFor(id);
    assert.equal(profile.hasServer, true);
    assert.equal(profile.serverKind, 'request-scoped');
    assert.equal(profile.frontendPairing, 'separate');
  }
  assert.equal(TOPOLOGY_PROFILES['full-separated'].serverKind, 'always-on');
});

test('部署特性矩阵：实例兼容性记录与门禁判定规则对账一致', () => {
  const matrix = readMatrix();
  const forms = new Map(matrix.hostingForms.map((f) => [f.id, f]));
  const adapters = new Map(matrix.adapters.map((a) => [a.id, a]));

  for (const row of matrix.compatibility.instanceCompatibility) {
    const form = forms.get(row.form);
    const adapter = adapters.get(row.adapter);
    assert.ok(form, `矩阵内未知载体：${row.form}`);
    assert.ok(adapter, `矩阵内未知适配器：${row.adapter}`);
    const expected = compatibilityFor(form.provides, adapter.requires);
    assert.equal(row.verdict, expected, `${row.form} × ${row.adapter} 判定应为 ${expected}`);
  }

  /* 样例：静态托管禁本地 SQLite/文件库；内存假面兼容静态端 */
  const staticForm = forms.get('static');
  assert.equal(compatibilityFor(staticForm.provides, adapters.get('sqlite').requires), 'incompatible');
  assert.equal(compatibilityFor(staticForm.provides, adapters.get('memory').requires), 'compatible');
});

test('拓扑轴五项与部署特性矩阵 topologies 登记一致', () => {
  const matrix = readMatrix();
  const matrixIds = matrix.topologies.map((t) => t.id).sort();
  assert.deepEqual(matrixIds, [...Object.keys(TOPOLOGY_PROFILES)].sort());
  for (const t of matrix.topologies) {
    const profile = topologyFor(t.id);
    assert.equal(t.hasServer, profile.hasServer);
    assert.equal(t.frontendPairing, profile.frontendPairing);
  }
});
