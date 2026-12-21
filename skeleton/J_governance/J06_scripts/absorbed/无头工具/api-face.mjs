/**
 * 独立后端进程（full-server）管理逻辑：前后端分离形态与 start-hub.mjs 共用，唯一语义。
 * 健康检查是“在跑”的唯一事实；端口归属先分辨自家遗留还是外来程序：
 * 健康 → 复用；自家僵死 → 清场重启；外来占用 → 报错不杀；空闲 → 启动并常驻。
 */
import { spawn, spawnSync } from 'node:child_process'
import { appendFileSync, existsSync, mkdirSync, openSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { FULL_SERVER_PORT, backendUrl, classifyBackendListener } from '../kernel/compose/ports.ts'

const run = (cmd, args) => {
  const result = spawnSync(cmd, args, { encoding: 'utf8' })
  return result.status === 0 ? (result.stdout ?? '').trim() : ''
}

export async function isBackendHealthy(port = FULL_SERVER_PORT) {
  try {
    const res = await fetch(`http://localhost:${port}/health`, { signal: AbortSignal.timeout(1500) })
    return res.ok
  } catch {
    return false
  }
}

function pidsOnPort(port) {
  return run('lsof', ['-nP', `-iTCP:${port}`, '-sTCP:LISTEN', '-t'])
    .split('\n').map((line) => line.trim()).filter(Boolean).map(Number).filter(Boolean)
}

function commandOf(pid) {
  return run('ps', ['-o', 'command=', '-p', String(pid)])
}

function cwdOf(pid) {
  const line = run('lsof', ['-a', '-p', String(pid), '-d', 'cwd', '-Fn'])
    .split('\n').find((item) => item.startsWith('n'))
  return line ? line.slice(1) : ''
}

function alive(pid) {
  try { process.kill(pid, 0); return true } catch { return false }
}

/** 是否本仓库独立后端进程：命令行+工作目录指向本仓库 full-server 入口（不靠 pid 文件猜，防 pid 复用误杀）。 */
function isOurApiProcess(pid, root) {
  const cmd = commandOf(pid)
  if (!cmd) return false
  const cwd = cwdOf(pid)
  return cwd === root && cmd.includes('foundation/deploys/full-server/server/entry.ts')
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function killAndWait(pids, log) {
  for (const pid of pids) {
    if (!alive(pid)) continue
    try { process.kill(pid, 'SIGTERM') } catch {}
  }
  for (let i = 0; i < 10 && pids.some((pid) => alive(pid)); i++) await sleep(200)
  for (const pid of pids) {
    if (!alive(pid)) continue
    try { process.kill(pid, 'SIGKILL') } catch {}
  }
  log(`  · 已清理 后端遗留进程：PID ${pids.join(', ')}`)
  await sleep(300)
}

export async function ensureBackend({ root, port = Number(process.env.PORT ?? FULL_SERVER_PORT), log = console.log }) {
  const url = backendUrl(port)
  const localDir = path.join(root, 'foundation/deploys/full-server/.local')
  const pidFile = path.join(localDir, 'hub.pid')
  if (await isBackendHealthy(port)) {
    // 健康 = 在跑的唯一事实；顺手把 pid 文件同步为真实监听进程，避免过期指针对不上
    const real = pidsOnPort(port)[0]
    if (real) {
      mkdirSync(localDir, { recursive: true })
      appendFileSync(pidFile, '') // 确保文件存在
      rmSync(pidFile, { force: true })
      appendFileSync(pidFile, String(real))
    }
    log(`✓ 独立后端进程已在运行，直接复用：${url}`)
    return { action: 'reuse', started: false, port }
  }

  let pidFilePid
  if (existsSync(pidFile)) {
    const parsed = Number(readFileSync(pidFile, 'utf8').trim())
    if (parsed && alive(parsed) && isOurApiProcess(parsed, root)) pidFilePid = parsed
  }
  const listenerPids = pidsOnPort(port)
  const listeners = listenerPids.map((pid) => ({ pid, ours: isOurApiProcess(pid, root) }))
  const verdict = classifyBackendListener({ healthy: false, listeners, pidFilePid })

  if (verdict.action === 'reject') {
    const detail = verdict.foreignPids
      .map((pid) => `  PID ${pid} — ${commandOf(pid).slice(0, 100) || '未知命令'}`)
      .join('\n')
    throw new Error(`后端端口 ${port} 被别的程序占用，不自动处理：\n${detail}\n请先关闭它，或改 shell.config.ts 的 dev.backend.port。`)
  }
  if (verdict.action === 'restart') {
    log(`⚠ 独立后端进程不健康，清场后重启（PID ${verdict.stalePids.join(', ')}）`)
    await killAndWait(verdict.stalePids, log)
    rmSync(pidFile, { force: true })
  }

  mkdirSync(localDir, { recursive: true })
  const logFile = path.join(localDir, 'hub.log')
  let bootstrap = process.env.HS_BOOTSTRAP
  if (!bootstrap) {
    try { bootstrap = JSON.parse(readFileSync(path.join(localDir, 'credentials.json'), 'utf8')).bootstrap } catch {}
  }
  const entry = path.join(root, 'foundation/deploys/full-server/server/entry.ts')
  const out = openSync(logFile, 'a')
  const child = spawn(process.execPath, [entry], {
    cwd: root,
    detached: true,
    stdio: ['ignore', out, out],
    env: { ...process.env, PORT: String(port), HS_BOOTSTRAP: bootstrap ?? '' },
  })
  child.unref()
  rmSync(pidFile, { force: true })
  appendFileSync(pidFile, String(child.pid))

  // 启动成功的唯一判定：健康检查通过（最长等 8 秒）；期间进程退出立即报失败
  for (let i = 0; i < 16; i++) {
    if (!alive(child.pid)) {
      const tail = existsSync(logFile) ? readFileSync(logFile, 'utf8').split('\n').slice(-10).join('\n') : ''
      throw new Error(`后端进程启动失败（进程已退出），最近日志：\n${tail}`)
    }
    if (await isBackendHealthy(port)) {
      log(`✓ 独立后端进程已常驻启动：${url}（pid ${child.pid}，日志 ${logFile}）`)
      return { action: 'start', started: true, port, pid: child.pid }
    }
    await sleep(500)
  }
  if (alive(child.pid)) { try { process.kill(child.pid, 'SIGKILL') } catch {} }
  rmSync(pidFile, { force: true })
  throw new Error(`后端进程启动失败（健康检查 8 秒未通过），日志：${logFile}`)
}
