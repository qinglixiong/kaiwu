/**
 * 一体化项目（integrated）的开发服务组合根：
 * 同一个 HTTP 进程、同一个端口、同一个来源（origin）同时提供：
 * - 后端源码路由：/api.node.js、/api/auth/*、/api/*（项目 API 挂载）、/health —— 直接跑 createFullServer；
 * - 前端源码服务：Vite middleware 模式提供 index.html / TSX 热更新（不读构建产物 output/*）。
 *
 * 页面请求、认证请求、AI 接口请求都是同一个地址下的普通 HTTP 请求，不再需要“先构建”或另开一个 API 端口。
 * 只有发布（full-server 打包 / 热铁盒 / 静态 CDN）才走 build。
 */

import { createServer as createHttpServer, type Server } from 'node:http'
import { networkInterfaces, tmpdir } from 'node:os'
import { rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getRequestListener } from '@hono/node-server'
import { createServer as createViteServer, type ViteDevServer } from 'vite'
import { createFullServer } from './entry.ts'
import config from '../../../../shell.config.ts'
import { resolveDevPlan } from '../../../kernel/compose/dev.ts'

export interface IntegratedDevOptions {
  root?: string
  port?: number
  host?: string
  /** 测试注入：复用已组装的 full-server 应用（避免读本地 env/Turso） */
  app?: ReturnType<typeof createFullServer>['app']
  /** 测试静音 Vite 日志 */
  quiet?: boolean
  /** 可选的 Vite 缓存目录；测试注入 app 且未指定时自动用独立临时目录，避免与正在运行的开发服务争用 node_modules/.vite。 */
  cacheDir?: string
}

export interface IntegratedDevServer {
  url: string
  port: number
  /** 允许调用认证端点的来源：localhost + 本机局域网 IP（同 Wi-Fi 手机访问也是同源） */
  origins: string[]
  httpServer: Server
  vite: ViteDevServer
  close: () => Promise<void>
}

/** 本机所有可用于访问开发服务的来源（含局域网 IPv4，供 Better Auth trustedOrigins 校验）。 */
export function devTrustedOrigins(port: number, interfaces: ReturnType<typeof networkInterfaces> = networkInterfaces()): string[] {
  const origins = new Set<string>([`http://localhost:${port}`, `http://127.0.0.1:${port}`])
  for (const addrs of Object.values(interfaces)) {
    for (const addr of addrs ?? []) {
      if (addr.family === 'IPv4' && !addr.internal) origins.add(`http://${addr.address}:${port}`)
    }
  }
  return [...origins]
}

/** 交给后端处理的路径：接口与健康检查；其余页面/模块/静态资源交给 Vite 源码服务。 */
export function isBackendPath(rawUrl: string): boolean {
  const pathname = rawUrl.split('?')[0] ?? '/'
  return pathname === '/health' || pathname === '/api.node.js' || pathname === '/api' || pathname.startsWith('/api/')
}

export async function startIntegratedDev(options: IntegratedDevOptions = {}): Promise<IntegratedDevServer> {
  const root = options.root ?? path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..')
  const port = options.port ?? Number(process.env.PORT ?? resolveDevPlan(config.dev).entryPort)
  const host = options.host ?? '0.0.0.0'
  const origins = devTrustedOrigins(port)
  const full = options.app
    ? { app: options.app }
    : createFullServer({ authBaseUrl: `http://localhost:${port}`, trustedOrigins: origins })
  const backend = getRequestListener(full.app.fetch)

  let vite: ViteDevServer | undefined
  const httpServer = createHttpServer((req, res) => {
    const url = req.url ?? '/'
    if (isBackendPath(url)) {
      void backend(req, res)
      return
    }
    if (!vite) {
      res.statusCode = 503
      res.setHeader('content-type', 'text/plain; charset=utf-8')
      res.end('开发服务正在启动，请稍后刷新')
      return
    }
    vite.middlewares(req, res, () => {
      res.statusCode = 404
      res.end('Not Found')
    })
  })

  await new Promise<void>((resolve, reject) => {
    httpServer.once('error', reject)
    httpServer.listen(port, host, () => {
      httpServer.off('error', reject)
      resolve()
    })
  })

  const isolatedCacheDir = options.app && !options.cacheDir
    ? path.join(tmpdir(), `hs-vite-test-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
    : undefined
  try {
    vite = await createViteServer({
      root,
      ...(options.cacheDir ?? isolatedCacheDir ? { cacheDir: options.cacheDir ?? isolatedCacheDir } : {}),
      configFile: path.join(root, 'foundation/deploys/static/build/vite.config.ts'),
      // 同一个 HTTP server 挂 Vite 源码服务：页面来自源码，改动热更新；/api 不走 Vite 代理（已由后端同进程处理）
      server: { middlewareMode: true, hmr: { server: httpServer }, host: '0.0.0.0', allowedHosts: true },
      appType: 'spa',
      logLevel: options.quiet ? 'silent' : 'info',
    })
  } catch (error) {
    await new Promise<void>((resolve) => httpServer.close(() => resolve()))
    throw error
  }

  // 先等 Vite 依赖预构建落盘，再对外宣告可用：避免首屏请求撞上 “504 Outdated Optimize Dep”。
  try {
    // 测试注入（独立临时缓存）不阻塞等待预构建，只在真实开发入口等待。
    if (!options.app) await vite.environments.client.depsOptimizer?.init()
  } catch (error) {
    console.warn('⚠ Vite 依赖预构建未完成（首屏加载时可能自动重试一次）：', error instanceof Error ? error.message : error)
  }

  const actualPort = (httpServer.address() as { port?: number } | null)?.port ?? port
  return {
    url: `http://localhost:${actualPort}/`,
    port: actualPort,
    origins,
    httpServer,
    vite,
    close: async () => {
      await vite?.close()
      await new Promise<void>((resolve) => httpServer.close(() => resolve()))
      if (isolatedCacheDir) rmSync(isolatedCacheDir, { recursive: true, force: true })
    },
  }
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  try {
    const dev = await startIntegratedDev()
    console.log(`▶ 开发入口：${dev.url}（一体化：页面源码 + API/认证同进程同源，无需构建）`)
    if (dev.origins.length > 2) console.log(`  同局域网访问：${dev.origins.filter((item) => !item.includes('localhost') && !item.includes('127.0.0.1')).join('、')}/`)
  } catch (error) {
    console.error('✗ 一体化开发服务启动失败：', error)
    process.exit(1)
  }
}