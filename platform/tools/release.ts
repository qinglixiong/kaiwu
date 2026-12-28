#!/usr/bin/env node
/**
 * 单点升版：平台版本只在这一处推进。
 *
 *   node platform/tools/release.ts --version 0.1.0
 *
 * 做三件事，缺一即失败：
 *   1. 校验目标是合法 SemVer 且严格大于当前版本（只许前进）；
 *   2. 同步写根 package.json 与 CLI 发布包 package.json；
 *   3. 重算并写入 platform/releases/manifest.json（资产/模板/Profile 聚合摘要）。
 *
 * 打 tag 与 npm 发布不在本工具内：它们属于授权门动作，由发布流水线在显式授权后执行。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { REPO_ROOT, buildReleaseManifest, readManifestFile, writeManifestFile } from './release-manifest.ts';

const ROOT_PACKAGE = path.join(REPO_ROOT, 'package.json');
const CLI_PACKAGE = path.join(REPO_ROOT, 'tooling/workspace/manager/publish/package.json');
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;

function compare(a: string, b: string): number {
  const pa = a.split('.').map((part) => BigInt(part));
  const pb = b.split('.').map((part) => BigInt(part));
  for (let index = 0; index < 3; index += 1) {
    const left = pa[index] ?? 0n;
    const right = pb[index] ?? 0n;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

function setVersion(file: string, version: string): void {
  const data = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
  data.version = version;
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
}

function main(argv: string[]): number {
  const index = argv.indexOf('--version');
  const target = index >= 0 ? argv[index + 1] : undefined;
  if (target === undefined || target.startsWith('--')) {
    console.error('用法：node platform/tools/release.ts --version <x.y.z>');
    return 2;
  }
  if (!SEMVER.test(target)) {
    console.error(`版本必须是严格 SemVer x.y.z（不接受前导零或预发布后缀）：${target}`);
    return 2;
  }
  const rootPkg = JSON.parse(fs.readFileSync(ROOT_PACKAGE, 'utf8')) as { version?: string };
  const current = readManifestFile()?.version ?? rootPkg.version ?? '0.0.0';
  if (compare(target, current) <= 0) {
    console.error(`版本只允许前进：当前 ${current}，目标 ${target}`);
    return 1;
  }

  setVersion(ROOT_PACKAGE, target);
  setVersion(CLI_PACKAGE, target);
  writeManifestFile(buildReleaseManifest());

  console.log(`[release] 版本 ${current} → ${target}`);
  console.log('  已同步：package.json、tooling/workspace/manager/publish/package.json、platform/releases/manifest.json');
  console.log('  下一步（授权门）：提交 → 打 tag v' + target + ' → 由发布流水线执行 npm publish');
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
