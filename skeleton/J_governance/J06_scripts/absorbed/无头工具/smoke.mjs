/**
 * 线上冒烟（只读）：页面 → 登录 → 项目表 → 简报 → 公开目录/帮助 → AI 口令读现场。
 * 不新建测试项目、不改线上数据。
 * 运行：node foundation/tools/smoke.mjs
 */

import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../..')
const credPath = path.join(root, 'foundation', 'deploys', 'hotbox', '.local', 'credentials.json')
if (!existsSync(credPath)) {
  console.error('缺少 foundation/deploys/hotbox/.local/credentials.json')
  process.exit(1)
}
const creds = JSON.parse(readFileSync(credPath, 'utf8'))
const base = creds.url
if (!base) {
  console.error('缺少站点地址，先运行 tools/deploy.mjs')
  process.exit(1)
}

// 热铁盒 WAF 会拦截无浏览器 UA 的请求（curl / node 默认 UA 会 403/502）。
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function call(action, body = {}, cookie) {
  const headers = { 'content-type': 'application/json', 'user-agent': UA }
  if (cookie) headers.cookie = cookie
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${base}/api.node.js?action=${encodeURIComponent(action)}`, {
      method: 'POST', headers, body: JSON.stringify(body),
    })
    if (res.status === 429 && attempt < 3) {
      await sleep(1500 * (attempt + 1))
      continue
    }
    const text = await res.text()
    let data = {}
    try { data = text ? JSON.parse(text) : {} } catch { data = { raw: text.slice(0, 200) } }
    const setCookie = res.headers.getSetCookie?.()[0] ?? res.headers.get('set-cookie') ?? ''
    return { status: res.status, data, cookie: setCookie.split(';')[0] }
  }
  return { status: 429, data: { raw: 'rate limited' }, cookie: '' }
}

let failures = 0
function check(label, ok, detail) {
  if (ok) console.log(`✓ ${label}`)
  else {
    failures++
    console.error(`✗ ${label}${detail ? `：${detail}` : ''}`)
  }
}

const page = await fetch(base + '/', { headers: { 'user-agent': UA } })
check('首页可访问', page.status === 200 && (await page.text()).includes('id="root"'))

const login = await call('login', { account: creds.account || 'admin', password: creds.adminPassword })
check('管理员登录', login.status === 200, JSON.stringify(login.data))
const sid = login.cookie
check('拿到会话 Cookie', Boolean(sid))

const list = await call('projects', {}, sid)
const projects = list.data?.projects ?? []
check('读取项目列表', list.status === 200 && projects.length > 0, JSON.stringify(list.data).slice(0, 120))

const target = projects.find((p) => p.id === 'cockpit') ?? projects[0]
const brief = await call('brief', { project: target?.id ?? '' }, sid)
check('按项目读现场', brief.status === 200 && brief.data?.project?.id === target?.id, JSON.stringify(brief.data).slice(0, 120))

const catalog = await fetch(`${base}/api.node.js?action=list`, { headers: { 'user-agent': UA } })
const catalogData = await catalog.json().catch(() => ({}))
check('接口目录公开可读', catalog.status === 200 && (catalogData.apis ?? []).some((a) => a.name === 'work.start'))

const help = await call('help')
check('接入帮助公开可读', help.status === 200 && String(help.data?.helpDoc?.content ?? '').includes('work.start'))

if (creds.aiToken) {
  const viaKey = await fetch(`${base}/api.node.js?action=brief&project=${encodeURIComponent(target?.name ?? '')}&key=${encodeURIComponent(creds.aiToken)}`, { headers: { 'user-agent': UA } })
  const briefData = await viaKey.json().catch(() => ({}))
  check('AI 口令接入链接可读现场', viaKey.status === 200 && Boolean(briefData.project), JSON.stringify(briefData).slice(0, 120))
}

console.log(`\n${failures === 0 ? '线上冒烟全部通过' : `失败 ${failures} 项`}`)
console.log(`网址：${base}`)
process.exit(failures === 0 ? 0 : 1)
