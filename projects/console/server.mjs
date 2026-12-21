// 验收台项目 · 服务端：把 J10 验收台层生成的单文件控制台挂到统一域名 /console/ 下。
// 生成源在 skeleton/J_governance/J10_console（唯一事实源）；本项目只做标准项目包装与交付，不复制产物。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONSOLE_HTML = path.resolve(HERE, '../../skeleton/J_governance/J10_console/out/index.html');

export async function handler(req, res, ctx = {}) {
  const p = ctx.pathname || '/';
  if (p !== '/' && p !== '/index.html') {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('验收台仅提供单页入口：/console/');
    return;
  }
  try {
    const html = fs.readFileSync(CONSOLE_HTML, 'utf8');
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
    res.end(html);
  } catch {
    res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<!doctype html><meta charset="utf-8"><title>验收台未构建</title><p>验收台产物尚未生成，请执行：<code>node skeleton/J_governance/J10_console/src/build.mjs</code></p>');
  }
}

export default { handler };
