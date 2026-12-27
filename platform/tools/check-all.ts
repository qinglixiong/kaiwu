#!/usr/bin/env node
/**
 * Kaiwu 当前门禁链（活跃入口）：只校验当前架构真正依赖的不变量。
 *
 * 设计原则：
 * - 门禁只覆盖「当前平台」：能力资产、工具链、文档入口、安全与契约（独立项目仓库各自跑自有 check.ts）；
 * - 门禁链只调用活跃实现（如 platform/tools/check-secrets.ts）；archive/ 下的历史脚本与历史契约测试
 *   只读留档，不参与 --list / --fast / 默认集合，也不再是任何阻断项；
 * - 默认 L1 只跑当前架构的轻量集合；--full 追加「项目质量门」；--fast 只跑秒级安全与一致性；
 * - 项目质量门只检查 tooling/workspace 工作区已登记的独立项目仓库，不扫描平台仓库内部；
 * - 因此 --full 只适用于「已提供 KAIWU_WORKSPACE_CONFIG 或 tooling/workspace/workspace.config.json，
 *   且相关产品仓库已检出」的环境；干净单仓检出与产品仓库各自 CI 只跑默认集合，
 *   产品端门禁由各产品仓库自己的 check 承担。
 *
 * 用法：
 *   node platform/tools/check-all.ts                 默认 L1
 *   node platform/tools/check-all.ts --fast          L0 秒级：密钥 + 资产目录 + 资产准入 + 文档入口
 *   node platform/tools/check-all.ts --files a,b     L1 受影响：按变更清单与真实依赖图选择步骤与测试，未知路径回退完整 L1
 *   node platform/tools/check-all.ts --full          L3：默认集合 + 项目端到端测试
 *   node platform/tools/check-all.ts --project <id>  只检查指定项目
 *   node platform/tools/check-all.ts --only=<词>     按名称筛选步骤
 *   node platform/tools/check-all.ts --quiet         只输出失败项与总结
 *   node platform/tools/check-all.ts --staged        提交前秒级安全门（暂存文件密钥与语法）
 *   node platform/tools/check-all.ts --list          列出步骤
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeImpact } from './check-impact.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(here, '../..');
const TOOLS = path.join(REPO_ROOT, 'platform/tools');

const argv = process.argv.slice(2);
const has = (flag: string): boolean => argv.includes(flag);
const flagVal = (name: string): string | null => {
  const eq = argv.find((a) => a.startsWith(`--${name}=`));
  if (eq) return eq.slice(name.length + 3);
  const i = argv.indexOf(`--${name}`);
  const next = argv[i + 1];
  return i >= 0 && next && !next.startsWith('--') ? next : null;
};
const quiet = has('--quiet');
const fast = has('--fast');
const full = has('--full') || has('--verify-full') || has('--integration');
const projectArg = flagVal('project');
const scopeArg = flagVal('scope');
const onlyArg = flagVal('only');
const listOnly = has('--list');
const POOL = Math.max(1, Number(process.env.KAIWU_POOL || 4));
const STEP_TIMEOUT = Math.max(1000, Number(process.env.KAIWU_STEP_TIMEOUT_MS || 180000));

/** 递归收集匹配文件：只做简单的 `*` 目录段匹配，避免引入依赖。 */
function collect(pattern: string): string[] {
  const segs = pattern.split('/');
  const out: string[] = [];
  const walk = (dir: string, idx: number): void => {
    if (idx === segs.length) return;
    const seg = segs[idx];
    if (seg === undefined) return;
    if (seg === '**') {
      for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(dir, e.name), idx);
      }
      walk(dir, idx + 1);
      return;
    }
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const e of entries) {
      const target = path.join(dir, e.name);
      if (seg === '*') {
        if (e.isDirectory()) walk(target, idx + 1);
        else if (idx === segs.length - 1) out.push(target);
      } else if (e.name === seg) {
        if (idx === segs.length - 1) out.push(target);
        else if (e.isDirectory()) walk(target, idx + 1);
      } else if (seg.includes('*') && new RegExp('^' + seg.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$').test(e.name)) {
        if (idx === segs.length - 1) out.push(target);
        else if (e.isDirectory()) walk(target, idx + 1);
      }
    }
  };
  walk(REPO_ROOT, 0);
  return [...new Set(out)].sort();
}

const capabilityTests = [
  ...collect('platform/frontend/*/*/tests/*.test.ts'),
  ...collect('platform/backend/*/*/tests/*.test.ts'),
  ...collect('platform/public/*/*/tests/*.test.ts'),
];
const toolingTests = collect('tooling/*/tests/*.test.ts');
const governanceToolTests = collect('platform/tools/tests/*.test.ts');

/** 步骤登记：name、命令、范围、说明。命令中的相对路径相对仓库根。 */
interface Step {
  name: string;
  cmd: string[];
  scope: string;
  fullOnly?: boolean;
}

const STEPS: Step[] = [
  { name: '密钥不入库', cmd: [path.join(TOOLS, 'check-secrets.ts')], scope: 'security' },
  { name: '能力资产目录一致', cmd: [path.join(TOOLS, 'check-gate.ts')], scope: 'assets' },
  { name: '能力资产准入', cmd: [path.join(TOOLS, 'check-capabilities.ts')], scope: 'assets' },
  { name: '文档入口与链接', cmd: [path.join(TOOLS, 'check-docs.ts')], scope: 'docs' },
  { name: '契约类型与 Schema 一致', cmd: [path.join(TOOLS, 'generate-contract-types.ts'), '--check'], scope: 'contracts' },
  { name: 'Schema 与样例校验', cmd: [path.join(REPO_ROOT, 'tooling/shared/validate-schemas.ts'), '--ci'], scope: 'contracts' },
  { name: '类型检查（第一方 TS）', cmd: [path.join(TOOLS, 'typecheck.ts')], scope: 'types' },
  { name: '项目质量门（已登记独立项目）', cmd: [path.join(TOOLS, 'check-projects.ts'), '--all'], scope: 'projects', fullOnly: true },
  { name: '能力包自测', cmd: ['--test', ...capabilityTests], scope: 'assets' },
  { name: '平台工具自测', cmd: ['--test', ...governanceToolTests], scope: 'tooling' },
  { name: '工具生态自测', cmd: ['--test', ...toolingTests], scope: 'tooling' },
];

const FAST_NAMES = new Set(['密钥不入库', '能力资产目录一致', '能力资产准入', '文档入口与链接']);

/** 显式变更清单（--files）到步骤的影响映射；证据来自真实依赖图，未知路径回退为完整 L1。 */

/* --staged：提交前秒级安全门（暂存文件密钥扫描 + 语法检查） */
if (has('--staged')) {
  const t0 = Date.now();
  const diff = spawnSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  if (diff.status !== 0) { console.error('✗ 读取暂存区文件失败：' + (diff.stderr || '')); process.exit(1); }
  const files = (diff.stdout || '').split('\0').filter(Boolean);
  const errors = [];
  const sec = spawnSync(process.execPath, [path.join(TOOLS, 'check-secrets.ts'), '--staged'], { cwd: REPO_ROOT, encoding: 'utf8', timeout: STEP_TIMEOUT });
  if (sec.status !== 0) errors.push((sec.stderr || sec.stdout || '').trim());
  const codeFiles = files.filter((f) => /\.(mjs|js|cjs)$/.test(f) && fs.existsSync(path.join(REPO_ROOT, f)));
  for (const f of codeFiles) {
    const r = spawnSync(process.execPath, ['--check', path.join(REPO_ROOT, f)], { cwd: REPO_ROOT, encoding: 'utf8' });
    if (r.status !== 0) errors.push(`${f} 语法错误：\n${(r.stderr || '').trim().split('\n').slice(0, 4).join('\n')}`);
  }
  if (errors.length) { console.error(`✗ 提交前安全检查未通过：\n${errors.join('\n')}`); process.exit(1); }
  console.log(`✓ 提交前秒级安全门通过（暂存 ${files.length} 文件：密钥通过、语法检查 ${codeFiles.length} 个脚本，用时 ${((Date.now() - t0) / 1000).toFixed(2)}s）`);
  process.exit(0);
}

/* 选择步骤 */
const filesFlag = argv.some((a) => a === '--files' || a.startsWith('--files='));
const filesArg = flagVal('files');
let selected = STEPS.filter((s) => !s.fullOnly || full);
if (fast) selected = STEPS.filter((s) => FAST_NAMES.has(s.name));
if (filesFlag) {
  const changed = (filesArg ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!changed.length) {
    console.error('--files 需要变更文件清单，例如 --files README.md,platform/tools/check-all.ts');
    process.exit(2);
  }
  const impact = computeImpact(REPO_ROOT, changed);
  const names = new Set<string>(FAST_NAMES);
  if (impact.contracts) {
    names.add('契约类型与 Schema 一致');
    names.add('Schema 与样例校验');
  }
  if (impact.typecheck) names.add('类型检查（第一方 TS）');
  if (impact.capabilityTests.length) names.add('能力包自测');
  if (impact.platformToolTests) names.add('平台工具自测');
  if (impact.toolingTests.length) names.add('工具生态自测');
  if (impact.fallbackFull) for (const s of STEPS) if (!s.fullOnly) names.add(s.name);
  selected = selected
    .filter((s) => names.has(s.name))
    .map((s) => {
      if (s.name === '能力包自测' && impact.capabilityTests.length) {
        return { ...s, cmd: ['--test', ...impact.capabilityTests] };
      }
      if (s.name === '工具生态自测' && impact.toolingTests.length) {
        return { ...s, cmd: ['--test', ...impact.toolingTests] };
      }
      return s;
    });
  if (!quiet && !listOnly) {
    const detail = impact.fallbackFull
      ? '未知路径，回退完整 L1'
      : `类型检查=${impact.typecheck ? '是' : '否'}，能力包测试 ${impact.capabilityTests.length} 个，平台工具=${impact.platformToolTests ? '是' : '否'}，工具生态测试 ${impact.toolingTests.length} 个`;
    console.error(`▶ 变更影响：${changed.length} 个文件 → ${selected.length}/${STEPS.filter((s) => !s.fullOnly || full).length} 步（${detail}）`);
  }
}
if (scopeArg) selected = selected.filter((s) => s.scope === scopeArg);
if (projectArg) selected = STEPS.filter((s) => s.name === '项目质量门（已登记独立项目）').map((s) => ({ ...s, cmd: [path.join(TOOLS, 'check-projects.ts'), projectArg] }));
if (onlyArg) {
  const terms = onlyArg.split(',').map((s) => s.trim()).filter(Boolean);
  selected = STEPS.filter((s) => terms.some((t) => s.name.includes(t)));
  if (!selected.length) { console.error(`--only 未匹配到任何步骤：${terms.join('、')}`); process.exit(1); }
}

if (listOnly) {
  for (const s of selected) console.log(`${s.name.padEnd(24)} [${s.scope}]${s.fullOnly ? ' (full)' : ''}`);
  process.exit(0);
}

const progressOn = !quiet && process.env.KAIWU_PROGRESS !== '0';
const elapsed = (ms: number): string => (ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`);

interface StepResult {
  name: string;
  ok: boolean;
  code: number | null;
  ms: number;
  out: string;
  err: string;
}

function runStep(step: Step): Promise<StepResult> {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const first = step.cmd[0] ?? '';
    const rest = step.cmd.slice(1);
    const args = first === '--test' ? ['--test', ...rest] : [first, ...rest];
    const c = spawn(process.execPath, args, { cwd: REPO_ROOT, env: process.env });
    let out = '', err = '', done = false;
    const finish = (code: number | null, extra = ''): void => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve({ name: step.name, ok: code === 0, code, ms: Date.now() - t0, out, err: err + extra });
    };
    const timer = setTimeout(() => {
      try { c.kill('SIGTERM'); } catch {}
      setTimeout(() => { try { c.kill('SIGKILL'); } catch {} }, 2000).unref();
      finish(1, `\n[TIMEOUT] 超过 ${STEP_TIMEOUT}ms 已终止`);
    }, STEP_TIMEOUT);
    c.stdout.on('data', (d) => { out += d; });
    c.stderr.on('data', (d) => { err += d; });
    c.on('close', (code) => finish(code));
    c.on('error', (e) => finish(1, `\nspawn 失败：${e.message}`));
  });
}

const startedAt = Date.now();
const results: StepResult[] = new Array(selected.length);
let cursor = 0;
let finished = 0;

async function worker(): Promise<void> {
  while (cursor < selected.length) {
    const i = cursor++;
    const step = selected[i];
    if (!step) continue;
    if (progressOn) process.stderr.write(`▶ [${i + 1}/${selected.length}] ${step.name}\n`);
    const r = await runStep(step);
    results[i] = r;
    finished++;
    if (progressOn) process.stderr.write(`${r.ok ? '✓' : '✗'} [${i + 1}/${selected.length}] ${step.name} ${elapsed(r.ms)}\n`);
  }
}

await Promise.all(Array.from({ length: Math.min(POOL, selected.length) }, () => worker()));

const failed = results.filter((r) => !r.ok);
for (const r of results) {
  if (r.ok) {
    if (!quiet) console.log(`✓ ${r.name} ${elapsed(r.ms)}`);
    continue;
  }
  console.log(`✗ ${r.name} ${elapsed(r.ms)}`);
  const text = `${r.out}\n${r.err}`.trim();
  if (text) console.log(text.split('\n').map((l) => '   ' + l).join('\n'));
}

const wall = elapsed(Date.now() - startedAt);
const modeLabel = full ? 'L3' : fast ? 'L0' : filesFlag ? 'L1 受影响' : 'L1';
if (failed.length) {
  console.error(`\n统一检查失败：${failed.length}/${selected.length} 项未通过（${modeLabel}） · 用时 ${wall}`);
  process.exit(1);
}
console.log(`\n统一检查通过：${selected.length}/${selected.length} 项（${modeLabel}） · 用时 ${wall}`);
