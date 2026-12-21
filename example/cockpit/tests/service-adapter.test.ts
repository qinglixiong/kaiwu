/**
 * 运行时服务解析（项目侧，用注入的目录端口）：字段兜底、必填校验、按项目服务解析、停用/下线自动跳过。
 * 真实适配器目录由组合根注入；此处用等价假目录验证项目侧逻辑（真实目录在 foundation/backends/adapters.test.ts 验）。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { AdapterCatalog, AdapterField } from '@kernel/ports/service-adapter.ts'
import { serviceConfig, constructAdapter, resolveProjectService, projectChannels } from '../shared/app/service-resolve.ts'
import type { ServiceSecret } from '../shared/domain/types.ts'

const mailFields: AdapterField[] = [
  { key: 'token', label: 'API 令牌', type: 'secret', required: true },
  { key: 'from', label: '发件地址', type: 'text', required: true },
  { key: 'fromName', label: '发件人名称', type: 'text', required: false, defaultValue: '驾驶舱' },
]
const catalog: AdapterCatalog = {
  descriptors: () => [{ capability: 'mail', key: 'zeptomail', name: 'ZeptoMail', description: '', fields: mailFields }],
  has: (key) => key === 'zeptomail',
  capabilityOf: (key) => (key === 'zeptomail' ? 'mail' : undefined),
  create: (key, config) => {
    if (key !== 'zeptomail') throw new Error(`未知适配器：${key}`)
    if (!config.token || !config.from) throw new Error('缺必填')
    return { send: async () => {} }
  },
}

const base = (over: Partial<ServiceSecret>): ServiceSecret => ({
  id: 's1', projectId: 'cockpit', name: '驾驶舱邮件', kind: 'mail', adapter: 'zeptomail', note: '', secret: '',
  status: 'enabled', schemaVer: 2, createdAt: 1, updatedAt: 1, ...over,
})

test('字段取值：attrs.config 优先；老登记 secret 兜底到首个 secret 字段；缺必填无法构造', () => {
  const full = base({ secret: 'tk', attrs: { config: { token: 'tk', from: 'noreply@x.top', fromName: '驾驶舱' } } })
  assert.equal(serviceConfig(catalog, full).token, 'tk')
  assert.equal(typeof constructAdapter<{ send: unknown }>(catalog, full)?.send, 'function')

  const legacy = base({ secret: 'tk-only', attrs: undefined })
  assert.equal(serviceConfig(catalog, legacy).token, 'tk-only')
  assert.equal(constructAdapter(catalog, legacy), null, '缺发件地址，必填校验不过应返回 null')

  assert.equal(constructAdapter(catalog, base({ adapter: undefined, secret: 'x' })), null, '未指定适配器不可构造')
  assert.equal(constructAdapter(catalog, base({ adapter: 'gone', secret: 'x' })), null, '适配器已下线不可构造')
})

test('按项目解析：项目自己的可用服务；停用/删除/适配器下线/能力不符/别项目的返回 null，通道状态随之变化', async () => {
  const good = base({ id: 's-good', attrs: { config: { token: 'tk', from: 'noreply@x.top' } } })
  const gone = base({ id: 's-gone', adapter: 'removed' })
  const disabled = base({ id: 's-off', status: 'disabled', attrs: { config: { token: 'tk', from: 'noreply@x.top' } }, updatedAt: 99 })
  const other = base({ id: 's-other', projectId: 'other', attrs: { config: { token: 'tk', from: 'noreply@x.top' } }, updatedAt: 100 })
  const deleted = base({ id: 's-del', deletedAt: 50, attrs: { config: { token: 'tk', from: 'noreply@x.top' } }, updatedAt: 101 })
  const src = (services: ServiceSecret[]) => ({
    listServicesRaw: async (pid: string) => services.filter((s) => s.projectId === pid),
  })
  const hit = await resolveProjectService(catalog, src([gone, good, disabled, other, deleted]), 'cockpit', 'mail')
  assert.equal(hit?.service.id, 's-good')
  assert.equal(await resolveProjectService(catalog, src([gone, good]), 'other', 'mail'), null)
  assert.equal(await resolveProjectService(catalog, src([gone]), 'cockpit', 'mail'), null)
  assert.equal(await resolveProjectService(catalog, src([good]), 'cockpit', 'sms'), null)
  assert.deepEqual((await projectChannels(catalog, src([gone, good]), 'cockpit')).email, { available: true, service: '驾驶舱邮件' })
  assert.deepEqual((await projectChannels(catalog, src([gone]), 'cockpit')).email, { available: false })
  assert.equal((await projectChannels(catalog, src([good]), 'cockpit')).sms.available, false)
})
