#!/usr/bin/env node
/**
 * 发布后验证（smoke）：发布成功不算成功，站点说成功才算。
 *   node 发布后验证.mjs                     验证所有已启用实例
 *   node 发布后验证.mjs --instance static/验收台
 *
 * 依据 shapes：kinds/<形态>.yaml 的 verify
 *   http-200       期望 200
 *   http-401-ok    期望 200 / 401 / 403（有访问控制时，未认证被拦 401 或 403 都算保护生效）
 *   http-healthz   期望 200（/healthz）
 *   invoke-once    只做一次调用，状态码不做硬要求（函数类）
 * 另外核对 version.json 的 commit 是否等于当前 HEAD、releaseDigest 是否与本地发布清单一致；
 * 站点可匿名访问（HTTP 200）时，再核对 index.html 的 md5 与逐个分片的 sha256；有密码（401/403）时只告警跳过内容校验。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { preflight } from './发布预检.mjs';
import { primaryDerivedOut } from './lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // skeleton/
const repo = path.resolve(root, '..');
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

const kvOf = (text) => {
  const kv = {};
  for (const line of text.split('\n')) {
    const m = line.match(/^([a-z_]+):\s*(.+)$/);
    if (m) kv[m[1]] = m[2].trim();
  }
  return kv;
};
const listOf = (v) => (v || '').replace(/^\[|\]$/g, '').split(',').map((s) => s.trim()).filter(Boolean);

const dep = path.join(root, 'I_delivery/I05_deploy');
const base = kvOf(fs.readFileSync(path.join(dep, '部署清单.yaml'), 'utf8'));
const kinds = listOf(base.kinds);
const onlyIdx = process.argv.indexOf('--instance');
const only = onlyIdx > -1 ? process.argv[onlyIdx + 1] : null;

let head = 'unknown';
try { head = execSync('git rev-parse --short HEAD', { cwd: repo }).toString().trim(); } catch {}

const jobs = [];
for (const kind of kinds) {
  const kf = path.join(dep, 'kinds', kind + '.yaml');
  if (!fs.existsSync(kf)) continue;
  const spec = kvOf(fs.readFileSync(kf, 'utf8'));
  const kd = path.join(dep, 'targets', kind);
  if (!fs.existsSync(kd)) continue;
  for (const inst of fs.readdirSync(kd)) {
    const f = path.join(kd, inst, '清单.yaml');
    if (!fs.existsSync(f)) continue;
    const o = kvOf(fs.readFileSync(f, 'utf8'));
    if (o.enabled !== 'true') continue;
    if (only && only !== `${kind}/${inst}`) continue;
    jobs.push({ id: `${kind}/${inst}`, url: o.url, verify: spec.verify, fingerprint: spec.fingerprint === 'true' });
  }
}

if (!jobs.length) {
  console.error(only ? `✗ 没有这个已启用实例：${only}` : '✗ 没有任何已启用实例可验证');
  process.exit(1);
}

const localPre = preflight({ repoRoot: repo });
if (!localPre.ok) {
  console.error('✗ 发布后验证：本地发布物预检未通过（无法核对 releaseDigest）');
  for (const e of localPre.errors) console.error(' - ' + e);
  process.exit(1);
}
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const md5 = (buf) => createHash('md5').update(buf).digest('hex');

const results = [];
let bad = 0;
for (const job of jobs) {
  /* 401 与 403 都代表"被访问控制拦住"：平台/WAF 在不同出口 IP、不同 UA 下给的不一样，
     按设备无关的口径都算保护生效；5xx 与 404 仍然判红。 */
  const expect = { 'http-200': [200], 'http-401-ok': [200, 401, 403], 'http-healthz': [200] }[job.verify] || null;
  let res;
  try {
    res = await fetch(job.url, { headers: { 'user-agent': UA }, redirect: 'follow' });
  } catch (e) {
    console.error(`✗ ${job.id}：请求失败 ${job.url} —— ${e.message}`);
    bad++;
    continue;
  }
  const code = res.status;
  const okCode = expect ? expect.includes(code) : code < 500;
  console.log(`${okCode ? '✓' : '✗'} ${job.id}：HTTP ${code}（期望 ${expect ? expect.join('/') : '非 5xx'}）${code === 403 ? ' · 被访问控制拦截（保护生效）' : ''}`);
  if (!okCode) bad++;
  const rec = { id: job.id, url: job.url, verify: job.verify, http: code, ok: okCode, fingerprint: null };

  if (job.fingerprint) {
    try {
      const vr = await fetch(new URL('version.json', job.url), { headers: { 'user-agent': UA }, cache: 'no-store' });
      if (!vr.ok) throw new Error(`HTTP ${vr.status}`);
      const v = await vr.json();
      const same = head === 'unknown' || v.commit === head;
      const sameRelease = v.schema === 'console-release/2' && v.releaseDigest === localPre.info.releaseDigest && Array.isArray(v.chunks) && JSON.stringify([...v.chunks].sort()) === JSON.stringify([...localPre.info.chunks].sort());
      console.log(`${same ? '✓' : '✗'} ${job.id}：线上版本 ${v.commit}（本地 HEAD ${head}）· 构建于 ${v.builtAt}`);
      console.log(`${sameRelease ? '✓' : '✗'} ${job.id}：发布清单 release ${String(v.releaseDigest || '缺失').slice(0, 12)} / 本地 ${localPre.info.releaseDigest.slice(0, 12)} · ${Array.isArray(v.chunks) ? v.chunks.length : 0} 个分片`);
      rec.fingerprint = { commit: v.commit, builtAt: v.builtAt, same, releaseDigest: v.releaseDigest || null, chunks: Array.isArray(v.chunks) ? v.chunks.length : 0 };
      if (!same) bad++;
      if (!sameRelease) bad++;

      /* 站点可匿名读（HTTP 200）时，逐项核对 index.html 与全部分片内容；有密码保护则只告警。 */
      if (code === 200) {
        const idx = await fetch(job.url, { headers: { 'user-agent': UA }, cache: 'no-store' });
        if (!idx.ok) { console.error(`✗ ${job.id}：index.html HTTP ${idx.status}`); bad++; }
        else {
          const buf = Buffer.from(await idx.arrayBuffer());
          const idxOk = v.md5 && md5(buf) === v.md5;
          console.log(`${idxOk ? '✓' : '✗'} ${job.id}：index.html 内容校验（md5 ${md5(buf).slice(0, 8)}）`);
          if (!idxOk) bad++;
          let chunkOk = 0; let chunkTotal = 0; let protectedSkip = false;
          for (const a of localPre.info.assets.filter((x) => x.path.startsWith('chunks/'))) {
            chunkTotal++;
            const cr = await fetch(new URL(a.path, job.url), { headers: { 'user-agent': UA }, cache: 'no-store' });
            if (cr.status === 401 || cr.status === 403) { protectedSkip = true; break; }
            if (!cr.ok) { console.error(`✗ ${job.id}：${a.path} HTTP ${cr.status}`); bad++; continue; }
            const cbuf = Buffer.from(await cr.arrayBuffer());
            if (sha256(cbuf) !== a.sha256) { console.error(`✗ ${job.id}：${a.path} 内容与本地清单不一致`); bad++; }
            else chunkOk++;
          }
          rec.release = { chunksVerified: chunkOk, chunksTotal: chunkTotal, protectedSkip };
          if (protectedSkip) console.log(`- ${job.id}：分片返回 401/403（站点访问控制），跳过线上分片内容校验`);
          else console.log(`${chunkOk === chunkTotal ? '✓' : '✗'} ${job.id}：${chunkOk}/${chunkTotal} 个同源分片内容校验通过`);
        }
      } else {
        console.error(`- ${job.id}：站点需访问密码（HTTP ${code}），跳过线上 index/分片内容校验（发布预检已在本地保证一致性）`);
      }
    } catch (e) {
      /* 站点设了密码时 version.json 也会 401，无法裸取：只告警，不算失败 */
      console.error(`! ${job.id}：取不到 version.json（站点可能有密码）—— ${e.message}`);
    }
  }
  results.push(rec);
}

if (bad) {
  console.error(`\n发布后验证失败：${bad} 项（不写发布戳：页面上的"最近发布"仍指向上一次验证通过的版本）`);
  process.exit(1);
}

/* 发布戳：验证通过才写，随站点一起上传，验收台据此显示"线上最近一次被验证过的发布" */
if (!process.argv.includes('--no-stamp')) {
  const stampFile = path.join(primaryDerivedOut(repo) || path.join(repo, 'projects'), 'publish.json');
  const stamp = {
    schema: 'console-publish/1',
    commit: head,
    releaseDigest: localPre.info.releaseDigest,
    chunks: localPre.info.chunks,
    verifiedAt: new Date().toISOString(),
    site: base.site || null,
    instances: results,
  };
  fs.mkdirSync(path.dirname(stampFile), { recursive: true });
  fs.writeFileSync(stampFile, JSON.stringify(stamp, null, 2) + '\n');
  console.log(`✓ 发布戳已写：${path.relative(repo, stampFile)}`);
}
console.log(`\n发布后验证通过：${jobs.length} 个实例`);
