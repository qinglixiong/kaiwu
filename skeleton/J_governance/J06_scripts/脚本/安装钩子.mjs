#!/usr/bin/env node
// 安装仓库钩子：把 core.hooksPath 指向仓库内 .githooks（每个克隆执行一次）
//   pre-commit  提交前跑统一检查（红就拒绝提交）
//   commit-msg  提交分级标签门（R-CN-21：无 [std]/[card:S<n>]/[emg] 拒提交）
//   post-commit 提交后发布验收台（产物变了才上传，失败不阻断提交）
// 用法：node skeleton/J_governance/J06_scripts/脚本/安装钩子.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const repo = path.resolve(root, '..');
const hooks = ['pre-commit', 'commit-msg', 'post-commit'];

for (const name of hooks) {
  const file = path.join(repo, '.githooks', name);
  if (!fs.existsSync(file)) {
    console.error(`✗ 缺少 .githooks/${name}`);
    process.exit(1);
  }
  fs.chmodSync(file, 0o755);
}

const r = spawnSync('git', ['config', 'core.hooksPath', '.githooks'], { cwd: repo, encoding: 'utf8' });
if (r.status !== 0) {
  console.error('✗ 设置 core.hooksPath 失败：' + (r.stderr || '').trim());
  process.exit(1);
}
const cur = spawnSync('git', ['config', '--get', 'core.hooksPath'], { cwd: repo, encoding: 'utf8' });
console.log(`✓ 钩子已安装：core.hooksPath = ${(cur.stdout || '').trim()}（${hooks.join(' / ')}）`);
