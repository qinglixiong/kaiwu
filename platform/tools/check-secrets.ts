#!/usr/bin/env node
/**
 * R-GOV-06 密钥不入库（活跃实现）：仓库内任何文本文件都不得出现真实密钥（API Key / AccessKey / 站点密码）。
 * 只认模式，不认白名单——命中即红灯，避免"先提交再删"这种已经泄漏的补救。
 *
 * 唯一豁免（极窄）：仓库根 `kaiwu.project.json` 中 `"projectId": "<UUIDv7>"` 的完整字段行。
 * projectId 是 Project Manifest Schema 强制的 UUIDv7 业务标识，不是密钥；子目录 Manifest、
 * 其他字段、UUIDv4、普通文件里的同类 UUID 一律仍然红灯。递归扫描与 --staged 扫描共用同一判定函数。
 *
 * 该文件是密钥扫描的活跃实现；`platform/governance/archive/` 下的同名历史脚本只保留只读留档，
 * 手动诊断（platform/tools/check-all.ts）与可选提交前钩子只调用本文件。
 *
 * 用法：
 *   node platform/tools/check-secrets.ts                # 递归扫描整个仓库
 *   node platform/tools/check-secrets.ts --staged       # 只扫本次暂存入库的文本文件（pre-commit 用）
 *   node platform/tools/check-secrets.ts --root <dir>   # 指定扫描根（仅供测试与独立扫描，CI 不传此参数）
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function parseScanRoot(argv: readonly string[]): string {
  const index = argv.indexOf('--root');
  if (index === -1) return path.resolve(here, '../..');
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--')) {
    console.error('✗ --root 需要一个目录参数');
    process.exit(2);
  }
  return path.resolve(value);
}

const argv = process.argv.slice(2);
const repo = parseScanRoot(argv);

const skipDirs = new Set(['.git', '.local', 'node_modules', '.obsidian', 'out']);
/* 运行态且被 .gitignore 忽略的目录：项目数据（projects/<id>/data）与交付构建（output/）不属"入库文本" */
const skipAbs = new Set([path.join(repo, 'output')]);
const toPosix = (value: string): string => value.split(path.sep).join('/');
const isProjectDataDir = (rel: string): boolean => /^projects\/[^/]+\/data$/.test(toPosix(rel));
const textExt = new Set(['.md', '.mjs', '.js', '.cjs', '.json', '.yml', '.yaml', '.sh', '.command', '.txt', '.html', '.css', '.ts', '.sql', '.env', '']);

const UUID_LABEL = 'UUID 形式的密钥（热铁盒 API Key 形状）';
const patterns: ReadonlyArray<readonly [string, RegExp]> = [
  [UUID_LABEL, /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i],
  ['阿里云 AccessKey（LTAI/AKIA 开头）', /\b(LTAI|AKIA)[0-9A-Za-z]{10,}\b/],
  ['RTH_API_KEY 赋了真实值', /RTH_API_KEY\s*[:=]\s*['"]?(?!\$|\{|<|你的|YOUR|xxx)[0-9a-zA-Z-]{16,}/],
];

/* 豁免与文件位置强绑定：只有仓库根 kaiwu.project.json 的 projectId 完整字段行可跳过 UUID 规则 */
const ROOT_MANIFEST = 'kaiwu.project.json';
const projectIdFieldLine = /^\s*"projectId"\s*:\s*"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-7[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}"\s*,?\s*$/;
const isExempt = (rel: string, line: string, label: string): boolean =>
  label === UUID_LABEL && rel === ROOT_MANIFEST && projectIdFieldLine.test(line);

const hits: string[] = [];
/* 递归扫描与 --staged 扫描共用的唯一判定入口：规则或豁免范围调整只改这里 */
const scanText = (rel: string, body: string): void => {
  body.split('\n').forEach((line, i) => {
    for (const [label, re] of patterns) {
      if (!re.test(line)) continue;
      if (isExempt(rel, line, label)) continue;
      hits.push(`${rel}:${i + 1} · ${label}`);
    }
  });
};

const walk = (dir: string): void => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && skipDirs.has(e.name)) continue;
    if (e.isDirectory()) {
      if (skipDirs.has(e.name)) continue;
      const abs = path.join(dir, e.name);
      if (skipAbs.has(abs) || isProjectDataDir(path.relative(repo, abs))) continue;
      walk(abs);
      continue;
    }
    if (!textExt.has(path.extname(e.name))) continue;
    const file = path.join(dir, e.name);
    let body: string;
    try { body = fs.readFileSync(file, 'utf8'); } catch { continue; }
    if (!body || body.length > 8 * 1024 * 1024) continue;
    scanText(toPosix(path.relative(repo, file)), body);
  }
};

if (argv.includes('--staged')) {
  /* pre-commit 用：只扫本次暂存入库的文本文件，毫秒级返回 */
  const out = execFileSync('git', ['-c', 'core.quotepath=false', 'diff', '--cached', '--name-only', '-z', '--diff-filter=ACMR'], { cwd: repo, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  for (const rel of out.split('\0').filter(Boolean)) {
    const abs = path.join(repo, rel);
    const segs = rel.split('/');
    if (segs.some((seg) => seg.startsWith('.') && skipDirs.has(seg)) || skipDirs.has(segs[0] ?? '')) continue;
    if (segs.includes('out') || isProjectDataDir(path.relative(repo, path.dirname(abs))) || skipAbs.has(abs)) continue;
    if (!textExt.has(path.extname(rel)) || !fs.existsSync(abs)) continue;
    const body = fs.readFileSync(abs, 'utf8');
    if (!body || body.length > 8 * 1024 * 1024) continue;
    scanText(rel, body);
  }
} else {
  walk(repo);
}

if (hits.length) {
  console.error(`✗ 密钥不入库 未通过（${hits.length} 处疑似明文密钥）：`);
  for (const h of hits.slice(0, 20)) console.error(' - ' + h);
  console.error('  处理：移到本机 .local/env.local（600、git 忽略）或 GitHub Secrets；已提交的密钥必须作废重发');
  process.exit(1);
}
console.log('密钥不入库：仓库内未发现明文密钥（UUID / 云 AccessKey / RTH_API_KEY 实值）');
