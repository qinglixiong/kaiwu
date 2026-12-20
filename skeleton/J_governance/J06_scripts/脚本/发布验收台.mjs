#!/usr/bin/env node
// 发布验收台到固定地址：热铁盒静态托管（与驾驶舱同一平台、同一 Key 体系）
// 用法：node skeleton/J_governance/J06_scripts/脚本/发布验收台.mjs [--if-changed]
//   --if-changed：产物内容与上次发布一致就跳过（提交后钩子用它，避免每次都传 1.4MB）
// 前置：本机 .local/env.local 里填好 RTH_API_KEY（Key 不进 Git、不写文档）
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
const repo = path.resolve(skeleton, '..');
const envFile = path.join(repo, '.local/env.local');
const recordFile = path.join(repo, '.local/publish.json');
const outDir = path.join(skeleton, 'J_governance/J10_console/out');
const ifChanged = process.argv.includes('--if-changed');

if (!fs.existsSync(path.join(outDir, 'index.html'))) {
  console.error('✗ 产物不存在：先跑 node skeleton/J_governance/J10_console/src/build.mjs');
  process.exit(1);
}
if (!fs.existsSync(envFile)) {
  console.error(`✗ 缺少本地密钥文件：${envFile}\n  照 .local/env.local 模板建一份，填 RTH_API_KEY`);
  process.exit(1);
}

const conf = Object.fromEntries(
  fs.readFileSync(envFile, 'utf8').split('\n')
    .filter((l) => l.includes('=') && !l.trim().startsWith('#'))
    .map((l) => { const i = l.indexOf('='); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);

const key = conf.RTH_API_KEY;
if (!key) {
  console.error('✗ RTH_API_KEY 为空，暂不能发布。');
  console.error('  取 Key：热铁盒后台 → 账号 / 部署 → API Key（驾驶舱的 Key 当时没有落盘，这里需要填一次）');
  console.error(`  填到：${envFile} 的 RTH_API_KEY= 后面`);
  process.exit(2);
}

const site = conf.RTH_SITE || 'layered-console';
const deno = conf.RTH_DENO_PATH || path.join(process.env.HOME || '', '.deno/bin/deno');
const url = site.includes('.') ? `https://${site}` : `https://${site}.rth1.xyz`;

/* 内容指纹：同一份产物只发布一次（提交钩子按此判断要不要上传） */
const md5 = crypto.createHash('md5').update(fs.readFileSync(path.join(outDir, 'index.html'))).digest('hex');
let last = {};
try { last = JSON.parse(fs.readFileSync(recordFile, 'utf8')); } catch { last = {}; }
if (ifChanged && last.md5 === md5) {
  console.log(`= 产物未变（md5 ${md5.slice(0, 8)}），跳过发布：${last.url || url}`);
  process.exit(0);
}

const cli = (args) => spawnSync(deno, ['-Ar', 'https://host.retiehe.com/cli', ...args], {
  cwd: skeleton,
  env: { ...process.env, RTH_API_KEY: key, NO_COLOR: '1' },
  encoding: 'utf8',
});

const strip = (s) => (s || '').replace(/\u001b\[[0-9;]*m/g, '');

const list = cli(['site', 'list']);
if (list.status !== 0) {
  console.error('✗ 拉取站点列表失败：' + strip(list.stderr).split('\n').slice(-3).join(' '));
  process.exit(1);
}
const sites = strip(list.stdout).split('\n').map((l) => l.trim()).filter((l) => l && !/^(Download|Retinbox)/.test(l));

if (!sites.includes(site)) {
  console.log(`→ 首次发布，创建站点 ${site}`);
  const created = cli(['site', 'create', site]);
  if (created.status !== 0) {
    console.error('✗ 创建站点失败：' + strip(created.stderr).split('\n').slice(-3).join(' '));
    process.exit(1);
  }
}

console.log(`→ 部署 ${path.relative(repo, outDir)} → ${site}`);
const dep = cli(['deploy', '--site', site, '--outdir', path.relative(skeleton, outDir)]);
if (dep.status !== 0) {
  console.error('✗ 部署失败：' + strip(dep.stderr).split('\n').slice(-3).join(' '));
  process.exit(1);
}
console.log(strip(dep.stdout).split('\n').slice(-6).join('\n'));

const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout?.trim() || '';
fs.writeFileSync(recordFile, JSON.stringify({ site, url, commit, md5, at: new Date().toISOString() }, null, 2) + '\n');

console.log(`\n✓ 已发布：${url}`);
console.log(`  对应提交：${commit || '（未提交）'} · md5 ${md5.slice(0, 8)} · 记录写入 .local/publish.json`);
