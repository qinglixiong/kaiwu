/**
 * edge 部署目标的服务端组合根：Workers 运行时，装配数据源、挂 CRUD 路由、导出 fetch。
 * Workers 无 Node API，只用 memory 数据源与 Hono（与 full-server 共用 mountCrud）。
 */

import { Hono } from 'hono'
import type { Entity } from '../../../kernel/ports/data-source.ts'
import { MemoryDataSource } from '../../../backends/memory/data.ts'
import { mountCrud } from '../../../backends/remote/wire/server-routes.ts'
import { securityHeaders } from '../../../kernel/domain/http-security.ts'
import { REQUEST_ID_HEADER, resolveRequestId } from '../../../kernel/domain/http-trace.ts'

export function createWorkerApp(): Hono {
  const app = new Hono()
  // 与 full-server 同一套基线：请求 ID + 安全头（Workers 恒为 https，HSTS 一并下发）。
  app.use('*', async (c, next) => {
    const requestId = resolveRequestId(c.req.header(REQUEST_ID_HEADER))
    await next()
    for (const [name, value] of Object.entries(securityHeaders(true))) {
      if (!c.res.headers.has(name)) c.header(name, value)
    }
    if (!c.res.headers.has(REQUEST_ID_HEADER)) c.header(REQUEST_ID_HEADER, requestId)
  })
  const source = <T extends Entity>() => new MemoryDataSource<T>()
  mountCrud(app, 'projects', source())
  // 内存数据源无外部依赖：健康检查即进程存活。
  app.get('/health', (c) => c.json({ ok: true, target: 'edge', checks: { memory: { ok: true } } }))
  return app
}

export default createWorkerApp()