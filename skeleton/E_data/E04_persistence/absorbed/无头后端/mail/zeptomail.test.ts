/**
 * ZeptoMail 适配器：请求形状、JSON 令牌兼容、失败抛错（不泄露令牌）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createZeptoMailSender } from './zeptomail.ts'

test('ZeptoMail：发信请求带鉴权与发件人，兼容 JSON 令牌形态', async () => {
  let seen: { url: string; auth: string; body: Record<string, unknown> } | null = null
  const sender = createZeptoMailSender({
    token: JSON.stringify({ token: 'tk-123', from: 'noreply@mail.example.top', fromName: '驾驶舱' }),
    fetch: (async (url: string, init: RequestInit) => {
      seen = { url, auth: String((init.headers as Record<string, string>).Authorization), body: JSON.parse(String(init.body)) }
      return new Response(JSON.stringify({ message: 'OK' }), { status: 201 })
    }) as unknown as typeof fetch,
  })
  await sender.send({ to: 'a@b.com', subject: '重置密码', html: '<p>hi</p>', text: 'hi' })
  assert.ok(seen)
  const s = seen as unknown as { url: string; auth: string; body: Record<string, unknown> }
  assert.equal(s.url, 'https://api.zeptomail.com.cn/v1.1/email')
  assert.equal(s.auth, 'Zoho-enczapikey tk-123')
  assert.deepEqual((s.body.from as Record<string, string>), { address: 'noreply@mail.example.top', name: '驾驶舱' })
  assert.equal((s.body.to as Array<{ email_address: { address: string } }>)[0]!.email_address.address, 'a@b.com')
  assert.equal(s.body.subject, '重置密码')
})

test('ZeptoMail：缺发件人或发送失败直接报错，且报错不带令牌', async () => {
  assert.throws(() => createZeptoMailSender({ token: 'tk-123' }), /发件地址为空/)
  const sender = createZeptoMailSender({
    token: 'tk-secret', from: 'noreply@x.top',
    fetch: (async () => new Response('denied', { status: 401 })) as unknown as typeof fetch,
  })
  await assert.rejects(() => sender.send({ to: 'a@b.com', subject: 's', html: 'x' }), (e: Error) => {
    assert.match(e.message, /邮件发送失败（401）/)
    assert.ok(!e.message.includes('tk-secret'))
    return true
  })
})
