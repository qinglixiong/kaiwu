/**
 * 热铁盒运行壳：只把热铁盒 req/res 胶水接到项目服务端应用壳。
 * 项目符号只经同目录生成物进入；这里不认识具体动作。
 *
 * 数据面：构建时注入 Turso 凭据时走 Turso（与本地/生产同一事实源：SQL 真表 + KV 账户面）；
 * 没有 Turso 凭据时退回热铁盒自带 KV（仅核心动作可用）。
 */
import { getHotboxDatabase, HotboxDataSource } from '../../../backends/kv/data.ts'
import { createKvAuthFacade } from '../../../backends/kv/auth.ts'
import { createTursoKeyValue } from '../../../backends/turso/kv.ts'
import { createTursoStore } from '../../../backends/turso/sql-store.ts'
import { adapterCatalog } from '../../../backends/adapters.generated.ts'
import { createProjectApi as createCockpitApi, serverProjectName } from './server.generated.ts'
import { normalizeRequest, sendJson, sendText, type HotboxRequest, type HotboxResponse } from './normalize.ts'
import { planApiResponse } from '../../../kernel/domain/http-response.ts'
import type { KeyValueStore, SqlStore } from '../../../kernel/ports/server.ts'
import type { PasswordResetHandler } from '../../../kernel/ports/auth.ts'

export interface HotboxApiDeps {
  bootstrap: string
  turso?: { url?: string; token?: string }
  configService?: { url: string; adminToken?: string }
}

export function createProjectApi(deps: HotboxApiDeps) {
  // Turso 配置完整性单点校验：给了 turso 就必须 url 与 token 齐全，残缺配置直接报错，不静默回落 KV
  if (deps.turso && !(deps.turso.url && deps.turso.token)) {
    throw new Error('热铁盒 Turso 配置不完整：url 与 token 必须同时提供')
  }
  const turso = deps.turso?.url && deps.turso.token ? { url: deps.turso.url, token: deps.turso.token } : undefined
  const db: KeyValueStore = turso
    ? createTursoKeyValue({ url: turso.url, token: turso.token, assumeReady: true })
    : getHotboxDatabase(serverProjectName)
  const sql: SqlStore | undefined = turso
    ? createTursoStore({ url: turso.url, token: turso.token })
    : undefined
  const source = <T extends { id: string }>(collection: string) => new HotboxDataSource<T>(db, collection)
  const resetBridge: { handler?: PasswordResetHandler } = {}
  const auth = createKvAuthFacade(db, {
    onPasswordResetRequested: async (event) => {
      if (!resetBridge.handler) throw new Error('未接入密码重置处理器：项目应用壳未注册')
      await resetBridge.handler(event)
    },
  })
  return createCockpitApi({
    bootstrap: deps.bootstrap,
    db,
    source,
    sql,
    auth,
    adapterCatalog,
    assumeSchema: Boolean(turso),
    configService: deps.configService,
    bindResetHandler: (fn) => { resetBridge.handler = fn },
  })
}

/** 把已装配好的项目 API 结果按统一响应规划写回热铁盒响应对象。 */
export async function sendApiResult(
  api: (req: ReturnType<typeof normalizeRequest>) => Promise<import('../../../kernel/ports/server.ts').ApiResult>,
  normalized: ReturnType<typeof normalizeRequest>,
  res: HotboxResponse,
): Promise<void> {
  const result = await api(normalized)
  const plan = planApiResponse({ result, method: normalized.method, requestHeaders: normalized.headers })
  for (const [name, value] of Object.entries(plan.headers)) res.setHeader(name, value)
  for (const cookie of plan.cookies) res.cookie?.(cookie.name, cookie.value, cookie.options ?? {})
  if (plan.notModified) {
    res.status(304)
    res.end?.()
    return
  }
  if (result.text) sendText(res, plan.status, plan.bodyText)
  else sendJson(res, plan.status, result.body)
}

export async function handle(req: HotboxRequest, res: HotboxResponse): Promise<void> {
  const api = createProjectApi({ bootstrap: '' })
  await sendApiResult(api, normalizeRequest(req), res)
}
