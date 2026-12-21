/** 项目 API 挂载错误隔离：单个项目的工厂/handler 抛异常，不影响其它项目与整个后端进程（003 第二步）。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Hono } from 'hono'
import { mountProjectApi } from '../deploys/full-server/server/entry.ts'
import type { ApiResult, ServerApiFactory } from '../kernel/ports/server.ts'

const deps = { bootstrap: '', db: { get: async () => null, set: () => {}, delete: () => {}, listKeys: async () => [] }, source: <T extends { id: string }>() => ({}) as never, env: {} }

const healthy: ServerApiFactory = () => async (req) =>
  ({ status: 200, body: { ok: true, action: req.action } }) as ApiResult

/** 工厂阶段就抛（如依赖缺失） */
const factoryThrows: ServerApiFactory = () => { throw new Error('工厂炸了') }
/** handler 阶段抛（业务异常） */
const handlerThrows: ServerApiFactory = () => async () => { throw new Error('handler 炸了') }

async function json(app: Hono, path: string) {
  const res = await app.request(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
  return { status: res.status, data: (await res.json()) as Record<string, unknown> }
}

test('工厂抛异常 → 该挂载点 503，其它项目照常', async () => {
  const app = new Hono()
  mountProjectApi(app, { projectId: 'bad', mount: '/api/bad', createApi: factoryThrows }, deps)
  mountProjectApi(app, { projectId: 'good', mount: '/api/good', createApi: healthy }, deps)
  const bad = await json(app, '/api/bad')
  assert.equal(bad.status, 503)
  const good = await json(app, '/api/good')
  assert.equal(good.status, 200)
  assert.equal((good.data as { ok: boolean }).ok, true)
})

test('handler 抛异常 → 该挂载点 500 且带项目 id，其它项目与中枢面不受影响', async () => {
  const app = new Hono()
  app.all('/api.node.js', (c) => c.json({ ok: true, face: 'hub' }))
  mountProjectApi(app, { projectId: 'bad', mount: '/api/bad', createApi: handlerThrows }, deps)
  mountProjectApi(app, { projectId: 'good', mount: '/api/good', createApi: healthy }, deps)
  const bad = await json(app, '/api/bad')
  assert.equal(bad.status, 500)
  assert.equal((bad.data as { projectId: string }).projectId, 'bad')
  const good = await json(app, '/api/good')
  assert.equal(good.status, 200)
  const hub = await json(app, '/api.node.js')
  assert.equal((hub.data as { face: string }).face, 'hub')
})

test('正常项目 API 的动作与查询串照常透传', async () => {
  const app = new Hono()
  mountProjectApi(app, { projectId: 'good', mount: '/api/good', createApi: healthy }, deps)
  const res = await app.request('/api/good?action=demo&x=1', { method: 'GET' })
  assert.equal(res.status, 200)
  const data = (await res.json()) as { ok: boolean; action: string }
  assert.equal(data.ok, true)
  assert.equal(data.action, 'demo')
})
