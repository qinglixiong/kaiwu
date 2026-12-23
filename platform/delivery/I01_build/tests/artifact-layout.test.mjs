/**
 * I01 产物分段布局测试：拓扑 → 分段封闭枚举、配对方式、计划校验。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SEGMENT_KINDS,
  TOPOLOGY_IDS,
  TOPOLOGY_ARTIFACT_LAYOUTS,
  artifactLayoutFor,
  validateArtifactPlan,
} from '../src/artifact-layout.mjs';

test('五种拓扑全部登记，分段类型封闭', () => {
  assert.deepEqual(TOPOLOGY_IDS, ['client-only', 'function', 'edge-function', 'full-integrated', 'full-separated']);
  assert.ok(SEGMENT_KINDS.includes('static'));
  for (const layout of Object.values(TOPOLOGY_ARTIFACT_LAYOUTS)) {
    for (const seg of layout.segments) {
      assert.ok(SEGMENT_KINDS.includes(seg.kind), `分段类型未登记：${seg.kind}`);
    }
  }
});

test('full-separated 拆为 web 静态产物 + api 常驻服务两段，跨域配对', () => {
  const layout = artifactLayoutFor('full-separated');
  assert.equal(layout.frontendPairing, 'separate');
  assert.deepEqual(layout.segments.map((s) => s.id), ['web', 'api']);
  assert.equal(layout.segments[0].kind, 'static');
  assert.equal(layout.segments[1].kind, 'server');
});

test('full-integrated 单段同源打包；client-only 仅静态产物', () => {
  const integrated = artifactLayoutFor('full-integrated');
  assert.equal(integrated.frontendPairing, 'same-origin');
  assert.deepEqual(integrated.segments.map((s) => s.id), ['server']);
  const client = artifactLayoutFor('client-only');
  assert.equal(client.frontendPairing, 'none');
  assert.deepEqual(client.segments.map((s) => s.id), ['web']);
});

test('未知拓扑取布局抛 TypeError', () => {
  assert.throws(() => artifactLayoutFor('monolith'), /未知拓扑/);
});

test('计划校验：合法 full-separated 计划通过；缺 api 段 / 多余段 / 错类型拒绝', () => {
  const ok = validateArtifactPlan({
    topology: 'full-separated',
    segments: [
      { id: 'web', kind: 'static' },
      { id: 'api', kind: 'server' },
    ],
  });
  assert.equal(ok.ok, true, ok.errors.join('; '));

  const missingApi = validateArtifactPlan({
    topology: 'full-separated',
    segments: [{ id: 'web', kind: 'static' }],
  });
  assert.equal(missingApi.ok, false);
  assert.ok(missingApi.errors.some((e) => e.includes('缺分段 api')));

  const extra = validateArtifactPlan({
    topology: 'full-separated',
    segments: [
      { id: 'web', kind: 'static' },
      { id: 'api', kind: 'server' },
      { id: 'admin', kind: 'server' },
    ],
  });
  assert.equal(extra.ok, false);
  assert.ok(extra.errors.some((e) => e.includes('admin')));

  const wrongKind = validateArtifactPlan({
    topology: 'full-separated',
    segments: [
      { id: 'web', kind: 'server' },
      { id: 'api', kind: 'server' },
    ],
  });
  assert.equal(wrongKind.ok, false);
  assert.ok(wrongKind.errors.some((e) => e.includes('web') && e.includes('static')));
});

test('未知拓扑 / 非对象计划拒绝', () => {
  assert.equal(validateArtifactPlan({ topology: 'x', segments: [] }).ok, false);
  assert.equal(validateArtifactPlan(null).ok, false);
});
