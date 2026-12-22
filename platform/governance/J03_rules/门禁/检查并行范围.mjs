#!/usr/bin/env node
// R-GOV-22 并行文件范围声明（claim）与越界检查
//   - claim 文件：仓库根 `.local/parallel/claims/*.json`（不入库；schema 见 lib/parallel.mjs CLAIM_REQUIRED）
//   - 校验字段完整、base_sha 合法；再取当前工作树 diff（`git status --porcelain -uall`），
//     断言所有改动路径都落在「当前分支/当前 worktree 的 claim」allowed_paths 并集内，否则 SCOPE_VIOLATION。
//   - 无 claim（如 CI 干净检出）时跳过，不误报。
// 用法：node governance/J03_rules/门禁/检查并行范围.mjs [--self-test]
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateClaim, matchesAny, listJsonFiles, readJsonSafe } from './lib/parallel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const claimsDir = path.join(repoRoot, '.local/parallel/claims');

export function parseStatusPaths(porcelain) {
  const out = [];
  for (const line of porcelain.split('\n')) {
    if (!line.trim()) continue;
    let p = line.slice(3).trim();
    const arrow = p.indexOf(' -> ');
    if (arrow >= 0) p = p.slice(arrow + 4).trim();
    if ((p.startsWith('"') && p.endsWith('"')) || (p.startsWith("'") && p.endsWith("'"))) p = p.slice(1, -1);
    if (!p || p.startsWith('.local/')) continue;
    // 派生项目产物（projects/<id>/out/**）由 pre-commit --fix 在无污染 worktree 本地重建供字节比对，不入库也不代表源码所有权
    if (/^projects\/[^/]+\/out\//.test(p)) continue;
    out.push(p);
  }
  return out;
}

export function checkScope(files, claims) {
  const errs = [];
  const allowed = claims.flatMap((c) => c.allowed_paths || []);
  for (const f of files) {
    if (!matchesAny(f, allowed)) errs.push(`SCOPE_VIOLATION：${f} 不在当前 claim 的 allowed_paths 内`);
  }
  return errs;
}

function selfTest() {
  const errs = [];
  const ok = (cond, msg) => { if (!cond) errs.push(msg); };
  const claims = [
    { claim_id: 'a', agent_id: 'ag', branch: 'wave1/x', worktree: '/w', allowed_paths: ['platform/design-system/**', 'AGENTS.md'], base_sha: '146d402' },
  ];
  ok(validateClaim(claims[0], 'a.json').length === 0, '合法 claim 应通过');
  ok(validateClaim({ claim_id: 'b' }, 'b.json').length >= 5, '缺字段 claim 应报错');
  ok(validateClaim({ ...claims[0], base_sha: 'not-sha' }, 'c.json').some((e) => e.includes('base_sha')), '非法 base_sha 应报错');
  ok(checkScope(['platform/design-system/A10/a.mjs', 'AGENTS.md'], claims).length === 0, '范围内文件应通过');
  ok(checkScope(['platform/host/evil.mjs'], claims).some((e) => e.startsWith('SCOPE_VIOLATION')), '越界文件应报 SCOPE_VIOLATION');
  const paths = parseStatusPaths(' M platform/a.mjs\n?? platform/design-system/new.mjs\nR  old.mjs -> platform/b.mjs\n M .local/parallel/x.json\n');
  ok(paths.join(',') === 'platform/a.mjs,platform/design-system/new.mjs,platform/b.mjs', `porcelain 解析异常：${paths.join(',')}`);
  ok(parseStatusPaths(' M projects/console/out/index.html\n').length === 0, '派生产物应忽略');
  if (errs.length) { console.error('✗ 检查并行范围 --self-test 失败：'); for (const e of errs) console.error(' - ' + e); process.exit(1); }
  console.log('✓ 检查并行范围 --self-test 通过（6 例）');
}

if (process.argv.includes('--self-test')) {
  selfTest();
  process.exit(0);
}

const errors = [];
const claimFiles = listJsonFiles(claimsDir);
if (!claimFiles.length) {
  console.log('✓ R-GOV-22 并行文件范围：未发现 claim（.local/parallel/claims 为空），跳过');
  process.exit(0);
}
const claims = [];
for (const f of claimFiles) {
  const r = readJsonSafe(f);
  if (!r.ok) { errors.push(`${path.basename(f)}: JSON 解析失败（${r.error}）`); continue; }
  const e = validateClaim(r.value, path.basename(f));
  if (e.length) errors.push(...e);
  else claims.push(r.value);
}
let files = [];
let branch = '';
try {
  branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' }).trim();
  const porcelain = execFileSync('git', ['-c', 'core.quotepath=false', 'status', '--porcelain', '-uall'], { cwd: repoRoot, encoding: 'utf8' });
  files = parseStatusPaths(porcelain);
} catch {
  console.log('✓ R-GOV-22 并行文件范围：当前目录非 git 工作树，仅校验 claim schema');
}
const mine = claims.filter((c) => c.branch === branch || path.resolve(String(c.worktree || '')) === repoRoot);
if (mine.length) {
  errors.push(...checkScope(files, mine));
} else if (!errors.length) {
  console.log(`✓ R-GOV-22 并行文件范围：当前分支 ${branch || '?'} 无 claim，跳过越界检查（claim 总数 ${claims.length}）`);
  process.exit(0);
}
if (errors.length) {
  console.error('✗ R-GOV-22 并行文件范围/claim 校验未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`✓ R-GOV-22 并行文件范围：claim ${claims.length} 份合法，当前分支 ${branch} 改动 ${files.length} 个文件均在 allowed_paths 内`);
