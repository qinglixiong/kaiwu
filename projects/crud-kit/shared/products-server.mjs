/**
 * 业务装配示例：一份契约 + 一个 C05 装配根 → 六动作 API + 通用资源页。
 * 仅供教学/试点，不替代真实登录、数据库与部署配置。
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';
import { view as appShellView } from '#platform/app-shell';
const { buildCrudView, renderCrudPage, escapeHtml } = appShellView;
import { policy as iamPolicy } from '#platform/iam';
const { resolveDataScope } = iamPolicy;
import { persistence } from '#platform/data';
const { createMemoryDataSource } = persistence;
import { orm } from '#platform/data';
const { defineTable } = orm;
import { codegen } from '#platform/resource-engine';
const { tableFromContract } = codegen;
import { compositionRoot } from '#platform/host';
const { createCrudApplication, createStoreRegistry, defineRoutes } = compositionRoot;
import { productContract, productGuards } from './products.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));

/** 演示账号：真实项目应替换为登录会话/权限中心，不要把权限放进前端请求头。 */
export const DEMO_USERS = Object.freeze({
  admin: { perms: ['*'], roles: [{ id: 'r-admin', dataScope: 'ALL' }] },
  staff: { perms: ['products:list'], roles: [{ id: 'r-staff', dataScope: 'ALL' }] },
});

export async function createProductsExample() {
  const table = defineTable(tableFromContract(productContract));
  const source = createMemoryDataSource({ table });
  const registry = createStoreRegistry([{ name: 'main', kind: 'primary', engine: 'memory', source }]);
  const routes = defineRoutes({ products: { store: 'main' } }, registry);
  const auditLog = [];
  const app = createCrudApplication({
    contracts: [productContract],
    registry,
    routes,
    ids: { newId: () => randomUUID() },
    clock: { now: () => Date.now() },
    policy: {
      can: (user, permission) => user.perms.includes('*') || user.perms.includes(permission),
      scope: (user) => resolveDataScope({
        user,
        roles: DEMO_USERS[user.id]?.roles ?? [],
        depts: [],
        roleDepts: [],
      }),
    },
    guards: productGuards,
    audit: { record: (entry) => auditLog.push(entry) },
    resolveActor: (req) => {
      const id = req.headers?.['x-user-id'];
      return id && DEMO_USERS[id] ? { id, perms: DEMO_USERS[id].perms } : null;
    },
  });

  for (const seed of [
    { name: 'BV2.5 铜线', sku: 'CU-BV25', price: 128.5, active: true, status: 'on' },
    { name: '五孔插座', sku: 'SK-5H', price: 18, active: true, status: 'draft' },
  ]) {
    const res = await app.handle({ action: 'api/products/add', headers: { 'x-user-id': 'admin' }, body: seed });
    if (res.status >= 400) throw new Error(`示例种子数据写入失败：${JSON.stringify(res.body)}`);
  }
  return { app, source, table, auditLog };
}

function pageShell(fragment) {
  return `<!doctype html>
<html lang="zh-CN">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(productContract.title)} · 业务装配套示例</title>
  <link rel="stylesheet" href="./app.css">
  <script src="./app.js" defer></script>
</head>
<body>
  <main class="crud-app">${fragment}</main>
</body>
</html>`;
}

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

export function createHttpServer(example) {
  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (req.method === 'GET' && url.pathname === '/') {
        const page = await example.app.handle({
          action: 'api/products/page',
          headers: { 'x-user-id': 'admin' },
          body: { page: 1, pageSize: 50 },
        });
        if (page.status !== 200) throw new Error(`首页加载失败：${page.status}`);
        const view = buildCrudView(productContract, { can: () => true });
        const fragment = renderCrudPage(view, {
          status: 'success',
          rows: page.body.rows,
          total: page.body.total,
          page: 1,
          pageSize: 50,
          form: { mode: 'add' },
        });
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(pageShell(fragment));
        return;
      }
      if (req.method === 'GET' && (url.pathname === '/app.js' || url.pathname === '/app.css')) {
        const file = url.pathname === '/app.js' ? 'app.js' : 'app.css';
        const body = await readFile(join(HERE, '..', 'assets', file), 'utf8');
        res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8' });
        res.end(body);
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
        const result = await example.app.handle({
          action: url.pathname.slice(1),
          method: 'POST',
          headers: req.headers,
          body,
        });
        res.writeHead(result.status, { 'content-type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(result.body));
        return;
      }
      res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: '未找到该地址', code: 'NOT_FOUND' }));
    } catch (error) {
      res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error.message || '服务器内部错误', code: 'INTERNAL' }));
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 4310);
  const example = await createProductsExample();
  const server = createHttpServer(example);
  server.listen(port, () => {
    console.log(`业务装配套示例已启动：http://localhost:${port}`);
  });
}
