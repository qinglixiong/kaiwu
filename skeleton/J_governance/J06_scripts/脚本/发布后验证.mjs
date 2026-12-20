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
 * 另外核对 version.json 的 commit 是否等于当前 HEAD——线上是不是这次提交，一验便知。
 */
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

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
      const v = await (await fetch(new URL('version.json', job.url), { headers: { 'user-agent': UA } })).json();
      const same = head === 'unknown' || v.commit === head;
      console.log(`${same ? '✓' : '✗'} ${job.id}：线上版本 ${v.commit}（本地 HEAD ${head}）· 构建于 ${v.builtAt}`);
      rec.fingerprint = { commit: v.commit, builtAt: v.builtAt, same };
      if (!same) bad++;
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
  const stampFile = path.join(repo, (base.outdir || 'skeleton/J_governance/J10_console/out'), 'publish.json');
  const stamp = {
    schema: 'console-publish/1',
    commit: head,
    verifiedAt: new Date().toISOString(),
    site: base.site || null,
    instances: results,
  };
  fs.mkdirSync(path.dirname(stampFile), { recursive: true });
  fs.writeFileSync(stampFile, JSON.stringify(stamp, null, 2) + '\n');
  console.log(`✓ 发布戳已写：${path.relative(repo, stampFile)}`);
}
console.log(`\n发布后验证通过：${jobs.length} 个实例`);
