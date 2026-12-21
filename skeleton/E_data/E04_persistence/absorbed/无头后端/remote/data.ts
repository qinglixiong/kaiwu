/**
 * HTTP 数据适配器：实现 DataSource 端口，调用后端/云函数暴露的 REST 接口。
 * 零第三方依赖（用原生 fetch），可通过 fetchImpl 注入替身以便测试。
 */

import type { DataSource, Entity, Id, ListQuery, Page } from '../../kernel/ports/data-source.ts'
import type {
  AggregateRow,
  AggregateSpec,
  GroupedQueryPage,
  GroupedQuerySpec,
  KeyPage,
  KeyQuerySpec,
  QueryPage,
  QuerySpec,
} from '../../kernel/domain/query.ts'

export interface HttpDataSourceOptions {
  baseUrl: string
  /** 资源名，如 'todos' → 路由 /todos[/:id] */
  resource: string
  fetchImpl?: typeof fetch
}

export class HttpDataSource<T extends Entity> implements DataSource<T> {
  private readonly opts: HttpDataSourceOptions

  constructor(opts: HttpDataSourceOptions) {
    this.opts = opts
  }

  private get fetch(): typeof fetch {
    return this.opts.fetchImpl ?? globalThis.fetch
  }

  private url(id?: Id): string {
    const { baseUrl, resource } = this.opts
    const cleanBase = baseUrl.replace(/\/$/, '')
    return id ? `${cleanBase}/${resource}/${id}` : `${cleanBase}/${resource}`
  }

  async get(id: Id): Promise<T | null> {
    const res = await this.fetch(this.url(id))
    if (res.status === 404) return null
    if (!res.ok) throw new Error(`GET ${this.url(id)} -> ${res.status}`)
    return (await res.json()) as T
  }

  async list(query: ListQuery = {}): Promise<Page<T>> {
    const qs = new URLSearchParams()
    if (query.limit != null) qs.set('limit', String(query.limit))
    if (query.offset != null) qs.set('offset', String(query.offset))
    if (query.cursor) qs.set('cursor', query.cursor)
    if (query.orderBy) {
      qs.set('orderBy', query.orderBy.field)
      qs.set('direction', query.orderBy.direction)
    }
    if (query.where) qs.set('where', JSON.stringify(query.where))

    const res = await this.fetch(`${this.url()}?${qs.toString()}`)
    if (!res.ok) throw new Error(`GET ${this.url()} -> ${res.status}`)
    return (await res.json()) as Page<T>
  }

  private async postQuery<B, R>(path: string, body: B): Promise<R> {
    const url = `${this.url()}/${path}`
    const res = await this.fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    })
    if (!res.ok) {
      let message = ''
      try {
        const data = await res.json() as { error?: unknown }
        if (typeof data.error === 'string') message = data.error
      } catch { /* 非 JSON 错误体按状态码报错 */ }
      throw new Error(message || `POST ${url} -> ${res.status}`)
    }
    return (await res.json()) as R
  }

  async select(spec: QuerySpec = {}): Promise<QueryPage<T>> {
    return this.postQuery<QuerySpec, QueryPage<T>>('query', spec)
  }

  async selectGrouped(spec: GroupedQuerySpec): Promise<GroupedQueryPage<T>> {
    return this.postQuery<GroupedQuerySpec, GroupedQueryPage<T>>('grouped', spec)
  }

  async selectKeys(spec: KeyQuerySpec = {}): Promise<KeyPage> {
    return this.postQuery<KeyQuerySpec, KeyPage>('keys', spec)
  }

  async aggregate(spec: AggregateSpec): Promise<AggregateRow[]> {
    return this.postQuery<AggregateSpec, AggregateRow[]>('aggregate', spec)
  }

  async save(entity: T): Promise<void> {
    const res = await this.fetch(this.url(entity.id), {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(entity),
    })
    if (!res.ok) throw new Error(`PUT ${this.url(entity.id)} -> ${res.status}`)
  }

  async remove(id: Id): Promise<void> {
    const res = await this.fetch(this.url(id), { method: 'DELETE' })
    if (!res.ok) throw new Error(`DELETE ${this.url(id)} -> ${res.status}`)
  }
}
