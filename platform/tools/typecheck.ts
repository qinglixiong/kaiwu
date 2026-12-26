#!/usr/bin/env node
/**
 * 第一方 TypeScript 显式类型检查门禁。
 * - 优先使用仓库本地锁定的 TypeScript（npm install 后 node_modules/typescript）；
 * - 未安装本地编译器时回退 PATH 上的 tsc，仍不可用则失败并提示安装；
 * - Node 的类型剥离不计作类型检查。
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../..');
const localTsc = path.join(repoRoot, 'node_modules', 'typescript', 'bin', 'tsc');
const configs = [
  path.join(repoRoot, 'tsconfig.json'),
  path.join(repoRoot, 'templates/standalone/frontend/tsconfig.json'),
  path.join(repoRoot, 'templates/standalone/backend/tsconfig.json'),
];

if (!fs.existsSync(localTsc)) {
  console.error('✗ 未找到 TypeScript 编译器。请在仓库根执行 npm install（或 npm ci）后重试。');
  process.exit(1);
}

for (const config of configs) {
  const args = ['--noEmit', '-p', config];
  const result = spawnSync(process.execPath, [localTsc, ...args], { cwd: repoRoot, encoding: 'utf8' });
  if (result.error) {
    console.error('✗ 无法启动 TypeScript 编译器：' + String(result.error.message || result.error));
    process.exit(1);
  }
  if (result.status !== 0) {
    process.stderr.write(result.stdout || '');
    process.stderr.write(result.stderr || '');
    process.exit(result.status ?? 1);
  }
}
console.log('✓ 类型检查通过：全仓第一方 TS（含 platform/tooling/projects/examples/templates 工具链）+ templates/standalone 前后端（strict + noEmit）');
