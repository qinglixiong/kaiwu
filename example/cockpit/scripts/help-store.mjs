/** 帮助中心脚本共用：定位仓库根、读取本地 Turso 凭据、发送 Hrana pipeline。 */
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')

function readEnvFile(file) {
  const env = {}
  if (!existsSync(file)) return env
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line.trim())
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '')
  }
  return env
}

export function loadTursoEnv() {
  const env = { ...readEnvFile(path.join(repoRoot, 'foundation/deploys/full-server/.local/env.local')), ...process.env }
  if (!env.TURSO_DATABASE_URL || !env.TURSO_AUTH_TOKEN) {
    throw new Error('缺少 TURSO_DATABASE_URL / TURSO_AUTH_TOKEN：请先配置本地私有 env 或进程环境变量')
  }
  const host = env.TURSO_DATABASE_URL.replace(/^(?:https?|libsql):\/\//, '').replace(/\/$/, '')
  return { endpoint: `https://${host}/v2/pipeline`, token: env.TURSO_AUTH_TOKEN }
}

export function textArg(value) {
  return { type: 'text', value }
}

export async function pipeline(requests) {
  const { endpoint, token } = loadTursoEnv()
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ requests }),
  })
  if (!res.ok) throw new Error(`Turso HTTP ${res.status}: ${await res.text()}`)
  const data = await res.json()
  const failed = data.results?.find((r) => r.type === 'error')
  if (failed) throw new Error(JSON.stringify(failed.error))
  return data.results
}

export function rowsOf(results) {
  return results?.[0]?.response?.result?.rows ?? []
}
