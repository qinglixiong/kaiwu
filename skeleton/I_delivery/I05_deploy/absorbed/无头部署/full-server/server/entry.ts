/**
 * full-server 部署目标：传统 Node 服务器。
 * 复用云函数同一套动作分发（createProjectApi），数据落本地 SQLite 文件，
 * 同域提供 /api.node.js 与静态页面；只在这里处理进程/协议胶水。
 */
import { Hono, type Context } from 'hono'
import { compress } from 'hono/compress'
import { serve } from '@hono/node-server'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createProjectApi } from './api.ts'
import { apiRegistry } from './api-registry.generated.ts'
import type { ApiResult, KeyValueStore, NormalizedRequest, ServerApiFactory, SourceFactory, SqlStore } from '../../../kernel/ports/server.ts'
import { createSqliteKeyValue } from '../../../backends/sqlite/kv.ts'
import { createSqliteStore } from '../../../backends/sqlite/sql-store.ts'
import { HotboxDataSource } from '../../../backends/kv/data.ts'
import { createTursoKeyValue, type TursoKeyValue } from '../../../backends/turso/kv.ts'
import { createTursoStore } from '../../../backends/turso/sql-store.ts'
import { createBetterAuthFacade } from '../../../backends/betterauth/auth.ts'
import { adapterCatalog } from '../../../backends/adapters.generated.ts'
import type { AuthFacade, PasswordResetHandler } from '../../../kernel/ports/auth.ts'
import { readLocalEnv, validateEnv } from './config.ts'
import { DEV_ENTRY_PORT, FULL_SERVER_PORT, backendUrl } from '../../../kernel/compose/ports.ts'
import { makeEtag, etagMatches } from '../../../kernel/domain/http-cache.ts'
import { securityHeaders, HTTP_MAX_JSON_BYTES } from '../../../kernel/domain/http-security.ts'
import { planApiResponse } from '../../../kernel/domain/http-response.ts'
import { REQUEST_ID_HEADER, resolveRequestId } from '../../../kernel/domain/http-trace.ts'

/** 静态文件越界判定：用相对路径判断，不能用字符串前缀（/dist-evil 会通过 startsWith('/dist')）。 */
function withinDir(root: string, file: string): boolean {
  const rel = path.relative(path.resolve(root), path.resolve(file))
  return Boolean(rel) && !rel.startsWith('..') && !path.isAbsolute(rel)
}

export interface FullServerOptions {
  bootstrap?: string
  dataFile?: string
  /** 本地认证库文件；不传住部署目标的 .local/auth.sqlite，测试可指向隔离目录。 */
  authDataFile?: string
  staticDir?: string
  configService?: { url?: string; adminToken?: string }
  /** 不传时读取本地私有 env.local；url+token 齐全则优先云端 Turso。 */
  turso?: { enabled?: boolean; url?: string; token?: string; envFile?: string }
  /** 测试注入：账户面（内存假面）。不传则装配 Better Auth 适配器。 */
  auth?: AuthFacade
  /** 认证端点自身的基地址（一体化开发服务传入入口端口；缺省跟 full-server 自身端口走）。 */
  authBaseUrl?: string
  /** 允许调用认证端点的额外来源（一体化开发服务传入 localhost / 局域网 IP 等）。 */
  trustedOrigins?: string[]
}

function cookieHeader(name: string, value: string, options: Record<string, unknown>, secure: boolean): string {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'HttpOnly', 'SameSite=Lax']
  if (secure) parts.push('Secure')
  const maxAge = options.maxAge
  parts.push(`Max-Age=${typeof maxAge === 'number' ? Math.max(0, Math.floor(maxAge / 1000)) : 0}`)
  return parts.join('; ')
}

/** 请求 ID 登记表：中间件解析一次，规整层与响应头共用（Request 对象为键，随请求回收）。 */
const REQUEST_IDS = new WeakMap<Request, string>()

/** 把 Hono 请求规整成项目 API 的标准参数包（/api.node.js 与项目挂载共用）。 */
async function readRequest(c: Context) {
  const url = new URL(c.req.url)
  const headers = Object.fromEntries(c.req.raw.headers.entries())
  // 请求 ID 以中间件解析值为准：响应头、日志、审计三处必须同一个 ID。
  const requestId = REQUEST_IDS.get(c.req.raw)
  if (requestId) headers['x-request-id'] = requestId
  const cookies: Record<string, string> = {}
  for (const item of (c.req.header('cookie') ?? '').split(';')) {
    const at = item.indexOf('=')
    if (at <= 0) continue
    cookies[item.slice(0, at).trim()] = decodeURIComponent(item.slice(at + 1).trim())
  }
  let body: Record<string, unknown> = {}
  if (c.req.method !== 'GET') body = await c.req.json().catch(() => ({}))
  const query = Object.fromEntries(url.searchParams.entries())
  return {
    secure: url.protocol === 'https:',
    req: {
      method: c.req.method,
      action: query.action ?? (typeof body.action === 'string' ? body.action : ''),
      query, headers, cookies, body,
    } satisfies NormalizedRequest,
  }
}

/** 003：项目 API 挂载（错误隔离）——单个项目的工厂或 handler 抛异常只影响自己，不带走整个后端进程。 */
export function mountProjectApi(
  app: Hono,
  entry: { projectId: string; mount: string; createApi: ServerApiFactory },
  deps: { bootstrap: string; db: KeyValueStore; source: SourceFactory; env: Record<string, string> },
): void {
  let projectApi: ReturnType<ServerApiFactory>
  try {
    projectApi = entry.createApi(deps)
  } catch (error) {
    console.error(`✗ 项目 API ${entry.projectId} 装配失败（不影响其它项目）：`, error)
    app.all(entry.mount, (c) => c.json({ error: `项目 ${entry.projectId} API 装配失败` }, 503))
    return
  }
  app.all(entry.mount, async (c) => {
    const { secure, req } = await readRequest(c)
    let result: ApiResult
    try {
      result = await projectApi(req)
    } catch (error) {
      console.error(`✗ 项目 API ${entry.projectId} 处理 ${req.action || c.req.path} 异常（不影响其它项目）：`, error)
      return c.json({ error: '项目 API 内部异常', projectId: entry.projectId }, 500)
    }
    const plan = planApiResponse({ result, method: req.method, requestHeaders: req.headers })
    for (const cookie of plan.cookies) {
      c.header('Set-Cookie', cookieHeader(cookie.name, cookie.value, cookie.options ?? {}, secure))
    }
    for (const [name, value] of Object.entries(plan.headers)) c.header(name, value)
    if (plan.notModified) return c.body(null, 304)
    c.status(plan.status as 200)
    if (result.text) return c.text(plan.bodyText)
    return c.json(result.body)
  })
}

export function createFullServer(options: FullServerOptions = {}): {
  app: Hono
  start: (port: number) => void
} {
  const env = readLocalEnv(options.turso?.envFile ?? 'foundation/deploys/full-server/.local/env.local')
  const tursoEnabled = options.turso?.enabled !== false
  const tursoUrl = options.turso?.url ?? process.env.TURSO_DATABASE_URL ?? env.TURSO_DATABASE_URL
  const tursoToken = options.turso?.token ?? process.env.TURSO_AUTH_TOKEN ?? env.TURSO_AUTH_TOKEN
  const configCheck = validateEnv({
    tursoUrl: tursoEnabled ? tursoUrl : undefined,
    tursoToken: tursoEnabled ? tursoToken : undefined,
    betterAuthUrl: process.env.BETTER_AUTH_URL ?? options.authBaseUrl,
  })
  for (const warning of configCheck.warnings) console.warn(`⚠ 配置提示：${warning}`)
  const useTurso = tursoEnabled && Boolean(tursoUrl && tursoToken)
  const db: TursoKeyValue | ReturnType<typeof createSqliteKeyValue> = useTurso
    ? createTursoKeyValue({ url: tursoUrl!, token: tursoToken! })
    : createSqliteKeyValue(options.dataFile ?? 'foundation/deploys/full-server/.local/data.sqlite')
  // 007 数据层范式化：SQL 端口注入驾驶舱壳，由壳幂等建真表并切换关系适配器；
  // 本层只管连接，不认识任何表结构（分层：项目符号经生成物进入）。
  const sql: SqlStore = useTurso
    ? createTursoStore({ url: tursoUrl!, token: tursoToken! })
    : createSqliteStore({ file: options.dataFile?.replace(/\.sqlite$/, '.sql.sqlite') ?? 'foundation/deploys/full-server/.local/hub.sql.sqlite' })
  const source = <T extends { id: string }>(collection: string) => new HotboxDataSource<T>(db, collection)
  const configUrl = options.configService?.url ?? process.env.CONFIG_SERVICE_URL ?? env.CONFIG_SERVICE_URL
  const configToken = options.configService?.adminToken ?? process.env.CONFIG_SERVICE_ADMIN_TOKEN ?? env.CONFIG_SERVICE_ADMIN_TOKEN
  const configService = configUrl ? { url: configUrl, adminToken: configToken } : undefined
  // 账户面（切片一）：人走账号会话（Better Auth），AI 走令牌，两者并行
  // 认证审计桥：地基不认识项目审计表，由项目 API 壳在装配时把审计写入器交给这里（后绑定，调用时已就位）
  const auditBridge: { sink?: (action: string, label: string) => void } = {}
  // 密码重置事件桥（通用接线）：认证适配器只发出 { 邮箱, 姓名, token, 当次请求来源 }；
  // 链接路径、邮件文案、发信通道都由项目应用壳注册的处理器决定，地基不认识任何项目。
  const resetBridge: { handler?: PasswordResetHandler } = {}
  const authFacade: AuthFacade & { handler?: (req: Request) => Promise<Response> } = options.auth
    ?? createBetterAuthFacade({
      url: useTurso ? tursoUrl! : undefined,
      authToken: useTurso ? tursoToken! : undefined,
      fallbackFile: options.authDataFile ?? 'foundation/deploys/full-server/.local/auth.sqlite',
      baseURL: process.env.BETTER_AUTH_URL ?? options.authBaseUrl ?? backendUrl(),
      trustedOrigins: [...new Set([
        process.env.BETTER_AUTH_ORIGIN ?? '',
        ...(options.trustedOrigins ?? []),
        `http://localhost:${DEV_ENTRY_PORT}`,
        backendUrl(),
      ].filter(Boolean))],
      onAudit: (action, label) => auditBridge.sink?.(action, label),
      onPasswordResetRequested: async (event) => {
        if (!resetBridge.handler) throw new Error('未接入密码重置处理器：项目应用壳未注册')
        await resetBridge.handler(event)
      },
    })
  const api = createProjectApi({
    bootstrap: options.bootstrap ?? process.env.HS_BOOTSTRAP ?? '', db, source, configService, auth: authFacade, sql,
    bindAudit: (sink) => { auditBridge.sink = sink },
    adapterCatalog,
    bindResetHandler: (fn) => { resetBridge.handler = fn },
  })
  // 003：项目 API 经生成物注册表进入（api-registry.generated.ts），本文件零项目引用；缺凭据的项目 API 由各自 createApi 决定行为。
  const staticDir = path.resolve(options.staticDir ?? 'output/cockpit')
  const app = new Hono()
  // 压缩文本/JSON/静态资源响应（客户端不支持或内容过小时 Hono 自动跳过）。
  app.use('*', compress())
  // 请求基线：先定请求 ID（贯穿响应头、日志、审计），再交给业务；附带访问日志与安全头。
  app.use('*', async (c, next) => {
    const started = Date.now()
    const url = new URL(c.req.url)
    const requestId = resolveRequestId(c.req.header(REQUEST_ID_HEADER))
    REQUEST_IDS.set(c.req.raw, requestId)
    try {
      await next()
    } finally {
      // 安全响应头：不覆盖路由自己声明的头；HSTS 只在 https 下追加。
      for (const [name, value] of Object.entries(securityHeaders(url.protocol === 'https:'))) {
        if (!c.res.headers.has(name)) c.header(name, value)
      }
      if (!c.res.headers.has(REQUEST_ID_HEADER)) c.header(REQUEST_ID_HEADER, requestId)
      // 访问日志：只记路径不记查询串（AI 口令允许走 query，不能落日志）。
      console.log(JSON.stringify({
        level: 'info', kind: 'access', requestId,
        method: c.req.method, path: url.pathname,
        status: c.res?.status ?? 500, ms: Date.now() - started,
      }))
    }
  })
  // 请求体上限基线：声明了 Content-Length 且明显超限时直接拒绝，避免把超大 JSON 读进内存。
  app.use('*', async (c, next) => {
    const length = Number(c.req.header('content-length') ?? 0)
    if (Number.isFinite(length) && length > HTTP_MAX_JSON_BYTES) {
      return c.json({ error: `请求体超过上限（${Math.trunc(HTTP_MAX_JSON_BYTES / 1024)} KB）` }, 413)
    }
    await next()
  })

  if (authFacade.handler) app.all('/api/auth/*', (c) => authFacade.handler!(c.req.raw))

  app.all('/api.node.js', async (c) => {
    const { secure, req } = await readRequest(c)
    const result: ApiResult = await api(req)
    if ('flush' in db) await db.flush()
    const plan = planApiResponse({ result, method: req.method, requestHeaders: req.headers })
    for (const cookie of plan.cookies) {
      c.header('Set-Cookie', cookieHeader(cookie.name, cookie.value, cookie.options ?? {}, secure))
    }
    for (const [name, value] of Object.entries(plan.headers)) c.header(name, value)
    if (plan.notModified) return c.body(null, 304)
    c.status(plan.status as 200)
    if (result.text) return c.text(plan.bodyText)
    return c.json(result.body)
  })

  for (const entry of apiRegistry) mountProjectApi(app, entry, { bootstrap: '', db, source, env })

  app.get('/health', async (c) => {
    // 分层健康检查：liveness 恒真；readiness 探真实依赖（KV + SQL + 迁移登记表），失败返回 503 便于摘流量。
    const checks: Record<string, { ok: boolean; detail?: string }> = {}
    try {
      await db.get('__health_probe__')
      checks.kv = { ok: true }
    } catch (error) {
      checks.kv = { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
    try {
      const rows = await sql.exec('SELECT COUNT(*) AS n FROM schema_migrations')
      checks.db = { ok: true, detail: `migrations:${Number(rows[0]?.['n'] ?? 0)}` }
    } catch (error) {
      checks.db = { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
    const ok = Object.values(checks).every((item) => item.ok)
    return c.json({
      ok, target: 'full-server', backend: useTurso ? 'turso' : 'sqlite',
      checks, projectApis: apiRegistry.map((e) => e.mount), staticDir,
    }, ok ? 200 : 503)
  })

  const mime: Record<string, string> = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon',
  }
  app.get('/assets/*', (c) => {
    const rel = c.req.path.replace(/^\/assets\//, '')
    const file = path.join(staticDir, 'assets', rel)
    if (!withinDir(staticDir, file) || !existsSync(file) || !statSync(file).isFile()) return c.notFound()
    const data = readFileSync(file)
    const etag = makeEtag(data.toString('base64'))
    c.header('content-type', mime[path.extname(file)] ?? 'application/octet-stream')
    // 构建产物文件名带哈希：可长期强缓存；带 ETag 供条件请求复用。
    c.header('cache-control', 'public, max-age=31536000, immutable')
    c.header('etag', etag)
    if (etagMatches(c.req.header('if-none-match'), etag)) return c.body(null, 304)
    return c.body(data)
  })
  const serveIndex = (c: Context) => {
    const file = path.join(staticDir, 'index.html')
    if (!existsSync(file)) return c.notFound()
    const html = readFileSync(file, 'utf8')
    const etag = makeEtag(html)
    // 入口 HTML 必须每次协商，保证发布后能拿到新资源清单；未变更时 304 省流量。
    c.header('cache-control', 'no-cache')
    c.header('etag', etag)
    if (etagMatches(c.req.header('if-none-match'), etag)) return c.body(null, 304)
    return c.html(html)
  }
  app.get('/', serveIndex)
  // SPA 深链回退：/accounts、/help/topic-start 这类前端路由刷新时仍返回入口 HTML；
  // API 与带扩展名的静态文件路径不吞，继续 404。
  app.get('*', (c) => {
    if (c.req.path.startsWith('/api') || /\.[A-Za-z0-9]+$/.test(c.req.path)) return c.notFound()
    return serveIndex(c)
  })

  return { app, start: (port) => serve({ fetch: app.fetch, port }) }
}

// 直接执行构建产物时启动服务；被 import 时只导出 createFullServer。
const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  const port = Number(process.env.PORT ?? FULL_SERVER_PORT)
  createFullServer().start(port)
  console.log(`full-server started on http://localhost:${port}`)
}
