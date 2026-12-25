/**
 * F04 MFA 能力组 · TOTP(RFC 6238) + 一次性备份码全链路测试。
 * 剧本：开启 → 确认 → 两步登录 → 备份码一次性 → 关闭；挑战凭据一次性、旧会话轮换失效。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeClock, FakeRandom } from '#f07';
import {
  createBetterAuthFacade, AUTH_COOKIE, TWO_FACTOR_COOKIE,
  totpCode, buildSessionCookie,
} from '../src/index.mjs';

const T0 = 1_800_000_000_000;
const STEP_MS = 30_000;

function totpAt(secret, time) {
  return totpCode(secret, Math.floor(time / STEP_MS));
}

function makeHarness() {
  const clock = new FakeClock(T0);
  const random = new FakeRandom(11);
  const adapter = createBetterAuthFacade({ clock, random, passwordIterations: 200 });
  return { adapter, clock };
}

async function seededAdmin(adapter) {
  await adapter.initAdmin('mfaadmin', 'pass1234');
  const login = await adapter.login('mfaadmin', 'pass1234');
  assert.equal(login.status, 'ok');
  return { login, sessionCookie: buildSessionCookie(login.token) };
}

test('MFA：开启 → 确认 → 两步登录 → 备份码一次性 → 关闭', async () => {
  const { adapter } = makeHarness();
  const { sessionCookie } = await seededAdmin(adapter);

  // 开启：密码二次确认 → otpauth 链接 + 10 枚备份码；确认前不生效
  const enroll = await adapter.mfa.enableTwoFactor(sessionCookie, 'pass1234');
  assert.match(enroll.totpURI, /^otpauth:\/\/totp\//);
  assert.equal(enroll.backupCodes.length, 10);
  const secret = new URL(enroll.totpURI).searchParams.get('secret') ?? '';
  assert.ok(secret.length >= 16);
  assert.equal((await adapter.resolveSession(sessionCookie))?.twoFactorEnabled, false);

  // 错误码不能激活
  await assert.rejects(() => adapter.mfa.confirmEnableTwoFactor(sessionCookie, '000000'), /验证码不正确/);

  // 有效 TOTP 确认：轮换会话 Cookie，旧会话失效
  const rotated = await adapter.mfa.confirmEnableTwoFactor(sessionCookie, totpAt(secret, T0));
  const rotatedCookie = rotated.find((c) => c.name === AUTH_COOKIE);
  assert.ok(rotatedCookie && rotatedCookie.value);
  assert.equal((await adapter.resolveSession(buildSessionCookie(rotatedCookie.value)))?.twoFactorEnabled, true);
  assert.equal(await adapter.resolveSession(sessionCookie), null, '轮换前旧会话应失效');

  // 两步登录：密码只换到挑战，不建立会话
  const step = await adapter.login('mfaadmin', 'pass1234');
  assert.equal(step.status, 'twoFactorRequired');
  const challenge = step.challengeCookies.find((c) => c.name === TWO_FACTOR_COOKIE);
  assert.ok(challenge);
  assert.equal(challenge.options?.httpOnly, true);
  const challengeHeader = `${challenge.name}=${encodeURIComponent(challenge.value)}`;

  // 错码被拒
  await assert.rejects(() => adapter.mfa.verifyLogin(challengeHeader, '000000'), /验证码不正确/);

  // 正确 TOTP 建立会话
  const done = await adapter.mfa.verifyLogin(challengeHeader, totpAt(secret, T0));
  assert.equal(done.status, 'ok');
  assert.ok(await adapter.resolveSession(buildSessionCookie(done.token)));

  // 挑战一次性：同一挑战不能再用
  await assert.rejects(() => adapter.mfa.verifyLogin(challengeHeader, totpAt(secret, T0)), /挑战已失效/);

  // 备份码：可用一次，第二次失效
  const step2 = await adapter.login('mfaadmin', 'pass1234');
  assert.equal(step2.status, 'twoFactorRequired');
  const c2 = step2.challengeCookies.find((c) => c.name === TWO_FACTOR_COOKIE);
  const header2 = `${c2.name}=${encodeURIComponent(c2.value)}`;
  const backup = enroll.backupCodes[0];
  const byBackup = await adapter.mfa.verifyLogin(header2, backup);
  assert.ok(await adapter.resolveSession(buildSessionCookie(byBackup.token)));

  const step3 = await adapter.login('mfaadmin', 'pass1234');
  const c3 = step3.challengeCookies.find((c) => c.name === TWO_FACTOR_COOKIE);
  await assert.rejects(
    () => adapter.mfa.verifyLogin(`${c3.name}=${encodeURIComponent(c3.value)}`, backup),
    /验证码不正确/,
  );

  // 关闭：密码二次确认 → 回到单步登录
  const doneSession = buildSessionCookie(done.token);
  await assert.rejects(() => adapter.mfa.disableTwoFactor(doneSession, 'wrong-pass'), /密码不正确/);
  const disabled = await adapter.mfa.disableTwoFactor(doneSession, 'pass1234');
  const disabledCookie = disabled.find((c) => c.name === AUTH_COOKIE);
  assert.ok(disabledCookie && disabledCookie.value);
  assert.equal((await adapter.resolveSession(buildSessionCookie(disabledCookie.value)))?.twoFactorEnabled, false);
  const after = await adapter.login('mfaadmin', 'pass1234');
  assert.equal(after.status, 'ok');
});

test('MFA：待确认（pending）状态不阻断单步登录', async () => {
  const { adapter } = makeHarness();
  const { sessionCookie } = await seededAdmin(adapter);
  await adapter.mfa.enableTwoFactor(sessionCookie, 'pass1234');
  const step = await adapter.login('mfaadmin', 'pass1234');
  assert.equal(step.status, 'ok', '待确认未激活不应进入两步登录');
});
