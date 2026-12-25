/**
 * F04 认证授权 · Auth 契约测试（层内契约测试）。
 * 同一套契约断言分别跑在：全功能 better-auth 兼容适配器（betterauth）、内存假面（memory）。
 * 另测：core-only 最小假面、存储不留明文、换引擎业务结果一致。
 * 契约来源：contracts/D08_port/contracts/auth.md。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, FakeRandom, sha256Hex } from '#f07';
import {
  createBetterAuthFacade, createMemoryAuth, createKvAuthFacade, createMapKvDb,
  AUTH_LIMITS, AUTH_COOKIE,
  splitAccount, safeUsername, buildSessionCookie, readCookie,
} from '../src/index.mjs';

const DAY = 24 * 60 * 60 * 1000;
const MIN = 60 * 1000;
const T0 = 1_800_000_000_000;

function makeHarness(kind, extra = {}) {
  const clock = new FakeClock(T0);
  const random = new FakeRandom(kind === 'betterauth' ? 11 : kind === 'memory' ? 7 : 3);
  const events = { resets: [], audits: [] };
  const opts = {
    clock,
    random,
    passwordIterations: 200, // 测试用小迭代，生产默认 600k 由 F07 提供
    onAudit(action, label) { events.audits.push({ action, label }); },
    onPasswordResetRequested(evt) { events.resets.push(evt); },
    ...extra,
  };
  const adapter = kind === 'betterauth'
    ? createBetterAuthFacade(opts)
    : kind === 'kv'
      ? createKvAuthFacade({ ...opts, db: createMapKvDb() })
      : createMemoryAuth(opts);
  return { adapter, clock, events };
}

async function loginOk(adapter, account, password, ctx) {
  const res = await adapter.login(account, password, ctx);
  assert.equal(res.status, 'ok');
  assert.equal(typeof res.token, 'string');
  assert.ok(res.token.length >= 32);
  return res;
}

async function seeded(kind) {
  const h = makeHarness(kind);
  await h.adapter.initAdmin('admin', '123456');
  const adminLogin = await loginOk(h.adapter, 'admin', '123456');
  const adminCookie = buildSessionCookie(adminLogin.token);
  return { ...h, adminLogin, adminCookie };
}

function runAuthContract(kind) {
  test(`[${kind}] 初始态、初始化与密码最小 6 位`, async () => {
    const h = makeHarness(kind);
    const { adapter } = h;
    assert.equal(await adapter.hasUsers(), false);
    await assert.rejects(() => adapter.initAdmin('admin', '12345'), /至少 6/);
    assert.equal(await adapter.hasUsers(), false);
    await adapter.initAdmin('admin', '123456');
    assert.equal(await adapter.hasUsers(), true);
    await assert.rejects(() => adapter.initAdmin('other', '123456'), /已存在账户/);
    const cookie = buildSessionCookie((await loginOk(adapter, 'admin', '123456')).token);
    const users = await adapter.listUsers(cookie);
    assert.equal(users.length, 1);
    assert.equal(users[0].account, 'admin');
    assert.equal(users[0].role, 'admin');
    assert.equal(users[0].email, 'admin@users.local');
    assert.equal(users[0].banned, false);
    assert.equal('passwordRecord' in users[0] || 'password' in users[0], false);
    await assert.rejects(() => adapter.createUser(cookie, { account: 'shorty', password: '12345' }), /至少 6/);
    await adapter.createUser(cookie, { account: 'sixsix', password: '123456' });
    await loginOk(adapter, 'sixsix', '123456');
    await assert.rejects(() => adapter.createUser(cookie, { account: 'sixsix', password: '123456' }), /账号已存在/);
  });

  test(`[${kind}] 登录（用户名/邮箱）、会话解析、登出与错误口令`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'alice@example.test', password: 'abcdef', name: '爱丽丝' });
    const byEmail = await loginOk(adapter, 'alice@example.test', 'abcdef');
    const byLocal = await loginOk(adapter, 'alice', 'abcdef');
    assert.notEqual(byEmail.token, byLocal.token);
    const session = await adapter.resolveSession(buildSessionCookie(byEmail.token));
    assert.ok(session);
    assert.equal(session.role, 'user');
    assert.equal(typeof session.userId, 'string');
    assert.equal(await adapter.resolveSession('' ), null);
    assert.equal(await adapter.resolveSession('better-auth.session_token=not-a-token'), null);
    assert.equal(await adapter.resolveSession('other_cookie=abc'), null);
    assert.equal(await adapter.resolveSession(null), null);
    await adapter.logout(byEmail.token);
    assert.equal(await adapter.resolveSession(buildSessionCookie(byEmail.token)), null);
    assert.ok(await adapter.resolveSession(buildSessionCookie(byLocal.token)));
    await adapter.logout(buildSessionCookie(byLocal.token));
    assert.equal(await adapter.resolveSession(buildSessionCookie(byLocal.token)), null);
    await assert.rejects(() => adapter.login('alice', 'wrongpass'), /账号或密码不正确/);
    await assert.rejects(() => adapter.login('no-such-user', 'abcdef'), /账号或密码不正确/);
  });

  test(`[${kind}] 会话有效期 7 天口径`, async () => {
    const h = await seeded(kind);
    const res = await loginOk(h.adapter, 'admin', '123456');
    assert.equal(res.expiresAt, T0 + AUTH_LIMITS.SESSION_TTL_MS);
    assert.equal(res.expiresAt - T0, 7 * DAY);
    const cookie = buildSessionCookie(res.token);
    h.clock.advance(7 * DAY - 1);
    assert.ok(await h.adapter.resolveSession(cookie), '到期前 1ms 仍有效');
    h.clock.advance(1);
    assert.equal(await h.adapter.resolveSession(cookie), null, '到 7 天整失效');
  });

  test(`[${kind}] 登录限流：同账号+IP 15 分钟 5 次失败锁 15 分钟`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'victim', password: 'correct1' });
    for (let i = 0; i < 5; i++) {
      await assert.rejects(() => adapter.login('victim', 'badpass', { ip: '10.0.0.1' }), /账号或密码不正确/);
    }
    await assert.rejects(() => adapter.login('victim', 'correct1', { ip: '10.0.0.1' }), /登录失败次数过多.*15 分钟/);
    // 不同 IP 不受影响
    await loginOk(adapter, 'victim', 'correct1', { ip: '10.0.0.2' });
    // 其他账号不受影响
    await loginOk(adapter, 'admin', '123456', { ip: '10.0.0.1' });
    h.clock.advance(15 * MIN - 1);
    await assert.rejects(() => adapter.login('victim', 'correct1', { ip: '10.0.0.1' }), /登录失败次数过多/);
    h.clock.advance(1);
    await loginOk(adapter, 'victim', 'correct1', { ip: '10.0.0.1' });
    // 成功后计数清零：再失败 1 次仍可登录
    await assert.rejects(() => adapter.login('victim', 'badpass', { ip: '10.0.0.1' }), /账号或密码不正确/);
    await loginOk(adapter, 'victim', 'correct1', { ip: '10.0.0.1' });
  });

  test(`[${kind}] 限流窗口 15 分钟：跨窗口失败重新计数，账号别名共用同一计数`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'alice@example.test', password: 'alicepw' });
    // 4 次失败后窗口过期，再失败 1 次只算新窗口第 1 次：不锁，正确口令可登录
    for (let i = 0; i < 4; i++) {
      await assert.rejects(() => adapter.login('alice@example.test', 'bad', { ip: '10.9.0.1' }), /账号或密码不正确/);
    }
    h.clock.advance(15 * MIN + 1);
    await assert.rejects(() => adapter.login('alice@example.test', 'bad', { ip: '10.9.0.1' }), /账号或密码不正确/);
    await loginOk(adapter, 'alice@example.test', 'alicepw', { ip: '10.9.0.1' });
    // 用户名 4 次 + 邮箱 1 次 = 同账号 5 次 → 两条入口一起锁
    for (let i = 0; i < 4; i++) {
      await assert.rejects(() => adapter.login('alice', 'bad', { ip: '10.9.0.2' }), /账号或密码不正确/);
    }
    await assert.rejects(() => adapter.login('alice@example.test', 'bad', { ip: '10.9.0.2' }), /账号或密码不正确/);
    await assert.rejects(() => adapter.login('alice', 'alicepw', { ip: '10.9.0.2' }), /登录失败次数过多/);
    await assert.rejects(() => adapter.login('alice@example.test', 'alicepw', { ip: '10.9.0.2' }), /登录失败次数过多/);
  });

  test(`[${kind}] 密码重置：事件契约、一次性、30 分钟、吊销全部会话`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'alice@example.test', password: 'abcdef', name: '爱丽丝' });
    const oldSession = await loginOk(adapter, 'alice@example.test', 'abcdef');
    const oldCookie = buildSessionCookie(oldSession.token);
    assert.equal(h.events.resets.length, 0);
    await adapter.selfService.requestPasswordReset('alice@example.test', 'https://app.example.test');
    assert.equal(h.events.resets.length, 1);
    const evt = h.events.resets[0];
    assert.equal(evt.email, 'alice@example.test');
    assert.equal(evt.name, '爱丽丝');
    assert.equal(evt.origin, 'https://app.example.test');
    assert.equal(typeof evt.token, 'string');
    assert.ok(evt.token.length >= 32);
    assert.deepEqual(Object.keys(evt).sort(), ['email', 'name', 'origin', 'token'], '适配器只发 token，不产链接');
    // 未知邮箱静默成功、不发事件
    await adapter.selfService.requestPasswordReset('nobody@example.test');
    assert.equal(h.events.resets.length, 1);
    // 重置成功：旧会话全部失效，旧口令失效，新口令可登录
    await adapter.selfService.resetPassword(evt.token, 'newpass1');
    assert.equal(await adapter.resolveSession(oldCookie), null);
    await assert.rejects(() => adapter.login('alice@example.test', 'abcdef'), /账号或密码不正确/);
    const fresh = await loginOk(adapter, 'alice@example.test', 'newpass1');
    assert.ok(await adapter.resolveSession(buildSessionCookie(fresh.token)));
    // 一次性：重放被拒
    await assert.rejects(() => adapter.selfService.resetPassword(evt.token, 'another1'), /无效或已过期/);
    // 新申请使旧 token 作废
    await adapter.selfService.requestPasswordReset('alice@example.test');
    const t1 = h.events.resets.at(-1).token;
    await adapter.selfService.requestPasswordReset('alice@example.test');
    const t2 = h.events.resets.at(-1).token;
    await assert.rejects(() => adapter.selfService.resetPassword(t1, 'another1'), /无效或已过期/);
    // 30 分钟过期
    h.clock.advance(30 * MIN);
    await assert.rejects(() => adapter.selfService.resetPassword(t2, 'another1'), /无效或已过期/);
    await loginOk(adapter, 'alice@example.test', 'newpass1');
    // 密码策略
    await adapter.selfService.requestPasswordReset('alice@example.test');
    const t3 = h.events.resets.at(-1).token;
    await assert.rejects(() => adapter.selfService.resetPassword(t3, '12345'), /至少 6/);
  });

  test(`[${kind}] 改密与 mustChangePassword 标记`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'bob', password: 'bobpass' });
    const bob = (await adapter.listUsers(h.adminCookie)).find((u) => u.account === 'bob');
    assert.ok(bob);
    const s1 = await loginOk(adapter, 'bob', 'bobpass');
    await adapter.setUserPassword(h.adminCookie, bob.id, 'temp9999');
    assert.equal(await adapter.resolveSession(buildSessionCookie(s1.token)), null, '管理员改密吊销旧会话');
    const s2 = await loginOk(adapter, 'bob', 'temp9999');
    const s3 = await loginOk(adapter, 'bob', 'temp9999');
    const cookie2 = buildSessionCookie(s2.token);
    const view2 = await adapter.resolveSession(cookie2);
    assert.equal(view2.mustChangePassword, true);
    await assert.rejects(() => adapter.selfService.changePassword(cookie2, 'wrongold', 'newpass1'), /原密码不正确/);
    await assert.rejects(() => adapter.selfService.changePassword(cookie2, 'temp9999', '12345'), /至少 6/);
    await adapter.selfService.changePassword(cookie2, 'temp9999', 'newpass1');
    assert.equal(await adapter.resolveSession(cookie2), null, '改密后旧会话全部失效');
    assert.equal(await adapter.resolveSession(buildSessionCookie(s3.token)), null);
    await assert.rejects(() => adapter.login('bob', 'temp9999'), /账号或密码不正确/);
    const s4 = await loginOk(adapter, 'bob', 'newpass1');
    const view4 = await adapter.resolveSession(buildSessionCookie(s4.token));
    assert.equal(view4.mustChangePassword, undefined, '改密成功后标记清除');
  });

  test(`[${kind}] 我的会话列表与下线其他会话`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'carol', password: 'carolpw' });
    const s1 = await loginOk(adapter, 'carol', 'carolpw', { ip: '10.1.1.1', userAgent: 'UA-1' });
    const s2 = await loginOk(adapter, 'carol', 'carolpw', { ip: '10.1.1.2', userAgent: 'UA-2' });
    const c1 = buildSessionCookie(s1.token);
    const list = await adapter.selfService.listMySessions(c1);
    assert.equal(list.length, 2);
    assert.equal(list.filter((x) => x.current).length, 1);
    assert.ok(list.some((x) => x.ipAddress === '10.1.1.1' && x.userAgent === 'UA-1' && x.current));
    assert.ok(list.some((x) => x.ipAddress === '10.1.1.2' && x.userAgent === 'UA-2' && !x.current));
    for (const item of list) {
      assert.equal(Number.isNaN(Date.parse(item.createdAt)), false);
      assert.equal(Number.isNaN(Date.parse(item.expiresAt)), false);
    }
    await adapter.selfService.revokeOtherSessions(c1);
    assert.ok(await adapter.resolveSession(c1));
    assert.equal(await adapter.resolveSession(buildSessionCookie(s2.token)), null);
    const after = await adapter.selfService.listMySessions(c1);
    assert.equal(after.length, 1);
    assert.equal(after[0].current, true);
    h.clock.advance(7 * DAY);
    await assert.rejects(() => adapter.selfService.listMySessions(c1), /未登录或会话已过期/);
    await assert.rejects(() => adapter.selfService.revokeOtherSessions(c1), /未登录或会话已过期/);
    await assert.rejects(() => adapter.selfService.changePassword(c1, 'carolpw', 'newpass1'), /未登录或会话已过期/);
  });

  test(`[${kind}] RBAC can 与账户管控（角色/待审批/强制下线/封禁）`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'dave', password: 'davepass' });
    const users = await adapter.listUsers(h.adminCookie);
    const admin = users.find((u) => u.account === 'admin');
    const dave = users.find((u) => u.account === 'dave');
    assert.equal(await adapter.can(admin.id, 'anything:at:all'), true);
    assert.equal(await adapter.can(dave.id, 'self:read'), true);
    assert.equal(await adapter.can(dave.id, 'self:write'), true);
    assert.equal(await adapter.can(dave.id, 'admin:write'), false);
    assert.equal(await adapter.can(dave.id, ''), false);
    assert.equal(await adapter.can('no-such-id', 'self:read'), false);
    await adapter.accountControl.setUserRole(h.adminCookie, dave.id, 'viewer');
    assert.equal(await adapter.can(dave.id, 'self:write'), false);
    assert.equal(await adapter.can(dave.id, 'self:read'), true);
    await adapter.accountControl.setUserRole(h.adminCookie, dave.id, 'user');
    assert.equal(await adapter.can(dave.id, 'self:write'), true);
    await assert.rejects(() => adapter.accountControl.setUserRole(h.adminCookie, dave.id, ''), /角色非法/);
    // 待审批 = banned + reason pending
    const s = await loginOk(adapter, 'dave', 'davepass');
    await adapter.accountControl.setPending(dave.id, true);
    assert.equal(await adapter.resolveSession(buildSessionCookie(s.token)), null);
    await assert.rejects(() => adapter.login('dave', 'davepass'), /待审批/);
    const pendingView = (await adapter.listUsers(h.adminCookie)).find((u) => u.id === dave.id);
    assert.equal(pendingView.banned, true);
    assert.equal(pendingView.pending, true);
    assert.equal(await adapter.can(dave.id, 'self:read'), false);
    await adapter.accountControl.setPending(dave.id, false);
    await loginOk(adapter, 'dave', 'davepass');
    // 强制下线
    const s2 = await loginOk(adapter, 'dave', 'davepass');
    await adapter.accountControl.revokeUserSessions(dave.id);
    assert.equal(await adapter.resolveSession(buildSessionCookie(s2.token)), null);
    // 封禁 / 解封
    const s3 = await loginOk(adapter, 'dave', 'davepass');
    await adapter.setBanned(h.adminCookie, dave.id, true);
    assert.equal(await adapter.resolveSession(buildSessionCookie(s3.token)), null);
    await assert.rejects(() => adapter.login('dave', 'davepass'), /账户已停用/);
    assert.equal(await adapter.can(dave.id, 'self:read'), false);
    await adapter.setBanned(h.adminCookie, dave.id, false);
    await loginOk(adapter, 'dave', 'davepass');
    assert.equal(await adapter.can(dave.id, 'self:read'), true);
  });

  test(`[${kind}] 管理方法强制管理员会话 Cookie`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    await adapter.createUser(h.adminCookie, { account: 'eve', password: 'evepass' });
    const eve = (await adapter.listUsers(h.adminCookie)).find((u) => u.account === 'eve');
    const eveCookie = buildSessionCookie((await loginOk(adapter, 'eve', 'evepass')).token);
    const adminMethods = [
      () => adapter.listUsers(''),
      () => adapter.createUser('', { account: 'x1', password: '123456' }),
      () => adapter.setUserPassword('', eve.id, '123456'),
      () => adapter.setBanned('', eve.id, true),
      () => adapter.accountControl.setUserRole('', eve.id, 'admin'),
    ];
    for (const call of adminMethods) await assert.rejects(call, /需要管理员会话/);
    const nonAdminCalls = [
      () => adapter.listUsers(eveCookie),
      () => adapter.createUser(eveCookie, { account: 'x2', password: '123456' }),
      () => adapter.setUserPassword(eveCookie, eve.id, '123456'),
      () => adapter.setBanned(eveCookie, eve.id, true),
      () => adapter.accountControl.setUserRole(eveCookie, eve.id, 'admin'),
    ];
    for (const call of nonAdminCalls) await assert.rejects(call, /需要管理员权限/);
    await assert.rejects(() => adapter.listUsers('better-auth.session_token=bogus'), /需要管理员会话/);
    // 非管理员尝试越权后自身会话仍有效、角色未变
    const ev = (await adapter.listUsers(h.adminCookie)).find((u) => u.id === eve.id);
    assert.equal(ev.role, 'user');
    assert.ok(await adapter.resolveSession(eveCookie));
  });

  test(`[${kind}] AuthService 薄包装：null 语义、不抛错`, async () => {
    const h = await seeded(kind);
    const { adapter } = h;
    const service = adapter.service;
    assert.ok(service);
    const login = await service.login({ email: 'admin', password: '123456' });
    assert.ok(login);
    assert.equal(typeof login.userId, 'string');
    assert.equal(typeof login.token, 'string');
    assert.equal(login.expiresAt, T0 + 7 * DAY);
    assert.deepEqual(await service.resolveSession(login.token), { userId: login.userId });
    assert.equal(await service.resolveSession('bad-token'), null);
    assert.equal(await service.login({ email: 'admin', password: 'wrong' }), null);
    assert.equal(await service.login({ email: 'ghost', password: 'whatever' }), null);
    assert.equal(await service.login(null), null);
    assert.equal(await service.can(login.userId, 'any:permission'), true);
    assert.equal(await service.can('nope', 'self:read'), false);
    await service.logout(login.token);
    assert.equal(await service.resolveSession(login.token), null);
    // 被封禁/待审批用户 service.login 返回 null 不抛错
    await adapter.createUser(h.adminCookie, { account: 'frank', password: 'frankpw' });
    const frank = (await adapter.listUsers(h.adminCookie)).find((u) => u.account === 'frank');
    await adapter.accountControl.setPending(frank.id, true);
    assert.equal(await service.login({ email: 'frank', password: 'frankpw' }), null);
  });
}

// —— 跑三档适配器 ——
runAuthContract('betterauth');
runAuthContract('memory');
runAuthContract('kv');

// —— 全功能 better-auth 适配器：存储审计（不存明文口令/原始令牌） ——
test('[betterauth] 表形状与摘要存储：account 不存明文口令，session/verification 只存摘要', async () => {
  const h = await seeded('betterauth');
  const { adapter } = h;
  assert.ok(adapter.store && typeof adapter.store.snapshot === 'function');
  await adapter.createUser(h.adminCookie, { account: 'gina@example.test', password: 'plain-pass-1', name: '吉娜' });
  const ginaLogin = await loginOk(adapter, 'gina@example.test', 'plain-pass-1');
  await adapter.selfService.requestPasswordReset('gina@example.test');
  const resetToken = h.events.resets[0].token;
  const snap = adapter.store.snapshot();
  assert.deepEqual(Object.keys(snap).sort(), ['account', 'session', 'user', 'verification']);
  assert.equal(snap.user.length, 2);
  assert.equal(snap.account.length, 2);
  const ginaRow = snap.user.find((u) => u.email === 'gina@example.test');
  assert.equal(ginaRow.mustChangePassword, 0);
  assert.equal(ginaRow.banned, 0);
  const ginaAccount = snap.account.find((a) => a.userId === ginaRow.id);
  assert.equal(ginaAccount.providerId, 'credential');
  assert.equal(typeof ginaAccount.password, 'string');
  assert.equal(ginaAccount.password.includes('plain-pass-1'), false);
  const parsed = JSON.parse(ginaAccount.password);
  assert.equal(parsed.algorithm, 'pbkdf2-sha256');
  assert.equal(parsed.hash.includes('plain-pass-1'), false);
  // 两张会话：admin + gina；只存 64 位十六进制摘要
  assert.equal(snap.session.length, 2);
  for (const s of snap.session) {
    assert.match(s.token, /^[0-9a-f]{64}$/);
    assert.ok('expiresAt' in s && 'userId' in s && 'createdAt' in s);
  }
  assert.equal(snap.session.some((s) => s.token === ginaLogin.token), false);
  assert.equal(snap.verification.length, 1);
  const v = snap.verification[0];
  assert.match(v.value, /^[0-9a-f]{64}$/);
  assert.equal(v.value, sha256Hex(resetToken));
  assert.notEqual(v.value, resetToken);
  assert.equal(v.identifier, `password-reset:${ginaRow.id}`);
  // 重置后 verification 清空、会话全吊销
  await adapter.selfService.resetPassword(resetToken, 'new-plain-2');
  const snap2 = adapter.store.snapshot();
  assert.equal(snap2.verification.length, 0);
  assert.equal(snap2.session.some((s) => s.userId === ginaRow.id), false);
  const ginaAccount2 = snap2.account.find((a) => a.userId === ginaRow.id);
  assert.equal(JSON.parse(ginaAccount2.password).hash === parsed.hash, false, '重置后哈希变化（新盐）');
});

// —— 换认证引擎业务 0 改动：两档跑同一业务剧本结果一致 ——
async function engineScenario(kind) {
  const h = makeHarness(kind);
  const { adapter, clock } = h;
  const before = await adapter.hasUsers();
  await adapter.initAdmin('admin', '123456');
  const adminRes = await adapter.login('admin', '123456');
  const adminCookie = buildSessionCookie(adminRes.token);
  await adapter.createUser(adminCookie, { account: 'staff', password: 'abcdef' });
  const staffRes = await adapter.login('staff', 'abcdef');
  const staffCookie = buildSessionCookie(staffRes.token);
  const staffSession = await adapter.resolveSession(staffCookie);
  const usersView = (await adapter.listUsers(adminCookie))
    .map((u) => ({ account: u.account, role: u.role, banned: u.banned }))
    .sort((a, b) => a.account.localeCompare(b.account));
  await adapter.selfService.requestPasswordReset('staff', 'https://app.example.test');
  const resetEvt = h.events.resets[0];
  await adapter.selfService.resetPassword(resetEvt.token, 'newpass1');
  const oldSessionAfterReset = await adapter.resolveSession(staffCookie);
  const newLogin = await adapter.login('staff', 'newpass1');
  const failures = [];
  for (let i = 0; i < 5; i++) {
    try { await adapter.login('staff', 'wrong', { ip: '9.9.9.9' }); } catch (e) { failures.push(e.message); }
  }
  let lockedMessage = '';
  try { await adapter.login('staff', 'newpass1', { ip: '9.9.9.9' }); } catch (e) { lockedMessage = e.message; }
  clock.advance(15 * MIN);
  await adapter.login('staff', 'newpass1', { ip: '9.9.9.9' });
  return {
    before,
    after: await adapter.hasUsers(),
    adminTtl: adminRes.expiresAt - T0,
    cookieName: AUTH_COOKIE,
    usersView,
    staffSession: { role: staffSession.role, hasUserId: typeof staffSession.userId === 'string' },
    resetEventKeys: Object.keys(resetEvt).sort(),
    resetEmail: resetEvt.email,
    resetOrigin: resetEvt.origin,
    oldSessionAfterReset,
    newLoginStatus: newLogin.status,
    newTtl: newLogin.expiresAt - T0,
    failureCount: failures.length,
    failureMessage: [...new Set(failures)],
    lockedMessage,
    canStaffRead: await adapter.can(staffSession.userId, 'self:read'),
    canStaffAdmin: await adapter.can(staffSession.userId, 'admin:write'),
  };
}

test('换认证引擎业务 0 改动：betterauth / memory / kv 同剧本结果逐项一致', async () => {
  const a = await engineScenario('betterauth');
  const b = await engineScenario('memory');
  const c = await engineScenario('kv');
  assert.deepEqual(a, b);
  assert.deepEqual(a, c);
  assert.equal(a.adminTtl, 7 * DAY);
  assert.equal(a.cookieName, 'better-auth.session_token');
});

// —— 内存假面 core 档：只实现核心门面 ——
test('[memory-core] 最小假面只给核心门面，核心能力同口径', async () => {
  const h = makeHarness('memory', { capabilities: 'core' });
  const { adapter } = h;
  assert.equal(adapter.selfService, undefined);
  assert.equal(adapter.accountControl, undefined);
  assert.equal(await adapter.hasUsers(), false);
  await adapter.initAdmin('admin', '123456');
  const adminLogin = await loginOk(adapter, 'admin', '123456');
  const adminCookie = buildSessionCookie(adminLogin.token);
  await adapter.createUser(adminCookie, { account: 'kid', password: '123456' });
  const kidLogin = await loginOk(adapter, 'kid', '123456');
  const kidCookie = buildSessionCookie(kidLogin.token);
  const sess = await adapter.resolveSession(kidCookie);
  assert.equal(sess.role, 'user');
  assert.equal(await adapter.can(sess.userId, 'self:read'), true);
  const kid = (await adapter.listUsers(adminCookie)).find((u) => u.account === 'kid');
  await adapter.setBanned(adminCookie, kid.id, true);
  assert.equal(await adapter.resolveSession(kidCookie), null);
  await assert.rejects(() => adapter.login('kid', '123456'), /账户已停用/);
  const svc = adapter.service;
  assert.equal(await svc.login({ email: 'kid', password: '123456' }), null);
  const again = await svc.login({ email: 'admin', password: '123456' });
  assert.ok(again && typeof again.userId === 'string');
  await adapter.logout(again.token);
  assert.ok(await adapter.resolveSession(adminCookie));
});

// —— 口径与工具函数 ——
test('口径常量与账号/Cookie 工具函数', () => {
  assert.equal(AUTH_LIMITS.SESSION_TTL_MS, 7 * DAY);
  assert.equal(AUTH_LIMITS.RESET_TOKEN_TTL_MS, 30 * MIN);
  assert.equal(AUTH_LIMITS.LOGIN_MAX_FAILURES, 5);
  assert.equal(AUTH_LIMITS.LOGIN_LOCK_MS, 15 * MIN);
  assert.equal(AUTH_LIMITS.LOGIN_WINDOW_MS, 15 * MIN);
  assert.equal(AUTH_LIMITS.MIN_PASSWORD_LENGTH, 6);
  assert.equal(AUTH_COOKIE, 'better-auth.session_token');
  assert.deepEqual(splitAccount('Alice'), { username: 'alice', email: 'alice@users.local', account: 'alice' });
  assert.deepEqual(splitAccount(' Bob@Example.TEST '), { username: 'bob', email: 'bob@example.test', account: 'bob@example.test' });
  assert.equal(safeUsername('hello world!!'), 'hello_world');
  assert.equal(safeUsername('9lives'), 'u_9lives');
  assert.equal(safeUsername('张三'), 'user');
  assert.equal(buildSessionCookie('tok123'), 'better-auth.session_token=tok123');
  assert.equal(readCookie('a=1; better-auth.session_token=tok%20123; b=2'), 'tok 123');
  assert.equal(readCookie('a=1; b=2'), null);
  assert.equal(readCookie(undefined), null);
});
