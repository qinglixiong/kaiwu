// 业务装配套标准项目 · 统一宿主挂载端到端：/crud-kit/ 前缀下入口、登录、分片运行时与 API 全链可用。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '#shell-config';
import { compositionRoot } from '#platform/host';
const { createAppHost } = compositionRoot;

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('业务装配套：统一入口 /crud-kit/ 挂载与相对路径全链', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-crud-kit-mount-'));
  const app = await createAppHost({
    rootDir, config, profileName: 'demo', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'),
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  try {
    const home = await fetch(`${base}/crud-kit/`, { redirect: 'manual' });
    assert.equal(home.status, 200, '未登录应返回业务装配套登录页');
    const loginHtml = await home.text();
    assert.match(loginHtml, /业务装配套/);
    assert.match(loginHtml, /href="\.\/app\.css"/, '静态资源使用相对路径以适配 /crud-kit/ 前缀');

    const login = await fetch(`${base}/crud-kit/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ account: 'admin', password: '123456' }),
      redirect: 'manual',
    });
    assert.equal(login.status, 303);
    const cookie = (login.headers.get('set-cookie') || '').split(';')[0];
    assert.match(cookie, /^better-auth\.session_token=/);
    assert.match(login.headers.get('set-cookie') || '', /Path=\/crud-kit/);

    const page = await fetch(`${base}/crud-kit/`, { headers: { cookie } });
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.match(html, /data-resource="customers"/);
    assert.match(html, /href="\.\/\?resource=orders"/, '菜单链接应保持 /crud-kit/ 前缀');
    assert.match(html, /src="\.\/runtime\/app-shell\/A01_view\/src\/crud-runtime\.client\.mjs"/);
    assert.match(html, /"apiBase":"\.\/api"/);
    assert.match(html, /&quot;#a06&quot;:&quot;\.\/runtime\/client-runtime\/A06_data_access\/src\/index\.mjs&quot;|"#a06":"\.\/runtime\/client-runtime\/A06_data_access\/src\/index\.mjs"/);

    const runtime = await fetch(`${base}/crud-kit/runtime/app-shell/A01_view/src/crud-runtime.client.mjs`);
    assert.equal(runtime.status, 200);
    assert.match(runtime.headers.get('content-type') || '', /javascript/);
    assert.match(await runtime.text(), /mountCrudRuntime/);

    const api = await fetch(`${base}/crud-kit/api/customers/page`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie, 'x-tenant': 't1' },
      body: JSON.stringify({ page: 1, pageSize: 20 }),
    });
    assert.equal(api.status, 200);
    const data = await api.json();
    assert.ok(Array.isArray(data.rows), 'API 经 /crud-kit/api 前缀应可用');

    const files = await fetch(`${base}/crud-kit/app.css`);
    assert.equal(files.status, 200);
    assert.match(files.headers.get('content-type') || '', /css/);

    const switcher = await fetch(`${base}/crud-kit/`, { headers: { cookie } });
    assert.match(await switcher.text(), /data-project="crud-kit"/, '统一壳切换器应列出业务装配套');
  } finally {
    await app.close();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
