/**
 * P0 收口：改密/重置/停用后旧会话立即失效；账号事件（找回申请/重置完成/改密）发出审计回调。
 * 用临时 SQLite 文件跑真实 Better Auth 适配器。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createBetterAuthFacade, AUTH_COOKIE } from '../backends/betterauth/auth.ts'
import type { LoginResult } from '../kernel/ports/auth.ts'

function tokenOf(result: LoginResult): string {
  if (result.status !== 'ok') throw new Error('期望单步登录：返回了两步验证挑战')
  return result.token
}

test('P0：改密/重置/停用吊销旧会话，账号事件触发审计', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hs-auth-p0-'))
  const base = 'http://localhost:18090'
  const audits: string[] = []
  let resetEvent: { email: string; name?: string; token: string; origin?: string } | null = null
  const facade = createBetterAuthFacade({
    fallbackFile: join(dir, 'auth.sqlite'),
    baseURL: base,
    trustedOrigins: [base],
    onPasswordResetRequested: async (evt) => { resetEvent = evt },
    onAudit: (action, label) => { audits.push(`${action}:${label}`) },
  })
  const cookieOf = (token: string) => `${AUTH_COOKIE}=${encodeURIComponent(token)}`
  try {
    await facade.initAdmin('p0admin', 'pass1234')
    const s1 = await facade.login('p0admin', 'pass1234')
    const s2 = await facade.login('p0admin', 'pass1234')
    assert.ok(await facade.resolveSession(cookieOf(tokenOf(s1))))
    assert.ok(await facade.resolveSession(cookieOf(tokenOf(s2))))

    // 自助改密：要求吊销其他会话；成功后旧会话全部失效、新会话可用
    const changeRes = await facade.handler(new Request(`${base}/api/auth/change-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base, cookie: cookieOf(tokenOf(s1)) },
      body: JSON.stringify({ currentPassword: 'pass1234', newPassword: 'newpass123', revokeOtherSessions: true }),
    }))
    assert.equal(changeRes.status, 200)
    assert.equal(await facade.resolveSession(cookieOf(tokenOf(s1))), null)
    assert.equal(await facade.resolveSession(cookieOf(tokenOf(s2))), null)
    const fresh = await facade.login('p0admin', 'newpass123')
    assert.ok(await facade.resolveSession(cookieOf(tokenOf(fresh))))
    assert.ok(audits.some((a) => a.startsWith('password.changed:')), `审计应含 password.changed：${audits.join(',')}`)

    // 找回密码：申请发信 → 邮件链接里取 token → 重置成功 → 重置前会话失效
    const beforeReset = await facade.login('p0admin', 'newpass123')
    const reqRes = await facade.handler(new Request(`${base}/api/auth/request-password-reset`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ email: 'p0admin@users.local', redirectTo: `${base}/` }),
    }))
    assert.equal(reqRes.status, 200)
    const firstEvent = resetEvent as { email: string; token: string; origin?: string } | null
    assert.ok(firstEvent, '找回申请应触发密码重置事件')
    // 适配器只透传 token 与当次请求来源（不产出链接）；来源来自本次请求的 Origin 头
    assert.equal(firstEvent.origin, base)
    assert.equal(firstEvent.email, 'p0admin@users.local')
    assert.ok(!('url' in firstEvent), '事件里不应带框架拼好的 URL')
    const token = firstEvent.token
    assert.ok(token)
    const resetRes = await facade.handler(new Request(`${base}/api/auth/reset-password`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: base },
      body: JSON.stringify({ newPassword: 'resetpass123', token }),
    }))
    assert.equal(resetRes.status, 200)
    assert.equal(await facade.resolveSession(cookieOf(tokenOf(beforeReset))), null, '重置后旧会话应失效')
    assert.ok(await facade.login('p0admin', 'resetpass123'))
    assert.ok(audits.some((a) => a.startsWith('password.reset.requested:')))
    assert.ok(audits.some((a) => a.startsWith('password.reset.completed:')))

    // 管理员侧申请重置：显式传入的站点来源应原样进入事件（项目层据此拼链接）
    resetEvent = null
    await facade.selfService.requestPasswordReset('p0admin@users.local', 'https://custom.example.test')
    const adminEvent = resetEvent as { token: string; origin?: string } | null
    assert.equal(adminEvent?.origin, 'https://custom.example.test')
    assert.ok(adminEvent?.token)

    // 管理员停用账号：该账号全部会话立即失效
    const adminLogin = await facade.login('p0admin', 'resetpass123')
    const adminCookie = cookieOf(tokenOf(adminLogin))
    await facade.createUser(adminCookie, { account: 'user2', password: 'pass1234' })
    const users = await facade.listUsers(adminCookie)
    const u2 = users.find((u) => u.account === 'user2')
    assert.ok(u2)
    const u2Login = await facade.login('user2', 'pass1234')
    assert.ok(await facade.resolveSession(cookieOf(tokenOf(u2Login))))
    await facade.setBanned(adminCookie, u2.id, true)
    assert.equal(await facade.resolveSession(cookieOf(tokenOf(u2Login))), null, '停用后旧会话应失效')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})