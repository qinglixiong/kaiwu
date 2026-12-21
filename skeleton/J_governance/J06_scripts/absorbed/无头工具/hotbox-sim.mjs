/**
 * 本地模拟热铁盒云函数：假 Database + 假 req/res，跑打包后的 output/<项目>/api.node.js。
 * 用途：不依赖线上站点，先证明"打包产物真的能完成初始化 / 登录 / 简报 / 开工 / 交接 / 口令"。
 * 注意：需先用 HS_NO_TURSO=1 打包，模拟器不会碰真实 Turso 数据。
 *
 * 运行：HS_NO_TURSO=1 HS_TARGET=hotbox node foundation/tools/build-deploy.mjs && node foundation/tools/hotbox-sim.mjs
 */

import { createRequire } from 'node:module'
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import config from '../../shell.config.ts'

const require = createRequire(import.meta.url)
const project = config.app ?? 'cockpit'
const bundle = `output/${project}/api.node.js`
const credFile = 'foundation/deploys/hotbox/.local/credentials.json'
const store = new Map()
const bootstrap = existsSync(credFile) ? JSON.parse(readFileSync(credFile, 'utf8')).bootstrap : ''

globalThis.Database = class {
  constructor(name) { this.name = name }
  async get(key) { return store.get(key) ?? null }
  set(key, value) { store.set(key, value) }
  delete(key) { store.delete(key) }
  async listKeys() { return [...store.keys()] }
}

// 本仓库 package.json 是 type:module，而打包产物是 CJS：复制成 .cjs 再加载（线上热铁盒按 CJS 执行）。
if (!existsSync(bundle)) {
  console.error(`✗ 缺部署产物 ${bundle} —— 先跑 HS_NO_TURSO=1 HS_TARGET=hotbox node foundation/tools/build-deploy.mjs`)
  process.exit(1)
}
if (!existsSync(credFile)) {
  console.error(`✗ 缺 ${credFile}（部署口令）—— 先跑 build-deploy。`)
  process.exit(1)
}
const source = readFileSync(bundle, 'utf8')
if (process.env.TURSO_DATABASE_URL && source.includes(process.env.TURSO_DATABASE_URL)) {
  console.error('✗ 当前产物注入了 Turso 凭据，模拟会写真实库；请先 HS_NO_TURSO=1 重新打包再模拟。')
  process.exit(1)
}
mkdirSync('.tmp', { recursive: true })
copyFileSync(bundle, '.tmp/api.node.cjs')
const { handle } = require(path.resolve('.tmp/api.node.cjs'))

function makeRes() {
  const state = { status: 200, headers: {}, payload: undefined, cookies: [] }
  const res = {
    status(code) { state.status = code; return res },
    setHeader(name, value) { state.headers[name] = value },
    json(data) { state.payload = data },
    end(body) { state.payload = body },
    cookie(name, value, options) { state.cookies.push({ name, value, options }) },
  }
  return { res, state }
}

async function call(action, body = {}, auth = {}) {
  const { res, state } = makeRes()
  const cookies = { ...(auth.cookies ?? {}) }
  if (auth.cookie) cookies['better-auth.session_token'] = auth.cookie
  const headers = { ...(auth.headers ?? {}) }
  if (auth.bearer) headers.authorization = `Bearer ${auth.bearer}`
  await handle({ method: 'POST', query: { action }, body, headers, cookies }, res)
  return state
}

let failures = 0
function check(label, ok, detail) {
  if (ok) console.log(`✓ ${label}`)
  else {
    failures++
    console.error(`✗ ${label}${detail ? `：${detail}` : ''}`)
  }
}

// 1. 初始化
const wrong = await call('setup', { bootstrap: 'nope', account: 'admin', password: 'admin123' })
check('错误部署口令被拒', wrong.status === 403)
const setup = await call('setup', { bootstrap, account: 'admin', password: 'admin123' })
check('首次初始化成功', setup.status === 200, JSON.stringify(setup.payload))
const sid = setup.cookies.find((c) => c.name === 'better-auth.session_token')?.value
check('拿到会话 Cookie', Boolean(sid))

// 2. 登录态
const me = await call('me', {}, { cookie: sid })
check('me 返回已登录', me.payload?.authenticated === true, JSON.stringify(me.payload))

// 3. 登记项目 + 简报（按名称）
const reg = await call('project.register', { id: 'demo', name: '演示项目', repo: 'git@github.com:demo/demo.git' }, { cookie: sid })
check('登记项目', reg.status === 200, JSON.stringify(reg.payload))
const brief = await call('brief', { project: '演示项目' }, { cookie: sid })
check('按项目名称取简报', brief.status === 200 && brief.payload?.project?.id === 'demo', JSON.stringify(brief.payload).slice(0, 120))

// 4. 一句话开工 → 更新 → 交接
const start = await call('work.start', { project: '演示项目', actor: 'sim@local', goal: '跑通一期' }, { cookie: sid })
const taskId = start.payload?.task?.id
const token = start.payload?.token
check('开工并领任务', start.status === 200 && Boolean(taskId) && token != null, JSON.stringify(start.payload).slice(0, 160))
const upd = await call('work.update', { task: taskId, token, status: 'doing', nextStep: '写验证' }, { cookie: sid })
check('更新进展', upd.status === 200 && upd.payload?.task?.status === 'doing', JSON.stringify(upd.payload).slice(0, 120))
const fin = await call('work.finish', { task: taskId, token, actor: 'sim@local', summary: '一期跑通', nextStep: '下一期' }, { cookie: sid })
check('收尾交接', fin.status === 200 && fin.payload?.task?.status === 'done', JSON.stringify(fin.payload).slice(0, 120))

// 5. AI 口令与接入链接
const tokenRes = await call('tokens.create', { ttlMs: 60000, note: 'sim' }, { cookie: sid })
const aiToken = tokenRes.payload?.token
check('生成 AI 口令', Boolean(aiToken), JSON.stringify(tokenRes.payload))
const viaToken = await call('projects', {}, { bearer: aiToken })
check('AI 口令可读项目', viaToken.status === 200, JSON.stringify(viaToken.payload).slice(0, 120))
const helpWithKey = await call('help', {}, { bearer: aiToken })
check('AI 口令可读帮助', helpWithKey.status === 200 && String(helpWithKey.payload?.helpDoc?.content ?? '').length > 100)

// 6. 公开动作：名字即分发键，level 决定要不要认证
const catalog = await call('list')
const apis = catalog.payload?.apis ?? []
check('公开接口目录', catalog.status === 200 && apis.length > 0, JSON.stringify(catalog.payload).slice(0, 100))
check('目录含 brief/work.start/help 且不暴露 path', ['brief', 'work.start', 'work.finish', 'help'].every((n) => apis.some((a) => a.name === n)) && apis.every((a) => a.path === undefined))
const help = await call('help')
check('公开接入帮助可取', help.status === 200 && String(help.payload?.helpDoc?.content ?? '').length > 100)
check('未知名字 404', (await call('__nope__')).status === 404)

console.log(`\n${failures === 0 ? '本地云函数模拟全部通过' : `失败 ${failures} 项`}`)
rmSync('.tmp', { recursive: true, force: true })
process.exit(failures === 0 ? 0 : 1)
