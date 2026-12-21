/**
 * 项目侧命令行（doctor / fix）测试：只测纯逻辑与请求形状，不打真站点。
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  doctor,
  findRuntimeIdByName,
  fix,
  isBaseUrlUsable,
  readConfig,
  replaceLine,
  request,
} from './cockpit-cli.ts'

const BASE = 'https://hub.example/api.node.js?action='
const RID = 'a'.repeat(32)

type FakeResponse = { status: number; body: unknown }
type FakeCall = { url: string; init?: { method?: string; headers?: Record<string, string> } }

function fakeFetch(handler: (url: string, init?: FakeCall['init']) => FakeResponse) {
  const calls: FakeCall[] = []
  const impl = async (url: string, init?: FakeCall['init']) => {
    calls.push({ url, init })
    const r = handler(url, init)
    return { status: r.status, text: async () => JSON.stringify(r.body) }
  }
  return { impl, calls }
}

test('地址前缀必须以 = 或 / 结尾', () => {
  assert.equal(isBaseUrlUsable(BASE), true)
  assert.equal(isBaseUrlUsable('https://hub.example/api/'), true)
  assert.equal(isBaseUrlUsable('https://hub.example/api'), false)
})

test('配置只认 3 条 + 口令', () => {
  const cfg = readConfig({ COCKPIT_API_BASE_URL: BASE, COCKPIT_PROJECT_ID: RID, COCKPIT_PROJECT_NAME: '客户A' })
  assert.deepEqual(cfg, { baseUrl: BASE, projectId: RID, projectName: '客户A', token: '' })
})

test('取配置：拼接口名、凭证走请求头、带浏览器 UA', async () => {
  const { impl, calls } = fakeFetch(() => ({ status: 200, body: { config: {} } }))
  await request(BASE, 'config', { projectId: RID }, impl)
  assert.equal(calls[0]!.url, BASE + 'config')
  assert.equal(calls[0]!.init!.headers!['x-project-id'], RID)
  assert.match(calls[0]!.init!.headers!['user-agent'], /Mozilla/)
  assert.equal(calls[0]!.url.includes(RID), false, '凭证不进地址')
})

test('doctor：正常时返回配置摘要', async () => {
  const { impl } = fakeFetch(() => ({
    status: 200,
    body: { project: { id: 'p', name: '客户A' }, config: { A: '1' }, cacheDays: 7, graceDays: 3 },
  }))
  const r = await doctor({ baseUrl: BASE, projectId: RID, projectName: '客户A', token: '' }, impl)
  assert.equal(r.ok, true)
  assert.deepEqual(r.payload.config, { A: '1' })
})

test('doctor：凭证失效说清怎么救', async () => {
  const { impl } = fakeFetch(() => ({ status: 404, body: { error: 'project_not_found' } }))
  const r = await doctor({ baseUrl: BASE, projectId: RID, projectName: '客户A', token: '' }, impl)
  assert.equal(r.ok, false)
  assert.equal(r.reason, '凭证无效')
  assert.match(r.detail ?? '', /fix/)
})

test('doctor：没凭证不发请求', async () => {
  const { impl, calls } = fakeFetch(() => ({ status: 200, body: {} }))
  const r = await doctor({ baseUrl: BASE, projectId: '', projectName: '客户A', token: '' }, impl)
  assert.equal(r.ok, false)
  assert.equal(calls.length, 0)
})

test('fix：按名称找回凭证，重名不猜', async () => {
  const { impl, calls } = fakeFetch(() => ({
    status: 200,
    body: { projects: [{ name: '客户A', runtimeId: RID }, { name: '客户B', runtimeId: 'b'.repeat(32) }] },
  }))
  const r = await fix({ baseUrl: BASE, projectId: '', projectName: '客户A', token: 'tok' }, impl)
  assert.equal(r.runtimeId, RID)
  assert.equal(calls[0]!.url, BASE + 'projects')
  assert.match(calls[0]!.init!.headers!.authorization!, /Bearer tok/)
  assert.equal(calls[0]!.init!.headers!['x-project-id'], undefined)

  const dup = [{ name: '客户A', runtimeId: RID }, { name: '客户A', runtimeId: 'b'.repeat(32) }]
  assert.throws(() => findRuntimeIdByName(dup, '客户A'), /名称不唯一/)
  assert.equal(findRuntimeIdByName(dup, '没有这个'), null)
})

test('replaceLine：替换已有行，缺则追加', () => {
  assert.equal(replaceLine('A=1\nCOCKPIT_PROJECT_ID=old\nB=2', 'COCKPIT_PROJECT_ID', 'new'), 'A=1\nCOCKPIT_PROJECT_ID=new\nB=2')
  assert.equal(replaceLine('A=1\n', 'COCKPIT_PROJECT_ID', 'new'), 'A=1\nCOCKPIT_PROJECT_ID=new\n')
})
