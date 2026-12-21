/**
 * 服务适配器目录（代码即目录的生成投影）：在册适配器、能力归属、构造入口、未登记即拒。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adapterCatalog, ADAPTER_DESCRIPTORS } from './adapters.generated.ts'

test('生成目录：ZeptoMail 在册且字段声明完整；未知适配器不在册也构造不了', () => {
  assert.ok(ADAPTER_DESCRIPTORS.some((d) => d.key === 'zeptomail' && d.capability === 'mail'))
  const d = adapterCatalog.descriptors().find((x) => x.key === 'zeptomail')
  assert.ok(d)
  assert.deepEqual(d.fields.map((f) => f.key), ['token', 'from', 'fromName'])
  assert.equal(d.fields.find((f) => f.key === 'token')?.type, 'secret')
  assert.equal(adapterCatalog.has('zeptomail'), true)
  assert.equal(adapterCatalog.has('smtp'), false)
  assert.equal(adapterCatalog.capabilityOf('zeptomail'), 'mail')
  assert.equal(adapterCatalog.capabilityOf('smtp'), undefined)
  const mail = adapterCatalog.create('zeptomail', { token: 'tk', from: 'noreply@x.top', fromName: '驾驶舱' }) as { send?: unknown }
  assert.equal(typeof mail.send, 'function')
  assert.throws(() => adapterCatalog.create('smtp', {}), /未知适配器/)
})
