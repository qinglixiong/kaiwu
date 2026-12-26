#!/usr/bin/env node
/**
 * 项目质量门（成熟度分轨，不再默认全项目阻塞）
 *   node tools/check-projects.ts                 列出七个项目的成熟度与定位，不执行检查、不阻断
 *   node tools/check-projects.ts <id> [id...]     只检查指定项目（按该项目成熟度决定检查范围）
 *   node tools/check-projects.ts --all            显式检查全部项目（仅 L3 全量/阶段性验收使用）
 *
 * 成熟度来自各项目 project.config.json 的 maturity（reference/prototype/active/release）；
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

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectsDir = path.join(repoRoot, 'projects');
const MATURITIES = ['reference', 'prototype', 'active', 'release'];

interface MaturityInfo {
  maturity: string;
  role: string;
  verificationTargets: string[];
  declared: boolean;
}

function readMaturity(dir: string): MaturityInfo {
  const file = path.join(dir, 'project.config.json');
  try {
    const cfg = JSON.parse(fs.readFileSync(file, 'utf8')) as {
      maturity?: unknown;
      role?: unknown;
      verificationTargets?: unknown;
    };
    return {
      maturity: typeof cfg.maturity === 'string' && MATURITIES.includes(cfg.maturity) ? cfg.maturity : 'reference',
      role: typeof cfg.role === 'string' && cfg.role ? cfg.role : '架构样板/参考实现（未确认商业产品方向）',
      verificationTargets: Array.isArray(cfg.verificationTargets)
        ? cfg.verificationTargets.filter((item): item is string => typeof item === 'string')
        : [],
      declared: Boolean(cfg.maturity),
    };
  } catch {
    return { maturity: 'reference', role: '架构样板/参考实现（未确认商业产品方向）', verificationTargets: [], declared: false };
  }
}

const all = fs.existsSync(projectsDir)
  ? fs.readdirSync(projectsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(projectsDir, e.name, 'check.ts')))
    .map((e) => e.name)
    .sort()
  : [];
const args = process.argv.slice(2);
const explicitAll = args.includes('--all');
const ids = args.filter((a) => a !== '--all');

if (!ids.length && !explicitAll) {
  console.log('项目成熟度台账（默认不检查全部项目；检查单个项目请传 <id>）：');
  for (const id of all) {
    const m = readMaturity(path.join(projectsDir, id));
    console.log(`  ${id.padEnd(16)} ${m.maturity.padEnd(10)} ${m.role}`);
  }
  console.log('用法：node tools/check-projects.ts <id> [id...] | --all（仅 L3 全量）');
  process.exit(0);
}

const unknown = ids.filter((id) => !all.includes(id));
if (unknown.length) {
  console.error(`✗ 未知项目：${unknown.join('、')}（可用：${all.join('、')}）`);
  process.exit(2);
}
const targets = explicitAll ? all : ids;
const failures = [];
for (const id of targets) {
  const dir = path.join(projectsDir, id);
  const m = readMaturity(dir);
  const run = (cmd: string, cmdArgs: string[], timeout = 60000) => spawnSync(process.execPath, cmdArgs, { cwd: dir, encoding: 'utf8', timeout });
  const check = run('check.ts', ['check.ts']);
  if (check.status !== 0) {
    const tail = `${check.stdout ?? ''}${check.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n');
    failures.push(`[${id}:${m.maturity}] 自有质量门退出码 ${check.status}\n${tail}`);
    continue;
  }
  const pass = /通过 (\d+)\/(\d+)/.exec(check.stdout ?? '')?.[0] ?? '通过';
  let extra = '';
  if (m.maturity === 'prototype' && m.verificationTargets.length) {
    const r = run('node --test', ['--test', ...m.verificationTargets]);
    if (r.status !== 0) failures.push(`[${id}:prototype] 验证目标失败：${m.verificationTargets.join(' ')}\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join('\n')}`);
    extra = ` · 验证目标 ${m.verificationTargets.length} 项`;
  } else if (m.maturity === 'active' || m.maturity === 'release') {
    const r = run('node --test', ['--test', ...fs.readdirSync(path.join(dir, 'tests')).filter((f) => f.endsWith('.test.ts')).sort().map((f) => `tests/${f}`)]);
    if (r.status !== 0) failures.push(`[${id}:${m.maturity}] 全量测试失败\n${(r.stderr || r.stdout || '').trim().split('\n').slice(-6).join('\n')}`);
    extra = ' · 全量测试';
  }
  console.log(`  ✓ ${id} [${m.maturity}]：${pass}${extra}`);
}
if (failures.length) {
  console.error(`✗ 项目自有质量门失败（${failures.length}/${targets.length}）：\n${failures.join('\n')}`);
  process.exit(1);
}
console.log(`项目自有质量门通过：${targets.length}/${targets.length} 个项目（按成熟度分轨）`);
