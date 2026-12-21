/**
 * 一体化开发服务：同一端口同时提供源码页面与后端接口，不依赖构建产物 output/*。
 * 证明：开发入口不需要先构建；/、/api.node.js、/health 是同一地址下的普通请求。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { createFullServer } from '../deploys/full-server/server/entry.ts'
import { startIntegratedDev, isBackendPath, devTrustedOrigins } from '../deploys/full-server/server/dev.ts'
import { createMemoryAuthFacade } from '../backends/betterauth/memory.ts'

test('接口路径识别：/api 与健康检查归后端，其余页面与源码资源归前端开发服务', () => {
  assert.equal(isBackendPath('/api.node.js?action=me'), true)
  assert.equal(isBackendPath('/api/auth/sign-in/email'), true)
  assert.equal(isBackendPath('/api/orders'), true)
  assert.equal(isBackendPath('/health'), true)
  assert.equal(isBackendPath('/'), false)
  assert.equal(isBackendPath('/src/main.tsx'), false)
  assert.equal(isBackendPath('/@vite/client'), false)
})

test('信任来源：包含 localhost 与局域网 IPv4 同端口来源', () => {
  const origins = devTrustedOrigins(5173, {
    en0: [{ address: '192.168.1.7', family: 'IPv4', internal: false } as never],
    lo0: [{ address: '127.0.0.1', family: 'IPv4', internal: true } as never],
  })
  assert.ok(origins.includes('http://localhost:5173'))
  assert.ok(origins.includes('http://127.0.0.1:5173'))
  assert.ok(origins.includes('http://192.168.1.7:5173'))
})

test('一体化开发服务：同一端口返回源码入口 HTML 与后端接口（静态目录为空，证明没读构建产物）', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'hs-dev-integrated-'))
  const staticDir = path.join(dir, 'empty-static')
  const full = createFullServer({
    bootstrap: 'dev-test-bootstrap',
    dataFile: path.join(dir, 'data.sqlite'),
    staticDir,
    turso: { enabled: false },
    auth: createMemoryAuthFacade(),
  })
  assert.equal(existsSync(path.join(staticDir, 'index.html')), false)
  const dev = await startIntegratedDev({ port: 0, app: full.app, quiet: true })
  try {
    const page = await fetch(`${dev.url}`)
    assert.equal(page.status, 200)
    assert.match(page.headers.get('content-type') ?? '', /text\/html/)
    const html = await page.text()
    assert.ok(html.includes('/@vite/client'), '页面应来自 Vite 源码服务（含 /@vite/client）')
    assert.ok(!html.includes('/assets/index-'), '页面不应引用构建产物 assets/index-*.js')

    const me = await fetch(`${dev.url}api.node.js?action=me`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
    assert.equal(me.status, 200)
    const data = (await me.json()) as { authenticated?: boolean }
    assert.equal(data.authenticated, false)

    const health = await fetch(`${dev.url}health`)
    assert.equal(health.status, 200)
    assert.equal(((await health.json()) as { ok?: boolean }).ok, true)
  } finally {
    await dev.close()
    rmSync(dir, { recursive: true, force: true })
  }
})