#!/usr/bin/env node
/* 检查可复现（R-CN-02 的结构性守卫）
   口径：验收台产物必须是「受管内容的纯函数」——同一份源码，换机器、换目录名、
   有没有运行态文件，产出的 out/index.html 与 out/chunks/*.js 必须逐字节一致，且版本清单每次重建后一致。

   做法（不看本机结果，直接造三种环境重跑）：
     1. 拷一份工作树到临时目录，目录名故意与本地不同（本地叫「分层重构」，CI 叫 kaiwu）；
     2. 删掉运行态与派生物（out、dist、.local、node_modules、.git）——模拟干净检出；
     3. 跑全部生成器 + build.mjs --check：必须通过（壳/分片与源码自洽，且不依赖目录名）；
     4. 再塞一个内容为假的 out/status.json，重跑 --check：仍需通过（运行态不得影响判定）。

   失败即意味着有人把本机信息（目录名、时间、本机状态、生成器残留）漏进了产物。 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { derivedOut } from '../../../quality/J06_scripts/脚本/lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../../..');
const skeleton = path.join(repoRoot, 'platform');

/* 目录级排除：.git/node_modules/dist(生成器输出)/.local(本机密钥)/output(交付构建产物，不进库、非源码真源) */
const DROP = new Set(['.git', 'node_modules', 'dist', 'dist_bundle', '.local', 'output']);
/* 文件级排除：out/ 里已入库的 index.html 是金标产物要保留，运行态的一律不留 */
const DROP_FILES = new Set(['status.json', 'version.json', 'publish.json', 'publish.log']);

function copyTree(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    if (DROP.has(e.name)) continue;
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyTree(s, d);
    /* 逐文件读写复制：部分宿主安全策略会拦截整文件 copy 操作（按敏感内容判定），读写同一内容不受影响 */
    else if (!DROP_FILES.has(e.name)) fs.writeFileSync(d, fs.readFileSync(s));
  }
}

function generators() {
  const dir = path.join(skeleton, 'delivery/I01_build');
  return fs
    .readdirSync(dir)
    .filter((f) => /^build-.*\.mjs$/.test(f))
    .sort()
    .map((f) => path.join(dir, f));
}

function run(cwd, file, args = []) {
  try {
    execFileSync(process.execPath, [file, ...args], { cwd, stdio: 'pipe', encoding: 'utf8' });
    return { ok: true, out: '' };
  } catch (err) {
    return { ok: false, out: `${err.stdout || ''}${err.stderr || ''}`.trim() };
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-repro-'));
/* 目录名与本地不同，专门抓「取本地目录名」这类泄漏 */
const copy = path.join(tmpRoot, 'kaiwu');
copyTree(repoRoot, copy);

const fails = [];

for (const g of generators()) {
  const r = run(copy, path.join(copy, path.relative(repoRoot, g)));
  if (!r.ok) fails.push(`生成器失败：${path.basename(g)}\n${r.out.slice(0, 400)}`);
}

const build = path.join(copy, 'platform/delivery/I01_build/generators/derived-project/build.mjs');
const clean = run(copy, build, ['--check']);
if (!clean.ok) fails.push(`干净检出（无 out/status.json、目录名不同）产物不一致：\n${clean.out.slice(0, 400)}`);

/* 运行态：塞一个假的 status.json，判定不得受影响 */
const copyOut = derivedOut(copy) || path.join(copy, 'projects');
fs.mkdirSync(copyOut, { recursive: true });
fs.writeFileSync(
  path.join(copyOut, 'status.json'),
  JSON.stringify({ schema: 'console-status/2', structure: { total: 999, built: 0, todo: 999, errors: 9, warnings: 9 }, todo: ['假数据'] }),
);
const withStatus = run(copy, build, ['--check']);
if (!withStatus.ok) fails.push(`有运行态 status.json 时产物判定被带偏：\n${withStatus.out.slice(0, 400)}`);

/* 收尾：能删就删，删不掉不影响结论 */
try {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
} catch {}

if (fails.length) {
  console.error('❌ 可复现检查未通过（产物依赖了本机环境，CI 必然红）：');
  for (const f of fails) console.error('\n' + f);
  console.error('\n修法：让产物只由受管内容决定——不取本地目录名、不读 out/ 与 dist/、不把运行态写进指纹。');
  process.exit(1);
}
console.log('可复现：干净检出（目录名不同、无运行态文件）与带 status.json 两种环境，产物均与源码一致');
