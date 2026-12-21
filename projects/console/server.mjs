// 验收台项目 · 服务端：把本项目由地基派生项目生成器生成的产物（out/）挂到统一域名 /console/ 下。
// 生成器唯一源：skeleton/I_delivery/I01_build/generators/derived-project（壳/片契约/构建）；
// 本项目只做标准项目声明、导航片清单与产物服务，不手写页面/外壳/样式。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONSOLE_OUT = path.resolve(HERE, 'out');
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

/* 旧默认页面路径兼容：早期 project.json/defaultRoute 指向业务页，standalone 下统一跳回派生站点入口 */
const LEGACY_PATHS = new Set(['/business/governance/console', '/business/governance/console/']);

/* 只放行派生项目发布清单允许的相对路径：入口、分片、版本/状态/发布戳；其它一律 404 */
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
  if (LEGACY_PATHS.has(p)) {
    res.writeHead(302, { location: '/console/' });
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8', allow: 'GET, HEAD' });
    res.end('Method Not Allowed');
    return;
  }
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
      res.end('<!doctype html><meta charset="utf-8"><title>验收台未构建</title><p>验收台产物尚未生成，请执行：<code>node skeleton/I_delivery/I01_build/generators/derived-project/build.mjs</code></p>');
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('验收台运行态文件不存在：' + hit.rel);
    return;
  }
  res.writeHead(200, { 'content-type': hit.type, 'cache-control': hit.cache });
  res.end(req.method === 'HEAD' ? undefined : fs.readFileSync(file));
}

export default { handler };
