#!/usr/bin/env node
/**
 * 开发服务唯一入口（防重复启动）：一个产品只有一个对外访问地址，按 shell.config.ts 的 dev 轴分发。
 *
 * - integrated（一体化）：页面与后端 API/认证同一个进程、同一个端口、同源；开发直接跑源码（Vite middleware），
 *   不需要先构建；端口上已有本仓库开发服务就复用，遗留实例清理，外来占用拒绝。
 * - separated（前后端分离）：后端 full-server 独立进程 + 前端 Vite 进程；用户只访问前端入口，
 *   前端把 /api 转发到后端端口；后端端口不是第二个页面入口。
 *
 * 项目自己的 worker/websocket 等进程仍按项目清单 processes 槽位统一拉起/收口。
 */

import { execFileSync, execSync, spawn } from 'node:child_process'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ensureBackend } from './api-face.mjs'
import config from '../../shell.config.ts'
import { resolveDevPlan } from '../kernel/compose/dev.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PLAN = resolveDevPlan(config.dev)
const PORT = PLAN.entryPort

// 呈现形态配置：前端怎么起、端口扫描范围、进程识别词（一体化形态不需要起独立 Vite 服务，只借它的项目进程槽位）
const form = config.frontend.split('/')[0]
const devConfigPath = path.join(ROOT, 'foundation', 'frontends', form, 'dev.config.ts')
const { devConfig } = await import(pathToFileURL(devConfigPath).href)

const PROCESS_MATCH = PLAN.topology === 'integrated' ? 'foundation/deploys/full-server/server/dev.ts' : devConfig.processMatch
const SCAN_PORTS = PLAN.topology === 'integrated' ? [PORT] : devConfig.scanPorts

const run = (cmd) => {
  try {
    return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()
  } catch {
    return ''
  }
}

const pidsOnPort = (port) =>
  run(`lsof -nP -iTCP:${port} -sTCP:LISTEN -t`)
    .split('\n')
    .map((s) => s.trim())
    .filter(Boolean)

const commandOf = (pid) => run(`ps -o command= -p ${pid}`)

/** 进程的工作目录：判归属最可靠的依据（启动命令可能是相对路径）。 */
const cwdOf = (pid) => {
  const line = run(`lsof -a -p ${pid} -d cwd -Fn`)
    .split('\n')
    .find((l) => l.startsWith('n'))
  return line ? line.slice(1) : ''
}

/** 本项目 dev 链路：命令含形态/入口关键词，且工作目录或命令指向本仓库。 */
const isOurDevChain = (pid) => {
  const cmd = commandOf(pid)
  if (!cmd || !cmd.includes(PROCESS_MATCH)) return false
  return cwdOf(pid) === ROOT || cmd.includes(ROOT)
}

const canConnect = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })
    const finish = (ok) => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(500)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })

const closePid = (pid, note) => {
  const cmd = commandOf(pid)
  if (!cmd) return
  run(`kill ${pid}`)
  console.log(`  · 关闭 ${note}：PID ${pid} — ${cmd.slice(0, 70)}`)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

const main = async () => {
  const listeners = new Map()
  for (const port of SCAN_PORTS) {
    const pids = pidsOnPort(port)
    if (pids.length) listeners.set(port, pids)
  }

  const ours = new Map()
  for (const [port, pids] of listeners) {
    const mine = pids.filter(isOurDevChain)
    if (mine.length) ours.set(port, mine)
  }

  const onMainPort = listeners.get(PORT) || []
  const foreign = onMainPort.filter((pid) => !isOurDevChain(pid))
  if (foreign.length) {
    console.error(`\n✗ 端口 ${PORT} 被别的程序占用（不是本仓库的 ${PLAN.topology} 开发服务），不自动处理：`)
    for (const pid of foreign) console.error(`  PID ${pid} — ${commandOf(pid).slice(0, 100)}`)
    console.error(`\n请先关闭它，或改 shell.config.ts 的 dev.port。\n`)
    process.exit(1)
  }

  // 先收掉本项目在其它端口上的遗留实例
  const strays = [...ours.entries()].filter(([port]) => port !== PORT)
  if (strays.length) {
    console.log('\n发现本项目遗留的开发服务，收口中（只保留一个）：')
    for (const [port, pids] of strays) {
      for (const pid of pids) closePid(pid, `端口 ${port} 的实例`)
    }
    await sleep(700)
  }

  // 前后端分离：先保证独立后端进程健康（健康复用 / 自家僵死清场 / 外来占用拒绝）
  if (PLAN.backendPort) {
    try {
      await ensureBackend({ root: ROOT, port: PLAN.backendPort })
    } catch (error) {
      console.error(`\n✗ ${error.message}\n`)
      process.exit(1)
    }
  }

  const alive = onMainPort.length > 0 && (await canConnect(PORT))
  if (alive) {
    console.log(`\n✓ 开发服务已在运行，直接访问唯一入口：http://localhost:${PORT}/`)
    console.log(`  未启动新实例（PID ${onMainPort.join(', ')}）。要强制重启，先结束该进程。\n`)
    process.exit(0)
  }

  if (onMainPort.length) {
    console.log(`\n端口 ${PORT} 有僵死监听（连不上），先清理：`)
    for (const pid of onMainPort) closePid(pid, '僵死实例')
    await sleep(700)
  }

  // 先把页面加载器生成物对齐当前入口，避免 dev 吃到过期的登记
  execFileSync(process.execPath, [path.join(ROOT, 'foundation/tools/build-loaders.mjs')], { stdio: 'inherit' })

  let children
  if (PLAN.topology === 'integrated') {
    console.log(`\n▶ 启动开发入口：http://localhost:${PORT}/（一体化：页面源码 + API/认证同进程同源，无需构建）\n`)
    // 只监听后端源码路径的改动（不用全模块图 watch：Vite 临时配置文件会触发误重启）；前端源码由内嵌 Vite 热更新
    const child = spawn(process.execPath, [
      '--watch-path=foundation/deploys/full-server/server',
      '--watch-path=foundation/backends',
      // 只监听后端运行时真正引用的 kernel 子目录；不监听 kernel/design（生成器会重写 spec/tokens/catalog，触发无意义重启）。
      '--watch-path=foundation/kernel/domain',
      '--watch-path=foundation/kernel/defaults',
      '--watch-path=foundation/kernel/compose',
      '--watch-path=foundation/kernel/ports',
      // 只监听后端需要的项目目录：页面/视图/正文种子改动交给 Vite 热更新，避免整进程重启导致浏览器请求失败。
      '--watch-path=projects/cockpit/shared/app',
      '--watch-path=projects/cockpit/shared/domain',
      '--watch-path=projects/cockpit/project.ts',
      '--watch-path=shell.config.ts',
      path.join(ROOT, 'foundation/deploys/full-server/server/dev.ts'),
    ], {
      cwd: ROOT,
      stdio: 'inherit',
      env: { ...process.env, PORT: String(PORT), VITE_HS_APP: 'dev', FORCE_COLOR: '1' },
    })
    children = [child, ...(devConfig.services?.(ROOT) ?? [])]
  } else {
    console.log(`\n▶ 启动开发入口（前后端分离）：http://localhost:${PORT}/（页面源码热更新；/api 转发到后端进程 ${PLAN.proxyTarget}）\n`)
    const frontend = devConfig.start(ROOT)
    children = [frontend, ...(devConfig.services?.(ROOT) ?? [])]
  }

  let stopping = false
  const stopAll = (code) => {
    if (stopping) return
    stopping = true
    for (const child of children) if (!child.killed) child.kill()
    process.exit(code ?? 0)
  }
  for (const child of children) child.on('exit', (code) => stopAll(code))
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => stopAll(0))
}

main()