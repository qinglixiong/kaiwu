// S72 探针回填器单测：结果回收 → runtimeValues → probeProfile(runtime) → deployment.md 待回填清单
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { HOTBOX_KNOWN, probeProfile, validateNumericProfile } from '../profile-probe.mjs';
import {
  PROBE_SCHEMA, RUNTIME_MAP, QUALITATIVE_MAP, TARGET_LINES, DEPLOYMENT,
  applyProbeResults, toProbeRuntime, validMeasured, renderChecklistMarkdown,
} from '../profile-probe-apply.mjs';

const TOOLS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CLI = path.join(TOOLS, 'profile-probe-apply.mjs');
const sha = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');

const item = (key, value, measured = true, extra = {}) => ({ key, value, measured, probe: 'test', source: 'node', ts: '2026-12-24T00:00:00Z', ...extra });

test('无实测结果时 11 个 runtimeValues 全为 null，清单不猜、行号落在 17 与 89–93', async () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-probe-empty-'));
  try {
    const out = await applyProbeResults({ input: empty, root: path.resolve(TOOLS, '../../../..') });
    assert.equal(Object.keys(out.runtimeValues).length, 11);
    assert.deepEqual(Object.keys(out.runtimeValues), Object.keys(RUNTIME_MAP));
    assert.ok(Object.values(out.runtimeValues).every((v) => v === null));
    assert.deepEqual(out.profile, HOTBOX_KNOWN);
    assert.equal(out.validation.ok, true);
    assert.ok(out.checklist.length === Object.keys(RUNTIME_MAP).length + Object.keys(QUALITATIVE_MAP).length);
    assert.ok(out.checklist.every((r) => r.value === null));
    for (const row of out.checklist) for (const line of row.lines) assert.ok(TARGET_LINES.includes(line), `非法行号 ${line}`);
    assert.match(out.checklistMarkdown, /\| 字段 \| 实测值 \| deployment\.md 行号 \|/);
    assert.ok(out.checklistMarkdown.includes('17, 90'));
    const recomputed = await probeProfile(out.runtime, HOTBOX_KNOWN);
    assert.deepEqual(recomputed, out.profile);
  } finally {
    fs.rmSync(empty, { recursive: true, force: true });
  }
});

test('实测值回填、类型/measured 守卫、多源优先级与冲突如实记录', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-probe-results-'));
  const deploymentBefore = sha(DEPLOYMENT);
  try {
    fs.writeFileSync(path.join(dir, 'node.json'), JSON.stringify({
      schema: PROBE_SCHEMA, probe: 'node',
      items: [
        item('probeOutboundHttp', true), item('measureMemoryMb', 128),
        item('measureCpuMs', 30000), item('measureWallClockSec', 900),
        item('measureArtifactBytes', 1048576), item('measureOutboundConcurrency', 6),
        item('measureSubrequests', 50), item('measureKvMaxChars', 65535),
        item('measureKvMaxBytes', 65535), item('probeWebsocket', true),
        item('probeScheduler', false), item('npmDeps', false),
        item('measureMemoryMb', 'unknown', true, { source: 'browser' }),
        item('measureCpuMs', 999, false, { source: 'browser' }),
        item('measureSubrequests', 50, true, { source: 'browser' }),
      ],
    }));
    fs.writeFileSync(path.join(dir, 'php.json'), JSON.stringify({
      schema: PROBE_SCHEMA, probe: 'php',
      items: [item('measureMemoryMb', 64, true, { source: 'php' }), item('probeOutboundHttp', false, true, { source: 'php' })],
    }));
    fs.writeFileSync(path.join(dir, 'junk.json'), JSON.stringify({ schema: 'other/1', items: [] }));
    const out = await applyProbeResults({ input: dir });
    assert.equal(out.runtimeValues.probeOutboundHttp, true);
    assert.equal(out.runtimeValues.measureMemoryMb, 128);
    assert.equal(out.runtimeValues.measureCpuMs, 30000);
    assert.equal(out.runtimeValues.measureWallClockSec, 900);
    assert.equal(out.runtimeValues.measureArtifactBytes, 1048576);
    assert.equal(out.runtimeValues.measureOutboundConcurrency, 6);
    assert.equal(out.runtimeValues.measureSubrequests, 50);
    assert.equal(out.runtimeValues.measureKvMaxChars, 65535);
    assert.equal(out.runtimeValues.measureKvMaxBytes, 65535);
    assert.equal(out.runtimeValues.probeWebsocket, true);
    assert.equal(out.runtimeValues.probeScheduler, false);
    assert.equal(validMeasured('measureMemoryMb', 'unknown', true), null);
    assert.equal(validMeasured('measureCpuMs', 999, false), null);
    assert.equal(out.conflicts.length, 2); // memoryMb / outbound 多源冲突如实列出，不平均
    assert.equal(out.warnings.length, 1);
    const profile = await probeProfile(toProbeRuntime(out.runtimeValues), HOTBOX_KNOWN);
    assert.deepEqual(profile, out.profile);
    assert.equal(profile['compute.memoryMb'], 128);
    assert.equal(profile['network.outbound'], true);
    assert.equal(profile['storage.itemMaxBytes'], 65535);
    assert.equal(profile['compute.background'], false);
    assert.equal(validateNumericProfile(profile).ok, true);
    const npmRow = out.checklist.find((r) => r.field === 'npm 依赖可用性');
    assert.equal(npmRow.value, false);
    assert.deepEqual(npmRow.lines, [17]);
    assert.equal(sha(DEPLOYMENT), deploymentBefore, 'deployment.md 不得被修改');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('CLI 输出 JSON 与待回填清单，拒绝写 deployment.md', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-probe-cli-'));
  const deploymentBefore = sha(DEPLOYMENT);
  try {
    const results = path.join(dir, 'results');
    fs.mkdirSync(results);
    fs.writeFileSync(path.join(results, 'node.json'), JSON.stringify({
      schema: PROBE_SCHEMA,
      items: [item('probeOutboundHttp', true), item('measureMemoryMb', 128)],
    }));
    const out = path.join(dir, 'runtimeValues.json');
    const checklist = path.join(dir, '待回填清单.md');
    const r = spawnSync(process.execPath, [CLI, '--input', results, '--out', out, '--checklist', checklist], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    const data = JSON.parse(fs.readFileSync(out, 'utf8'));
    assert.equal(data.runtimeValues.probeOutboundHttp, true);
    assert.equal(data.runtimeValues.measureMemoryMb, 128);
    assert.equal(data.runtimeValues.measureCpuMs, null);
    const md = fs.readFileSync(checklist, 'utf8');
    assert.match(md, /\| network\.outbound \| true \| 17, 90 \|/);
    assert.match(md, /\| compute\.memoryMb \| 128 \| 17, 93 \|/);
    assert.match(md, /\| compute\.cpuMs \| null \| 17, 93 \|/);
    const forbid = spawnSync(process.execPath, [CLI, '--input', results, '--checklist', DEPLOYMENT], { encoding: 'utf8' });
    assert.equal(forbid.status, 1);
    assert.match(forbid.stderr, /禁止写入 deployment\.md/);
    assert.equal(sha(DEPLOYMENT), deploymentBefore);
    const bad = spawnSync(process.execPath, [CLI, '--input', results, '--out', DEPLOYMENT], { encoding: 'utf8' });
    assert.equal(bad.status, 1);
    assert.equal(sha(DEPLOYMENT), deploymentBefore);
    assert.equal(renderChecklistMarkdown([], { validation: { ok: true } }).includes('未测保持'), true);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
