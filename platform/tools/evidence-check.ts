#!/usr/bin/env node
/**
 * evidence-check：执行证据与授权记录校验 CLI。
 *
 * 用法：
 *   node platform/tools/evidence-check.ts <file|-> [--kind auto|evidence|authorization] [--now <RFC3339>] [--json]
 *
 * 退出码：0 通过 / 1 校验失败 / 2 参数或输入错误。
 * 纯只读：不写文件、不访问网络、不执行被校验记录中的任何命令。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  checkAuthorizationRecord,
  checkExecutionEvidence,
} from '../public/contracts/execution-evidence/src/validate.ts';
import type { Diagnostic } from '../public/contracts/shared/types/index.ts';

const RESULT_SCHEMA = 'kaiwu.evidence-check/1';
type RecordKind = 'execution-evidence' | 'authorization-record' | 'unknown';

export interface EvidenceCheckReport {
  readonly schema: typeof RESULT_SCHEMA;
  readonly ok: boolean;
  readonly kind: RecordKind;
  readonly file: string;
  readonly diagnostics: readonly Diagnostic[];
  readonly error?: { readonly code: string; readonly message: string };
}

function usage(): string {
  return [
    'evidence-check：校验 kaiwu.execution-evidence/1 与 kaiwu.authorization-record/1',
    '',
    '用法：node platform/tools/evidence-check.ts <file|-> [options]',
    '',
    '  file                 待校验 JSON 文件；传 - 从 stdin 读取',
    '  --kind <kind>        auto（默认）/ evidence / authorization',
    '  --now <RFC3339>      授权记录有效期判断的参考时间（默认当前时间）',
    '  --json               输出机器可读 JSON',
    '  --help, -h           显示本帮助',
    '',
    '退出码：0 通过 / 1 校验失败 / 2 参数或输入错误。',
  ].join('\n');
}

interface CliOptions {
  readonly file?: string;
  readonly kind: 'auto' | 'evidence' | 'authorization';
  readonly now?: string;
  readonly json: boolean;
  readonly help: boolean;
}

function parseArgs(argv: readonly string[]): CliOptions {
  let file: string | undefined;
  let kind: CliOptions['kind'] = 'auto';
  let now: string | undefined;
  let json = false;
  let help = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] as string;
    if (arg === '--json') json = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--kind') {
      const value = argv[index + 1];
      if (value !== 'auto' && value !== 'evidence' && value !== 'authorization') {
        throw new Error('--kind 必须是 auto / evidence / authorization');
      }
      kind = value;
      index += 1;
    } else if (arg.startsWith('--kind=')) {
      const value = arg.slice('--kind='.length);
      if (value !== 'auto' && value !== 'evidence' && value !== 'authorization') {
        throw new Error('--kind 必须是 auto / evidence / authorization');
      }
      kind = value;
    } else if (arg === '--now') {
      const value = argv[index + 1];
      if (!value || value.startsWith('--')) throw new Error('--now 缺少时间值');
      if (!Number.isFinite(Date.parse(value))) throw new Error('--now 必须是可解析的 RFC 3339 时间');
      now = value;
      index += 1;
    } else if (arg.startsWith('--now=')) {
      const value = arg.slice('--now='.length);
      if (!value) throw new Error('--now 缺少时间值');
      if (!Number.isFinite(Date.parse(value))) throw new Error('--now 必须是可解析的 RFC 3339 时间');
      now = value;
    } else if (arg.startsWith('--')) {
      throw new Error('未知参数：' + arg);
    } else if (file === undefined) {
      file = arg;
    } else {
      throw new Error('最多接受一个文件参数');
    }
  }
  return {
    ...(file === undefined ? {} : { file }),
    kind,
    ...(now === undefined ? {} : { now }),
    json,
    help,
  };
}

function detectKind(value: unknown): RecordKind {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return 'unknown';
  const schema = (value as { schema?: unknown }).schema;
  if (schema === 'kaiwu.execution-evidence/1') return 'execution-evidence';
  if (schema === 'kaiwu.authorization-record/1') return 'authorization-record';
  return 'unknown';
}

/** Pure check on an already parsed JSON value. */
export function checkEvidenceValue(
  value: unknown,
  options: { readonly kind?: CliOptions['kind']; readonly now?: string } = {},
): { readonly ok: boolean; readonly kind: RecordKind; readonly diagnostics: readonly Diagnostic[] } {
  const requested = options.kind ?? 'auto';
  const detected = detectKind(value);
  const kind: RecordKind = requested === 'auto'
    ? detected
    : requested === 'evidence' ? 'execution-evidence' : 'authorization-record';
  if (kind === 'unknown') {
    return {
      ok: false,
      kind,
      diagnostics: [{
        code: 'UNKNOWN_RECORD_SCHEMA',
        severity: 'error',
        message: '无法识别记录 schema；期望 kaiwu.execution-evidence/1 或 kaiwu.authorization-record/1。',
        pointer: '/schema',
      }],
    };
  }
  const result = kind === 'execution-evidence'
    ? checkExecutionEvidence(value)
    : checkAuthorizationRecord(value, options.now === undefined ? {} : { now: options.now });
  return { ok: result.ok, kind, diagnostics: result.diagnostics };
}

function readSource(file: string): string {
  if (file === '-') return fs.readFileSync(0, 'utf8');
  return fs.readFileSync(file, 'utf8');
}

function renderHuman(report: EvidenceCheckReport): string {
  const lines: string[] = [];
  lines.push(`[evidence-check] ${report.file} · ${report.kind} · ${report.ok ? '通过' : '失败'}`);
  if (report.error !== undefined) lines.push(`  错误 ${report.error.code}：${report.error.message}`);
  for (const item of report.diagnostics) {
    lines.push(`  - ${item.severity.toUpperCase()} ${item.code}${item.pointer ? ' @ ' + item.pointer : ''}：${item.message}`);
  }
  return lines.join('\n');
}

async function main(argv: readonly string[]): Promise<number> {
  let options: CliOptions;
  try {
    options = parseArgs(argv);
  } catch (error) {
    console.error((error instanceof Error ? error.message : String(error)) + '\n\n' + usage());
    return 2;
  }
  if (options.help) {
    console.log(usage());
    return 0;
  }
  if (options.file === undefined) {
    console.error('缺少待校验文件（或 - 读取 stdin）。\n\n' + usage());
    return 2;
  }

  let source: string;
  try {
    source = readSource(options.file);
  } catch (error) {
    const report: EvidenceCheckReport = {
      schema: RESULT_SCHEMA,
      ok: false,
      kind: 'unknown',
      file: options.file,
      diagnostics: [],
      error: { code: 'INPUT_READ_FAILED', message: error instanceof Error ? error.message : String(error) },
    };
    if (options.json) console.log(JSON.stringify(report, null, 2));
    else console.error(renderHuman(report));
    return 2;
  }

  let value: unknown;
  try {
    value = JSON.parse(source) as unknown;
  } catch {
    const report: EvidenceCheckReport = {
      schema: RESULT_SCHEMA,
      ok: false,
      kind: 'unknown',
      file: options.file,
      diagnostics: [],
      error: { code: 'INPUT_INVALID_JSON', message: '输入不是合法 JSON。' },
    };
    if (options.json) console.log(JSON.stringify(report, null, 2));
    else console.error(renderHuman(report));
    return 2;
  }

  const checked = checkEvidenceValue(value, {
    kind: options.kind,
    ...(options.now === undefined ? {} : { now: options.now }),
  });
  const report: EvidenceCheckReport = {
    schema: RESULT_SCHEMA,
    ok: checked.ok,
    kind: checked.kind,
    file: options.file,
    diagnostics: checked.diagnostics,
  };
  if (options.json) console.log(JSON.stringify(report, null, 2));
  else if (checked.ok) console.log(renderHuman(report));
  else console.error(renderHuman(report));
  return checked.ok ? 0 : 1;
}

const invokedDirectly = process.argv[1] !== undefined
  && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (invokedDirectly) {
  process.exitCode = await main(process.argv.slice(2));
}

export { main as runEvidenceCheck };
