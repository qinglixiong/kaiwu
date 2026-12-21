/**
 * 部署到热铁盒：
 *  1. 用平台 CLI（deno -Ar https://host.retiehe.com/cli）建站/部署 output/<项目>/；
 *  2. 首次部署自动初始化管理员（用 foundation/deploys/hotbox/.local/credentials.json 里的部署口令 + 管理密码）；
 *  3. 线上冒烟：登录 + 读取项目列表。
 *
 * 需要环境变量 RTH_API_KEY（热铁盒 API Key）。
 * 运行：RTH_API_KEY=... node tools/deploy.mjs
 */

import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import config from '../../shell.config.ts'

const root = path.resolve(import.meta.dirname, '../..')
const project = config.app ?? 'cockpit'
const localDir = path.join(root, 'foundation', 'deploys', 'hotbox', '.local')
const credPath = path.join(localDir, 'credentials.json')
if (!existsSync(credPath)) {
  console.error('缺少 foundation/deploys/hotbox/.local/credentials.json：先运行 node foundation/tools/build-deploy.mjs')
  process.exit(1)
}
const creds = JSON.parse(readFileSync(credPath, 'utf8'))

const apiKey = process.env.RTH_API_KEY
if (!apiKey) {
  console.error('缺少 RTH_API_KEY（热铁盒 API Key）')
  process.exit(1)
}

// 半包闸门：线上 = 静态前端 + 云函数，两者必须同一个包。
// 缺 api.node.js 说明那次打包的目标不是 hotbox，发上去就是「新前端 + 旧云函数」，接口全对不上。
const functionPath = path.join(root, 'output', project, 'api.node.js')
if (!existsSync(functionPath)) {
  console.error(`✗ 包不完整：output/${project}/api.node.js 不存在（当前部署目标 ${config.deploy.target}）`)
  console.error('  先跑：HS_TARGET=hotbox node foundation/tools/build-deploy.mjs')
  process.exit(1)
}

// 版本与回滚基线：任何一次发布都能回答"线上是哪一版"，并把上一版整包留在本地。
function gitSha() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim()
  } catch {
    return 'unknown'
  }
}
const version = { app: project, git: gitSha(), at: new Date().toISOString() }
const distDir = path.join(root, 'output', project)
mkdirSync(distDir, { recursive: true })
writeFileSync(path.join(distDir, 'version.json'), `${JSON.stringify(version, null, 2)}\n`)
const prevDir = path.join(root, 'output', `.previous-${project}`)
rmSync(prevDir, { recursive: true, force: true })
cpSync(distDir, prevDir, { recursive: true })
console.log(`版本 ${version.git.slice(0, 8)} · ${version.at}（上一版整包保留在 output/.previous-${project}）`)

const DENO = process.env.RTH_DENO_PATH || path.join(homedir(), '.deno', 'bin', 'deno')
const CLI = 'https://host.retiehe.com/cli'
const env = { ...process.env, RTH_API_KEY: apiKey, NO_COLOR: '1' }

function cli(args, options = {}) {
  return execFileSync(DENO, ['-Ar', CLI, ...args], {
    cwd: root,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    ...options,
  })
}

function stripAnsi(text) {
  return text.replace(/\u001b\[[0-9;]*m/g, '')
}

function siteList() {
  return stripAnsi(cli(['site', 'list']))
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('Download') && !line.startsWith('Retinbox'))
}

function siteUrl(site) {
  return site.includes('.') ? `https://${site}` : `https://${site}.rth1.xyz`
}

async function sleep(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

async function post(base, action, body = {}, cookie) {
  const headers = {
    'content-type': 'application/json',
    // 热铁盒 WAF 会拦截无浏览器 UA 的请求
    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  }
  if (cookie) headers.cookie = cookie
  for (let attempt = 0; attempt < 4; attempt++) {
    let res
    try {
      res = await fetch(`${base}/api.node.js?action=${encodeURIComponent(action)}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      })
    } catch (error) {
      if (attempt < 3) {
        await sleep(1500 * (attempt + 1))
        continue
      }
      throw error
    }
    if (res.status === 429 && attempt < 3) {
      await sleep(1500 * (attempt + 1))
      continue
    }
    const text = await res.text()
    let data = {}
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { raw: text }
    }
    const setCookie = res.headers.getSetCookie?.()[0] ?? res.headers.get('set-cookie') ?? ''
    return { status: res.status, data, cookie: setCookie.split(';')[0] }
  }
  return { status: 429, data: { raw: 'rate limited' }, cookie: '' }
}

let site = creds.site || 'headless-cockpit'
const existing = siteList()
if (!existing.includes(site)) {
  console.log(`→ 创建站点 ${site}`)
  try {
    cli(['site', 'create', site])
  } catch (error) {
    const detail = stripAnsi(String(error.stderr || error.message))
    if (/exist|占用|already/i.test(detail)) {
      console.log('  站点已存在，直接使用')
    } else {
      site = `headless-cockpit-${Math.random().toString(36).slice(2, 6)}`
      console.log(`  创建失败（${detail.split('\n').slice(-2).join(' ')}），改用 ${site}`)
      cli(['site', 'create', site])
    }
  }
} else {
  console.log(`→ 站点已存在：${site}`)
}

console.log(`→ 部署 output/${project}/`)
const deployed = cli(['deploy', '--site', site, '--outdir', `output/${project}`])
console.log(stripAnsi(deployed).split('\n').slice(-6).join('\n'))

const url = siteUrl(site)
creds.site = site
creds.url = url
creds.deployedAt = Date.now()
writeFileSync(credPath, JSON.stringify(creds, null, 2), { mode: 0o600 })

// 等站点生效并初始化管理员
let ready = false
for (let i = 0; i < 6; i++) {
  try {
    const me = await post(url, 'me')
    if (me.status === 200) {
      ready = true
      break
    }
  } catch {
    // 传播中，重试
  }
  await sleep(3000)
}
if (!ready) {
  console.error(`\n站点暂不可达：${url}`)
  console.error('部署命令已完成，但线上冒烟失败。稍后重试：node tools/deploy.mjs')
  process.exit(2)
}

// 先尝试直接登录（日常重部署不清会话、不重置口令）；失败再用部署口令初始化。
const account = creds.account || 'admin'
creds.account = account
const boundEmail = creds.email || ''
let login = await post(url, 'login', { account, password: creds.adminPassword })
if (login.status !== 200) {
  const setup = await post(url, 'setup', { bootstrap: creds.bootstrap, account, password: creds.adminPassword, email: boundEmail })
  if (setup.status !== 200 && setup.status !== 403) {
    console.error(`初始化失败（${setup.status}）：${JSON.stringify(setup.data)}`)
    process.exit(4)
  }
  login = await post(url, 'login', { account, password: creds.adminPassword })
}
if (login.status !== 200) {
  console.error(`登录失败（${login.status}）：${JSON.stringify(login.data)}`)
  console.error('如需重置，请检查 foundation/deploys/hotbox/.local/credentials.json 的部署口令与管理密码。')
  process.exit(3)
}
const cookie = login.cookie
console.log('→ 管理员登录成功')

const projects = await post(url, 'projects', {}, cookie)
if (projects.status !== 200) {
  console.error(`线上冒烟失败（projects ${projects.status}）：${JSON.stringify(projects.data)}`)
  process.exit(5)
}

const notes = `驾驶舱部署凭据
================
站点：${site}
网址：${url}
管理密码：${creds.adminPassword}
部署口令（仅首次初始化用）：${creds.bootstrap}

AI 接入：
  1. 登录后台 → 访问口令 → 生成口令（选有效期）
  2. curl -H "Authorization: Bearer <口令>" "${url}/api.node.js?action=brief&project=<项目名>"
  3. 取配置：curl -H "X-Project-Id: <运行凭证>" "${url}/api.node.js?action=config"
     运行凭证在后台项目详情里，也可由 ?action=projects 读到（需 AI 口令）
  4. 接口目录（公开）：${url}/api.node.js?action=list

注意：本文件只在本地 foundation/deploys/hotbox/.local/，不要上传、不要提交 Git。
`
writeFileSync(path.join(localDir, '上线凭据.txt'), notes, { mode: 0o600 })

console.log('\n上线完成：')
console.log(`  网址：${url}`)
console.log(`  管理密码：${creds.adminPassword}`)
console.log('  凭据：foundation/deploys/hotbox/.local/上线凭据.txt（勿外传）')
