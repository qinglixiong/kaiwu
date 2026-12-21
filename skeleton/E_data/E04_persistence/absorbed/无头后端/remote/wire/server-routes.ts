/**
 * HTTP 路由共享逻辑（胶水）：用 Hono 把端口能力暴露成 REST 路由。
 * 被 deploys/full-server 与 deploys/edge 两个部署目标共用——
 * 同一套路由，跑在 Node 服务器还是 Workers，由 shell.config.ts 的 deploy.target 决定。
 * 需要 `pnpm install`（hono）。
 */

import { Hono } from 'hono'
import type { DataSource, Entity, Id, ListQuery } from '../../../kernel/ports/data-source.ts'
import {
  aggregateSource,
  groupedQuerySource,
  queryKeysSource,
  querySource,
  type AggregateSpec,
  type GroupedQuerySpec,
  type KeyQuerySpec,
  type QuerySpec,
} from '../../../kernel/domain/query.ts'

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 给某个资源的 DataSource 挂标准 REST 路由：GET /:id · GET / · PUT /:id · DELETE /:id + POST 查询端点 */
export function mountCrud<T extends Entity>(
  app: Hono,
  resource: string,
  source: DataSource<T>,
): void {
  const r = new Hono()

  r.get('/:id', async (c) => {
    const row = await source.get(c.req.param('id') as Id)
    if (!row) return c.json({ error: 'not_found' }, 404)
    return c.json(row)
  })

  r.get('/', async (c) => {
    try {
      const query: ListQuery = {}
      const limit = c.req.query('limit')
      const offset = c.req.query('offset')
      const cursor = c.req.query('cursor')
      const orderBy = c.req.query('orderBy')
      const direction = c.req.query('direction')
      const where = c.req.query('where')
      if (limit !== undefined) query.limit = Number(limit)
      if (offset !== undefined) query.offset = Number(offset)
      if (cursor) query.cursor = cursor
      if (orderBy) query.orderBy = { field: orderBy, direction: direction === 'desc' ? 'desc' : 'asc' }
      if (where) query.where = JSON.parse(where) as Record<string, unknown>
      if ((query.limit !== undefined && (!Number.isFinite(query.limit) || query.limit < 0))
        || (query.offset !== undefined && (!Number.isFinite(query.offset) || query.offset < 0))) {
        return c.json({ error: 'limit/offset 必须是非负数字' }, 400)
      }
      return c.json(await source.list(query))
    } catch (error) {
      return c.json({ error: errorMessage(error) }, 400)
    }
  })

  // 统一查询契约在服务端执行：底层 DataSource 能下推就下推，否则服务端内存等价求值；
  // 客户端只拿结果页，不把全量行拉到浏览器。
  r.post('/query', async (c) => {
    try {
      return c.json(await querySource(source, await c.req.json<QuerySpec>()))
    } catch (error) {
      return c.json({ error: errorMessage(error) }, 400)
    }
  })

  r.post('/grouped', async (c) => {
    try {
      return c.json(await groupedQuerySource(source, await c.req.json<GroupedQuerySpec>()))
    } catch (error) {
      return c.json({ error: errorMessage(error) }, 400)
    }
  })

  r.post('/keys', async (c) => {
    try {
      return c.json(await queryKeysSource(source, await c.req.json<KeyQuerySpec>()))
    } catch (error) {
      return c.json({ error: errorMessage(error) }, 400)
    }
  })

  r.post('/aggregate', async (c) => {
    try {
      return c.json(await aggregateSource(source, await c.req.json<AggregateSpec>()))
    } catch (error) {
      return c.json({ error: errorMessage(error) }, 400)
    }
  })

  r.put('/:id', async (c) => {
    const body = await c.req.json<T>()
    await source.save({ ...body, id: c.req.param('id') as Id })
    return c.json({ ok: true })
  })

  r.delete('/:id', async (c) => {
    await source.remove(c.req.param('id') as Id)
    return c.json({ ok: true })
  })

  app.route(`/${resource}`, r)
}
