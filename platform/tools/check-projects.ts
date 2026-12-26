#!/usr/bin/env node
/**
 * 项目质量门（独立项目仓库，按成熟度分轨；项目源码不进平台仓库）
 *   node platform/tools/check-projects.ts                 列出已登记独立项目的成熟度与定位，不执行检查、不阻断
 *   node platform/tools/check-projects.ts <id|路径> ...    只检查指定项目（按该项目成熟度决定检查范围）
 *   node platform/tools/check-projects.ts --all           显式检查全部已登记项目（仅 L3 全量/阶段性验收使用）
 *
 * 项目来源：tooling/workspace/workspace.config.json 中 kind=product 的仓库（可用 KAIWU_WORKSPACE_CONFIG 指定配置）。
 * 无参数目录模式在未登记工作区时只作信息提示；显式 --all 必须有有效配置和至少一个产品登记，否则失败；不扫描平台仓库内部。
 *
 * 成熟度优先来自项目主声明 kaiwu.project.json 的 metadata['kaiwu.product']（maturity/role/verificationTargets）；
 * 仅当项目没有 kaiwu.project.json 时，才只读回退旧 project.config.json 并标记 legacy 来源（只读兼容诊断）。
 * 未声明时默认 reference（架构样板/参考实现），绝不自动视为 active/release。
 *   reference  基础可运行性：项目自有 check.ts（准入/边界/契约/资产凭证/自带单测）
 *   prototype  当前验证目标：check.ts + verificationTargets 声明的测试
 *   active     日常质量门：check.ts + tests/*.test.ts
 *   release    完整交付门：check.ts + 全量测试 + 安全/契约检查（当前无项目达此档）
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, repoPath } from '../../tooling/workspace/workspace.ts';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const configPath = process.env.KAIWU_WORKSPACE_CONFIG || path.join(repoRoot, 'tooling/workspace/workspace.config.json');
const MATURITIES = ['reference', 'prototype', 'active', 'release'];

interface RegisteredProject {
  id: string;
  name: string;
  dir: string;
}

type MaturitySource = 'kaiwu.project.json' | 'legacy:project.config.json' | 'none';

interface MaturityInfo {
  maturity: string;
  role: string;
  verificationTargets: string[];
  declared: boolean;
  source: MaturitySource;
}

const args = process.argv.slice(2);
const explicitAll = args.includes('--all');
const argIds = args.filter((a) => a !== '--all');

function registeredProjects(requireConfig: boolean): RegisteredProject[] {
  if (!fs.existsSync(configPath)) {
    if (requireConfig) {
      console.error(`✗ 显式全量检查需要工作区配置：${configPath}。请登记独立产品后重试。`);
      process.exit(2);
    }
    return [];
  }
  let cfg;
  try {
    cfg = loadConfig(configPath).cfg;
  } catch (error) {
    console.error(`✗ 工作区配置无效：${configPath}\\n${error instanceof Error ? error.message : String(error)}`);
    process.exit(2);
  }
  return cfg.repositories
    .filter((repo) => repo.kind === 'product')
    .map((repo) => {
      const dir = repoPath(configPath, repo);
      return { id: repo.id, name: path.basename(dir), dir };
    });
}

function normalizeMaturity(cfg: { maturity?: unknown; role?: unknown; verificationTargets?: unknown }, source: MaturitySource): MaturityInfo {
  const validMaturity = typeof cfg.maturity === 'string' && MATURITIES.includes(cfg.maturity);
  return {
    maturity: validMaturity ? (cfg.maturity as string) : 'reference',
    role: typeof cfg.role === 'string' && cfg.role ? cfg.role : '架构样板/参考实现（未确认商业产品方向）',
    verificationTargets: Array.isArray(cfg.verificationTargets)
      ? cfg.verificationTargets.filter((item): item is string => typeof item === 'string')
      : [],
    declared: validMaturity,
    source,
  };
}

function readMaturity(dir: string): MaturityInfo {
  const manifestFile = path.join(dir, 'kaiwu.project.json');
  if (fs.existsSync(manifestFile)) {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')) as {
        metadata?: Record<string, unknown>;
      };
      const product = manifest.metadata?.['kaiwu.product'];
      const cfg = product !== null && typeof product === 'object' && !Array.isArray(product)
        ? product as { maturity?: unknown; role?: unknown; verificationTargets?: unknown }
        : {};
      return normalizeMaturity(cfg, 'kaiwu.project.json');
    } catch {
      return { maturity: 'reference', role: '架构样板/参考实现（未确认商业产品方向）', verificationTargets: [], declared: false, source: 'kaiwu.project.json' };
    }
  }
  const legacyFile = path.join(dir, 'project.config.json');
  if (fs.existsSync(legacyFile)) {
    try {
      const cfg = JSON.parse(fs.readFileSync(legacyFile, 'utf8')) as { maturity?: unknown; role?: unknown; verificationTargets?: unknown };
      return normalizeMaturity(cfg, 'legacy:project.config.json');
    } catch {
      return { maturity: 'reference', role: '架构样板/参考实现（未确认商业产品方向）', verificationTargets: [], declared: false, source: 'legacy:project.config.json' };
    }
  }
  return { maturity: 'reference', role: '架构样板/参考实现（未确认商业产品方向）', verificationTargets: [], declared: false, source: 'none' };
}

const registered = registeredProjects(explicitAll);

function resolveTarget(arg: string): RegisteredProject | undefined {
  const asPath = path.resolve(arg);
  if (fs.existsSync(asPath) && fs.statSync(asPath).isDirectory() && fs.existsSync(path.join(asPath, 'check.ts'))) {
    return { id: arg, name: path.basename(asPath), dir: asPath };
  }
  return registered.find((p) => p.name === arg || p.id === arg);
}

if (!argIds.length && !explicitAll) {
  if (!registered.length) {
    console.log(`未登记独立项目（${configPath}）。登记方式：node tooling/workspace/workspace.ts add <id> <path> --kind product`);
    process.exit(0);
  }
  console.log('项目成熟度台账（默认不检查全部项目；检查单个项目请传 <id|路径>）：');
  let hasLegacy = false;
  for (const p of registered) {
    const m = readMaturity(p.dir);
    if (m.source === 'legacy:project.config.json') hasLegacy = true;
    console.log(`  ${p.name.padEnd(16)} ${m.maturity.padEnd(10)} ${m.role}`);
  }
  if (hasLegacy) console.log('提示：部分项目仅有旧 project.config.json（只读兼容诊断）；新声明入口为 kaiwu.project.json。');
  console.log('用法：node platform/tools/check-projects.ts <id|路径> [...] | --all（仅 L3 全量）');
  process.exit(0);
}

const resolved = argIds.map((arg) => ({ arg, project: resolveTarget(arg) }));
const unknown = resolved.filter((r) => !r.project).map((r) => r.arg);
if (unknown.length) {
  const available = registered.map((p) => p.name).join('、') || '（无已登记项目）';
  console.error(`✗ 未知项目：${unknown.join('、')}（可用：${available}）`);
  process.exit(2);
}
const targets: RegisteredProject[] = explicitAll ? registered : resolved.flatMap((r) => (r.project ? [r.project] : []));
if (explicitAll && !targets.length) {
  console.error('✗ --all 已明确要求全量检查，但工作区没有登记任何 kind=product 的独立项目。');
  process.exit(2);
}
if (!targets.length) {
  console.log('未登记独立项目；无项目质量门需要执行。');
  process.exit(0);
}
const missingChecks = targets.filter((target) => !fs.existsSync(path.join(target.dir, 'check.ts')));
if (missingChecks.length) {
  console.error(`✗ 已登记项目缺少自有 check.ts：${missingChecks.map((p) => p.name).join('、')}`);
  process.exit(2);
}

const failures: string[] = [];
for (const target of targets) {
  const dir = target.dir;
  const m = readMaturity(dir);
  const run = (cmdArgs: string[], timeout = 60000) => spawnSync(process.execPath, cmdArgs, { cwd: dir, encoding: 'utf8', timeout });
  const check = run(['check.ts']);
  if (check.status !== 0) {
    const tail = `${check.stdout ?? ''}${check.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n');
    failures.push(`[${target.name}:${m.maturity}] 自有质量门退出码 ${check.status}\n${tail}`);
    continue;
  }
  const pass = /通过 (\d+)\/(\d+)/.exec(check.stdout ?? '')?.[0] ?? '通过';
  let extra = '';
  if (m.maturity === 'prototype' && m.verificationTargets.length) {
    const r = run(['--test', ...m.verificationTargets]);
    if (r.status !== 0) failures.push(`[${target.name}:prototype] 验证目标失败：${m.verificationTargets.join(' ')}\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join('\n')}`);
    extra = ` · 验证目标 ${m.verificationTargets.length} 项`;
  } else if (m.maturity === 'active' || m.maturity === 'release') {
    const testFiles = fs.existsSync(path.join(dir, 'tests'))
      ? fs.readdirSync(path.join(dir, 'tests')).filter((f) => f.endsWith('.test.ts')).sort().map((f) => `tests/${f}`)
      : [];
    if (testFiles.length) {
      const r = run(['--test', ...testFiles]);
      if (r.status !== 0) failures.push(`[${target.name}:${m.maturity}] 全量测试失败\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join('\n')}`);
    }
    extra = ' · 全量测试';
  }
  console.log(`  ✓ ${target.name} [${m.maturity}]：${pass}${extra}`);
}
if (failures.length) {
  console.error(`✗ 项目自有质量门失败（${failures.length}/${targets.length}）：\n${failures.join('\n')}`);
  process.exit(1);
}
console.log(`项目自有质量门通过：${targets.length}/${targets.length} 个项目（按成熟度分轨）`);