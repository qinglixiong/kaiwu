/**
 * Playwright 全局前置：在隔离服务上初始化管理员、写入回归夹具并保存登录态。
 *
 * 登录走真实 /api.node.js 的 setup 接口（部署口令来自 visual-server.mjs），
 * 不绕过认证、也不依赖本机已有账号；后续所有 spec 直接带这份会话运行。
 */

import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PORT = Number(process.env.VISUAL_PORT ?? 5183)
const BASE = process.env.VISUAL_BASE_URL ?? `http://localhost:${PORT}`
const AUTH_FILE = path.join(ROOT, 'output', 'visual-auth.json')
const BOOTSTRAP = 'visual-e2e-bootstrap'
const ACCOUNT = 'visualadmin'
const PASSWORD = 'visual-e2e-pass-123'

const FIXTURES = [
  { id: 'customer', name: '客户版', summary: '浏览器回归夹具：客户交付入口', repo: 'git@github.com:qinglixiong/customer.git' },
  { id: 'config-service', name: '配置服务', summary: '浏览器回归夹具：配置服务入口', repo: 'git@github.com:qinglixiong/config-service.git' },
]

function cookiePairs(response) {
  const raw = typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie') ?? '']
  return raw.map((line) => line.split(';')[0].trim()).filter(Boolean)
}

async function call(action, body, cookie) {
  const response = await fetch(`${BASE}/api.node.js?action=${encodeURIComponent(action)}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body ?? {}),
  })
  const text = await response.text()
  let data
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { error: text }
  }
  return { response, data, cookies: cookiePairs(response) }
}

export default async function globalSetup() {
  let result = await call('setup', { bootstrap: BOOTSTRAP, account: ACCOUNT, password: PASSWORD })
  if (!result.response.ok || result.data?.error) {
    // 服务被复用时可能已初始化：同一测试账号直接登录
    result = await call('login', { account: ACCOUNT, password: PASSWORD })
  }
  if (!result.response.ok || result.data?.error) {
    throw new Error(`浏览器回归登录态初始化失败：${result.data?.error ?? result.response.status}`)
  }
  let cookie = result.cookies.join('; ')
  if (!cookie) throw new Error('浏览器回归登录态初始化失败：响应未下发会话 Cookie')

  for (const fixture of FIXTURES) {
    const registered = await call('project.register', fixture, cookie)
    if (!registered.response.ok) {
      const message = String(registered.data?.error ?? registered.response.status)
      // 重复运行时允许已登记（同一隔离实例内多次调用 globalSetup）
      if (!message.includes('已登记') && !message.includes('已存在')) {
        throw new Error(`浏览器回归夹具登记失败（${fixture.name}）：${message}`)
      }
    }
    if (registered.cookies.length) {
      const merged = new Map(cookie.split('; ').map((pair) => [pair.split('=')[0], pair]))
      for (const pair of registered.cookies) merged.set(pair.split('=')[0], pair)
      cookie = [...merged.values()].join('; ')
    }
  }

  mkdirSync(path.dirname(AUTH_FILE), { recursive: true })
  const cookies = cookie.split('; ').map((pair) => {
    const at = pair.indexOf('=')
    return {
      name: pair.slice(0, at),
      value: pair.slice(at + 1),
      domain: 'localhost',
      path: '/',
      httpOnly: true,
      secure: false,
      sameSite: 'Lax',
      expires: -1,
    }
  })
  writeFileSync(AUTH_FILE, JSON.stringify({ cookies, origins: [] }, null, 2))
}