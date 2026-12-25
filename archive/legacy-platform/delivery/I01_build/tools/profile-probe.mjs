#!/usr/bin/env node
// S72 profile-probe：Capability Profile 探针（数值字段实测回填；未测=null，不写 unknown/不猜）
// 正本：runtime-portability.md §4.4；deployment.md 画像数值化
import { fileURLToPath } from 'node:url';
import path from 'node:path';

export const NUMERIC_FIELDS = ['compute.cpuMs', 'compute.memoryMb', 'compute.wallClockSec', 'artifact.maxBytes', 'network.outboundConcurrency', 'network.subrequests', 'storage.quota', 'storage.itemMaxBytes'];
export const PROBE_IDS = ['memoryMb', 'cpuMs', 'wallClockSec', 'artifactMaxBytes', 'outboundHttp', 'outboundConcurrency', 'subrequests', 'kvMaxChars', 'kvMaxBytes', 'websocket', 'scheduler'];

/** 热铁盒已核实事实：KV 单值 ≤ 65535 字符（UTF-8 字节待实测）；FAQ 支持 WebSocket（服务端承载③类）；其余待探针，不猜。 */
export const HOTBOX_KNOWN = {
  'compute.memoryMb': null,
  'compute.cpuMs': null,
  'compute.wallClockSec': null,
  'artifact.maxBytes': null,
  'network.outbound': null,
  'network.inbound': true,
  'network.outboundConcurrency': null,
  'network.subrequests': null,
  'storage.persistent': false,
  'storage.quota': null,
  'storage.itemMaxBytes': null,
  'storage.itemMaxChars': 65535,
  'realtime.duplex': 'server-duplex',
  secrets: true,
  'compute.background': null,
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null);
const bool = (v) => (typeof v === 'boolean' ? v : null);

/** 对注入的运行时执行探针；任一探针失败/未实现记 null（不抛、不猜）。 */
export async function probeProfile(runtime = {}, base = {}) {
  const out = { ...base };
  const call = async (name) => { if (typeof runtime[name] !== 'function') return null; try { return await runtime[name](); } catch { return null; } };
  const memory = num(await call('measureMemoryMb')); if (memory !== null) out['compute.memoryMb'] = memory;
  const cpu = num(await call('measureCpuMs')); if (cpu !== null) out['compute.cpuMs'] = cpu;
  const wall = num(await call('measureWallClockSec')); if (wall !== null) out['compute.wallClockSec'] = wall;
  const artifact = num(await call('measureArtifactBytes')); if (artifact !== null) out['artifact.maxBytes'] = artifact;
  const outbound = bool(await call('probeOutboundHttp')); if (outbound !== null) out['network.outbound'] = outbound;
  const conc = num(await call('measureOutboundConcurrency')); if (conc !== null) out['network.outboundConcurrency'] = conc;
  const subs = num(await call('measureSubrequests')); if (subs !== null) out['network.subrequests'] = subs;
  const kvChars = num(await call('measureKvMaxChars')); const kvBytes = num(await call('measureKvMaxBytes'));
  if (kvChars !== null) out['storage.itemMaxChars'] = kvChars;
  if (kvBytes !== null) out['storage.itemMaxBytes'] = kvBytes;
  const ws = bool(await call('probeWebsocket')); if (ws !== null) out['realtime.duplex'] = ws ? 'server-duplex' : 'none';
  const sched = bool(await call('probeScheduler')); if (sched !== null) out['compute.background'] = sched;
  return out;
}

/** 校验：数值字段只能 number|null，布尔只能 boolean|null，禁止文字 unknown。 */
export function validateNumericProfile(profile) {
  const errors = [];
  for (const k of NUMERIC_FIELDS) if (k in profile && profile[k] !== null && typeof profile[k] !== 'number') errors.push(`${k} 必须为数字或 null（当前 ${JSON.stringify(profile[k])}）`);
  for (const [k, v] of Object.entries(profile)) if (typeof v === 'string' && v.toLowerCase() === 'unknown') errors.push(`${k} 不允许文字 unknown（未测用 null）`);
  return { ok: errors.length === 0, errors };
}

export function probeRows(profile) {
  return PROBE_IDS.map((id) => ({ id, value: profile[id] ?? null }));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const profile = await probeProfile(globalThis.__KAIWU_PROBE_RUNTIME__ || {}, HOTBOX_KNOWN);
  console.log(JSON.stringify({ profile, validation: validateNumericProfile(profile), note: '热铁盒未知项需在真实宿主注入 runtime 探针实测；未测保持 null' }, null, 2));
}
