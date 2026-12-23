// 驾驶舱项目端到端测试：统一宿主下登录、全部页面、表单增删改、权限、API、剖面与交付构建。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '#shell-config';
import { compositionRoot } from '#platform/host';
const { createAppHost, buildDelivery } = compositionRoot;

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const PAGES = [
  'business/design-assets/components', 'business/design-assets/content', 'business/design-assets/input',
  'business/design-assets/navigation', 'business/design-assets/feedback', 'business/design-assets/layout',
  'business/design-assets/recipes', 'business/help/architecture', 'business/help/development',
  'business/help/operations', 'business/help/legacy', 'business/registry/projects', 'business/registry/ledger',
  'business/registry/categories', 'business/registry/artifacts', 'business/registry/project-config',
  'manage/system/accounts', 'manage/system/roles', 'manage/system/audit', 'manage/system/settings',
  'manage/services/adapters',
];

function makeBrowser(base) {
  const cookies = new Map();
  async function req(pathname, { method = 'GET', form, headers = {}, redirect = 'manual' } = {}) {
    const h = { ...headers };
    if (cookies.size) h.cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
    let body;
    if (form) {
      h['content-type'] = 'application/x-www-form-urlencoded';
      body = new URLSearchParams(form).toString();
    }
    const res = await fetch(base + pathname, { method, headers: h, body, redirect });
    for (const sc of res.headers.getSetCookie?.() ?? []) {
      const [pair] = sc.split(';');
      const idx = pair.indexOf('=');
      const k = pair.slice(0, idx).trim();
      const v = pair.slice(idx + 1);
      if (v) cookies.set(k, v); else cookies.delete(k);
    }
    const isRedir = [301, 302, 303, 307, 308].includes(res.status);
    const text = redirect === 'manual' && isRedir ? '' : await res.text();
    return { status: res.status, location: res.headers.get('location'), headers: res.headers, text };
  }
  async function csrf(pagePath = '/login') {
    const r = await req(pagePath);
    return r.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
  }
  async function login(username, password) {
    const token = await csrf('/login');
    return req('/login', { method: 'POST', form: { _csrf: token, username, password, _next: '/' } });
  }
  async function postForm(pagePath, fields) {
    const token = await csrf(pagePath);
    assert.ok(token, `${pagePath} 页面应有表单 CSRF 令牌`);
    return req(pagePath, { method: 'POST', form: { _csrf: token, ...fields } });
  }
  return { req, csrf, login, postForm };
}

test('驾驶舱：统一宿主完整闭环', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-cockpit-test-'));
  const app = await createAppHost({
    rootDir, config, profileName: 'dev', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'), initialAdminPassword: 'admin123',
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  t.after(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  await t.test('未登录跳转登录页，错误口令被拒并留审计', async () => {
    const b = makeBrowser(base);
    assert.equal((await b.req('/')).status, 303);
    assert.match((await b.req('/')).location, /^\/login/);
    assert.equal((await b.req('/login')).status, 200);
    const bad = await b.login('admin', 'wrong-pass');
    assert.equal(bad.status, 303);
    assert.match(bad.location, /^\/login\?error=/);
    const ok = await b.login('admin', 'admin123');
    assert.equal(ok.status, 303);
    assert.equal(ok.location, '/');
    const home = await b.req('/');
    assert.equal(home.status, 302);
    assert.equal(home.location, '/cockpit/business/registry/projects');
  });

  const admin = makeBrowser(base);
  await admin.login('admin', 'admin123');

  await t.test('21 个页面全部 200，多项目切换与隐藏页', async () => {
    const first = await admin.req('/cockpit/business/registry/projects');
    assert.equal(first.status, 200);
    assert.match(first.text, /data-project="cockpit"/);
    assert.match(first.text, /data-project="storefront"/);
    assert.doesNotMatch(first.text, /href="\/cockpit\/business\/registry\/project-config"/);
    for (const p of PAGES) {
      const r = await admin.req(`/cockpit/${p}`);
      assert.equal(r.status, 200, p);
      assert.match(r.text, /<title>[^<]+/, p);
    }
  });

  await t.test('项目新增、编辑、引用校验与删除写盘', async () => {
    const r1 = await admin.postForm('/cockpit/business/registry/projects', {
      _action: 'projects.save', _next: '/cockpit/business/registry/projects',
      name: '测试项目', owner: '测试员', status: '进行中', progress: '30', summary: '临时创建',
    });
    assert.equal(r1.status, 303);
    assert.match(decodeURIComponent(r1.location), /flash=项目「测试项目」已保存/);
    const listed = await admin.req('/cockpit/business/registry/projects');
    assert.match(listed.text, /测试项目/);
    const saved = app.stores.get('cockpit').list('projects').find((p) => p.name === '测试项目');
    assert.ok(saved);

    const r2 = await admin.postForm('/cockpit/business/registry/projects', {
      _action: 'projects.save', _next: '/cockpit/business/registry/projects', id: saved.id,
      name: '测试项目改名', owner: '测试员', status: '已完成', progress: '100', summary: '已编辑',
    });
    assert.equal(r2.status, 303);
    const afterEdit = await admin.req('/cockpit/business/registry/projects');
    assert.match(afterEdit.text, /测试项目改名/);

    const r3 = await admin.postForm('/cockpit/business/registry/projects', {
      _action: 'projects.save', _next: '/cockpit/business/registry/projects', name: '', owner: 'x', status: '规划中', progress: '0',
    });
    assert.equal(r3.status, 303);
    assert.match(decodeURIComponent(r3.location), /error=.*名称/);

    const r4 = await admin.postForm('/cockpit/business/registry/projects', {
      _action: 'projects.remove', _next: '/cockpit/business/registry/projects', id: saved.id,
    });
    assert.equal(r4.status, 303);
    const gone = await admin.req('/cockpit/business/registry/projects');
    assert.doesNotMatch(gone.text, /测试项目改名/);
  });

  await t.test('类别被流水引用时拒删，流水增删可用', async () => {
    const rCat = await admin.postForm('/cockpit/business/registry/categories', {
      _action: 'categories.remove', _next: '/cockpit/business/registry/categories', id: 'c-rnd',
    });
    assert.equal(rCat.status, 303);
    assert.match(decodeURIComponent(rCat.location), /error=/);
    assert.ok(app.stores.get('cockpit').get('categories', 'c-rnd'));

    const rLedger = await admin.postForm('/cockpit/business/registry/ledger', {
      _action: 'ledger.save', _next: '/cockpit/business/registry/ledger',
      title: '测试流水', direction: '支出', amount: '12.5', projectId: 'p-cockpit', categoryId: 'c-rnd', date: '2026-12-20',
    });
    assert.equal(rLedger.status, 303);
    const row = app.stores.get('cockpit').list('ledger').find((l) => l.title === '测试流水');
    assert.ok(row);
    assert.equal(row.amount, 12.5);
    const rDel = await admin.postForm('/cockpit/business/registry/ledger', {
      _action: 'ledger.remove', _next: '/cockpit/business/registry/ledger', id: row.id,
    });
    assert.equal(rDel.status, 303);
    assert.equal(app.stores.get('cockpit').get('ledger', row.id), null);
  });

  await t.test('账号 / 角色 / 设置动作与权限隔离', async () => {
    const create = await admin.postForm('/cockpit/manage/system/accounts', {
      _action: 'accounts.create', _next: '/cockpit/manage/system/accounts',
      username: 'viewer1', name: '访客一', role: 'viewer', password: 'viewer123',
    });
    assert.equal(create.status, 303);
    assert.doesNotMatch(decodeURIComponent(create.location), /error=/);

    const roleSave = await admin.postForm('/cockpit/manage/system/roles', {
      _action: 'roles.save', _next: '/cockpit/manage/system/roles',
      id: 'operator', name: '运营', permissions: 'business:view,business:write',
    });
    assert.equal(roleSave.status, 303);
    assert.ok(app.auth.getRole('operator'));

    const settingsSave = await admin.postForm('/cockpit/manage/system/settings', {
      _action: 'settings.save', _next: '/cockpit/manage/system/settings',
      siteName: '开物 · 测试', brand: 'cockpit', locale: 'zh-CN',
    });
    assert.equal(settingsSave.status, 303);
    assert.equal(app.stores.get('cockpit').get('settings', 'site').siteName, '开物 · 测试');

    const viewer = makeBrowser(base);
    const vLogin = await viewer.login('viewer1', 'viewer123');
    assert.equal(vLogin.status, 303);
    assert.equal(vLogin.location, '/');
    const vProjects = await viewer.req('/cockpit/business/registry/projects');
    assert.equal(vProjects.status, 200);
    assert.doesNotMatch(vProjects.text, /projects\.save/);
    const vWrite = await viewer.postForm('/cockpit/business/registry/projects', {
      _action: 'projects.save', _next: '/cockpit/business/registry/projects', name: '越权', owner: 'x', status: '规划中', progress: '0',
    });
    assert.equal(vWrite.status, 303);
    assert.match(decodeURIComponent(vWrite.location), /error=/);
    assert.equal(app.stores.get('cockpit').list('projects').some((p) => p.name === '越权'), false);
  });

  await t.test('JSON API：读动作、CSRF、写动作与越权 403', async () => {
    const list = await admin.req('/api/cockpit/projects.list');
    assert.equal(list.status, 200);
    const body = JSON.parse(list.text);
    assert.equal(body.ok, true);
    assert.ok(body.data.rows.length >= 3);

    const token = await admin.csrf('/cockpit/business/registry/projects');
    const noCsrf = await admin.req('/api/storefront/products.save', { method: 'POST', form: { name: 'x', price: '1' } });
    assert.equal(noCsrf.status, 403);
    const created = await admin.req('/api/storefront/products.save', {
      method: 'POST', headers: { 'x-csrf-token': token },
      form: { name: 'API商品', price: '10', stock: '2' },
    });
    assert.equal(created.status, 200);
    assert.equal(JSON.parse(created.text).ok, true);

    const viewer = makeBrowser(base);
    await viewer.login('viewer1', 'viewer123');
    const vToken = await viewer.csrf('/cockpit/business/registry/projects');
    const forbidden = await viewer.req('/api/storefront/products.save', {
      method: 'POST', headers: { 'x-csrf-token': vToken }, form: { name: '越权API', price: '1' },
    });
    assert.equal(forbidden.status, 403);
    const audit = await admin.req('/api/cockpit/audit.list');
    const auditBody = JSON.parse(audit.text);
    assert.equal(auditBody.ok, true);
    assert.ok(auditBody.data.rows.some((a) => a.action === 'auth.login.failed'));
    assert.ok(auditBody.data.rows.some((a) => a.action === 'auth.login'));
  });

  await t.test('登出销毁会话，未登录再次被拦', async () => {
    const token = await admin.csrf('/cockpit/business/registry/projects');
    const out = await admin.req('/logout', { method: 'POST', form: { _csrf: token } });
    assert.equal(out.status, 303);
    const after = await admin.req('/cockpit/business/registry/projects');
    assert.equal(after.status, 303);
    assert.match(after.location, /^\/login/);
  });

  await t.test('lab 剖面只挂 business 分区，storefront 不暴露', async () => {
    const tmpLab = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-lab-test-'));
    const lab = await createAppHost({
      rootDir, config, profileName: 'lab', host: '127.0.0.1', port: 0, quiet: true,
      dataDir: path.join(tmpLab, 'auth'), projectDataRoot: path.join(tmpLab, 'projects'), initialAdminPassword: 'admin123',
    });
    const labAddr = await lab.listen();
    const labBase = `http://127.0.0.1:${labAddr.port}`;
    try {
      const b = makeBrowser(labBase);
      assert.equal((await b.login('admin', 'admin123')).status, 303);
      const home = await b.req('/');
      assert.equal(home.status, 302);
      assert.equal(home.location, '/cockpit/business/registry/projects');
      assert.equal((await b.req('/cockpit/business/registry/projects')).status, 200);
      assert.equal((await b.req('/cockpit/manage/system/accounts')).status, 404);
      assert.equal((await b.req('/storefront/business/catalog/catalog')).status, 404);
      const projects = await b.req('/cockpit/business/registry/projects');
      assert.doesNotMatch(projects.text, /data-project="storefront"/);
    } finally {
      await lab.close();
      fs.rmSync(tmpLab, { recursive: true, force: true });
    }
  });

  await t.test('交付构建产出可独立装配的目录', () => {
    const outRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-build-test-'));
    try {
      const r = buildDelivery({ rootDir, config, entry: 'cockpit', outDir: outRoot });
      assert.deepEqual(r.projects, ['cockpit', 'storefront']);
      const outDir = path.join(outRoot, 'cockpit');
      const artifact = JSON.parse(fs.readFileSync(path.join(outDir, 'artifact.json'), 'utf8'));
      assert.equal(artifact.schema, 'kaiwu.artifact-manifest/1');
      assert.deepEqual(artifact.segments.map((s) => s.id), ['server']);
      const segDir = path.join(outDir, 'segments/server');
      assert.ok(fs.existsSync(path.join(outDir, 'server.mjs')));
      assert.ok(fs.existsSync(path.join(segDir, 'projects/cockpit/project.json')));
      assert.ok(fs.existsSync(path.join(segDir, 'projects/storefront/project.json')));
      assert.equal(fs.existsSync(path.join(segDir, 'projects/cockpit/data')), false);
      assert.equal(fs.existsSync(path.join(segDir, 'projects/cockpit/tests')), false);
      assert.ok(fs.existsSync(path.join(segDir, 'platform/resource-engine/D06_invariant/src/index.mjs')));
      const pkg = JSON.parse(fs.readFileSync(path.join(segDir, 'package.json'), 'utf8'));
      assert.equal(pkg.imports['#c05'], './platform/host/C05_composition_root/src/index.mjs');
    } finally {
      fs.rmSync(outRoot, { recursive: true, force: true });
    }
  });
});
