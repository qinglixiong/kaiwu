// 验收台项目 · 服务端：把 J10 验收台层生成的「同源壳 + chunks 分片 + 运行态清单」挂到统一域名 /console/ 下。
// 生成源在 skeleton/J_governance/J10_console（唯一事实源）；本项目只做标准项目包装与交付，不复制产物。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONSOLE_OUT = path.resolve(HERE, '../../skeleton/J_governance/J10_console/out');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

/* 只放行验收台发布清单允许的相对路径：入口、分片、版本/状态/发布戳；其它一律 404 */
function resolveAllowed(p) {
  if (p === '/' || p === '/index.html') return { rel: 'index.html', type: TYPES['.html'], cache: 'no-cache' };
  const chunk = /^\/chunks\/(c-[0-9a-f]+\.js)$/.exec(p);
  if (chunk) return { rel: `chunks/${chunk[1]}`, type: TYPES['.js'], cache: 'no-cache' };
  const meta = /^\/(version|status|publish)\.json$/.exec(p);
  if (meta) return { rel: `${meta[1]}.json`, type: TYPES['.json'], cache: 'no-store' };
  return null;
}

export async function handler(req, res, ctx = {}) {
  const p = ctx.pathname || '/';
  const hit = resolveAllowed(p);
  if (!hit) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('验收台未找到该资源：' + p);
    return;
  }
  const file = path.join(CONSOLE_OUT, hit.rel);
  if (!file.startsWith(CONSOLE_OUT + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    if (hit.rel === 'index.html') {
      res.writeHead(503, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<!doctype html><meta charset="utf-8"><title>验收台未构建</title><p>验收台产物尚未生成，请执行：<code>node skeleton/J_governance/J10_console/src/build.mjs</code></p>');
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('验收台运行态文件不存在：' + hit.rel);
    return;
  }
  res.writeHead(200, { 'content-type': hit.type, 'cache-control': hit.cache });
  res.end(fs.readFileSync(file));
}

export default { handler };
