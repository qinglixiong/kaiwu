#!/usr/bin/env node
/**
 * 浏览器回归专用服务：独立端口 + 隔离 SQLite + 已知部署口令。
 *
 * 为什么不用 npm run dev：开发服务连真实本地库并依赖真账户，浏览器回归需要
 * 干净、可重复、不污染本机数据的状态。这里复用同一个 full-server 与 Vite
 * 源码中间件，只把数据文件、认证库和部署口令换到临时目录。
 */

import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { startIntegratedDev } from '../deploys/full-server/server/dev.ts'
import { createFullServer } from '../deploys/full-server/server/entry.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const PORT = Number(process.env.VISUAL_PORT ?? 5183)
const BASE_URL = `http://localhost:${PORT}`
const DATA_DIR = mkdtempSync(path.join(tmpdir(), 'hs-visual-'))
const BOOTSTRAP = 'visual-e2e-bootstrap'

// 隔离进程内的环境：不读真实 Turso / 配置服务 / 认证地址
for (const key of [
  'TURSO_DATABASE_URL',
  'TURSO_AUTH_TOKEN',
  'CONFIG_SERVICE_URL',
  'CONFIG_SERVICE_ADMIN_TOKEN',
  'BETTER_AUTH_URL',
  'BETTER_AUTH_ORIGIN',
]) delete process.env[key]
process.env.HS_BOOTSTRAP = BOOTSTRAP

let dev
const cleanup = () => {
  try {
    rmSync(DATA_DIR, { recursive: true, force: true })
  } catch {
    // 临时目录清理失败不阻塞退出
  }
}

try {
  const full = createFullServer({
    dataFile: path.join(DATA_DIR, 'data.sqlite'),
    authDataFile: path.join(DATA_DIR, 'auth.sqlite'),
    bootstrap: BOOTSTRAP,
    turso: { enabled: false, envFile: path.join(DATA_DIR, 'missing.env') },
    authBaseUrl: BASE_URL,
    trustedOrigins: [BASE_URL, `http://127.0.0.1:${PORT}`],
  })
  dev = await startIntegratedDev({
    app: full.app,
    port: PORT,
    quiet: true,
    cacheDir: path.join(DATA_DIR, 'vite-cache'),
  })
  // 与真实开发入口一致：等 Vite 依赖预构建完成再放行浏览器首屏
  await dev.vite.environments.client.depsOptimizer?.init()
  console.log(`▶ 浏览器回归服务：${BASE_URL}（隔离数据目录：${DATA_DIR}）`)
} catch (error) {
  cleanup()
  console.error('✗ 浏览器回归服务启动失败：', error)
  process.exit(1)
}

let stopping = false
const stop = async (code = 0) => {
  if (stopping) return
  stopping = true
  try {
    await dev?.close()
  } catch {
    // 关闭失败不阻塞退出
  }
  cleanup()
  process.exit(code)
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void stop(0))
for (const signal of ['SIGHUP']) process.on(signal, () => void stop(0))
setInterval(() => {}, 1 << 30)