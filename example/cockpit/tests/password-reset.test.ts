/**
 * 驾驶舱密码重置事件处理器（项目层）：链接 = 当次请求来源 + 固定前端路径 + token；经项目绑定邮件通道发出。
 * 这里用假邮件发送器验证项目侧逻辑（不依赖地基适配器与真实网络）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cockpitResetLink, sendCockpitResetMail, COCKPIT_RESET_PATH, type MailMessage } from '../shared/app/password-reset.ts'

test('重置链接：固定相对路径 + 运行时来源；域名随事件变化，无需配置', () => {
  assert.equal(COCKPIT_RESET_PATH, '/?token=')
  assert.equal(cockpitResetLink('http://localhost:18090', 'abc-123'), 'http://localhost:18090/?token=abc-123')
  assert.equal(cockpitResetLink('https://console.example.com', 'x/y+z'), 'https://console.example.com/?token=x%2Fy%2Bz')
  assert.equal(cockpitResetLink('https://console.example.com:8443', 't'), 'https://console.example.com:8443/?token=t')
})

test('重置链接：来源缺失或格式不合法直接拒绝（不回落写死地址）', () => {
  assert.throws(() => cockpitResetLink(undefined, 't'), /无法确定站点地址/)
  assert.throws(() => cockpitResetLink('', 't'), /无法确定站点地址/)
  assert.throws(() => cockpitResetLink('javascript:alert(1)', 't'), /来源格式不合法/)
  assert.throws(() => cockpitResetLink('https://a.com/path', 't'), /来源格式不合法/)
})

test('处理事件：用事件来源拼链接并走解析到的邮件服务发送；无邮件服务时报错', async () => {
  const sent: MailMessage[] = []
  await sendCockpitResetMail(
    { email: 'u@example.com', name: '小王', token: 'tok123', origin: 'https://app.customer-a.cn' },
    async () => ({ send: async (m) => { sent.push(m) } }),
  )
  assert.equal(sent.length, 1)
  assert.equal(sent[0]!.to, 'u@example.com')
  assert.equal(sent[0]!.subject, '驾驶舱：重置密码')
  assert.ok(sent[0]!.html.includes('https://app.customer-a.cn/?token=tok123'))
  assert.ok(sent[0]!.text?.includes('https://app.customer-a.cn/?token=tok123'))

  await assert.rejects(() => sendCockpitResetMail(
    { email: 'u@example.com', token: 't', origin: 'https://a.example.com' },
    async () => null,
  ), /未配置邮件服务/)
  await assert.rejects(() => sendCockpitResetMail(
    { email: 'u@example.com', token: 't' },
    async () => ({ send: async () => {} }),
  ), /无法确定站点地址/)
})
