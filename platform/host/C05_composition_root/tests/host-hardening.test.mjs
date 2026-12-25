// C05 宿主加固测试：随机初始口令 + 强制改密 + 登录失败限流 + 稳定错误码 + requestId 追踪 + 失败统一审计。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import config from '../../../../shell.config.mjs';
import { createHostFixture } from './helpers/host-fixture.mjs';
import {
  createAppHost,
  createAuth,
  ActionError,
  toActionError,
  toActionErrorBody,
  LOGIN_MAX_FAILURES,
  LOGIN_LOCK_MS,
} from '#c05';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');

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
  async function csrf(pagePath) {
    const r = await req(pagePath);
    return r.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
  }
  async function login(username, password) {
    const token = await csrf('/login');
    return req('/login', { method: 'POST', form: { _csrf: token, username, password, _next: '/' } });
  }
  return { req, csrf, login };
}

test('ActionError 映射：稳定字符串码、未知异常脱敏为 INTERNAL_ERROR', () => {
  const mapped = toActionError(new ActionError('VALIDATION_FAILED', '名称必填', { fields: { name: '必填' } }));
  assert.deepEqual(mapped, { code: 'VALIDATION_FAILED', status: 400, message: '名称必填', fields: { name: '必填' } });
  const unknown = toActionError(new TypeError('secret sql detail'));
  assert.deepEqual(unknown, { code: 'INTERNAL_ERROR', status: 500, message: '服务器内部错误' });
  const body = toActionErrorBody(unknown, { requestId: 'req-abcdef12' });
  assert.equal(body.ok, false);
  assert.equal(body.error.code, 'INTERNAL_ERROR');
  assert.equal(body.error.message, '服务器内部错误');
  assert.equal(body.error.requestId, 'req-abcdef12');
  assert.equal(JSON.stringify(body).includes('secret'), false);
});

test('createAuth：无默认弱口令、首次须改密标记、失败 5 次锁 15 分钟、审计字段完整', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-auth-hardening-'));
  let clock = 1_700_000_000_000;
  const auth = createAuth({ dataDir: tmp, now: () => clock });
  try {
    const pwd = auth.initialAdminPassword;
    assert.ok(typeof pwd === 'string' && pwd.length >= 10, '首次启动应生成随机初始口令');
    assert.notEqual(pwd, 'admin123');
    assert.equal(auth.isLocked('admin', '10.0.0.1'), false);

    const session = auth.login('admin', pwd, '10.0.0.1', { requestId: 'req-login-0001' });
    assert.ok(session);
    const resolved = auth.resolve(session.token);
    assert.equal(resolved.user.mustChangePassword, true, '首次登录须改密');

    for (let i = 0; i < LOGIN_MAX_FAILURES; i += 1) {
      assert.equal(auth.login('admin', 'wrong-pass', '10.0.0.9', { requestId: `req-fail-${i}` }), null);
    }
    assert.equal(auth.isLocked('admin', '10.0.0.9'), true, '5 次失败应锁定');
    assert.equal(auth.login('admin', pwd, '10.0.0.9', { requestId: 'req-locked' }), null, '锁定期间正确口令也拒绝');

    const rows = auth.listAudit(200);
    const locked = rows.find((r) => r.action === 'auth.login.locked' && r.requestId === 'req-fail-4');
    assert.ok(locked, '锁定应有审计');
    assert.equal(locked.result, 'denied');
    assert.equal(locked.code, 'UNAUTHORIZED');
    const failed = rows.find((r) => r.action === 'auth.login.failed' && r.requestId === 'req-fail-0');
    assert.ok(failed);
    assert.equal(failed.result, 'fail');
    assert.equal(failed.code, 'UNAUTHORIZED');
    const ok = rows.find((r) => r.action === 'auth.login' && r.requestId === 'req-login-0001');
    assert.ok(ok);
    assert.equal(ok.actor, 'admin');
    assert.equal(ok.role, 'admin');
    assert.equal(ok.result, 'ok');
    assert.equal(ok.ip, '10.0.0.1');

    clock += LOGIN_LOCK_MS + 1;
    assert.equal(auth.isLocked('admin', '10.0.0.9'), false, '锁定期满应自动解锁');
    assert.ok(auth.login('admin', pwd, '10.0.0.9'));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('宿主端到端：随机口令登录→强制改密→改密后可访问；错误体/请求追踪/失败审计', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-host-hardening-'));
  const fixture = createHostFixture();
  t.after(() => fixture.cleanup());
  const app = await createAppHost({
    rootDir, config, profileName: 'dev', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'),
    projectsRoot: fixture.projectsRoot,
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  t.after(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const initial = app.initialAdminPassword;
  assert.ok(initial && initial.length >= 10, '宿主应暴露一次性随机初始口令');
  assert.notEqual(initial, 'admin123');

  const admin = makeBrowser(base);
  const login = await admin.login('admin', initial);
  assert.equal(login.status, 303);
  assert.match(login.location, /^\/account\/password/);

  // 改密前：页面被拦回改密页，API 返回 403 PASSWORD_CHANGE_REQUIRED
  const blockedPage = await admin.req(fixture.pageRoute);
  assert.equal(blockedPage.status, 303);
  assert.match(blockedPage.location, /^\/account\/password/);
  const blockedApi = await admin.req(`/api/${fixture.id}/items.list`);
  assert.equal(blockedApi.status, 403);
  assert.equal(JSON.parse(blockedApi.text).error.code, 'PASSWORD_CHANGE_REQUIRED');

  const pwPage = await admin.req('/account/password');
  assert.equal(pwPage.status, 200);
  const pwCsrf = pwPage.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(pwCsrf);
  const mismatch = await admin.req('/account/password', { method: 'POST', form: { _csrf: pwCsrf, current: initial, next: 'newpass123', confirm: 'different' } });
  assert.equal(mismatch.status, 303);
  assert.match(mismatch.location, /error=/);
  const changed = await admin.req('/account/password', { method: 'POST', form: { _csrf: pwCsrf, current: initial, next: 'newpass123', confirm: 'newpass123' } });
  assert.equal(changed.status, 303);
  assert.equal(changed.location, '/');

  const page = await admin.req(fixture.pageRoute);
  assert.equal(page.status, 200);
  assert.ok(page.headers.get('x-request-id'), '响应必须带 x-request-id');

  // 合法传入 requestId 原样透传（API 读）
  const rid = 'test-request-0001';
  const list = await admin.req(`/api/${fixture.id}/items.list`, { headers: { 'x-request-id': rid } });
  assert.equal(list.status, 200);
  assert.equal(list.headers.get('x-request-id'), rid);
  assert.equal(JSON.parse(list.text).ok, true);

  // 校验失败：400 + VALIDATION_FAILED + requestId 透传 + 失败审计字段完整
  const pageToken = await admin.csrf(fixture.pageRoute);
  const rid2 = 'test-request-0002';
  const bad = await admin.req(`/api/${fixture.id}/items.save`, {
    method: 'POST',
    headers: { 'x-csrf-token': pageToken, 'x-request-id': rid2 },
    form: { name: '' },
  });
  assert.equal(bad.status, 400);
  const badBody = JSON.parse(bad.text);
  assert.equal(badBody.ok, false);
  assert.equal(badBody.error.code, 'VALIDATION_FAILED');
  assert.match(badBody.error.message, /名称/);
  assert.equal(badBody.error.requestId, rid2);
  assert.equal(bad.headers.get('x-request-id'), rid2);

  const auditRows = app.auth.listAudit(200);
  const failAudit = auditRows.find((r) => r.action === `${fixture.id}.items.save` && r.requestId === rid2);
  assert.ok(failAudit, '失败动作必须进入审计');
  assert.equal(failAudit.result, 'fail');
  assert.equal(failAudit.code, 'VALIDATION_FAILED');
  assert.equal(failAudit.actor, 'admin');
  assert.equal(failAudit.role, 'admin');
  assert.equal(failAudit.project, fixture.id);
  assert.ok(failAudit.at);

  // 未登记动作：404 + NOT_FOUND 字符串码
  const unknown = await admin.req(`/api/${fixture.id}/nope.action`);
  assert.equal(unknown.status, 404);
  assert.equal(JSON.parse(unknown.text).error.code, 'NOT_FOUND');

  // 未登录 API：401 + UNAUTHORIZED 字符串码
  const anon = makeBrowser(base);
  const unauth = await anon.req(`/api/${fixture.id}/items.list`);
  assert.equal(unauth.status, 401);
  assert.equal(JSON.parse(unauth.text).error.code, 'UNAUTHORIZED');
  assert.ok(unauth.headers.get('x-request-id'));

  // 越权写：分发层强制守卫 → 403 FORBIDDEN + denied 审计
  app.auth.createUser({ username: 'hardening-viewer', name: '只读', role: 'viewer', password: 'viewer123', mustChangePassword: false });
  const viewer = makeBrowser(base);
  assert.equal((await viewer.login('hardening-viewer', 'viewer123')).status, 303);
  const vToken = await viewer.csrf(fixture.pageRoute);
  const vRid = 'test-request-0003';
  const forbidden = await viewer.req(`/api/${fixture.id}/items.save`, {
    method: 'POST',
    headers: { 'x-csrf-token': vToken, 'x-request-id': vRid },
    form: { name: '越权' },
  });
  assert.equal(forbidden.status, 403);
  assert.equal(JSON.parse(forbidden.text).error.code, 'FORBIDDEN');
  assert.equal(JSON.parse(forbidden.text).error.requestId, vRid);
  const audit2 = app.auth.listAudit(200);
  const deniedAudit = audit2.find((r) => r.action === `${fixture.id}.items.save` && r.requestId === vRid);
  assert.ok(deniedAudit, '越权写必须进入审计');
  assert.equal(deniedAudit.result, 'denied');
  assert.equal(deniedAudit.code, 'FORBIDDEN');
  assert.equal(deniedAudit.actor, 'hardening-viewer');
  assert.equal(deniedAudit.role, 'viewer');
  assert.equal(app.stores.get(fixture.id).list('items').some((it) => it.name === '越权'), false);

  // 审计记录含登录 requestId / role
  const authLogin = app.auth.listAudit(200).find((r) => r.action === 'auth.login' && r.actor === 'hardening-viewer');
  assert.ok(authLogin);
  assert.equal(authLogin.role, 'viewer');
  assert.ok(authLogin.requestId, '登录审计必须记录 requestId');

  // CSRF 负例：缺失/错误 _csrf 的写动作必须 403 且不得落库
  const csrfMissing = await admin.req(`/api/${fixture.id}/items.save`, {
    method: 'POST', headers: { 'x-request-id': 'test-request-0004' }, form: { name: '无 CSRF' },
  });
  assert.equal(csrfMissing.status, 403);
  assert.match(csrfMissing.text, /CSRF 校验失败/);
  const csrfWrong = await admin.req(`/api/${fixture.id}/items.save`, {
    method: 'POST', headers: { 'x-request-id': 'test-request-0005' }, form: { _csrf: 'wrong-token', name: '错 CSRF' },
  });
  assert.equal(csrfWrong.status, 403);
  assert.match(csrfWrong.text, /CSRF 校验失败/);
  assert.equal(app.stores.get(fixture.id).list('items').some((it) => it.name === '无 CSRF' || it.name === '错 CSRF'), false);
});

test('设置中心账号偏好：POST /account/preferences 校验并持久化外壳/主题套，下一跳渲染生效，非法值 400', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-settings-center-'));
  const fixture = createHostFixture({ id: 'settings-demo', title: '设置演示' });
  t.after(() => fixture.cleanup());
  const app = await createAppHost({
    rootDir, config, profileName: 'dev', host: '127.0.0.1', port: 0, quiet: true,
    dataDir: path.join(tmp, 'auth'), projectDataRoot: path.join(tmp, 'projects'),
    projectsRoot: fixture.projectsRoot,
  });
  const addr = await app.listen();
  const base = `http://127.0.0.1:${addr.port}`;
  t.after(async () => { await app.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

  const browser = makeBrowser(base);
  const initial = app.initialAdminPassword;
  assert.equal((await browser.login('admin', initial)).status, 303);
  const pwCsrf = await browser.csrf('/account/password');
  assert.equal((await browser.req('/account/password', { method: 'POST', form: { _csrf: pwCsrf, current: initial, next: 'newpass123', confirm: 'newpass123' } })).status, 303);

  const pagePath = fixture.pageRoute;
  const before = await browser.req(pagePath);
  assert.equal(before.status, 200);
  assert.ok(before.text.includes('data-shell="console"'), '默认应渲染 console 壳（项目未声明外壳时走 shell.config.mjs 兜底）');
  const csrf = before.text.match(/name="_csrf" value="([^"]+)"/)?.[1];
  assert.ok(csrf, '设置中心表单应带 CSRF');

  const saved = await browser.req('/account/preferences', {
    method: 'POST',
    form: { _csrf: csrf, _next: pagePath, shell: 'retiehe', theme: 'admin-blue' },
  });
  assert.equal(saved.status, 303);
  assert.equal(saved.location, pagePath);
  const after = await browser.req(pagePath);
  assert.equal(after.status, 200);
  assert.ok(after.text.includes('data-shell="retiehe"') && after.text.includes('data-brand="admin-blue"'), '账号偏好应覆盖项目默认外壳与主题套');
  assert.ok(after.text.includes('rt-shell'), '偏好选 retiehe 后应实际渲染 retiehe 壳');

  const invalid = await browser.req('/account/preferences', {
    method: 'POST',
    form: { _csrf: csrf, _next: pagePath, shell: 'ghost', theme: 'admin-blue' },
  });
  assert.equal(invalid.status, 400);
  assert.match(invalid.text, /未知外壳/);

  const reset = await browser.req('/account/preferences', {
    method: 'POST',
    form: { _csrf: csrf, _next: pagePath, shell: '', theme: '' },
  });
  assert.equal(reset.status, 303);
  const restored = await browser.req(pagePath);
  assert.ok(restored.text.includes('data-shell="console"'), '清空偏好后应跟随项目配置');
});