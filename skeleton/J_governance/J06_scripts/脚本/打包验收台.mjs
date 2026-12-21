#!/usr/bin/env node
/**
 * 打包验收台发布物（整目录 tar.gz，零依赖、确定性）：
 *   node 打包验收台.mjs [--out <file.tar.gz>]
 * 先用发布预检确认 index + chunks + version.json 一致，再把发布文件打成可转发的压缩包。
 * 默认输出：<repo>/dist/layered-console-<commit>.tar.gz
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { preflight } from './发布预检.mjs';
import { primaryDerivedOut } from './lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
const repo = path.resolve(skeleton, '..');
const outDir = primaryDerivedOut(repo);
if (!outDir) { console.error('✗ 未找到派生项目产物目录'); process.exit(1); }

function tarHeader(name, size) {
  const buf = Buffer.alloc(512);
  const put = (str, off) => buf.write(str, off, 'ascii');
  put(name.slice(0, 100), 0);
  put('0000644\0', 100);
  put('0000000\0', 108);
  put('0000000\0', 116);
  put(size.toString(8).padStart(11, '0') + '\0', 124);
  put('00000000000\0', 136);
  buf.fill(0x20, 148, 156);
  put('0', 156);
  put('ustar\0', 257);
  put('00', 263);
  let sum = 0;
  for (const b of buf) sum += b;
  put(sum.toString(8).padStart(6, '0') + '\0 ', 148);
  return buf;
}

const pre = preflight({ repoRoot: repo });
if (!pre.ok) {
  console.error('✗ 打包前发布预检未通过：');
  for (const e of pre.errors) console.error(' - ' + e);
  process.exit(1);
}

const outIdx = process.argv.indexOf('--out');
const target = outIdx > -1 && process.argv[outIdx + 1]
  ? path.resolve(process.argv[outIdx + 1])
  : path.join(repo, 'dist', `layered-console-${(pre.info.commit || 'dev').replace(/[^A-Za-z0-9._-]/g, '')}.tar.gz`);

const files = pre.info.assets.map((a) => a.path).sort();
if (fs.existsSync(path.join(outDir, 'status.json'))) files.push('status.json');
const blocks = [];
for (const rel of files) {
  const content = fs.readFileSync(path.join(outDir, rel));
  blocks.push(tarHeader(rel, content.length), content);
  const pad = (512 - (content.length % 512)) % 512;
  if (pad) blocks.push(Buffer.alloc(pad));
}
blocks.push(Buffer.alloc(1024));
const tar = Buffer.concat(blocks);
const gz = zlib.gzipSync(tar, { level: 9 });
fs.mkdirSync(path.dirname(target), { recursive: true });
fs.writeFileSync(target, gz);
const digest = createHash('sha256').update(gz).digest('hex');
console.log(`✓ 已打包：${path.relative(repo, target)} · ${(gz.length / 1024).toFixed(0)} KB · ${files.length} 个文件 · release ${pre.info.releaseDigest.slice(0, 12)} · sha256 ${digest.slice(0, 12)}`);
