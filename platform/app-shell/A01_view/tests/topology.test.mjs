import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveShellTopology, SHELL_TOPOLOGIES } from '../src/topology.mjs';

test('缺省拓扑归为 full-integrated：同源假设、默认 /api、same-origin 凭证', () => {
  const policy = resolveShellTopology({});
  assert.deepEqual(policy, {
    topology: 'full-integrated',
    pairing: 'same-origin',
    apiBase: '/api',
    credentialsPolicy: 'same-origin',
    sameOriginAssumption: true,
  });
});

test('full-integrated 显式声明：可覆盖同源 API base，仍保持 same-origin 凭证假设', () => {
  const policy = resolveShellTopology({ topology: 'full-integrated', apiBase: '/backend' });
  assert.equal(policy.pairing, 'same-origin');
  assert.equal(policy.apiBase, '/backend');
  assert.equal(policy.credentialsPolicy, 'same-origin');
  assert.equal(policy.sameOriginAssumption, true);
});

test('full-separated：分离配对、不做同源假设、跨域凭证 include、API base 透传', () => {
  const policy = resolveShellTopology({ topology: 'full-separated', apiBase: 'https://api.example.test' });
  assert.equal(policy.pairing, 'separate');
  assert.equal(policy.apiBase, 'https://api.example.test');
  assert.equal(policy.credentialsPolicy, 'include');
  assert.equal(policy.sameOriginAssumption, false);
});

test('分离拓扑（full-separated / function / edge-function）缺 apiBase 显式拒绝，不猜同源', () => {
  for (const topology of ['full-separated', 'function', 'edge-function']) {
    assert.throws(() => resolveShellTopology({ topology }), /apiBase/);
  }
});

test('function / edge-function 显式 apiBase 后按分离配对携带凭证', () => {
  for (const topology of ['function', 'edge-function']) {
    const policy = resolveShellTopology({ topology, apiBase: 'https://fn.example.test' });
    assert.equal(policy.pairing, 'separate');
    assert.equal(policy.credentialsPolicy, 'include');
    assert.equal(policy.sameOriginAssumption, false);
  }
});

test('client-only：无前端产物配对，不假设同源、不携带凭证、无 API base', () => {
  const policy = resolveShellTopology({ topology: 'client-only' });
  assert.equal(policy.pairing, 'none');
  assert.equal(policy.apiBase, '');
  assert.equal(policy.credentialsPolicy, 'omit');
  assert.equal(policy.sameOriginAssumption, false);
});

test('未登记的拓扑值拒绝（unknown 不猜）', () => {
  assert.throws(() => resolveShellTopology({ topology: 'distributed' }), /未知运行拓扑/);
  assert.ok(SHELL_TOPOLOGIES.includes('full-integrated'));
});
