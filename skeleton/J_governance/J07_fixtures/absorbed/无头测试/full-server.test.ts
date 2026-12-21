/** full-server：同域 API + 本地 SQLite 持久化，跑通最小上线链路。 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createFullServer } from '../deploys/full-server/server/entry.ts'
import { createMemoryAuthFacade } from '../backends/betterauth/memory.ts'

const UA = 'Mozilla/5.0 full-server-test'

async function action(app: Awaited<ReturnType<typeof createFullServer>>['app'], name: string, body: Record<string, unknown> = {}, auth?: { cookie?: string; projectId?: string }) {
  const res = await app.request(`/api.node.js?action=${name}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'user-agent': UA, ...(auth?.cookie ? { cookie: auth.cookie } : {}), ...(auth?.projectId ? { 'x-project-id': auth.projectId } : {}) },
    body: JSON.stringify(body),
  })
  return { status: res.status, data: await res.json(), cookie: res.headers.get('set-cookie')?.split(';')[0] ?? '' }
}

test('full-server 初始化、登记、取配置全程走本地 SQLite', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-full-server-'))
  const file = path.join(dir, 'data.sqlite')
  const bootstrap = 'full-server-bootstrap'
  const first = createFullServer({ bootstrap, dataFile: file, staticDir: dir, turso: { enabled: false }, auth: createMemoryAuthFacade() })

  const meBefore = await action(first.app, 'me')
  assert.equal(meBefore.status, 200)

  const setup = await action(first.app, 'setup', { bootstrap, account: 'admin@test.dev', password: 'admin123' })
  assert.equal(setup.status, 200)
  assert.ok(setup.cookie.includes('better-auth.session_token='))

  const list = await action(first.app, 'controlplanes')
  assert.equal(list.status, 200)

  const upsert = await action(first.app, 'controlplane.upsert', {
    name: 'AGENTS', repo: 'git@github.com:example/agents.git', version: '1.0.0', entry: 'AGENTS/README.md',
  }, { cookie: setup.cookie })
  assert.equal(upsert.status, 200)

  const registered = await action(first.app, 'controlplanes')
  assert.equal((registered.data as { controlplanes: unknown[] }).controlplanes.length, 1)

  const register = await action(first.app, 'rpc', {
    method: 'registerProject',
    args: [{ name: '本机项目' }],
  }, { cookie: setup.cookie })
  assert.equal(register.status, 200)
  const project = (register.data as { result: { runtimeId: string } }).result
  assert.match(project.runtimeId, /^[0-9a-z]{32}$/)

  const config = await action(first.app, 'config', {}, { projectId: project.runtimeId })
  assert.equal(config.status, 200)

  const second = createFullServer({ bootstrap, dataFile: file, staticDir: dir, turso: { enabled: false }, auth: createMemoryAuthFacade() })
  const persisted = await action(second.app, 'controlplanes')
  assert.equal((persisted.data as { controlplanes: unknown[] }).controlplanes.length, 1)
})


test('full-server：静态资源强缓存、入口协商缓存、公开只读接口 ETag/304，私有接口 no-store', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-full-cache-'))
  try {
    writeFileSync(path.join(dir, 'index.html'), '<!doctype html><title>t</title><div id="root"></div>')
    mkdirSync(path.join(dir, 'assets'))
    writeFileSync(path.join(dir, 'assets/app.abc123.js'), 'console.log("hello".repeat(200))')
    const full = createFullServer({ bootstrap: '', dataFile: path.join(dir, 'data.sqlite'), staticDir: dir, turso: { enabled: false }, auth: createMemoryAuthFacade() })

    const home = await full.app.request('/')
    assert.equal(home.status, 200)
    assert.equal(home.headers.get('cache-control'), 'no-cache')
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(home.headers.get('x-frame-options'), 'SAMEORIGIN')
    assert.ok(home.headers.get('x-request-id'))

    // SPA 深链刷新回退到入口 HTML；API 与静态文件缺路径仍然 404。
    const deep = await full.app.request('/accounts')
    assert.equal(deep.status, 200)
    assert.match(await deep.text(), /<!doctype html>/)
    assert.equal(deep.headers.get('cache-control'), 'no-cache')
    assert.equal((await full.app.request('/api/unknown')).status, 404)
    assert.equal((await full.app.request('/missing.js')).status, 404)

    const traced = await full.app.request('/accounts', { headers: { 'x-request-id': 'trace-12345678' } })
    assert.equal(traced.headers.get('x-request-id'), 'trace-12345678')
    const homeEtag = home.headers.get('etag')
    assert.ok(homeEtag)
    assert.equal((await full.app.request('/', { headers: { 'if-none-match': homeEtag! } })).status, 304)

    const asset = await full.app.request('/assets/app.abc123.js')
    assert.equal(asset.status, 200)
    assert.match(asset.headers.get('cache-control') ?? '', /max-age=31536000.*immutable/)
    const assetEtag = asset.headers.get('etag')
    assert.ok(assetEtag)
    assert.equal((await full.app.request('/assets/app.abc123.js', { headers: { 'if-none-match': assetEtag! } })).status, 304)

    const me = await full.app.request('/api.node.js?action=me', { method: 'POST', headers: { 'content-type': 'application/json', 'user-agent': UA }, body: '{}' })
    assert.equal(me.status, 200)
    assert.equal(me.headers.get('cache-control'), 'no-store')
    assert.equal(me.headers.get('x-content-type-options'), 'nosniff')

    const tooLarge = await full.app.request('/api.node.js?action=me', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'user-agent': UA, 'content-length': String(1024 * 1024 + 1) },
      body: '{}',
    })
    assert.equal(tooLarge.status, 413)

    const help = await full.app.request('/api.node.js?action=help.atoms', { method: 'GET', headers: { 'user-agent': UA } })
    assert.equal(help.status, 200)
    assert.match(help.headers.get('cache-control') ?? '', /public.*max-age=15/)
    const helpEtag = help.headers.get('etag')
    assert.ok(helpEtag)
    const help304 = await full.app.request('/api.node.js?action=help.atoms', { method: 'GET', headers: { 'user-agent': UA, 'if-none-match': helpEtag! } })
    assert.equal(help304.status, 304)

    const gzip = await full.app.request('/api.node.js?action=help.atoms', { method: 'GET', headers: { 'user-agent': UA, 'accept-encoding': 'gzip' } })
    assert.equal(gzip.headers.get('content-encoding'), 'gzip')
    await gzip.arrayBuffer()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
