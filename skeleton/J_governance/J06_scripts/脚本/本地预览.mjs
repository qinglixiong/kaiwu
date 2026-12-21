#!/usr/bin/env node
// 本地预览：把验收台产物作为静态站点挂在固定端口，随时打开都是最新构建
// 用法：node skeleton/J_governance/J06_scripts/脚本/本地预览.mjs [端口]
// 手机同一 Wi-Fi 可用：启动后终端会打印局域网地址
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { preflight } from './发布预检.mjs';
import { primaryDerivedOut } from './lib/derived-project.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeleton = path.resolve(here, '../../..');
const repoRoot = path.resolve(skeleton, '..');
const root = primaryDerivedOut(repoRoot);
if (!root) { console.error('✗ 未找到派生项目产物目录（projects/<id>/project.json 需声明 derived）'); process.exit(1); }
const port = Number(process.argv[2] || 8787);

/* 预览前先过发布预检：分片缺失/版本清单不同步时直接报错，免得浏览器里只看到白屏 */
const pre = preflight({ repoRoot });
if (!pre.ok) {
  console.error('✗ 本地预览启动失败：发布预检未通过');
  for (const e of pre.errors) console.error(' - ' + e);
  console.error('修法：node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs');
  process.exit(1);
}

const types = { '.html': 'text/html; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

http.createServer((req, res) => {
  const url = decodeURIComponent((req.url || '/').split('?')[0].split('#')[0]);
  const file = path.join(root, url === '/' ? 'index.html' : url.replace(/^\/+/, ''));
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('未找到：' + url);
    return;
  }
  res.writeHead(200, {
    'content-type': types[path.extname(file)] || 'application/octet-stream',
    'cache-control': 'no-store',
  });
  fs.createReadStream(file).pipe(res);
}).listen(port, () => {
  const lan = Object.values(os.networkInterfaces()).flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
  console.log(`验收台已启动（release ${pre.info.releaseDigest.slice(0, 12)} · ${pre.info.chunks.length} 个分片）`);
  console.log(`  本机：http://localhost:${port}`);
  for (const ip of lan) console.log(`  手机（同一 Wi-Fi）：http://${ip}:${port}`);
  console.log('  停止：Ctrl+C');
});
