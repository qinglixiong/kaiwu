/**
 * Turso / libSQL HTTP 适配器：用官方 Hrana v2 pipeline（POST /v2/pipeline）执行 SQL。
 * 不装驱动，不输出 URL / token；凭据由调用方从本地私有环境注入。
 */

export type SqlValue = unknown

interface TypedArg { type: 'null' | 'integer' | 'float' | 'text' | 'blob'; value?: string }
interface Cell { type: string; value?: string | null }
interface ResultRow { cols?: { name: string }[]; rows?: Cell[][] }
interface PipelineResult { type: string; response?: { result?: ResultRow } }

export interface TursoSql {
  (sql: string, params?: readonly unknown[]): Promise<Record<string, unknown>[]>
}

function toArg(value: SqlValue): TypedArg {
  if (value === null || value === undefined) return { type: 'null' }
  if (typeof value === 'boolean') return { type: 'integer', value: value ? '1' : '0' }
  if (typeof value === 'number') {
    return Number.isInteger(value)
      ? { type: 'integer', value: String(value) }
      : { type: 'float', value: String(value) }
  }
  if (typeof value === 'string') return { type: 'text', value }
  if (value instanceof Date) return { type: 'text', value: value.toISOString() }
  if (value instanceof Uint8Array) return { type: 'blob', value: Buffer.from(value).toString('base64') }
  return { type: 'text', value: JSON.stringify(value) }
}

function fromCell(cell: Cell): unknown {
  if (cell == null) return null
  const value = cell.value
  switch (cell.type) {
    case 'null': return null
    case 'integer': return value == null ? null : Number.parseInt(value, 10)
    case 'float': return value == null ? null : Number.parseFloat(value)
    case 'blob': return value == null ? null : Buffer.from(value, 'base64')
    default: return value ?? null
  }
}

function toObjects(result: ResultRow | undefined): Record<string, unknown>[] {
  const cols = result?.cols?.map((c) => c.name) ?? []
  return (result?.rows ?? []).map((cells) =>
    Object.fromEntries(cells.map((cell, i) => [cols[i] ?? `c${i}`, fromCell(cell)])),
  )
}

export function createTursoSql(deps: {
  url: string
  token: string
  fetch?: typeof fetch
}): TursoSql {
  const base = deps.url.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '')
  const http = deps.fetch ?? fetch
  return async (sql, params = []) => {
    const res = await http(`${base}/v2/pipeline`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({
        requests: [
          { type: 'execute', stmt: { sql, args: params.map(toArg), want_rows: true } },
          { type: 'close' },
        ],
      }),
    })
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`)
    const json = await res.json() as { results?: PipelineResult[] }
    const first = json.results?.[0]
    if (!first || first.type !== 'ok') throw new Error('Turso 执行失败')
    return toObjects(first.response?.result)
  }
}


/** 多条语句一次 HTTP pipeline 提交（batch 用）：省掉逐条往返，热铁盒冷启动尤其明显。 */
export function createTursoSqlBatch(deps: {
  url: string
  token: string
  fetch?: typeof fetch
}): (statements: { text: string; params?: readonly unknown[] }[]) => Promise<void> {
  const base = deps.url.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '')
  const http = deps.fetch ?? fetch
  return async (statements) => {
    if (!statements.length) return
    const res = await http(`${base}/v2/pipeline`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({
        requests: [
          ...statements.map((s) => ({
            type: 'execute',
            stmt: { sql: s.text, args: (s.params ?? []).map(toArg), want_rows: false },
          })),
          { type: 'close' },
        ],
      }),
    })
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`)
    const json = await res.json() as { results?: PipelineResult[] }
    const failed = (json.results ?? []).find((r) => r.type !== 'ok' && r.type !== 'close')
    if (failed) throw new Error('Turso 批量执行失败')
  }
}

/**
 * Hrana baton 事务会话：BEGIN 后服务端返回 baton，后续语句与最终 COMMIT/ROLLBACK
 * 都带同一个 baton，保证落在同一连接、同一事务里；失败时仍会关闭 baton。
 */
export interface TursoTransaction {
  exec(sql: string, params?: readonly unknown[]): Promise<Record<string, unknown>[]>
  finish(commit: boolean): Promise<void>
}

export async function startTursoTransaction(deps: {
  url: string
  token: string
  fetch?: typeof fetch
}): Promise<TursoTransaction> {
  const base = deps.url.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '')
  const http = deps.fetch ?? fetch
  let endpoint = `${base}/v2/pipeline`
  let baton = ''
  let finished = false
  let queue: Promise<unknown> = Promise.resolve()

  const request = async (requests: unknown[], hasClose = false): Promise<PipelineResult[]> => {
    const res = await http(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({ ...(baton ? { baton } : {}), requests }),
    })
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`)
    const json = await res.json() as {
      baton?: string | null
      base_url?: string | null
      results?: PipelineResult[]
    }
    if (json.base_url) endpoint = `${json.base_url.replace(/\/$/, '')}/v2/pipeline`
    if (json.baton) baton = json.baton
    const results = json.results ?? []
    const failed = results.find((r) => r.type !== 'ok' && r.type !== 'close')
    if (failed) throw new Error('Turso 事务执行失败')
    if (hasClose) finished = true
    return results
  }

  await request([{ type: 'execute', stmt: { sql: 'BEGIN', args: [], want_rows: false } }])

  const serial: TursoTransaction['exec'] = (sql, params = []) => {
    const run = queue.then(async () => {
      if (finished) throw new Error('Turso 事务已结束')
      const results = await request([
        { type: 'execute', stmt: { sql, args: params.map(toArg), want_rows: true } },
      ])
      return toObjects(results[0]?.response?.result)
    })
    // 串行队列：避免 work 内并发 exec 打乱 baton 顺序；一次失败不阻断后续清理。
    queue = run.then(() => undefined, () => undefined)
    return run
  }

  return {
    exec: serial,
    async finish(commit) {
      if (finished) return
      await queue
      await request([
        { type: 'execute', stmt: { sql: commit ? 'COMMIT' : 'ROLLBACK', args: [], want_rows: false } },
        { type: 'close' },
      ], true)
    },
  }
}
