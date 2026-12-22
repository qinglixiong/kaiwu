/**
 * 业务装配套试点 HTTP 薄适配：F04 登录会话 Cookie → C05 装配根 → A01 通用运行时页。
 * 不写业务规则：登录走 F04，API 走 C05，页面结构与交互走 A01/A02/A03/A06，
 * 附件字节走 F05；系统域用户写操作经 C05 系统域桥接 F04 账户，不复制实现。
 */
import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { view as appShellView } from '#platform/app-shell';
import { rendering } from '#platform/design-system';
const { buildCrudView, renderCrudRuntimePage, escapeHtml } = appShellView;
import { compositionRoot } from '#platform/host';
const { sessionTokenFromRequest } = compositionRoot;
import { auth as iamAuth } from '#platform/iam';
const { AUTH_COOKIE } = iamAuth;
import { contract as contractsApi } from '#platform/contracts';
const { permissionsOf } = contractsApi;
import { interaction } from '#platform/design-system';
const { INTERACTION_BOOT } = interaction;
import { createBusinessExample, pilotContracts } from './business.mjs';

const UPLOAD_LIMIT = 10 * 1024 * 1024;
const MAX_BODY = 12 * 1024 * 1024;
const RUNTIME_PREFIXES = [
  'contracts/B07_contract/src/',
  'app-shell/A01_view/src/',
  'design-system/A02_interaction/behaviors/',
  'client-runtime/A03_state/src/',
  'client-runtime/A06_data_access/src/',
];

async function readRawBody(req, limit = MAX_BODY) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error('BODY_TOO_LARGE');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readBody(req, limit = 1024 * 1024) {
  const buf = await readRawBody(req, limit);
  return buf.toString('utf8');
}

function loginPage(error = '') {
  const fields = rendering.renderVNodeToString(appShellView.h('div', { class: 'crud-form' }, [
    appShellView.Input({ id: 'account', name: 'account', label: '账号', value: 'admin', required: true, autocomplete: 'username' }),
    appShellView.Input({ id: 'password', name: 'password', type: 'password', label: '密码', required: true, autocomplete: 'current-password' }),
    appShellView.Button({ type: 'submit', variant: 'solid', tone: 'brand' }, '登录'),
  ]));
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>登录 · 业务装配套试点</title><link rel="stylesheet" href="/framework/a10/tokens/generated/tokens.css"><link rel="stylesheet" href="/framework/a10/components/input/default/look.css"><link rel="stylesheet" href="/framework/a10/components/button/default/look.css"><link rel="stylesheet" href="./app.css"></head><body><main class="crud-app"><h1>业务装配套试点 · 登录</h1>${error ? `<p role="alert">${escapeHtml(error)}</p>` : ''}<form method="post" action="./login">${fields}</form><p>演示账号：admin / sales / viewer，口令 123456</p></main></body></html>`;
}

function pageShell(title, fragment) {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(title)} · 业务装配套试点</title><link rel="stylesheet" href="./app.css"></head><body><div class="crud-app">${fragment}</div></body></html>`;
}

const menuOf = (contracts) => contracts.map((c) => ({ key: c.name, label: c.title, href: `./?resource=${encodeURIComponent(c.name)}` }));

function actorCan(actor, permission) {
  if (!actor) return false;
  const perms = actor.perms;
  if (perms === undefined || perms === null) return null;
  const list = Array.isArray(perms) ? perms : String(perms).split(',').map((s) => s.trim());
  return list.includes('*') || list.includes(permission);
}

async function canSetFor(contract, example, actor, userId) {
  const needed = new Set(Object.values(permissionsOf(contract)));
  if (contract.softDelete) needed.add(`${contract.permissionPrefix}:restore`);
  for (const field of contract.fields) {
    if (field.sensitive) { needed.add(`${contract.permissionPrefix}:read:${field.name}`); needed.add(`${contract.permissionPrefix}:write:${field.name}`); }
    if (field.readPermission) needed.add(field.readPermission);
    if (field.writePermission) needed.add(field.writePermission);
  }
  for (const action of Object.values(contract.workflow?.actions ?? {})) needed.add(action.permission);
  const out = new Set();
  for (const p of needed) {
    const fromActor = actorCan(actor, p);
    if (fromActor === true) out.add(p);
    else if (fromActor === null && await example.auth.service.can(userId, p)) out.add(p);
  }
  return (p) => out.has(p);
}

async function resolveActor(example, req) {
  const token = sessionTokenFromRequest(req);
  if (!token) return { session: null, actor: null };
  const session = await example.auth.service.resolveSession(token);
  if (!session) return { session: null, actor: null };
  const actor = example.systemAdmin.actorFor(session.userId, req);
  return { session, actor };
}

async function canUseFilePermission(example, req, permission) {
  const { session, actor } = await resolveActor(example, req);
  if (!session) return { ok: false, status: 401, error: '未登录或会话已失效' };
  if (!actor) return { ok: false, status: 401, error: '会话已失效' };
  const direct = actorCan(actor, permission);
  if (direct === true) return { ok: true, session, actor };
  if (direct === null && await example.auth.service.can(session.userId, permission)) return { ok: true, session, actor };
  return { ok: false, status: 403, error: '无权执行该文件操作' };
}

function sanitizeFileName(name) {
  const base = path.basename(String(name || 'file')).replace(/[^\w.\-\u4e00-\u9fa5]/g, '_').slice(0, 80);
  return base || 'file';
}

function allowedUploadMime(mime) {
  const m = String(mime || '').toLowerCase();
  if (!m) return false;
  if (m === 'application/pdf' || m === 'text/csv' || m === 'text/plain' || m === 'application/json') return true;
  if (m === 'application/msword' || m === 'application/vnd.ms-excel') return true;
  if (m.includes('wordprocessingml') || m.includes('spreadsheetml') || m.includes('presentationml')) return true;
  if (m.startsWith('image/')) return m !== 'image/svg+xml';
  return false;
}

function parseMultipartFile(buf, contentType) {
  const match = /boundary=(?:"([^"]+)"|([^;]+))/i.exec(contentType || '');
  if (!match) return null;
  const boundary = Buffer.from(`--${(match[1] || match[2]).trim()}`);
  let cursor = buf.indexOf(boundary);
  if (cursor < 0) return null;
  cursor += boundary.length;
  while (cursor < buf.length) {
    const marker = buf.subarray(cursor, cursor + 2).toString('latin1');
    if (marker === '--') break;
    if (marker === '\r\n') cursor += 2;
    const headerEnd = buf.indexOf('\r\n\r\n', cursor);
    if (headerEnd < 0) return null;
    const headers = buf.subarray(cursor, headerEnd).toString('utf8');
    const next = buf.indexOf(boundary, headerEnd + 4);
    if (next < 0) return null;
    let bodyEnd = next;
    if (buf.subarray(bodyEnd - 2, bodyEnd).toString('latin1') === '\r\n') bodyEnd -= 2;
    const fileMatch = /filename="([^"]*)"/i.exec(headers);
    if (fileMatch) {
      const mimeMatch = /content-type:\s*([^\r\n;]+)/i.exec(headers);
      return {
        filename: fileMatch[1],
        mime: (mimeMatch?.[1] || 'application/octet-stream').trim().toLowerCase(),
        body: buf.subarray(headerEnd + 4, bodyEnd),
      };
    }
    cursor = next + boundary.length;
  }
  return null;
}

export function createBusinessHandler(example, { cookiePath = '/' } = {}) {
  return async (req, res, ctx = {}) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && (url.pathname === '/app.css' || url.pathname === '/app.js')) {
        const body = await readFile(new URL(`../assets${url.pathname}`, import.meta.url), 'utf8');
        res.writeHead(200, { 'content-type': url.pathname.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
        res.end(body);
        return;
      }
      // 浏览器原生 ES 模块白名单静态服务（仅扫描 A01/A02/A03/A06/B07 的 src/behaviors 白名单前缀，防目录穿越）
      if (req.method === 'GET' && url.pathname.startsWith('/runtime/')) {
        let rel;
        try { rel = decodeURIComponent(url.pathname.slice('/runtime/'.length)); } catch { rel = ''; }
        const allowed = rel && !rel.startsWith('/') && !rel.includes('..') && !rel.includes('\\') && RUNTIME_PREFIXES.some((p) => rel.startsWith(p));
        if (!allowed || !/\.m?js$/.test(rel)) {
          res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '未找到该模块', code: 'NOT_FOUND' }));
          return;
        }
        try {
          const body = await readFile(new URL(`../../../platform/${rel}`, import.meta.url));
          res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' });
          res.end(body);
        } catch {
          res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '未找到该模块', code: 'NOT_FOUND' }));
        }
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
        const cookie = `${AUTH_COOKIE}=${encodeURIComponent(session.token)}; HttpOnly; Path=${cookiePath}; SameSite=Lax`;
        if (isJson) {
          res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'set-cookie': cookie });
          res.end(JSON.stringify({ ok: true, userId: session.userId }));
        } else {
          res.writeHead(303, { 'set-cookie': cookie, location: './' });
          res.end();
        }
        return;
      }
      // 附件上传：F04 会话 + files:upload 权限 + 大小/MIME 校验 → F05 对象存储
      if (req.method === 'POST' && url.pathname === '/files/upload') {
        const perm = await canUseFilePermission(example, req, 'files:upload');
        if (!perm.ok) {
          res.writeHead(perm.status, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: perm.error, code: perm.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN' }));
          return;
        }
        let raw;
        try { raw = await readRawBody(req, MAX_BODY); } catch (error) {
          res.writeHead(error.message === 'BODY_TOO_LARGE' ? 413 : 400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: error.message === 'BODY_TOO_LARGE' ? '文件过大' : '上传请求不合法', code: 'UPLOAD_INVALID' }));
          return;
        }
        const parsed = parseMultipartFile(raw, req.headers['content-type']);
        if (!parsed) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '缺少文件字段', code: 'UPLOAD_INVALID', fields: { file: '请选择文件' } }));
          return;
        }
        if (!parsed.body.length) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '文件内容为空', code: 'UPLOAD_INVALID', fields: { file: '文件内容为空' } }));
          return;
        }
        if (parsed.body.length > UPLOAD_LIMIT) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '文件超过 10MB 上限', code: 'UPLOAD_INVALID', fields: { file: '文件超过 10MB 上限' } }));
          return;
        }
        if (!allowedUploadMime(parsed.mime)) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '不支持的文件类型', code: 'UPLOAD_INVALID', fields: { file: '不支持的文件类型' } }));
          return;
        }
        const filename = sanitizeFileName(parsed.filename);
        const tenant = req.headers['x-tenant'] || 't1';
        const key = `uploads/${sanitizeFileName(tenant)}/${randomUUID()}-${filename}`;
        const meta = await example.objectStore.put(key, parsed.body, {
          contentType: parsed.mime,
          metadata: { originalName: parsed.filename || filename, uploadedBy: perm.session.userId },
        });
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ key: meta.key, name: parsed.filename || filename, mime: parsed.mime, size: meta.size, etag: meta.etag }));
        return;
      }
      // 附件下载：F04 会话 + files:download 权限 → F05 字节流
      if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
        const perm = await canUseFilePermission(example, req, 'files:download');
        if (!perm.ok) {
          res.writeHead(perm.status, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: perm.error, code: perm.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN' }));
          return;
        }
        let key;
        try { key = decodeURIComponent(url.pathname.slice('/files/'.length)); } catch { key = ''; }
        if (!key || key.includes('..')) {
          res.writeHead(400, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '文件地址不合法', code: 'FILE_KEY_INVALID' }));
          return;
        }
        let obj;
        try { obj = example.objectStore.get(key); } catch { obj = null; }
        if (!obj) {
          res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: '文件不存在', code: 'FILE_NOT_FOUND' }));
          return;
        }
        const name = obj.metadata?.originalName || key.split('/').pop() || 'file';
        res.writeHead(200, {
          'content-type': obj.contentType || 'application/octet-stream',
          'content-length': obj.size,
          'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
          'x-content-type-options': 'nosniff',
        });
        res.end(obj.body);
        return;
      }
      if (req.method === 'GET' && url.pathname === '/') {
        const { session, actor } = await resolveActor(example, req);
        if (!session || !actor) {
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
        const headers = {
          ...req.headers,
          'x-tenant': req.headers['x-tenant'] ?? 't1',
          ...(actor.allScope === true ? { 'x-all-scope': '1' } : {}),
        };
        if (actor.allScope !== true) delete headers['x-all-scope'];
        const page = await example.app.handle({
          action: `api/${contract.name}/page`,
          headers,
          body: { page: 1, pageSize: 20, ...(contract.name === 'orders' ? { include: ['customer'] } : {}) },
        });
        const view = buildCrudView(contract, { can: await canSetFor(contract, example, actor, session.userId) });
        const relatedViews = {};
        for (const rel of contract.relations ?? []) {
          if (rel.type !== 'hasMany') continue;
          const target = pilotContracts.find((c) => c.name === rel.target);
          if (!target) continue;
          relatedViews[rel.target] = buildCrudView(target, { can: await canSetFor(target, example, actor, session.userId) });
        }
        const boot = {
          resource: contract.name,
          tenant: req.headers['x-tenant'] ?? 't1',
          allScope: actor.allScope === true,
          view,
          relatedViews,
          state: {
            status: page.status === 200 ? 'success' : 'error',
            rows: page.status === 200 ? page.body.rows : [],
            total: page.status === 200 ? page.body.total : 0,
            page: 1,
            pageSize: 20,
            error: page.status === 200 ? null : page.body.error,
          },
          a02: INTERACTION_BOOT,
          apiBase: './api',
          uploadMaxBytes: UPLOAD_LIMIT,
        };
        const html = pageShell(contract.title, renderCrudRuntimePage({
          app: { title: '开物业务后台', brand: '开物' },
          menu: menuOf(pilotContracts),
          current: contract.name,
          view,
          state: { status: boot.state.status, rows: boot.state.rows, total: boot.state.total, page: 1, pageSize: 20, error: boot.state.error },
          runtime: {
            scriptUrl: './runtime/app-shell/A01_view/src/crud-runtime.client.mjs',
            importMap: { imports: {
              '#a03': './runtime/client-runtime/A03_state/src/index.mjs',
              '#a06': './runtime/client-runtime/A06_data_access/src/index.mjs',
              '#b07': './runtime/contracts/B07_contract/src/index.mjs',
            } },
            boot,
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
        // 用户写操作：档案走 C05 users 资源，F04 账户/角色/封禁/改密由系统域桥同步（不复制实现）
        const userRoute = /^\/api\/users\/(add|update|remove)$/.exec(url.pathname);
        if (userRoute) {
          const { session, actor } = await resolveActor(example, req);
          if (!session || !actor) {
            res.writeHead(401, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({ error: '未登录或会话已失效', code: 'UNAUTHORIZED' }));
            return;
          }
          const tenant = req.headers['x-tenant'] ?? 't1';
          const adminCookie = `${AUTH_COOKIE}=${encodeURIComponent(sessionTokenFromRequest(req))}`;
          try {
            let result;
            if (userRoute[1] === 'add') result = await example.systemAdmin.createUser({ adminCookie, actor, tenant, values: body });
            else if (userRoute[1] === 'update') result = await example.systemAdmin.updateUser({ adminCookie, actor, tenant, payload: body });
            else result = await example.systemAdmin.removeUser({ adminCookie, actor, tenant, payload: body });
            res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify(result));
          } catch (error) {
            const status = Number.isInteger(error?.status) ? error.status : 500;
            res.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
            res.end(JSON.stringify({
              error: status >= 500 ? '服务器内部错误' : (error?.message || '请求失败'),
              code: error?.code || 'REQUEST_FAILED',
              ...(error?.fields ? { fields: error.fields } : {}),
            }));
          }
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
  };
}

/** 独立运行薄壳（测试与本机直连用）；统一入口由项目根 server.mjs 导出 handler 挂到 /crud-kit/。 */
export function createBusinessHttpServer(example, options = {}) {
  const handler = createBusinessHandler(example, options);
  return http.createServer((req, res) => handler(req, res, {}));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4311);
  const example = await createBusinessExample();
  const server = createBusinessHttpServer(example);
  server.listen(port, () => console.log(`业务装配套项目已启动：http://localhost:${port}（admin / 123456）`));
}
