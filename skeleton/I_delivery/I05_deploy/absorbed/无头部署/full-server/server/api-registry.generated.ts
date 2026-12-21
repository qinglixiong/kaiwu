/**
 * full-server 项目 API 注册表（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「dev」。
 * 禁手改；改 pages/<id>/page.ts、module.ts 或 shell.config.ts 后重跑生成器。
 */

import type { ServerApiFactory } from '../../../../foundation/kernel/ports/server.ts'


export interface ServerApiEntry { projectId: string; mount: string; createApi: ServerApiFactory }

export const apiRegistry: ServerApiEntry[] = [

]
