/** full-server 部署配置读取：只在这里读本地私有 env，不进 backends。 */
import { readFileSync } from 'node:fs'

export function readLocalEnv(file = 'foundation/deploys/full-server/.local/env.local'): Record<string, string> {
  try {
    return Object.fromEntries(
      readFileSync(file, 'utf8').split('\n').map((line) => line.trim())
        .filter((line) => line && !line.startsWith('#'))
        .map((line) => {
          const at = line.indexOf('=')
          if (at <= 0) throw new Error(`env 行格式不对（缺 key=value）：${line.slice(0, 40)}`)
          return [line.slice(0, at), line.slice(at + 1)]
        }),
    )
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('env 行格式不对')) throw error
    return {}
  }
}

/**
 * 启动期配置校验（fail fast）：
 * 缺 key 静默变 undefined 是最难排查的一类线上问题——这里把"配了一半"的组合直接拒绝。
 * 返回规整后的配置；不合法时抛出可读错误，由进程启动失败暴露出来。
 */
export function validateEnv(env: {
  tursoUrl?: string
  tursoToken?: string
  betterAuthUrl?: string
}): { warnings: string[] } {
  const warnings: string[] = []
  if (Boolean(env.tursoUrl) !== Boolean(env.tursoToken)) {
    throw new Error('Turso 配置不完整：TURSO_DATABASE_URL 与 TURSO_AUTH_TOKEN 必须同时提供（当前只配了一个）')
  }
  if (env.betterAuthUrl) {
    try {
      const u = new URL(env.betterAuthUrl)
      if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error('协议必须是 http/https')
    } catch {
      throw new Error(`BETTER_AUTH_URL 不是合法地址：${env.betterAuthUrl}`)
    }
  } else {
    warnings.push('未显式配置 BETTER_AUTH_URL，将按本机端口推导；反代部署请显式设置')
  }
  return { warnings }
}
