#!/usr/bin/env node
// S72 探针回填器：回收 .local/probe/results/*.json → 产出可直接注入 probeProfile(runtime) 的 runtimeValues，
// 并生成 deployment.md（第 17 与 89–93 行）待回填字段清单（字段→实测值→行号）。
// 纪律：未测保持 null，不猜、不填 unknown；只读 deployment.md，不修改任何正式文件、不执行上传/部署。
// 用法：node platform/delivery/I01_build/tools/profile-probe-apply.mjs [--input <dir|file>] [--out <json>] [--checklist <md>]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { probeProfile, validateNumericProfile, HOTBOX_KNOWN } from './profile-probe.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, '../../../..');
export const DEPLOYMENT = path.join(REPO_ROOT, 'platform/contracts/D08_port/contracts/deployment.md');
export const PROBE_SCHEMA = 'kaiwu.hotbox-probe/1';
export const TARGET_LINES = [17, 89, 90, 91, 92, 93];
const SOURCE_PRIORITY = { node: 0, php: 1, browser: 2 };

/** 11 个 runtime 探针方法 → Capability Profile 字段 / 类型 / 单位 / deployment.md 行号 */
export const RUNTIME_MAP = {
  probeOutboundHttp: { field: 'network.outbound', type: 'boolean', unit: '布尔', lines: [17, 90], probe: '出站 HTTP 请求' },
  measureOutboundConcurrency: { field: 'network.outboundConcurrency', type: 'number', unit: '并发数', lines: [93], probe: '并发出站回显' },
  measureSubrequests: { field: 'network.subrequests', type: 'number', unit: '次/请求', lines: [93], probe: '单请求子请求配额' },
  measureWallClockSec: { field: 'compute.wallClockSec', type: 'number', unit: '秒', lines: [17, 93], probe: '平台侧墙钟超时' },
  measureMemoryMb: { field: 'compute.memoryMb', type: 'number', unit: 'MiB', lines: [17, 93], probe: '请求级堆内存上限' },
  measureCpuMs: { field: 'compute.cpuMs', type: 'number', unit: 'ms', lines: [17, 93], probe: 'CPU 时间上限' },
  measureArtifactBytes: { field: 'artifact.maxBytes', type: 'number', unit: '字节', lines: [17, 93], probe: '部署包体上限（CLI/控制台）' },
  measureKvMaxChars: { field: 'storage.itemMaxChars', type: 'number', unit: '字符', lines: [93], probe: 'KV 单值字符上限' },
  measureKvMaxBytes: { field: 'storage.itemMaxBytes', type: 'number', unit: '字节', lines: [93], probe: 'KV 单值 UTF-8 字节上限' },
  probeWebsocket: { field: 'realtime.duplex', type: 'boolean', unit: '布尔', lines: [90], probe: '函数内 WebSocket 出站' },
  probeScheduler: { field: 'compute.background', type: 'boolean', unit: '布尔', lines: [17, 91], probe: '定时触发' },
};

/** 第 17 与 89–93 行中的定性/垫片字段（非 probeProfile 数值字段） */
export const QUALITATIVE_MAP = {
  outboundTcp: { label: '函数出站 TCP', lines: [17], probe: '控制台/文档核实' },
  npmDeps: { label: 'npm 依赖可用性', lines: [17], probe: 'baseline 打包实测' },
  runtimeNpmResolution: { label: '运行期 require 解析', lines: [89], probe: 'baseline' },
  nodeSqlite: { label: 'node:sqlite 可用性', lines: [89], probe: 'baseline' },
  runtimeNode: { label: '云函数运行时', lines: [89], probe: '控制台/文档核实' },
  computeLocation: { label: 'compute.location', lines: [90], probe: '部署清单核对' },
  storagePersistent: { label: 'storage.persistent', lines: [90], probe: '文件系统/持久盘核实' },
  networkInbound: { label: 'network.inbound', lines: [90], probe: '函数入口' },
  secrets: { label: 'secrets', lines: [90], probe: '环境变量注入' },
  browser: { label: 'browser', lines: [91], probe: '载体声明' },
  platformApi: { label: 'platformApi', lines: [91], probe: '载体声明' },
  staticAssets: { label: 'staticAssets', lines: [92], probe: '部署方式核对' },
  envInjection: { label: 'envInjection', lines: [93], probe: '部署方式核对' },
  kvValueLimitUnit: { label: 'KV 65535 单位判定', lines: [93], probe: 'KV 边界矩阵' },
};

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const mdEscape = (s) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');

/** 读取结果 JSON（仅接受 kaiwu.hotbox-probe/1 且有 items；非法文件记录警告并跳过） */
export function readProbeResults(input) {
  const abs = path.resolve(input);
  if (!fs.existsSync(abs)) return { files: [], warnings: [`结果目录不存在：${abs}（全部字段保持 null）`] };
  const stat = fs.statSync(abs);
  const paths = stat.isFile() ? [abs] : fs.readdirSync(abs).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(abs, f));
  const files = [], warnings = [];
  for (const p of paths) {
    try {
      const data = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (data.schema !== PROBE_SCHEMA || !Array.isArray(data.items)) {
        warnings.push(`${path.basename(p)}：不符合 ${PROBE_SCHEMA}，已跳过`);
        continue;
      }
      files.push({ file: path.basename(p), data });
    } catch (e) {
      warnings.push(`${path.basename(p)}：JSON 解析失败（${e.message}），已跳过`);
    }
  }
  return { files, warnings };
}

/** 仅采纳 measured:true 且类型正确的实测值；其余一律 null（不猜、不填 unknown） */
export function validMeasured(key, value, measured) {
  if (measured !== true || value === null || value === undefined) return null;
  const spec = RUNTIME_MAP[key];
  if (spec) {
    if (spec.type === 'number') return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
    if (spec.type === 'boolean') return typeof value === 'boolean' ? value : null;
    return null;
  }
  if (key in QUALITATIVE_MAP) return typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' ? value : null;
  return null;
}

/** 由 runtimeValues 生成可直接注入 probeProfile(runtime) 的 11 个零参异步方法（未测返回 null，不抛） */
export function toProbeRuntime(runtimeValues) {
  const runtime = {};
  for (const key of Object.keys(RUNTIME_MAP)) {
    const v = Object.prototype.hasOwnProperty.call(runtimeValues, key) ? runtimeValues[key] : null;
    runtime[key] = async () => v;
  }
  return runtime;
}

/** 生成 deployment.md 第 17 与 89–93 行待回填清单：字段→实测值→行号 */
export function buildChecklist(runtimeValues, chosen) {
  const rows = [];
  for (const [key, spec] of Object.entries(RUNTIME_MAP)) {
    rows.push({
      field: spec.field, runtimeMethod: key, value: runtimeValues[key] ?? null,
      lines: spec.lines, unit: spec.unit, source: chosen[key]?.source ?? null, probe: spec.probe,
      baseline: HOTBOX_KNOWN[spec.field] ?? null,
    });
  }
  for (const [key, spec] of Object.entries(QUALITATIVE_MAP)) {
    rows.push({
      field: spec.label, runtimeMethod: key, value: chosen[key]?.value ?? null,
      lines: spec.lines, unit: '-', source: chosen[key]?.source ?? null, probe: spec.probe,
      baseline: null,
    });
  }
  return rows;
}

export function renderChecklistMarkdown(checklist, meta = {}) {
  const lines = [
    '# deployment.md 待回填字段清单（第 17 与 89–93 行）',
    '',
    `目标：\`platform/contracts/D08_port/contracts/deployment.md\`（本工具只读，不修改）；结果文件：${meta.inputFiles?.join('、') || '无'}。`,
    '规则：仅回填 measured:true 的实测值；未测保持 `null`（不猜、不填 unknown），既有基线见 `HOTBOX_KNOWN`。',
    '',
    '| 字段 | 实测值 | deployment.md 行号 | 单位 | 来源 | 探针方式 |',
    '|---|---|---|---|---|---|',
  ];
  for (const r of checklist) {
    lines.push(`| ${mdEscape(r.field)} | ${r.value === null ? 'null' : mdEscape(r.value)} | ${r.lines.join(', ')} | ${mdEscape(r.unit)} | ${r.source ? mdEscape(r.source) : '未回收'} | ${mdEscape(r.probe)} |`);
  }
  lines.push('', '## 注入 probeProfile(runtime) 复算', '',
    '将 `runtimeValues` 交给 `toProbeRuntime(runtimeValues)`（或赋给 `globalThis.__KAIWU_PROBE_RUNTIME__` 前按同样方式包装为 11 个零参异步函数），再运行 `node platform/delivery/I01_build/tools/profile-probe.mjs`。',
    '',
    `校验结果：${meta.validation?.ok ? '通过' : '失败：' + meta.validation?.errors?.join('；')}。`);
  return lines.join('\n') + '\n';
}

/** 主流程：读取结果 → runtimeValues / runtime / profile / 待回填清单 */
export async function applyProbeResults(opts = {}) {
  const root = opts.root ?? REPO_ROOT;
  const input = opts.input ?? path.join(root, '.local/probe/results');
  const { files, warnings } = readProbeResults(input);
  const byKey = new Map();
  for (const key of [...Object.keys(RUNTIME_MAP), ...Object.keys(QUALITATIVE_MAP)]) byKey.set(key, []);
  const defaultSource = (file) => path.basename(file, '.json');

  for (const { file, data } of files) {
    const fallback = data.probe || data.sources?.[0]?.source || defaultSource(file);
    for (const it of data.items || []) {
      if (!it || typeof it.key !== 'string' || !byKey.has(it.key)) continue;
      const value = validMeasured(it.key, it.value, it.measured);
      byKey.get(it.key).push({
        source: it.source || fallback, file, probe: it.probe, measured: value !== null,
        value, unit: it.unit || '', ts: it.ts || data.ts || null,
      });
    }
  }
  const pick = (key) => (byKey.get(key) || [])
    .filter((r) => r.value !== null)
    .sort((a, b) => (SOURCE_PRIORITY[a.source] ?? 9) - (SOURCE_PRIORITY[b.source] ?? 9) || String(a.ts || '').localeCompare(String(b.ts || '')))[0] || null;

  const runtimeValues = {}, chosen = {}, conflicts = [];
  for (const key of Object.keys(RUNTIME_MAP)) {
    const records = (byKey.get(key) || []).filter((r) => r.value !== null);
    const best = pick(key);
    runtimeValues[key] = best ? best.value : null;
    chosen[key] = best;
    const distinct = [...new Set(records.map((r) => JSON.stringify(r.value)))];
    if (distinct.length > 1) conflicts.push({ key, values: distinct, sources: records.map((r) => `${r.source}:${r.file}`) });
  }
  for (const key of Object.keys(QUALITATIVE_MAP)) chosen[key] = pick(key);

  const runtime = toProbeRuntime(runtimeValues);
  const profile = await probeProfile(runtime, HOTBOX_KNOWN);
  const validation = validateNumericProfile(profile);
  const checklist = buildChecklist(runtimeValues, chosen);
  const meta = { inputFiles: files.map((f) => f.file), warnings, conflicts, validation };
  return {
    schema: PROBE_SCHEMA,
    runtimeValues,
    runtime,
    profile,
    validation,
    checklist,
    checklistMarkdown: renderChecklistMarkdown(checklist, meta),
    ...meta,
    note: 'runtimeValues 为 11 个探针方法的实测值（null=未测）；toProbeRuntime(runtimeValues) 可直接注入 probeProfile(runtime)；未写 deployment.md、未执行上传。',
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argv = process.argv.slice(2);
  const opt = { root: REPO_ROOT };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--input' && argv[i + 1]) opt.input = path.resolve(process.cwd(), argv[++i]);
    else if (argv[i] === '--out' && argv[i + 1]) opt.out = path.resolve(process.cwd(), argv[++i]);
    else if (argv[i] === '--checklist' && argv[i + 1]) opt.checklist = path.resolve(process.cwd(), argv[++i]);
    else if (argv[i] === '--root' && argv[i + 1]) opt.root = path.resolve(process.cwd(), argv[++i]);
    else if (argv[i] === '--help' || argv[i] === '-h') {
      console.log('用法：node platform/delivery/I01_build/tools/profile-probe-apply.mjs [--input <dir|file>] [--out <json>] [--checklist <md>] [--root <dir>]');
      process.exit(0);
    } else { console.error(`未知参数：${argv[i]}`); process.exit(1); }
  }
  const out = await applyProbeResults(opt);
  if (opt.out === DEPLOYMENT || opt.checklist === DEPLOYMENT) { console.error('禁止写入 deployment.md（本工具只读）'); process.exit(1); }
  const { runtime, ...serializable } = out;
  const text = JSON.stringify(serializable, null, 2) + '\n';
  if (opt.out) { fs.mkdirSync(path.dirname(opt.out), { recursive: true }); fs.writeFileSync(opt.out, text); }
  else process.stdout.write(text);
  if (opt.checklist) {
    fs.mkdirSync(path.dirname(opt.checklist), { recursive: true });
    fs.writeFileSync(opt.checklist, out.checklistMarkdown);
  }
}
