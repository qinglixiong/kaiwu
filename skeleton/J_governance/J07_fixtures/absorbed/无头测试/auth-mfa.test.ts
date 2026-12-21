/**
 * 两步验证（TOTP + 一次性备份码）全链路：开启 → 确认 → 两步登录 → 备份码 → 复用拒绝 → 关闭。
 * 用临时 SQLite 文件跑真实 Better Auth 适配器；验证码按 RFC 6238 本地计算。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHmac } from 'node:crypto'
import { createBetterAuthFacade, AUTH_COOKIE, TWO_FACTOR_COOKIE } from '../backends/betterauth/auth.ts'
import { createProjectApi } from '../../projects/cockpit/shared/app/server-api.ts'
import { HotboxDataSource } from '../backends/kv/data.ts'
import { UlidGenerator } from '../kernel/defaults/id.ts'
import type { HotboxDatabase } from '../backends/kv/data.ts'
import type { ApiResult, NormalizedRequest } from '../kernel/ports/server.ts'

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const clean = input.replace(/=+$/, '').toUpperCase()
  let bits = 0
  let value = 0
  const out: number[] = []
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch)
    if (idx < 0) continue
    value = (value << 5) | idx
    bits += 5
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(out)
}

function totp(secret: string, now = Date.now()): string {
  const key = base32Decode(secret)
  const counter = Math.floor(now / 1000 / 30)
  const buf = Buffer.alloc(8)
  buf.writeUInt32BE(Math.floor(counter / 0x100000000), 0)
  buf.writeUInt32BE(counter >>> 0, 4)
  const hmac = createHmac('sha1', key).update(buf).digest()
  const offset = hmac[hmac.length - 1] & 0x0f
  const bin = ((hmac[offset] & 0x7f) << 24) | (hmac[offset + 1] << 16) | (hmac[offset + 2] << 8) | hmac[offset + 3]
  return String(bin % 1_000_000).padStart(6, '0')
}

test('MFA：开启 → 确认 → 两步登录 → 备份码一次性 → 关闭', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hs-auth-mfa-'))
  const base = 'http://localhost:18095'
  const facade = createBetterAuthFacade({
    fallbackFile: join(dir, 'auth.sqlite'),
    baseURL: base,
    trustedOrigins: [base],
  })
  const mfa = facade.mfa
  assert.ok(mfa, 'better-auth 适配器必须提供 mfa 能力')
  const cookieOf = (token: string) => `${AUTH_COOKIE}=${encodeURIComponent(token)}`
  try {
    await facade.initAdmin('mfaadmin', 'pass1234')
    const first = await facade.login('mfaadmin', 'pass1234')
    assert.equal(first.status, 'ok')
    if (first.status !== 'ok') return
    const session = cookieOf(first.token)

    // 开启：密码二次确认 → 给出 otpauth 链接与 10 枚备份码
    const enroll = await mfa.enableTwoFactor(session, 'pass1234')
    assert.match(enroll.totpURI, /^otpauth:\/\/totp\//)
    assert.equal(enroll.backupCodes.length, 10)
    assert.equal((await facade.resolveSession(session))?.twoFactorEnabled, false, '确认前不应生效')

    const secret = new URL(enroll.totpURI).searchParams.get('secret') ?? ''
    assert.ok(secret.length >= 16, 'otpauth 链接应带 secret')

    // 错误的码不能激活
    await assert.rejects(() => mfa.confirmEnableTwoFactor(session, '000000'))
    // 用一次有效验证码确认开启：激活会换发会话 Cookie，必须回给调用方
    const rotated = await mfa.confirmEnableTwoFactor(session, totp(secret))
    const rotatedToken = rotated.find((c) => c.name === AUTH_COOKIE)
    assert.ok(rotatedToken && rotatedToken.value, '激活两步验证后必须回发轮换后的会话 Cookie')
    assert.equal((await facade.resolveSession(cookieOf(rotatedToken.value)))?.twoFactorEnabled, true)
    assert.equal(await facade.resolveSession(session), null, '轮换前的旧会话应失效')

    // 两步登录：密码只换到挑战，不建立会话
    const step = await facade.login('mfaadmin', 'pass1234')
    assert.equal(step.status, 'twoFactorRequired')
    if (step.status !== 'twoFactorRequired') return
    const challenge = step.challengeCookies.find((c) => c.name === TWO_FACTOR_COOKIE)
    assert.ok(challenge, `挑战响应应下发 ${TWO_FACTOR_COOKIE}`)
    assert.equal(challenge.options?.httpOnly, true)
    const challengeHeader = `${challenge.name}=${encodeURIComponent(challenge.value)}`

    // 错误验证码被拒
    await assert.rejects(() => mfa.verifyLogin(challengeHeader, '000000'))

    // 正确 TOTP 建立会话
    const done = await mfa.verifyLogin(challengeHeader, totp(secret))
    const doneSession = cookieOf(done.token)
    assert.equal((await facade.resolveSession(doneSession))?.twoFactorEnabled, true)

    // 挑战凭据一次性：同一挑战不能再用
    await assert.rejects(() => mfa.verifyLogin(challengeHeader, totp(secret)))

    // 备份码：可用一次，第二次失效
    const step2 = await facade.login('mfaadmin', 'pass1234')
    assert.equal(step2.status, 'twoFactorRequired')
    if (step2.status !== 'twoFactorRequired') return
    const c2 = step2.challengeCookies.find((c) => c.name === TWO_FACTOR_COOKIE)
    assert.ok(c2)
    const header2 = `${c2.name}=${encodeURIComponent(c2.value)}`
    const backup = enroll.backupCodes[0]
    const byBackup = await mfa.verifyLogin(header2, backup)
    assert.ok(await facade.resolveSession(cookieOf(byBackup.token)))

    const step3 = await facade.login('mfaadmin', 'pass1234')
    assert.equal(step3.status, 'twoFactorRequired')
    if (step3.status !== 'twoFactorRequired') return
    const c3 = step3.challengeCookies.find((c) => c.name === TWO_FACTOR_COOKIE)
    assert.ok(c3)
    await assert.rejects(() => mfa.verifyLogin(`${c3.name}=${encodeURIComponent(c3.value)}`, backup))

    // 关闭：密码二次确认 → 回到单步登录
    await assert.rejects(() => mfa.disableTwoFactor(doneSession, 'wrong-pass'))
    const disabled = await mfa.disableTwoFactor(doneSession, 'pass1234')
    const disabledToken = disabled.find((c) => c.name === AUTH_COOKIE)
    assert.ok(disabledToken && disabledToken.value, '关闭两步验证后必须回发轮换后的会话 Cookie')
    assert.equal((await facade.resolveSession(cookieOf(disabledToken.value)))?.twoFactorEnabled, false)
    const after = await facade.login('mfaadmin', 'pass1234')
    assert.equal(after.status, 'ok')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})


class FakeDb implements HotboxDatabase {
  readonly map = new Map<string, string>()
  async get(key: string) { return this.map.get(key) ?? null }
  set(key: string, value: string) { this.map.set(key, value) }
  delete(key: string) { this.map.delete(key) }
  async listKeys() { return [...this.map.keys()] }
}

test('MFA 接口层：login 挑战 → auth.mfa → 两步会话；开启/确认/关闭回写轮换 Cookie', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hs-auth-mfa-api-'))
  const base = 'http://localhost'
  const facade = createBetterAuthFacade({
    fallbackFile: join(dir, 'auth.sqlite'),
    baseURL: base,
    trustedOrigins: [base],
  })
  try {
    await facade.initAdmin('apiadmin', 'pass1234')
    const db = new FakeDb()
    const source = <T extends { id: string }>(collection: string) => new HotboxDataSource<T>(db, collection)
    const api = createProjectApi({ bootstrap: 'boot', db, source, clock: { now: () => Date.now() }, ids: new UlidGenerator(), auth: facade })

    const call = (action: string, body: Record<string, unknown> = {}, cookieItems: Array<{ name: string; value: string }> = []): Promise<ApiResult> => {
      const header = cookieItems.map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join('; ')
      const cookies = Object.fromEntries(cookieItems.map((c) => [c.name, c.value]))
      const req: NormalizedRequest = { method: 'POST', action, query: {}, headers: header ? { cookie: header } : {}, cookies, body }
      return api(req)
    }
    const cookieOf = (res: ApiResult, name: string) => {
      const c = res.cookies?.find((it) => it.name === name)
      return c && c.value ? { name: c.name, value: c.value } : null
    }

    // 1) 单步登录（未开两步验证）
    const login = await call('login', { account: 'apiadmin', password: 'pass1234' })
    assert.equal(login.status, 200)
    assert.equal((login.body as { ok: boolean }).ok, true)
    const sessionCookie = cookieOf(login, AUTH_COOKIE)
    assert.ok(sessionCookie, '单步登录应下发会话 Cookie')

    const me0 = await call('me', {}, [sessionCookie])
    const me0Body = me0.body as { authenticated: boolean; mfa: { available: boolean; enabled: boolean } }
    assert.equal(me0Body.authenticated, true)
    assert.deepEqual(me0Body.mfa, { available: true, enabled: false })

    // 2) 开启：密码确认 → 拿到 otpauth 链接与备份码
    const enable = await call('auth.mfa.enable', { password: 'pass1234' }, [sessionCookie])
    assert.equal(enable.status, 200)
    const enroll = enable.body as { totpURI: string; backupCodes: string[] }
    assert.match(enroll.totpURI, /^otpauth:\/\/totp\//)
    assert.equal(enroll.backupCodes.length, 10)
    const secret = new URL(enroll.totpURI).searchParams.get('secret') ?? ''

    // 密码错误不能开启
    const badEnable = await call('auth.mfa.enable', { password: 'wrong-pass' }, [sessionCookie])
    assert.equal(badEnable.status, 400)

    // 3) 确认开启：必须回发轮换后的会话 Cookie（否则浏览器当场掉线）
    const confirm = await call('auth.mfa.confirm', { code: totp(secret) }, [sessionCookie])
    assert.equal(confirm.status, 200)
    const rotated = cookieOf(confirm, AUTH_COOKIE)
    assert.ok(rotated, '确认开启必须回发轮换后的会话 Cookie')
    assert.notEqual(rotated.value, sessionCookie.value)

    const me1 = await call('me', {}, [rotated])
    assert.equal((me1.body as { mfa: { enabled: boolean } }).mfa.enabled, true)

    // 4) 两步登录：密码只换到挑战 Cookie
    const login2 = await call('login', { account: 'apiadmin', password: 'pass1234' })
    assert.equal(login2.status, 200)
    assert.equal((login2.body as { ok: boolean; twoFactorRequired?: boolean }).twoFactorRequired, true)
    const challenge = cookieOf(login2, TWO_FACTOR_COOKIE)
    assert.ok(challenge, '两步登录应下发挑战 Cookie')
    assert.equal(cookieOf(login2, AUTH_COOKIE), null, '挑战阶段不得建立会话')

    // 5) 错码 401；正确 TOTP 建立会话
    const wrong = await call('auth.mfa', { code: '000000' }, [challenge])
    assert.equal(wrong.status, 401)
    const okMfa = await call('auth.mfa', { code: totp(secret) }, [challenge])
    assert.equal(okMfa.status, 200)
    const mfaSession = cookieOf(okMfa, AUTH_COOKIE)
    assert.ok(mfaSession, '两步验证通过应下发会话 Cookie')
    assert.ok(okMfa.cookies?.some((c) => c.name === TWO_FACTOR_COOKIE), '成功后应清除挑战 Cookie')
    const me2 = await call('me', {}, [mfaSession])
    assert.equal((me2.body as { authenticated: boolean; mfa: { enabled: boolean } }).mfa.enabled, true)

    // 6) 关闭：同样回写轮换会话 Cookie，之后回到单步登录
    const disable = await call('auth.mfa.disable', { password: 'pass1234' }, [mfaSession])
    assert.equal(disable.status, 200)
    const afterDisable = cookieOf(disable, AUTH_COOKIE)
    assert.ok(afterDisable, '关闭两步验证必须回发轮换后的会话 Cookie')
    const me3 = await call('me', {}, [afterDisable])
    assert.equal((me3.body as { mfa: { enabled: boolean } }).mfa.enabled, false)
    const login3 = await call('login', { account: 'apiadmin', password: 'pass1234' })
    assert.equal(login3.status, 200)
    assert.equal((login3.body as { ok: boolean }).ok, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
