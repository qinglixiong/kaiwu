#!/usr/bin/env node
/**
 * 独立运行 full-server（例如前后端分离形态的后端进程，或无需前端的本地完整服务端）。
 * 默认端口 18090；pid 与日志在 foundation/deploys/full-server/.local/。
 * 一体化开发（npm run dev）不走这个脚本：页面与 API/认证同进程同源地直接跑源码，
 * AI 与页面都请求同一个入口地址的 /api.node.js，仅凭会话或令牌区分身份。
 * 保证逻辑与 dev.mjs 共用 tools/api-face.mjs：健康检查是“在跑”的唯一事实。
 */
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FULL_SERVER_PORT } from '../kernel/compose/ports.ts'
import { ensureBackend } from './api-face.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
try {
  await ensureBackend({ root, port: Number(process.env.PORT ?? FULL_SERVER_PORT) })
} catch (error) {
  console.error(`✗ ${error.message}`)
  process.exit(1)
}
