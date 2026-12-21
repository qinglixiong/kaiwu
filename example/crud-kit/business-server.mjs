/**
 * 业务装配套试点 HTTP 薄适配：F04 登录会话 Cookie → C05 装配根 → A01 通用运行时页。
 * 不写业务规则：登录走 F04，API 走 C05，页面结构走 A01。
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';
import {
  buildCrudView, renderCrudRuntimePage, escapeHtml,
} from '../../skeleton/A_client/A01_view/src/index.mjs';
import { sessionTokenFromRequest } from '../../skeleton/C_application/C05_composition_root/src/index.mjs';
import { AUTH_COOKIE } from '../../skeleton/F_infrastructure/F04_auth/src/index.mjs';
import { permissionsOf } from '../../skeleton/B_edge/B07_contract/src/index.mjs';
import { createBusinessExample, pilotContracts } from './business.mjs';

async function readBody(req, limit = 1024 * 1024) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

function loginPage(error = '') {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>登录 · 业务装配套试点</title><link rel="stylesheet" href="/app.css"></head><body><main class="crud-app"><h1>业务装配套试点 · 登录</h1>${error ? `<p role="alert">${escapeHtml(error)}</p>` : ''}<form method="post" action="/login" class="crud-form"><label for="account">账号</label><input id="account" name="account" value="admin" required><label for="password">密码</label><input id="password" name="password" type="password" required><button type="submit">登录</button></form><p>演示账号：admin / sales / viewer，口令 123456</p></main></body></html>`;
}

function pageShell(title, fragment) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} · 业务装配套试点</title><link rel="stylesheet" href="/app.css"></head><body><div class="crud-app">${fragment}</div></body></html>`;
}

const menuOf = (contracts) => contracts.map((c) => ({ key: c.name, label: c.title, href: `/?resource=${encodeURIComponent(c.name)}` }));

async function canSetFor(contract, auth, userId) {
  const needed = new Set(Object.values(permissionsOf(contract)));
  if (contract.softDelete) needed.add(`${contract.permissionPrefix}:restore`);
  for (const field of contract.fields) {
    if (field.sensitive) { needed.add(`${contract.permissionPrefix}:read:${field.name}`); needed.add(`${contract.permissionPrefix}:write:${field.name}`); }
    if (field.readPermission) needed.add(field.readPermission);
    if (field.writePermission) needed.add(field.writePermission);
  }
  for (const action of Object.values(contract.workflow?.actions ?? {})) needed.add(action.permission);
  const out = new Set();
  for (const p of needed) if (await auth.service.can(userId, p)) out.add(p);
  return (p) => out.has(p);
}

export function createBusinessHttpServer(example) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && (url.pathname === '/app.css' || url.pathname === '/app.js')) {
        const { readFile } = await import('node:fs/promises');
        const body = await readFile(new URL(`./public${url.pathname}`, import.meta.url), 'utf8');
        res.writeHead(200, { 'content-type': url.pathname.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
        res.end(body);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/login') {
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(loginPage());
        return;
      }
      if (req.method === 'POST' && url.pathname === '/login') {
        const raw = await readBody(req);
        let creds;
        const isJson = String(req.headers['content-type'] ?? '').includes('application/json');
        if (isJson) creds = JSON.parse(raw || '{}');
        else {
          const form = new URLSearchParams(raw);
          creds = { account: form.get('account'), password: form.get('password') };
        }
        const session = await example.auth.service.login({ email: creds.account, password: creds.password });
        if (!session) {
          if (isJson) { res.writeHead(401, { 'content-type': 'application/json; charset=utf-8' }); res.end(JSON.stringify({ error: '账号或密码不正确', code: 'LOGIN_FAILED' })); }
          else { res.writeHead(401, { 'content-type': 'text/html; charset=utf-8' }); res.end(loginPage('账号或密码不正确')); }
          return;
        }
        const cookie = `${AUTH_COOKIE}=${encodeURIComponent(session.token)}; HttpOnly; Path=/; SameSite=Lax`;
        if (isJson) {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'set-cookie': cookie });
          res.end(JSON.stringify({ ok: true, userId: session.userId }));
        } else {
          res.writeHead(303, { 'set-cookie': cookie, location: '/' });
          res.end();
        }
        return;
      }
      if (req.method === 'GET' && url.pathname === '/') {
        const token = sessionTokenFromRequest(req);
        const session = token ? await example.auth.service.resolveSession(token) : null;
        if (!session) {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
          res.end(loginPage());
          return;
        }
        const current = url.searchParams.get('resource') ?? 'customers';
        const contract = pilotContracts.find((c) => c.name === current);
        if (!contract) {
          res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
          res.end(pageShell('未找到', '<p role="alert">未知资源</p>'));
          return;
        }
        const headers = { ...req.headers, 'x-tenant': req.headers['x-tenant'] ?? 't1', 'x-all-scope': req.headers['x-all-scope'] ?? '1' };
        const page = await example.app.handle({
          action: `api/${contract.name}/page`,
          headers,
          body: { page: 1, pageSize: 20, ...(contract.name === 'orders' ? { include: ['customer'] } : {}) },
        });
        const can = await canSetFor(contract, example.auth, session.userId);
        const view = buildCrudView(contract, { can });
        const html = pageShell(contract.title, renderCrudRuntimePage({
          app: { title: '开物业务后台', brand: '开物' },
          menu: menuOf(pilotContracts),
          current: contract.name,
          view,
          state: {
            status: page.status === 200 ? 'success' : 'error',
            rows: page.status === 200 ? page.body.rows : [],
            total: page.status === 200 ? page.body.total : 0,
            page: 1,
            pageSize: 20,
            error: page.status === 200 ? null : page.body.error,
            form: { mode: 'add' },
          },
        }));
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(html);
        return;
      }
      if (req.method === 'POST' && url.pathname.startsWith('/api/')) {
        let body = {};
        try {
          const text = await readBody(req);
          body = text ? JSON.parse(text) : {};
        } catch (error) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: error.message === 'BODY_TOO_LARGE' ? '请求体过大' : '请求体不是合法 JSON', code: 'BAD_JSON' }));
          return;
        }
        const result = await example.app.handle({ action: url.pathname.slice(1), method: 'POST', headers: req.headers, body });
        res.writeHead(result.status, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result.body));
        return;
      }
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '未找到该地址', code: 'NOT_FOUND' }));
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error?.message || '服务器内部错误', code: 'INTERNAL' }));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4311);
  const example = await createBusinessExample();
  const server = createBusinessHttpServer(example);
  server.listen(port, () => console.log(`业务装配套多资源试点已启动：http://localhost:${port}（admin / 123456）`));
}
