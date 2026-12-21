#!/usr/bin/env node
/**
 * 发布预检（J10 验收台 · 单一事实源）：上传前把「整目录发布物」核清楚。
 *   node 发布预检.mjs [--json]
 *
 * 检查：
 *   1) index.html 存在且 ≤4 MiB，数据块可解析，内容分片映射完整；
 *   2) 每个 out/chunks/<id>.js 存在、结构合法（prefix + JSON + ;）、≤4 MiB，且没有多余旧分片；
 *   3) 壳层无外链，仅允许同源相对 chunks/*.js；
 *   4) version.json（console-release/2）与本次产物逐项一致：commit==HEAD、md5、chunks、assets、releaseDigest。
 *
 * 任何一项失败即退出码 1：供 CI、发布验收台、导出打包脚本共同调用（本地入口统一走 启动.mjs console → server.mjs 的产物服务）。
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { derivedOut } from './lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultSkeleton = path.resolve(here, '../../..');
const defaultRepo = path.resolve(defaultSkeleton, '..');
const MAX_BYTES = 4 * 1024 * 1024;

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const md5 = (text) => createHash('md5').update(text).digest('hex');

export function preflight({ repoRoot = defaultRepo, outDir = null, checkHead = true } = {}) {
  const skeleton = path.join(repoRoot, 'skeleton');
  const dir = outDir || derivedOut(repoRoot);
  if (!dir) return { ok: false, errors: ['未找到声明 derived 的项目（projects/<id>/project.json）'], warnings: [], info: { outDir: null, chunks: [], assets: [], releaseDigest: null, md5: null, commit: null } };
  const errors = [];
  const warnings = [];
  const info = { outDir: dir, chunks: [], assets: [], releaseDigest: null, md5: null, commit: null };

  const indexFile = path.join(dir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    errors.push(`缺产物 ${path.relative(repoRoot, indexFile)}（先跑 node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs）`);
    return { ok: false, errors, warnings, info };
  }
  const html = fs.readFileSync(indexFile, 'utf8');
  const htmlBytes = Buffer.byteLength(html, 'utf8');
  info.md5 = md5(html);
  if (htmlBytes > MAX_BYTES) errors.push(`index.html ${(htmlBytes / 1048576).toFixed(2)} MiB 超过 4 MiB 单文件上限`);

  const dataMatch = html.match(/window\.__CONSOLE__=(\{[\s\S]*?\});<\/script>/);
  if (!dataMatch) {
    errors.push('index.html 里找不到 __CONSOLE__ 数据块');
    return { ok: false, errors, warnings, info };
  }
  let data = null;
  try { data = JSON.parse(dataMatch[1]); } catch (e) { errors.push(`__CONSOLE__ 不是合法 JSON：${e.message}`); return { ok: false, errors, warnings, info }; }

  const shellHtml = html.replace(/<script>window\.__CONSOLE__=[\s\S]*?<\/script>/, '');
  for (const m of shellHtml.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const u = m[1];
    if (/^(#|data:)/.test(u)) continue;
    if (!/^chunks\/[A-Za-z0-9._-]+\.js$/.test(u)) errors.push(`index.html 含不允许的外部/越级引用：${u}`);
  }
  const styleCss = [...shellHtml.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((x) => x[1]).join('\n');
  const badUrls = styleCss.match(/url\(\s*["']?(?!data:)[^)"']+["']?\s*\)/g) || [];
  if (badUrls.length) errors.push(`index.html CSS 含外部 url()：${badUrls.slice(0, 3).join(', ')}`);

  const chunkIds = Array.isArray(data.chunks) ? data.chunks : [];
  const meta = data.content || {};
  const usedChunks = new Set();
  for (const [p, m] of Object.entries(meta)) {
    if (!m.chunk) { errors.push(`内容 ${p} 缺分片映射 chunk`); continue; }
    usedChunks.add(m.chunk);
    if (!chunkIds.includes(m.chunk)) errors.push(`内容 ${p} 指向未声明的分片 ${m.chunk}`);
  }
  if (!chunkIds.length) errors.push('数据块缺 chunks 分片清单');
  for (const id of usedChunks) if (!chunkIds.includes(id)) errors.push(`分片 ${id} 未被 chunks 清单声明`);

  const chunkDir = path.join(dir, 'chunks');
  const presentChunks = new Map();
  for (const id of [...new Set(chunkIds)].sort()) {
    const f = path.join(chunkDir, `${id}.js`);
    if (!fs.existsSync(f)) { errors.push(`缺分片 out/chunks/${id}.js`); continue; }
    const code = fs.readFileSync(f, 'utf8');
    const bytes = Buffer.byteLength(code, 'utf8');
    if (bytes > MAX_BYTES) errors.push(`分片 chunks/${id}.js ${(bytes / 1048576).toFixed(2)} MiB 超过 4 MiB 上限`);
    const prefix = `window.__KAIWU_CHUNKS__=window.__KAIWU_CHUNKS__||{};window.__KAIWU_CHUNKS__[${JSON.stringify(id)}]=`;
    if (!code.startsWith(prefix) || !code.trim().endsWith(';')) { errors.push(`分片 chunks/${id}.js 结构非法`); continue; }
    try {
      const pack = JSON.parse(code.slice(prefix.length, -1));
      for (const p of Object.keys(meta).filter((k) => meta[k].chunk === id)) {
        if (!pack[p] || typeof pack[p].html !== 'string') errors.push(`内容 ${p} 在分片 ${id} 中缺失`);
      }
      presentChunks.set(id, { code, bytes, sha256: sha256(code), md5: md5(code) });
    } catch (e) { errors.push(`分片 chunks/${id}.js 不是合法 JSON：${e.message}`); }
  }
  info.chunks = [...presentChunks.keys()];
  if (fs.existsSync(chunkDir)) {
    for (const f of fs.readdirSync(chunkDir)) {
      if (/^c-[0-9a-f]+\.js$/.test(f) && !chunkIds.includes(f.replace(/\.js$/, ''))) {
        errors.push(`多余旧分片 out/chunks/${f}（跑 node build.mjs 重新生成）`);
      }
    }
  }

  const expectedAssets = [
    { path: 'index.html', bytes: htmlBytes, md5: info.md5, sha256: sha256(html) },
    ...[...presentChunks.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, x]) => ({ path: `chunks/${id}.js`, bytes: x.bytes, md5: x.md5, sha256: x.sha256 })),
  ];
  info.assets = expectedAssets;
  const releaseDigest = sha256(expectedAssets.map((a) => `${a.path}:${a.sha256}`).join('\n'));
  info.releaseDigest = releaseDigest;

  const versionFile = path.join(dir, 'version.json');
  if (!fs.existsSync(versionFile)) {
    errors.push('缺 version.json：发布物必须带版本清单（跑 node build.mjs 重新生成）');
  } else {
    let v = null;
    try { v = JSON.parse(fs.readFileSync(versionFile, 'utf8')); } catch (e) { errors.push(`version.json 解析失败：${e.message}`); }
    if (v) {
      info.commit = v.commit || null;
      if (v.schema !== 'console-release/2') errors.push(`version.json schema 应为 console-release/2（现为 ${v.schema || '缺失'}）`);
      if (v.artifact !== 'index.html') errors.push(`version.json artifact 应为 index.html（现为 ${v.artifact}）`);
      if (v.md5 !== info.md5) errors.push('version.json md5 与当前 index.html 不一致（产物/版本清单不同步）');
      const vChunks = Array.isArray(v.chunks) ? [...v.chunks].sort() : [];
      const curChunks = [...presentChunks.keys()].sort();
      if (JSON.stringify(vChunks) !== JSON.stringify(curChunks)) errors.push('version.json chunks 与 out/chunks 不一致');
      if (v.releaseDigest !== releaseDigest) errors.push('version.json releaseDigest 与当前发布物不一致（构建未重跑或分片缺失）');
      const vAssets = Array.isArray(v.assets) ? v.assets : [];
      const norm = (a) => `${a.path}|${a.bytes}|${a.md5}|${a.sha256}`;
      if (JSON.stringify(vAssets.map(norm)) !== JSON.stringify(expectedAssets.map(norm))) errors.push('version.json assets 清单与当前发布文件不一致');
      if (checkHead) {
        let head = null;
        try { head = execSync('git rev-parse --short HEAD', { cwd: repoRoot, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim(); } catch {}
        if (head && v.commit !== head) errors.push(`version.json commit ${v.commit} 不等于当前 HEAD ${head}（重新 build 后再发布）`);
      }
    }
  }

  return { ok: errors.length === 0, errors, warnings, info };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const r = preflight();
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify(r, null, 2));
  } else if (!r.ok) {
    console.error('✗ 发布预检未通过：');
    for (const e of r.errors) console.error(' - ' + e);
  } else {
    const total = r.info.assets.reduce((n, a) => n + a.bytes, 0);
    console.log(`✓ 发布预检通过：index ${(r.info.assets[0].bytes / 1024).toFixed(0)} KB + ${r.info.chunks.length} 个分片 / 共 ${(total / 1024).toFixed(0)} KB · release ${r.info.releaseDigest.slice(0, 12)} · commit ${r.info.commit}`);
  }
  process.exit(r.ok ? 0 : 1);
}
