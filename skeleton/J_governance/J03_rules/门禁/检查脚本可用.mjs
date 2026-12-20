#!/usr/bin/env node
// R-GOV-02 脚本可用：统一入口引用的脚本必须存在、能被 node 解析（--check 语法），
// 且提交前钩子必须存在——门禁不能只靠"记得跑"。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const entryFile = path.join(root, 'J_governance/J06_scripts/脚本/检查全部.mjs');
const entry = fs.readFileSync(entryFile, 'utf8');
const errors = [];

/* 入口里声明的每个脚本路径 */
const declared = [...entry.matchAll(/\['[^']*',\s*\['([^']+\.mjs)'/g)].map((m) => m[1]);
for (const rel of declared) {
  if (!fs.existsSync(path.join(root, rel))) errors.push(`统一入口引用的脚本不存在：${rel}`);
}

/* 所有门禁/脚本/构建脚本都能被 node 解析 */
const dirs = ['J_governance/J03_rules/门禁', 'J_governance/J06_scripts/脚本', 'I_delivery/I01_build'];
let checked = 0;
for (const d of dirs) {
  for (const f of fs.readdirSync(path.join(root, d)).filter((n) => n.endsWith('.mjs'))) {
    const r = spawnSync(process.execPath, ['--check', path.join(root, d, f)], { encoding: 'utf8' });
    checked++;
    if (r.status !== 0) errors.push(`语法检查失败：${d}/${f}\n${(r.stderr || '').split('\n')[0]}`);
  }
}

/* 提交前钩子：仓库内必须有，且已指向 .githooks */
const hook = path.join(root, '..', '.githooks/pre-commit');
if (!fs.existsSync(hook)) errors.push('缺少 .githooks/pre-commit：门禁只能靠人记得跑');
else if (!/检查全部\.mjs/.test(fs.readFileSync(hook, 'utf8'))) errors.push('.githooks/pre-commit 没有调用 检查全部.mjs');

/* 提交后钩子：发布主通道是 CI，本地钩子不得默认发布，必须带 LOCAL_PUBLISH 开关（R-GOV-04） */
const postHook = path.join(root, '..', '.githooks/post-commit');
if (!fs.existsSync(postHook)) errors.push('缺少 .githooks/post-commit：找不到"发布只走 CI"的声明（R-GOV-04）');
else {
  const src = fs.readFileSync(postHook, 'utf8');
  if (!/LOCAL_PUBLISH/.test(src)) errors.push('.githooks/post-commit 缺少 LOCAL_PUBLISH 开关：本地与 CI 会互相覆盖');
  if (!/发布验收台\.mjs/.test(src)) errors.push('.githooks/post-commit 没有保留应急发布入口（LOCAL_PUBLISH=1 时调用 发布验收台.mjs）');
  if (!/--if-changed/.test(src)) errors.push('.githooks/post-commit 的应急发布缺少 --if-changed');
}

if (errors.length) {
  console.error('✗ 脚本可用性 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`脚本可用：入口声明 ${declared.length} 个脚本全部存在，${checked} 个脚本语法通过，提交前后钩子就位`);
