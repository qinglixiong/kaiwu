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
import { preflight } from './发布预检.mjs';
import { derivedOut } from './lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
const repo = path.resolve(skeleton, '..');
const envFile = path.join(repo, '.local/env.local');
const recordFile = path.join(repo, '.local/publish.json');
const outDir = derivedOut(repo);
if (!outDir) { console.error('✗ 未找到派生站点产物目录（projects/<id>/project.json 需声明 derived）'); process.exit(1); }
const ifChanged = process.argv.includes('--if-changed');
/* 部署单一事实源：站点名与产物目录以 I05 部署清单 base 为准，应急发布与 CI 同口径 */
const deployYaml = fs.readFileSync(path.join(skeleton, 'I_delivery/I05_deploy/部署清单.yaml'), 'utf8');
const yamlVal = (key) => { const m = deployYaml.match(new RegExp('^' + key + ':\\s*(.+)$', 'm')); return m ? m[1].trim() : ''; };
const manifestSite = yamlVal('site');
const manifestOut = yamlVal('outdir');
const publishOutDir = manifestOut ? path.join(repo, manifestOut) : outDir;
if (path.resolve(publishOutDir) !== path.resolve(outDir)) {
  console.error(`✗ 部署清单 outdir=${manifestOut} 与派生站点产物目录不一致`);
  process.exit(1);
}

/* 发布预检是唯一事实源：外壳/全部分片/version.json 清单/HEAD 一致性任一不过都不上传 */
const pre = preflight({ repoRoot: repo, outDir: publishOutDir });
if (!pre.ok) {
  console.error('✗ 发布预检未通过，拒绝上传：');
  for (const e of pre.errors) console.error(' - ' + e);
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

const site = conf.RTH_SITE || manifestSite;
if (!site) { console.error('✗ 部署清单缺 site，且 RTH_SITE 未设置'); process.exit(1); }
const deno = conf.RTH_DENO_PATH || path.join(process.env.HOME || '', '.deno/bin/deno');
const url = site.includes('.') ? `https://${site}` : `https://${site}.rth1.xyz`;

/* 内容指纹：覆盖 index + 全部分片的 releaseDigest；同一份产物只发布一次（提交钩子按此判断） */
const md5 = pre.info.md5;
const releaseDigest = pre.info.releaseDigest;
let last = {};
try { last = JSON.parse(fs.readFileSync(recordFile, 'utf8')); } catch { last = {}; }
if (ifChanged && last.releaseDigest === releaseDigest) {
  console.log(`= 产物未变（release ${releaseDigest.slice(0, 12)}），跳过发布：${last.url || url}`);
  process.exit(0);
}

const cli = (args) => spawnSync(deno, ['-Ar', 'https://host.retiehe.com/cli', ...args], {
  cwd: repo,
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

console.log(`→ 部署 ${path.relative(repo, publishOutDir)} → ${site}`);
const dep = cli(['deploy', '--site', site, '--outdir', path.relative(repo, publishOutDir)]);
if (dep.status !== 0) {
  console.error('✗ 部署失败：' + strip(dep.stderr).split('\n').slice(-3).join(' '));
  process.exit(1);
}
console.log(strip(dep.stdout).split('\n').slice(-6).join('\n'));

/* 发布成功 ≠ 上线成功：本地应急通道也跑同一份发布后验证，通过才落记录 */
const verify = spawnSync(process.execPath, [path.join(here, '发布后验证.mjs'), '--no-stamp'], {
  cwd: skeleton,
  env: { ...process.env, RTH_API_KEY: key },
  stdio: 'inherit',
});
if (verify.status !== 0) {
  console.error('✗ 发布后验证未通过：不更新 .local/publish.json');
  process.exit(1);
}

const commit = spawnSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: repo, encoding: 'utf8' }).stdout?.trim() || '';
fs.writeFileSync(recordFile, JSON.stringify({
  schema: 'console-publish-local/2', site, url, commit, md5, releaseDigest,
  chunks: pre.info.chunks, assets: pre.info.assets.map((a) => a.path), at: new Date().toISOString(),
}, null, 2) + '\n');

console.log(`\n✓ 已发布并验证：${url}`);
console.log(`  对应提交：${commit || '（未提交）'} · release ${releaseDigest.slice(0, 12)} · ${pre.info.chunks.length} 个分片 · 记录写入 .local/publish.json`);
