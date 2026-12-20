#!/usr/bin/env node
// 安装提交前钩子：把 core.hooksPath 指向仓库内 .githooks（每个克隆执行一次）
// 用法：node skeleton/J_governance/J06_scripts/脚本/安装钩子.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const repo = path.resolve(root, '..');
const hook = path.join(repo, '.githooks/pre-commit');

if (!fs.existsSync(hook)) {
  console.error('✗ 缺少 .githooks/pre-commit');
  process.exit(1);
}
fs.chmodSync(hook, 0o755);

const r = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: repo, encoding: 'utf8' });
if (r.status !== 0) {
  console.error('✗ 设置 core.hooksPath 失败：' + (r.stderr || '').trim());
  process.exit(1);
}
const cur = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: repo, encoding: 'utf8' });
console.log(`✓ 提交前钩子已安装：core.hooksPath = ${(cur.stdout || '').trim()}`);
