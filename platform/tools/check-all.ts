#!/usr/bin/env node
/**
 * Kaiwu 手动诊断：按需运行「密钥不入库 + 类型检查」两项，秒级完成。
 *
 * 定位（见 ADR-20261228-开发门禁退役与检查手动化）：
 * - 这是随时可手动调用的诊断工具，不是默认步骤、不是自动门禁，也不阻断合并；
 * - 固定只跑两件事：密钥不入库、第一方 TypeScript 类型正确；不通过配置、环境变量或历史分层参数扩张；
 * - 测试、文档、契约、资产、项目检查不在此处，由调用方按改动范围显式执行：
 *   `npm run test:scope`、`npm run check:docs`、`npm run contracts:check`、`node platform/tools/check-projects.ts` 等；
 * - `--fast` / `--full` / `--files` / `--project` / `--scope` / `--integration` 等旧参数已退役，传入时忽略。
 *
 * 用法：
 *   node platform/tools/check-all.ts                 手动诊断（密钥 + 类型）
 *   node platform/tools/check-all.ts --only=<词>     按名称筛选步骤
 *   node platform/tools/check-all.ts --quiet         只输出失败项与总结
 *   node platform/tools/check-all.ts --staged        提交前检查（暂存文件密钥与 JS 语法）
 *   node platform/tools/check-all.ts --list          列出步骤
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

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
const onlyArg = flagVal('only');
const listOnly = has('--list');
const STEP_TIMEOUT = Math.max(1000, Number(process.env.KAIWU_STEP_TIMEOUT_MS || 180000));

interface Step {
  name: string;
  cmd: string[];
  scope: string;
}

/** 手动诊断固定只允许这两项。 */
const STEPS: Step[] = [
  { name: '密钥不入库', cmd: [path.join(TOOLS, 'check-secrets.ts')], scope: 'security' },
  { name: '类型检查（第一方 TS）', cmd: [path.join(TOOLS, 'typecheck.ts')], scope: 'types' },
];

/* --staged：提交前检查（暂存文件密钥扫描 + JS 语法检查） */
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
  console.log(`✓ 提交前安全检查通过（暂存 ${files.length} 文件：密钥通过、语法检查 ${codeFiles.length} 个脚本，用时 ${((Date.now() - t0) / 1000).toFixed(2)}s）`);
  process.exit(0);
}

let selected = STEPS;
if (onlyArg) {
  const terms = onlyArg.split(',').map((s) => s.trim()).filter(Boolean);
  selected = STEPS.filter((s) => terms.some((t) => s.name.includes(t)));
  if (!selected.length) { console.error(`--only 未匹配到任何步骤：${terms.join('、')}`); process.exit(1); }
}

if (listOnly) {
  for (const s of selected) console.log(`${s.name.padEnd(24)} [${s.scope}]`);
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
    const c = spawn(process.execPath, step.cmd, { cwd: REPO_ROOT, env: process.env });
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
const results: StepResult[] = [];
for (const step of selected) {
  if (progressOn) process.stderr.write(`▶ [${results.length + 1}/${selected.length}] ${step.name}\n`);
  const r = await runStep(step);
  results.push(r);
  if (progressOn) process.stderr.write(`${r.ok ? '✓' : '✗'} [${results.length}/${selected.length}] ${step.name} ${elapsed(r.ms)}\n`);
}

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
if (failed.length) {
  console.error(`\n诊断发现失败：${failed.length}/${selected.length} 项未通过 · 用时 ${wall}`);
  process.exit(1);
}
console.log(`\n诊断通过：${selected.length}/${selected.length} 项 · 用时 ${wall}`);