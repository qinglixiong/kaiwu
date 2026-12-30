#!/usr/bin/env node
/**
 * diff-risk：按改动面给出施工档建议（提示，不是判定）。
 *
 * 解决的问题：D/T 分级由执行 AI 自己判，容易低估——判低了就少做推演，
 * 于是出现「施工超过推演」。本工具读一次 diff，按触及面给出建议档位与
 * 依据，供执行者对照。
 *
 * 明确边界：这是建议，不阻断任何操作、不进入检查、不替代推演与授权门；
 * T4 不自动判定，需人工按跨系统与不可逆性判断。
 *
 * 用法：
 *   node kaiwu.ts diff-risk [--range <from..to>] [--json]
 *   node platform/tools/diff-risk.ts [--range origin/main...HEAD] [--json]
 *
 * 退出码：0 成功 / 2 参数错误。纯只读。
 */
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { REPO_ROOT } from './control-plane.ts';

export { REPO_ROOT };

export const DIFF_RISK_SCHEMA = 'kaiwu.diff-risk/1';

export type Level = 'T0' | 'T1' | 'T2' | 'T3' | 'T4';

export interface ChangeEntry {
  readonly path: string;
  readonly added: number;
  readonly deleted: number;
}

export interface RiskSuggestion {
  readonly schema: typeof DIFF_RISK_SCHEMA;
  readonly range: string | null;
  readonly files: number;
  readonly added: number;
  readonly deleted: number;
  readonly buckets: readonly string[];
  readonly level: Level;
  readonly reasons: readonly string[];
  readonly notes: readonly string[];
}

const GOVERNANCE_PREFIXES = ['platform/governance/', '.claude/'];
const GOVERNANCE_FILES = new Set(['AGENTS.md', 'CLAUDE.md']);
const CONTRACT_MARKERS = [
  'platform/public/contracts/',
  'platform/public/build-presets/',
  'platform/public/test-suites/',
  'platform/public/deploy-adapters/',
];
const CONTRACT_FILE_PATTERNS = [/manifest\.json$/, /\.capability\.json$/, /version\.json$/, /contract\.d\.ts$/, /\.schema\.json$/, /platform\/tools\/generate-/];

/** 平台桶：用于判断是否跨多个侧 */
const BUCKET_PATTERNS: Array<{ bucket: string; pattern: RegExp }> = [
  { bucket: 'frontend', pattern: /^platform\/frontend\// },
  { bucket: 'backend', pattern: /^platform\/backend\// },
  { bucket: 'public', pattern: /^platform\/public\// },
  { bucket: 'app', pattern: /^platform\/app\// },
  { bucket: 'tools', pattern: /^platform\/tools\// },
  { bucket: 'modules', pattern: /^platform\/modules\// },
  { bucket: 'profiles', pattern: /^platform\/profiles\// },
  { bucket: 'templates', pattern: /^templates\// },
  { bucket: 'tooling', pattern: /^tooling\// },
  { bucket: 'governance', pattern: /^platform\/governance\// },
];

function isGovernance(filePath: string): boolean {
  return GOVERNANCE_FILES.has(filePath) || GOVERNANCE_PREFIXES.some((prefix) => filePath.startsWith(prefix));
}

function isContractSurface(filePath: string): boolean {
  return (
    CONTRACT_MARKERS.some((prefix) => filePath.startsWith(prefix)) ||
    CONTRACT_FILE_PATTERNS.some((pattern) => pattern.test(filePath))
  );
}

function isDocOnly(filePath: string): boolean {
  return /\.(md|mdx)$/i.test(filePath);
}

function bucketsOf(entries: readonly ChangeEntry[]): string[] {
  const seen = new Set<string>();
  for (const entry of entries) {
    for (const { bucket, pattern } of BUCKET_PATTERNS) {
      if (pattern.test(entry.path)) seen.add(bucket);
    }
  }
  return [...seen];
}

/** 纯函数：按改动面给出建议档位与依据（取最高档） */
export function suggestLevel(entries: readonly ChangeEntry[]): { level: Level; reasons: string[]; buckets: string[] } {
  if (entries.length === 0) return { level: 'T0', reasons: ['没有检测到改动：无需定档'], buckets: [] };
  const reasons: string[] = [];
  const buckets = bucketsOf(entries);
  const files = entries.length;
  const added = entries.reduce((sum, entry) => sum + entry.added, 0);
  const deleted = entries.reduce((sum, entry) => sum + entry.deleted, 0);
  const hasCode = entries.some((entry) => !isDocOnly(entry.path));
  const governanceTouched = entries.some((entry) => isGovernance(entry.path));
  const contractTouched = entries.some((entry) => isContractSurface(entry.path));
  const codeBuckets = buckets.filter((bucket) => bucket !== 'governance');

  let level: Level = 'T0';
  const raise = (next: Level, reason: string): void => {
    const order: Level[] = ['T0', 'T1', 'T2', 'T3', 'T4'];
    if (order.indexOf(next) > order.indexOf(level)) level = next;
    reasons.push(reason);
  };

  if (governanceTouched) raise('T3', '触及治理规则（platform/governance/ 或根 AGENTS.md）：改变所有任务的语义，按 T3');
  if (contractTouched) raise('T2', '触及公开契约、Schema、manifest 或生成器：跨消费者兼容风险，至少 T2');
  if (codeBuckets.length >= 3) raise('T3', `改动跨 ${codeBuckets.length} 个平台桶（${codeBuckets.join('、')}）：跨模块，按 T3`);
  if (files > 12) raise('T2', `改动文件 ${files} 个（>12）：范围已超出单模块小改，至少 T2`);
  if (added + deleted > 400) raise('T2', `净变更 ${added + deleted} 行（>400）：范围已超出局部优化，至少 T2`);
  if (hasCode) raise('T1', '包含代码或配置改动：至少 T1');
  if (!hasCode && !governanceTouched) reasons.push('只有文档改动且不触及治理：可按 T0');

  if (reasons.length === 0) reasons.push('改动为空或无法识别：按 T0');
  return { level, reasons, buckets };
}

function readNumstat(repoRoot: string, range: string | null): ChangeEntry[] {
  const args = range ? ['diff', '--numstat', range] : ['diff', '--numstat', 'HEAD'];
  const result = spawnSync('git', ['-C', repoRoot, ...args], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.status !== 0) return [];
  const entries: ChangeEntry[] = [];
  for (const line of (result.stdout ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const [addedRaw, deletedRaw, ...pathParts] = line.split('\t');
    const filePath = pathParts.join('\t');
    if (!filePath) continue;
    const added = Number.parseInt(addedRaw ?? '', 10);
    const deleted = Number.parseInt(deletedRaw ?? '', 10);
    entries.push({ path: filePath, added: Number.isFinite(added) ? added : 0, deleted: Number.isFinite(deleted) ? deleted : 0 });
  }
  return entries;
}

const TEXT_FILE = /\.(ts|tsx|js|mjs|cjs|json|md|mdx|css|html|yml|yaml|sh|txt)$/i;

/** 未跟踪的新文件不在 git diff 里，单独计入；否则大规模新建会被低估 */
function readUntracked(repoRoot: string): ChangeEntry[] {
  const result = spawnSync('git', ['-C', repoRoot, 'ls-files', '--others', '--exclude-standard'], {
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (result.status !== 0) return [];
  const entries: ChangeEntry[] = [];
  for (const filePath of (result.stdout ?? '').split(/\r?\n/)) {
    if (!filePath || !TEXT_FILE.test(filePath)) continue;
    let added = 0;
    try {
      added = fs.readFileSync(path.join(repoRoot, filePath), 'utf8').split('\n').length;
    } catch {
      added = 0;
    }
    entries.push({ path: filePath, added, deleted: 0 });
  }
  return entries;
}

export function buildSuggestion(repoRoot: string = REPO_ROOT, range: string | null = null): RiskSuggestion {
  const entries = range ? readNumstat(repoRoot, range) : [...readNumstat(repoRoot, null), ...readUntracked(repoRoot)];
  const { level, reasons, buckets } = suggestLevel(entries);
  return {
    schema: DIFF_RISK_SCHEMA,
    range,
    files: entries.length,
    added: entries.reduce((sum, entry) => sum + entry.added, 0),
    deleted: entries.reduce((sum, entry) => sum + entry.deleted, 0),
    buckets,
    level,
    reasons,
    notes: [
      '这是建议不是判定：最终档位按影响面由执行者确定，本提示不阻断操作、不进检查。',
      'T4（跨系统、运行时模型、不可逆迁移）不自动判定，需人工判断。',
      range ? `统计范围：${range}` : '统计范围：工作区相对 HEAD（含已暂存）',
    ],
  };
}

export function renderText(view: RiskSuggestion): string {
  const lines: string[] = [];
  lines.push('Kaiwu 施工档建议（提示，不是判定）');
  lines.push(`改动：${view.files} 个文件，+${view.added} / -${view.deleted}`);
  lines.push(view.buckets.length ? `触及桶：${view.buckets.join('、')}` : '触及桶：无');
  lines.push('');
  lines.push('触发依据：');
  for (const reason of view.reasons) lines.push(`  - ${reason}`);
  lines.push('');
  lines.push(`建议档位：${view.level}`);
  lines.push('');
  lines.push('说明：');
  for (const note of view.notes) lines.push(`  - ${note}`);
  return lines.join('\n');
}

function usage(): string {
  return [
    'diff-risk：按改动面给出施工档建议（提示，不是判定；只读）',
    '',
    '用法：node kaiwu.ts diff-risk [--range <from..to>] [--json]',
    '',
    '  --range <范围>  统计指定 git 范围，例如 origin/main...HEAD；省略时统计工作区相对 HEAD',
    '  --json          输出机器可读 JSON',
    '  --help, -h      显示本帮助',
    '',
    '退出码：0 成功 / 2 参数错误。',
  ].join('\n');
}

function parseCli(argv: readonly string[]): { range: string | null; json: boolean; help: boolean; error?: string } {
  let range: string | null = null;
  let json = false;
  let help = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === '--json') json = true;
    else if (arg === '--help' || arg === '-h') help = true;
    else if (arg === '--range') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) return { range, json, help, error: '--range 需要 git 范围' };
      range = value;
      i++;
    } else if (arg.startsWith('--range=')) {
      range = arg.slice('--range='.length);
      if (!range.trim()) return { range, json, help, error: '--range 需要 git 范围' };
    } else {
      return { range, json, help, error: `未知参数：${arg}` };
    }
  }
  return { range, json, help };
}

export function main(argv: readonly string[] = process.argv.slice(2), repoRoot: string = REPO_ROOT): number {
  const options = parseCli(argv);
  if (options.help) {
    console.log(usage());
    return 0;
  }
  if (options.error) {
    console.error(`[diff-risk] ${options.error}`);
    return 2;
  }
  const view = buildSuggestion(repoRoot, options.range);
  if (options.json) console.log(JSON.stringify(view, null, 2));
  else console.log(renderText(view));
  return 0;
}

const isEntry = process.argv[1] !== undefined && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isEntry) {
  process.exitCode = main();
}
