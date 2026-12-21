/**
 * 热铁盒 HTTP 胶水：只做"把 req 读成普通对象 / 把响应写回 res"，不认识业务。
 * req / res 由热铁盒云函数运行时注入为全局对象（docs.retiehe.com/host/js-cloud-function.html）。
 */

export interface HotboxRequest {
  method?: string
  url?: string
  query?: Record<string, string | undefined>
  headers?: Record<string, string | undefined>
  cookies?: Record<string, string | undefined>
  body?: unknown
}

export interface HotboxResponse {
  status(code: number): HotboxResponse
  setHeader(name: string, value: string): void
  json(data: unknown): void
  end?(body?: string): void
  cookie?(name: string, value: string, options?: Record<string, unknown>): void
}

export interface NormalizedRequest {
  method: string
  action: string
  query: Record<string, string>
  headers: Record<string, string>
  cookies: Record<string, string>
  body: Record<string, unknown>
}

function lowerHeaders(headers: Record<string, string | undefined> = {}): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) if (v != null) out[k.toLowerCase()] = v
  return out
}

function parseBody(body: unknown): Record<string, unknown> {
  if (!body) return {}
  if (typeof body === 'string') {
    try {
      const parsed = JSON.parse(body)
      return typeof parsed === 'object' && parsed != null ? (parsed as Record<string, unknown>) : {}
    } catch {
      return {}
    }
  }
  return typeof body === 'object' ? (body as Record<string, unknown>) : {}
}

export function normalizeRequest(req: HotboxRequest): NormalizedRequest {
  const query: Record<string, string> = {}
  for (const [k, v] of Object.entries(req.query ?? {})) if (v != null) query[k] = v
  const body = parseBody(req.body)
  const action = query.action ?? (typeof body.action === 'string' ? body.action : '')
  const headers = lowerHeaders(req.headers)
  const cookies = Object.fromEntries(
    Object.entries(req.cookies ?? {}).filter(([, v]) => v != null) as [string, string][],
  )
  // 热铁盒把 Cookie 放在 req.cookies；项目应用壳统一从标准 Cookie 头解析会话
  if (!headers.cookie && Object.keys(cookies).length) {
    headers.cookie = Object.entries(cookies).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('; ')
  }
  return {
    method: String(req.method ?? 'GET').toUpperCase(),
    action,
    query,
    headers,
    cookies,
    body,
  }
}

export function sendJson(res: HotboxResponse, status: number, data: unknown): void {
  res.status(status)
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.json(data)
}

export function sendText(res: HotboxResponse, status: number, text: string): void {
  res.status(status)
  res.setHeader('Content-Type', 'text/plain; charset=utf-8')
  if (res.end) res.end(text)
  else res.json({ text })
}
