/**
 * 热铁盒适配器与云函数网关测试：
 * - KV DataSource 契约（字符串键值、前缀扫描、where/排序/分页、非法字符编码）；
 * - 网关鉴权链路（初始化 / 登录 / AI 口令 / 时效）；
 * - 驾驶舱动作（登记 / 简报 / 任务 / 租约 / 配置 / 项目隔离）。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import type { DataSource, Entity } from '../kernel/ports/data-source.ts'
import { HotboxDataSource, type HotboxDatabase } from '../backends/kv/data.ts'
import { hashPassword, sha256Hex, verifyPassword } from '../kernel/defaults/password.ts'
import { UlidGenerator } from '../kernel/defaults/id.ts'
import { createMemoryAuthFacade } from '../backends/betterauth/memory.ts'
import { createKvAuthFacade } from '../backends/kv/auth.ts'
import { createProjectApi } from '../../projects/cockpit/shared/app/server-api.ts'
import type { ApiResult } from '../../foundation/kernel/ports/server.ts'
import type { NormalizedRequest } from '../kernel/ports/server.ts'

interface Todo extends Entity {
  id: string
  title: string
  done: boolean
  priority: number
}

class FakeDatabase implements HotboxDatabase {
  readonly map = new Map<string, string>()

  async get(key: string): Promise<string | null> {
    return this.map.get(key) ?? null
  }

  set(key: string, value: string): void {
    this.map.set(key, value)
  }

  delete(key: string): void {
    this.map.delete(key)
  }

  async listKeys(): Promise<string[]> {
    return [...this.map.keys()]
  }
}

async function runKvContract(make: () => DataSource<Todo>): Promise<void> {
  const ds = make()
  const t1: Todo = { id: '1', title: '写文档', done: false, priority: 3 }
  const t2: Todo = { id: '2', title: '写代码', done: true, priority: 1 }
  const t3: Todo = { id: '3', title: '写测试', done: false, priority: 2 }
  await ds.save(t1)
  await ds.save(t2)
  await ds.save(t3)

  assert.deepEqual(await ds.get('1'), t1)
  assert.equal(await ds.get('missing'), null)
  assert.equal((await ds.list()).rows.length, 3)
  assert.equal((await ds.list({ where: { done: true } })).rows[0]!.id, '2')
  assert.equal((await ds.list({ limit: 2, offset: 1 })).rows.length, 2)
  assert.deepEqual(
    (await ds.list({ orderBy: { field: 'priority', direction: 'asc' } })).rows.map((r) => r.id),
    ['2', '3', '1'],
  )
  await ds.remove('2')
  assert.equal((await ds.list()).rows.length, 2)
}

function tokenOf(result: { status: string; token?: string }): string {
  if (result.status !== 'ok' || !result.token) throw new Error('期望单步登录')
  return result.token
}

test('热铁盒 KV 适配器满足 DataSource 契约', async () => {
  const db = new FakeDatabase()
  await runKvContract(() => new HotboxDataSource<Todo>(db, 'todos'))
})

test('热铁盒 KV 键名把非法字符（冒号）编码成连字符', async () => {
  const db = new FakeDatabase()
  const ds = new HotboxDataSource<Todo>(db, 'statuses')
  await ds.save({ id: 'status:p1', title: 'x', done: false, priority: 0 })
  assert.equal(db.map.has('hs_statuses_status-p1'), true)
  assert.equal((await ds.list()).rows[0]!.id, 'status:p1')
})

test('纯 JS SHA-256 与 Node 内置结果一致（平台没有 createHash）', () => {
  for (const text of ['', 'abc', '中文密码', 'x'.repeat(1000)]) {
    const expected = createHash('sha256').update(text).digest('hex')
    assert.equal(sha256Hex(new TextEncoder().encode(text)), expected, text.slice(0, 20))
  }
})

test('KV 账户面：初始化、登录、会话解析、退出与封禁', async () => {
  const db = new FakeDatabase()
  const auth = createKvAuthFacade(db)
  assert.equal(await auth.hasUsers(), false)
  await auth.initAdmin('admin@test.dev', 'admin123')
  assert.equal(await auth.hasUsers(), true)
  await assert.rejects(() => auth.initAdmin('other@test.dev', 'admin123'))
  const login = await auth.login('admin@test.dev', 'admin123')
  const cookie = `better-auth.session_token=${tokenOf(login)}`
  const session = await auth.resolveSession(cookie)
  assert.equal(session?.username, 'admin@test.dev')
  assert.equal(session?.role, 'admin')
  const users = await auth.listUsers(cookie)
  assert.equal(users.length, 1)
  await auth.setBanned(cookie, users[0]!.id, true)
  assert.equal(await auth.resolveSession(cookie), null)
  await assert.rejects(() => auth.login('admin@test.dev', 'admin123'))
  await auth.logout(tokenOf(login))
})

test('KV 账户面：绑定邮箱登录、找回密码、重置与自助改密', async () => {
  const db = new FakeDatabase()
  let event: { email: string; token: string; origin?: string } | null = null
  const auth = createKvAuthFacade(db, { onPasswordResetRequested: async (e) => { event = e } })
  await auth.initAdmin('admin', 'admin123', 'tkb000111@qq.com')
  const users = await auth.listUsers('')
  assert.equal(users[0]!.email, 'tkb000111@qq.com')

  const byEmail = await auth.login('tkb000111@qq.com', 'admin123')
  assert.ok(await auth.resolveSession(`better-auth.session_token=${tokenOf(byEmail)}`))

  await auth.selfService.requestPasswordReset('tkb000111@qq.com', 'https://headless-cockpit.rth1.xyz')
  assert.equal((event as { email?: string } | null)?.email, 'tkb000111@qq.com')
  const token = (event as { token?: string } | null)?.token ?? ''
  assert.ok(token)
  await auth.selfService.resetPassword(token, 'resetpass123')
  assert.equal(await auth.resolveSession(`better-auth.session_token=${tokenOf(byEmail)}`), null)
  const next = await auth.login('admin', 'resetpass123')
  const cookie = `better-auth.session_token=${tokenOf(next)}`
  await auth.selfService.changePassword(cookie, 'resetpass123', 'finalpass123')
  assert.ok(await auth.login('admin', 'finalpass123'))
})

test('口令哈希：正确密码通过，错误密码失败', () => {
  const record = hashPassword('admin123')
  assert.equal(verifyPassword('admin123', record), true)
  assert.equal(verifyPassword('wrong', record), false)
})

// ---------- 网关 ----------

function makeApi(bootstrap = 'boot-secret') {
  const db = new FakeDatabase()
  let now = 1_000_000_000_000
  const clock = { now: () => now }
  const source = <T extends { id: string }>(collection: string) => new HotboxDataSource<T>(db, collection)
  const api = createProjectApi({ bootstrap, db, source, clock, ids: new UlidGenerator(), auth: createMemoryAuthFacade() })
  const call = (
    action: string,
    body: Record<string, unknown> = {},
    opts: { cookie?: string; bearer?: string; headers?: Record<string, string> } = {},
  ): Promise<ApiResult> => {
    const headers: Record<string, string> = { ...opts.headers }
    if (opts.bearer) headers.authorization = `Bearer ${opts.bearer}`
    if (opts.cookie) headers.cookie = `better-auth.session_token=${opts.cookie}`
    const req: NormalizedRequest = {
      method: 'POST',
      action,
      query: {},
      headers,
      cookies: opts.cookie ? { 'better-auth.session_token': opts.cookie } : {},
      body,
    }
    return api(req)
  }
  const advance = (ms: number) => {
    now += ms
  }
  return { api, db, call, advance }
}

function sessionOf(result: ApiResult): string {
  const cookie = result.cookies?.find((c) => c.name === 'better-auth.session_token')
  assert.ok(cookie, '应设置会话 Cookie')
  return cookie.value
}

async function setupAndLogin() {
  const ctx = makeApi()
  const setup = await ctx.call('setup', { bootstrap: 'boot-secret', account: 'admin@test.dev', password: 'admin123' })
  assert.equal(setup.status, 200)
  const sid = sessionOf(setup)
  return { ...ctx, sid }
}

test('网关：初始化口令错误被拒；首次初始化后可登录；重复初始化被拒', async () => {
  const ctx = makeApi()
  assert.equal((await ctx.call('setup', { bootstrap: 'wrong', account: 'admin@test.dev', password: 'admin123' })).status, 403)
  assert.equal((await ctx.call('setup', { bootstrap: 'boot-secret', account: '', password: 'admin123' })).status, 400)
  assert.equal((await ctx.call('setup', { bootstrap: 'boot-secret', account: 'admin@test.dev', password: '123' })).status, 400)
  const ok = await ctx.call('setup', { bootstrap: 'boot-secret', account: 'admin@test.dev', password: 'admin123' })
  assert.equal(ok.status, 200)
  assert.equal((await ctx.call('setup', { bootstrap: 'boot-secret', account: 'admin@test.dev', password: 'admin123' })).status, 403)

  assert.equal((await ctx.call('login', { account: 'admin@test.dev', password: 'bad' })).status, 401)
  assert.equal((await ctx.call('login', { account: 'admin@test.dev', password: 'admin123' })).status, 200)
})

test('网关：接口目录公开可读，未知名字 404', async () => {
  const ctx = makeApi()
  const list = await ctx.call('list')
  assert.equal(list.status, 200)
  const apis = (list.body as { apis: { name: string; auth: string }[] }).apis
  assert.ok(apis.length >= 3, '目录不能是空的')
  assert.ok(apis.some((a) => a.name === 'list' && a.auth === 'none'), '目录要自报家门且公开')
  assert.ok(apis.some((a) => a.name === 'brief'), '目录要列出已有接口')
  assert.equal((await ctx.call('nope')).status, 404)
})

test('网关：AI 口令只受时效约束；过期即失效', async () => {
  const ctx = await setupAndLogin()
  const created = await ctx.call('tokens.create', { ttlMs: 60_000, note: 'ci' }, { cookie: ctx.sid })
  assert.equal(created.status, 200)
  const token = (created.body as { token: string }).token

  const ok = await ctx.call('projects', {}, { bearer: token })
  assert.equal(ok.status, 200)

  ctx.advance(61_000)
  assert.equal((await ctx.call('projects', {}, { bearer: token })).status, 401)
})

test('网关：登记项目 → 简报（按名称）→ 建任务 → 领/放租约 → 更新进度', async () => {
  const ctx = await setupAndLogin()
  assert.equal(
    (await ctx.call('rpc', { method: 'registerProject', args: [{ id: 'my-app', name: '我的应用' }] }, { cookie: ctx.sid })).status,
    200,
  )
  const brief = await ctx.call('brief', { project: '我的应用' }, { cookie: ctx.sid })
  assert.equal(brief.status, 200)
  assert.equal((brief.body as { project: { id: string } }).project.id, 'my-app')

  const task = await ctx.call(
    'tasks.create',
    { project: '我的应用', goal: '做一期', face: 'project' },
    { cookie: ctx.sid },
  )
  const taskId = (task.body as { id: string }).id

  const lease = await ctx.call('claim', { task: taskId, holder: 'codebuddy@mac' }, { cookie: ctx.sid })
  assert.equal((lease.body as { holder: string }).holder, 'codebuddy@mac')
  assert.equal((await ctx.call('claim', { task: taskId, holder: 'other' }, { cookie: ctx.sid })).status, 400)

  await ctx.call('report', { project: 'my-app', summary: '写网关', next: '接配置' }, { cookie: ctx.sid })
  const st = (await ctx.call('status', { project: 'my-app' }, { cookie: ctx.sid })).body as { summary: string; next: string }
  assert.equal(st.summary, '写网关')
  assert.equal(st.next, '接配置')

  assert.equal((await ctx.call('release', { task: taskId, holder: 'codebuddy@mac' }, { cookie: ctx.sid })).status, 200)
})

test('运行面：X-Project-Id 取配置；无头 401、错凭证 404、项目隔离', async () => {
  const ctx = await setupAndLogin()
  const a = await ctx.call('rpc', { method: 'registerProject', args: [{ id: 'a', name: '项目A' }] }, { cookie: ctx.sid })
  const b = await ctx.call('rpc', { method: 'registerProject', args: [{ id: 'b', name: '项目B' }] }, { cookie: ctx.sid })
  const idA = (a.body as { result: { runtimeId: string } }).result.runtimeId
  const idB = (b.body as { result: { runtimeId: string } }).result.runtimeId
  assert.equal(idA.length, 32)

  await ctx.call('config.set', { project: '项目A', item: { key: 'DATABASE_URL', label: '库', value: 'mysql://a' } }, { cookie: ctx.sid })
  await ctx.call('config.set', { project: '项目B', item: { key: 'X', label: 'x', value: 'b' } }, { cookie: ctx.sid })

  const cfgA = await ctx.call('config', {}, { headers: { 'x-project-id': idA } })
  assert.equal(cfgA.status, 200)
  const bodyA = cfgA.body as { config: Record<string, string>; project: { name: string } }
  assert.deepEqual(bodyA.config, { DATABASE_URL: 'mysql://a' })
  assert.equal(bodyA.project.name, '项目A')

  const cfgB = await ctx.call('config', {}, { headers: { 'x-project-id': idB } })
  assert.deepEqual((cfgB.body as { config: Record<string, string> }).config, { X: 'b' })

  // 没有头 → 401；伪造凭证 → 404；会话不能代替运行凭证
  assert.equal((await ctx.call('config')).status, 401)
  assert.equal((await ctx.call('config', {}, { headers: { 'x-project-id': '0'.repeat(32) } })).status, 404)
  assert.equal((await ctx.call('config', {}, { cookie: ctx.sid })).status, 401)
})

test('运行面：换凭证后旧凭证立即 404，新凭证照常', async () => {
  const ctx = await setupAndLogin()
  const reg = await ctx.call('rpc', { method: 'registerProject', args: [{ id: 'c', name: '客户C' }] }, { cookie: ctx.sid })
  const old = (reg.body as { result: { runtimeId: string } }).result.runtimeId

  const rotated = await ctx.call('rpc', { method: 'rotateRuntimeId', args: ['c'] }, { cookie: ctx.sid })
  const next = (rotated.body as { result: { runtimeId: string } }).result.runtimeId
  assert.notEqual(next, old)

  assert.equal((await ctx.call('config', {}, { headers: { 'x-project-id': old } })).status, 404)
  assert.equal((await ctx.call('config', {}, { headers: { 'x-project-id': next } })).status, 200)
})

test('网关：服务登记与访问口令管理仅限管理员会话', async () => {
  const ctx = await setupAndLogin()
  const created = await ctx.call('tokens.create', { ttlMs: 60_000, note: 'x' }, { cookie: ctx.sid })
  const token = (created.body as { token: string }).token

  // AI 口令不能管理口令
  assert.equal((await ctx.call('tokens.list', {}, { bearer: token })).status, 403)

  const proj = await ctx.call('project.register', { name: '测试项目', repo: 'git@x/test.git' }, { cookie: ctx.sid })
  assert.equal(proj.status, 200)
  const projectId = (proj.body as { project: { id: string } }).project.id
  // 项目服务必须带 projectId 登记（归属项目）；缺项目标识属于参数错误
  assert.equal((await ctx.call('services.upsert', { name: 'OSS', kind: 'storage', secret: 'abc' }, { cookie: ctx.sid })).status, 400)
  const svc = await ctx.call('services.upsert', { projectId, name: 'OSS', kind: 'storage', secret: 'abc' }, { cookie: ctx.sid })
  assert.equal(svc.status, 200)
  const list = await ctx.call('services.list', {}, { cookie: ctx.sid })
  assert.equal((list.body as { services: unknown[] }).services.length, 1)
})

test('接入链接：?key=<AI口令> 可直接认证，缺/错口令 401', async () => {
  const ctx = await setupAndLogin()
  const created = await ctx.call('tokens.create', { ttlMs: 3600_000, note: '接入演练' }, { cookie: ctx.sid })
  assert.equal(created.status, 200)
  const key = (created.body as { token: string }).token
  const ok = await ctx.api({
    method: 'GET', action: 'projects', query: { key }, headers: {}, cookies: {}, body: {},
  })
  assert.equal(ok.status, 200)
  const bad = await ctx.api({
    method: 'GET', action: 'projects', query: { key: 'wrong-token' }, headers: {}, cookies: {}, body: {},
  })
  assert.equal(bad.status, 401)
})

test('HotboxDataSource.list 优先走批量 getMany，避免逐键往返', async () => {
  const store = new Map<string, string>([['hs_todos_1', JSON.stringify({ id: '1', title: 'a', done: false, priority: 1 })]])
  let batchCalls = 0
  let singleGets = 0
  const db: HotboxDatabase = {
    async get(key) { singleGets += 1; return store.get(key) ?? null },
    set(key, value) { store.set(key, value) },
    delete(key) { store.delete(key) },
    async listKeys() { return [...store.keys()] },
    async getMany(keys) { batchCalls += 1; return new Map(keys.map((k) => [k, store.get(k) ?? null])) },
  }
  const ds = new HotboxDataSource<Todo>(db, 'todos')
  const rows = (await ds.list()).rows
  assert.equal(rows.length, 1)
  assert.equal(batchCalls, 1)
  assert.equal(singleGets, 0)
})
