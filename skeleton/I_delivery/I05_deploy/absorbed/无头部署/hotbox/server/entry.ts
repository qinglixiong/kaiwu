/**
 * 热铁盒云函数入口：runtime 注入全局 req / res；本文件读请求、交给 api 路由、写响应。
 * 构建时用 Vite 打成单文件 api.node.js（define 注入 __BOOTSTRAP__ / Turso 凭据，仅服务端可见）。
 */

import {
  normalizeRequest,
  type HotboxRequest,
  type HotboxResponse,
} from './normalize.ts'
import { createProjectApi, sendApiResult } from './api.ts'

/** 构建时由 Vite define 注入；不进 Git */
declare const __BOOTSTRAP__: string
declare const __TURSO_URL__: string
declare const __TURSO_TOKEN__: string

const api = createProjectApi({
  bootstrap: typeof __BOOTSTRAP__ === 'string' ? __BOOTSTRAP__ : '',
  turso: {
    url: typeof __TURSO_URL__ === 'string' ? __TURSO_URL__ : '',
    token: typeof __TURSO_TOKEN__ === 'string' ? __TURSO_TOKEN__ : '',
  },
})

export async function handle(req: HotboxRequest, res: HotboxResponse): Promise<void> {
  await sendApiResult(api, normalizeRequest(req), res)
}

const globalScope = globalThis as unknown as { req?: HotboxRequest; res?: HotboxResponse }
if (globalScope.req && globalScope.res) {
  void handle(globalScope.req, globalScope.res)
}
