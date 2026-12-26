#!/usr/bin/env node
/**
 * Capability admission is separate from product admission.
 * It validates identity, version, source, public contract, dependencies and safe removal.
 * Package internals remain responsibility-oriented; no arbitrary file/depth/line caps.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MANIFEST_PATH = path.join(ROOT, 'platform/governance/standards/资产版本清单.json');
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const errors: string[] = [];
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as {
  entries: Array<{ asset: string; version?: string; semver?: string; source: string; side?: string; contractSurface?: boolean; removable?: boolean; legacySource?: boolean }>;
};
const seen = new Set<string>();

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
}
function inside(root: string, target: string): boolean {
  const rel = path.relative(root, target);
  return rel === '' || (!rel.startsWith('..' + path.sep) && rel !== '..' && !path.isAbsolute(rel));
}
function walk(dir: string, root: string): string[] {
  const files: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) {
      try { if (!inside(root, fs.realpathSync(abs))) errors.push('符号链接逃逸能力包：' + path.relative(root, abs)); }
      catch { errors.push('能力包存在无效符号链接：' + path.relative(root, abs)); }
      continue;
    }
    if (entry.isDirectory()) {
      if (entry.name === '.git' || entry.name === 'node_modules') continue;
      files.push(...walk(abs, root));
    } else if (entry.isFile()) files.push(abs);
  }
  return files;
}
for (const entry of manifest.entries) {
  const key = entry.asset + '@' + entry.source;
  if (seen.has(key)) { errors.push('资产版本清单重复：' + key); continue; }
  seen.add(key);
  const source = path.resolve(ROOT, entry.source);
  if (!inside(ROOT, source)) { errors.push('能力源路径越界：' + entry.source); continue; }
  if (entry.legacySource === true && !fs.existsSync(source)) continue;
  if (!fs.existsSync(source) || !fs.statSync(source).isDirectory()) { errors.push('能力源目录不存在：' + entry.source); continue; }
  const descPath = path.join(source, '.capability.json');
  const manifestPath = path.join(source, 'manifest.json');
  const versionPath = path.join(source, 'version.json');
  const contractPath = path.join(source, 'contract.d.ts');
  const readmePath = path.join(source, 'README.md');
  for (const file of [descPath, manifestPath, versionPath, contractPath, readmePath]) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) errors.push(entry.asset + ' 缺少公开准入文件：' + path.relative(source, file));
  }
  if ([descPath, manifestPath, versionPath, contractPath, readmePath].some((file) => !fs.existsSync(file))) continue;
  let desc: Record<string, unknown>, pkg: Record<string, unknown>, version: Record<string, unknown>;
  try { desc = readJson(descPath); pkg = readJson(manifestPath); version = readJson(versionPath); }
  catch { errors.push(entry.asset + ' 元数据 JSON 解析失败'); continue; }
  const expectedVersion = entry.semver ?? entry.version;
  if (!expectedVersion || !SEMVER.test(expectedVersion)) errors.push(entry.asset + ' 资产版本清单不是合法 SemVer');
  if (desc.version !== expectedVersion || pkg.version !== expectedVersion || version.version !== expectedVersion) errors.push(entry.asset + ' 版本声明在清单、descriptor、manifest、version.json 之间不一致');
  if (desc.source !== entry.source || pkg.capability !== entry.asset) errors.push(entry.asset + ' 能力身份或来源声明不一致');
  if (pkg.side !== entry.side || pkg.contractSurface !== 'contract.d.ts') errors.push(entry.asset + ' 消费侧或公开契约入口声明不一致');
  if (desc.contractSurface !== true || desc.removable !== true || entry.contractSurface !== true || entry.removable !== true) errors.push(entry.asset + ' 必须声明契约面与可退出条件');
  if (!Array.isArray(pkg.publicSurface) || pkg.publicSurface.length === 0) errors.push(entry.asset + ' publicSurface 不能为空');
  if (!Array.isArray(pkg.dependencies) || !Array.isArray(pkg.thirdPartyDependencies)) errors.push(entry.asset + ' dependencies / thirdPartyDependencies 必须是数组');
  const testsDir = path.join(source, 'tests');
  if (!fs.existsSync(testsDir) || !fs.statSync(testsDir).isDirectory()) errors.push(entry.asset + ' 缺少 tests/ 契约验证目录');
  else if (!walk(testsDir, source).some((file) => /\.(test|spec)\.(ts|mjs|js)$/.test(file))) errors.push(entry.asset + ' tests/ 中没有可执行契约测试');
  for (const file of walk(source, source)) {
    const rel = path.relative(source, file);
    const base = path.basename(file);
    if (base === '.env' || base.endsWith('.pem') || base.endsWith('.key') || base === 'credentials.json' || base === 'secrets.json') errors.push(entry.asset + ' 包含敏感文件：' + rel);
  }
}
if (errors.length) {
  console.error('能力准入失败：' + errors.length + ' 项');
  for (const error of errors) console.error(' - ' + error);
  process.exit(1);
}
console.log('能力准入通过：' + seen.size + ' 个能力包；身份、版本、契约、来源与安全边界一致（无固定内部目录/深度/行数上限）');
