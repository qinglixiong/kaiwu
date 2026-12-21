#!/usr/bin/env node
/**
 * 发布预检（J10 验收台 · 单一事实源）：上传前把「整目录发布物」核清楚。
 *   node 发布预检.mjs [--json]
 *
 * 检查：
 *   1) index.html 存在且 ≤4 MiB，数据块可解析，内容分片映射完整；
 *   2) 每个 out/chunks/<id>.js 存在、结构合法（prefix + JSON + ;）、≤4 MiB，且没有多余旧分片；
 *   3) 壳层无外链，仅允许同源相对 chunks/*.js；
 *   4) version.json（console-release/2）与本次产物逐项一致：commit==HEAD、md5、chunks、assets、releaseDigest；
 *   5) 平台上传预算：热铁盒 CLI 把全部浏览器文本文件（.html/.css/.js/.json/.md/...）合并成一次 JSON POST，
 *      平台上限约 5 MiB；发布预检按「全部文本文件都需上传」的最坏情况量测精确请求体，预留 256 KiB 余量，
 *      超预算或文件数超过 1000 时在上传前直接拒绝（避免 CI 到上传步骤才 Payload Too Large）。
 *
 * 任何一项失败即退出码 1：供 CI、发布验收台、导出打包脚本共同调用（本地入口统一走 启动.mjs open /console/ 复用或启动默认开发服务 → server.mjs 的产物服务）。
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
const PLATFORM_UPLOAD_LIMIT = 5 * 1024 * 1024;
const UPLOAD_HEADROOM = 256 * 1024;
export const MAX_UPLOAD_BODY_BYTES = PLATFORM_UPLOAD_LIMIT - UPLOAD_HEADROOM;
export const MAX_UPLOAD_FILES = 1000;
/* 与热铁盒 CLI 的文本上传判定保持一致（Bd/HA）：包含 .min. 或命中此扩展名的走整包 JSON；其余走 binary multipart。 */
const TEXT_UPLOAD_EXT = /\.(html?|css|[cm]?js|json|md|php|py|rth|txt|vue|webmanifest|xml)$/i;
const SKIP_UPLOAD_EXT = /\.(apk|doc[mx]?|exe|jsx|less|ppt[mx]?|sass|scss|tsx?|vue|xls[mx]?)$/i;
const SKIP_NAMES = new Set(['bun.lock', 'bun.lockb', 'package.json', 'package-lock.json', 'pnpm-lock.yaml', 'tsconfig.json', 'yarn.lock']);
const isTextUpload = (rel) => !rel.includes('.min.') && TEXT_UPLOAD_EXT.test(path.extname(rel));
const isSkippedUpload = (rel) => SKIP_NAMES.has(path.basename(rel)) || SKIP_UPLOAD_EXT.test(path.extname(rel));

function walkFiles(dir, root = dir, acc = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.') || e.name === 'node_modules') continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(full, root, acc);
    else if (e.isFile()) acc.push(full.slice(root.length + 1).split(path.sep).join('/'));
  }
  return acc;
}

function deploySite(repoRoot) {
  try {
    const yaml = fs.readFileSync(path.join(repoRoot, 'skeleton/I_delivery/I05_deploy/部署清单.yaml'), 'utf8');
    const m = yaml.match(/^site:\s*(.+)$/m);
    return m ? m[1].trim().replace(/^['"]|['"]$/g, '') : '';
  } catch { return ''; }
}

function measureUpload(dir, repoRoot) {
  const files = walkFiles(dir);
  const entries = files.map((rel) => {
    const full = path.join(dir, rel);
    return { rel, size: fs.statSync(full).size, full };
  });
  /* 与 CLI qA 一致：HA 跳过不传；单文件 >5 MiB 会被 CLI 跳过（但发布物不允许关键文件静默丢失，预检单列拒绝）；
     Bd 命中且未跳过 .min. 的文本文件整包进一次 JSON POST；其余二进制走 multipart、不计入文本请求体。 */
  const oversized = entries.filter((e) => e.size > PLATFORM_UPLOAD_LIMIT);
  const textFiles = entries
    .filter((e) => e.size <= PLATFORM_UPLOAD_LIMIT && !isSkippedUpload(e.rel) && isTextUpload(e.rel))
    .map((e) => e.rel);
  const changes = textFiles.map((rel) => ({
    content: fs.readFileSync(path.join(dir, rel), 'utf8'),
    operation: 'write',
    path: rel,
  }));
  const body = JSON.stringify({ changes, domain: deploySite(repoRoot) });
  return {
    files: files.length,
    textFiles: textFiles.length,
    textFileList: textFiles,
    oversizedFiles: oversized.map((e) => ({ path: e.rel, bytes: e.size })),
    bodyBytes: Buffer.byteLength(body, 'utf8'),
    maxBodyBytes: MAX_UPLOAD_BODY_BYTES,
    platformLimitBytes: PLATFORM_UPLOAD_LIMIT,
    headroomBytes: UPLOAD_HEADROOM,
  };
}

const sha256 = (text) => createHash('sha256').update(text).digest('hex');
const md5 = (text) => createHash('md5').update(text).digest('hex');

export function preflight({ repoRoot = defaultRepo, outDir = null, checkHead = true } = {}) {
  const skeleton = path.join(repoRoot, 'skeleton');
  const dir = outDir || derivedOut(repoRoot);
  if (!dir) return { ok: false, errors: ['未找到声明 derived 的项目（projects/<id>/project.json）'], warnings: [], info: { outDir: null, chunks: [], assets: [], releaseDigest: null, md5: null, commit: null } };
  const errors = [];
  const warnings = [];
  const info = { outDir: dir, chunks: [], assets: [], releaseDigest: null, md5: null, commit: null, upload: null };

  const indexFile = path.join(dir, 'index.html');
  if (!fs.existsSync(indexFile)) {
    errors.push(`缺产物 ${path.relative(repoRoot, indexFile)}（先跑 node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs）`);
    return { ok: false, errors, warnings, info };
  }
  const html = fs.readFileSync(indexFile, 'utf8');
  const htmlBytes = Buffer.byteLength(html, 'utf8');
  info.md5 = md5(html);
  if (htmlBytes > MAX_BYTES) errors.push(`index.html ${(htmlBytes / 1048576).toFixed(2)} MiB 超过 4 MiB 单文件上限`);

  /* 平台上传预算：按整目录文本文件全量上传的最坏请求体量测，先于构建校验之外的任何上传动作拦截 */
  const upload = measureUpload(dir, repoRoot);
  info.upload = upload;
  if (upload.files > MAX_UPLOAD_FILES) errors.push(`发布文件数 ${upload.files} 超过平台单次上限 ${MAX_UPLOAD_FILES}（请减少产物文件或按需拆分）`);
  if (upload.oversizedFiles.length) {
    const sample = upload.oversizedFiles.slice(0, 3).map((f) => `${f.path}(${(f.bytes / 1048576).toFixed(2)} MiB)`).join('、');
    errors.push(`发布产物存在超过平台单文件 5 MiB 上限的文件（CLI 会直接跳过导致线上缺文件）：${sample}${upload.oversizedFiles.length > 3 ? ' 等' : ''}`);
  }
  if (upload.bodyBytes > MAX_UPLOAD_BODY_BYTES) {
    errors.push(`整站文本上传请求体 ${(upload.bodyBytes / 1048576).toFixed(2)} MiB 超过发布预算 ${(MAX_UPLOAD_BODY_BYTES / 1048576).toFixed(2)} MiB（平台上限 5.00 MiB，预留 ${(UPLOAD_HEADROOM / 1024).toFixed(0)} KiB 余量；${upload.textFiles} 个文本文件）。请收敛内容体积，不要把非展示正文塞进页面产物`);
  }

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
    const up = r.info.upload;
    console.log(`✓ 发布预检通过：index ${(r.info.assets[0].bytes / 1024).toFixed(0)} KB + ${r.info.chunks.length} 个分片 / 共 ${(total / 1024).toFixed(0)} KB · 上传请求体 ${(up.bodyBytes / 1024).toFixed(0)} KB（预算 ${(up.maxBodyBytes / 1024).toFixed(0)} KB，${up.textFiles} 个文本文件）· release ${r.info.releaseDigest.slice(0, 12)} · commit ${r.info.commit}`);
  }
  process.exit(r.ok ? 0 : 1);
}
