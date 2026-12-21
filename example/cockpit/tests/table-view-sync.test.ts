import test from 'node:test'
import assert from 'node:assert/strict'
import { MemSource } from './_mem-source.ts'
import { createViewsService } from '../shared/app/services/table-views.ts'
import { scopedService } from '../shared/app/scope-service.ts'
import type { UserTableViewRecord } from '../shared/domain/types.ts'
import type { TableViewPrefs } from '@kernel/domain/table-view.ts'

function setup() {
  const tableViews = new MemSource<UserTableViewRecord>()
  let now = 1000
  const service = createViewsService({ tableViews, clock: { now: () => now } })
  return { tableViews, service, tick: (value: number) => { now = value } }
}

const SAMPLE: TableViewPrefs = {
  defaultId: 'user-a',
  userViews: [
    {
      id: 'user-a',
      label: '我的重点',
      state: {
        display: { hiddenColumns: ['by'], columnOrder: ['at', 'summary'], columnWidths: { summary: { px: 320 } }, pinnedColumns: { start: ['at'], end: [] }, density: 'compact' },
        query: { filters: { status: ['open'] }, sort: [{ key: 'at', dir: 'desc' }], groupBy: 'category' },
      },
    },
  ],
}

test('视图同步服务：按账号隔离、upsert 覆盖、坏输入归一与边界拒绝', async () => {
  const { service, tick } = setup()
  assert.equal(await service.getTableViewSync('hs:table-views:/ledger:layout', 'user:alice'), null)

  tick(1100)
  const saved = await service.saveTableViewSync(' hs:table-views:/ledger:layout ', {
    defaultId: ' user-a ',
    userViews: [
      SAMPLE.userViews[0],
      { id: 'user-a', label: '重复应丢弃', state: SAMPLE.userViews[0]!.state },
      { id: '', label: '非法', state: SAMPLE.userViews[0]!.state },
    ],
  }, 'user:alice')
  assert.equal(saved.userViews.length, 1)
  assert.equal(saved.userViews[0]!.label, '我的重点')
  assert.deepEqual(await service.getTableViewSync('hs:table-views:/ledger:layout', 'user:alice'), saved)
  assert.equal(await service.getTableViewSync('hs:table-views:/ledger:layout', 'user:bob'), null, '其他账号看不到')

  tick(1200)
  const next = await service.saveTableViewSync('hs:table-views:/ledger:layout', { userViews: [] }, 'user:alice')
  const loadedNext = await service.getTableViewSync('hs:table-views:/ledger:layout', 'user:alice')
  assert.deepEqual(loadedNext?.userViews, next.userViews)
  assert.equal(loadedNext?.defaultId, undefined)
  assert.equal(next.userViews.length, 0)

  await assert.rejects(() => service.getTableViewSync('  ', 'user:alice'), /视图存储键不能为空/)
  await assert.rejects(() => service.getTableViewSync('k', ' '), /缺少用户身份/)
  await assert.rejects(() => service.saveTableViewSync('k', { userViews: [] }), /缺少用户身份/)
  await assert.rejects(
    () => service.saveTableViewSync('k', { userViews: Array.from({ length: 51 }, (_, i) => ({ id: `u${i}`, label: `视图${i}`, state: SAMPLE.userViews[0]!.state })) }, 'user:alice'),
    /最多保存 50 个/,
  )
})

test('scopedService 注入当前登录主体：客户端无法伪造 ownerId 或越权读取', async () => {
  const calls: unknown[][] = []
  const fake = {
    async getTableViewSync(...args: unknown[]) { calls.push(args); return null },
    async saveTableViewSync(...args: unknown[]) { calls.push(args); return null },
  }
  const asAlice = scopedService(fake as never, { actorId: 'user:alice', global: true, memberships: {} })
  await asAlice.getTableViewSync('key', 'user:evil' as never)
  assert.deepEqual(calls.at(-1), ['key', 'user:alice'], '多余归属参数被丢弃并注入 viewer')

  await asAlice.saveTableViewSync('key', SAMPLE, 'user:evil' as never)
  assert.deepEqual(calls.at(-1), ['key', SAMPLE, 'user:alice'])

  const anonymous = scopedService(fake as never, null)
  await assert.rejects(() => anonymous.getTableViewSync('key'), /需要登录身份/)
})
