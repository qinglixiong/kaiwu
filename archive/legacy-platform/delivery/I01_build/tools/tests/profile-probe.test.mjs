import test from 'node:test';
import assert from 'node:assert/strict';
import { HOTBOX_KNOWN, probeProfile, validateNumericProfile, probeRows, NUMERIC_FIELDS } from '../profile-probe.mjs';

test('Capability Profile 数值化：热铁盒已知 KV 65535 字符/WebSocket/其余 null 不猜', () => {
  assert.equal(HOTBOX_KNOWN['storage.itemMaxChars'], 65535);
  assert.equal(HOTBOX_KNOWN['realtime.duplex'], 'server-duplex');
  assert.equal(HOTBOX_KNOWN['network.outbound'], null);
  assert.equal(HOTBOX_KNOWN['compute.memoryMb'], null);
  const v = validateNumericProfile(HOTBOX_KNOWN); assert.equal(v.ok, true, JSON.stringify(v.errors));
  assert.ok(!JSON.stringify(HOTBOX_KNOWN).toLowerCase().includes('unknown'));
  for (const k of NUMERIC_FIELDS) assert.ok(k in HOTBOX_KNOWN, `缺数值字段 ${k}`);
});

test('探针实测回填：注入 mock runtime 得数字；未实现/失败写 null；拒绝文字 unknown', async () => {
  const runtime = {
    measureMemoryMb: async () => 128, measureCpuMs: async () => 30000, measureWallClockSec: async () => 900, measureArtifactBytes: async () => 1048576,
    probeOutboundHttp: async () => true, measureOutboundConcurrency: async () => 6, measureSubrequests: async () => 50,
    measureKvMaxChars: async () => 65535, measureKvMaxBytes: async () => 65535, probeWebsocket: async () => true, probeScheduler: async () => false,
  };
  const p = await probeProfile(runtime, HOTBOX_KNOWN);
  assert.equal(p['compute.memoryMb'], 128);
  assert.equal(p['compute.cpuMs'], 30000);
  assert.equal(p['compute.wallClockSec'], 900);
  assert.equal(p['artifact.maxBytes'], 1048576);
  assert.equal(p['network.outbound'], true);
  assert.equal(p['network.outboundConcurrency'], 6);
  assert.equal(p['network.subrequests'], 50);
  assert.equal(p['storage.itemMaxBytes'], 65535);
  assert.equal(p['compute.background'], false);
  assert.equal(validateNumericProfile(p).ok, true);
  const failing = { measureMemoryMb: async () => { throw new Error('x'); }, measureCpuMs: async () => 'bad', probeOutboundHttp: async () => 'yes' };
  const q = await probeProfile(failing, HOTBOX_KNOWN);
  assert.equal(q['compute.memoryMb'], null);
  assert.equal(q['compute.cpuMs'], null);
  assert.equal(q['network.outbound'], null);
  const bad = validateNumericProfile({ ...HOTBOX_KNOWN, 'compute.memoryMb': 'unknown' });
  assert.equal(bad.ok, false);
  assert.equal(probeRows(p).length, 11);
});
