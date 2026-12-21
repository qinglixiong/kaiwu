/**
 * 项目侧命令行：doctor 自检 / fix 按项目名称找回运行凭证。
 *
 * 契约（与驾驶舱一致）：
 *   地址 = COCKPIT_API_BASE_URL + 接口名
 *   身份 = 请求头 X-Project-Id
 *   项目配置 3 条：COCKPIT_API_BASE_URL / COCKPIT_PROJECT_ID / COCKPIT_PROJECT_NAME
 *
 * 用法：
 *   COCKPIT_API_BASE_URL=… COCKPIT_PROJECT_ID=… node foundation/tools/cockpit-cli.ts doctor
 *   COCKPIT_API_BASE_URL=… COCKPIT_PROJECT_NAME=进销存-客户A COCKPIT_TOKEN=… \
 *     node foundation/tools/cockpit-cli.ts fix [--file .env] [--write]
 */

import { existsSync, readFileSync, writeFileSync } from 'node:fs'

/** 热铁盒 WAF 会拦默认 node UA，一律带浏览器 UA */
export const BROWSER_UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'

export interface CliConfig {
  baseUrl: string
  projectId: string
  projectName: string
  token: string
}

export interface HttpResponse {
  status: number
  text(): Promise<string>
}

export type FetchLike = (
  url: string,
  init?: { method?: string; headers?: Record<string, string> },
) => Promise<HttpResponse>

export interface ProjectRow {
  name: string
  runtimeId: string
}

/** 从环境变量读出项目配置；缺什么就明说什么 */
export function readConfig(env: Record<string, string | undefined> = {}): CliConfig {
  const pick = (k: string) => (env[k] ?? '').trim()
  return {
    baseUrl: pick('COCKPIT_API_BASE_URL'),
    projectId: pick('COCKPIT_PROJECT_ID'),
    projectName: pick('COCKPIT_PROJECT_NAME'),
    token: pick('COCKPIT_TOKEN'),
  }
}

/** 前缀必须能直接拼接口名：以 = 或 / 结尾 */
export function isBaseUrlUsable(baseUrl: string): boolean {
  return /^https?:\/\/\S+[=/]$/.test(baseUrl.trim())
}

/** GET <BASE + 接口名>；返回状态与被解析的载荷 */
export async function request(
  baseUrl: string,
  name: string,
  identity: { projectId?: string; token?: string } = {},
  fetchImpl: FetchLike = globalThis.fetch as unknown as FetchLike,
): Promise<{ status: number; body: Record<string, any> }> {
  const headers: Record<string, string> = { 'user-agent': BROWSER_UA }
  if (identity.projectId) headers['x-project-id'] = identity.projectId
  if (identity.token) headers.authorization = `Bearer ${identity.token}`
  const res = await fetchImpl(baseUrl.trim() + name, { method: 'GET', headers })
  const text = await res.text()
  let body: Record<string, any>
  try {
    body = JSON.parse(text)
  } catch {
    body = { raw: text.slice(0, 200) }
  }
  return { status: res.status, body }
}

/** 从项目列表里按名称找运行凭证；找不到就返回 null，重名报错不猜 */
export function findRuntimeIdByName(projects: readonly ProjectRow[] | undefined, name: string): string | null {
  const target = name.trim()
  const hit = (projects ?? []).filter((p) => p.name === target)
  if (hit.length > 1) throw new Error(`项目名称不唯一：${target}（请让管理员改成唯一名称）`)
  return hit[0]?.runtimeId ?? null
}

export type DoctorResult =
  | { ok: true; reason: '正常'; payload: Record<string, any> }
  | { ok: false; reason: string; detail?: string }

/** doctor：取一次配置，说清「通 / 缺凭证 / 凭证失效 / 地址不对」 */
export async function doctor(cfg: CliConfig, fetchImpl?: FetchLike): Promise<DoctorResult> {
  if (!isBaseUrlUsable(cfg.baseUrl)) {
    return { ok: false, reason: '地址不可用', detail: 'COCKPIT_API_BASE_URL 必须以 = 或 / 结尾，才能直接拼接口名' }
  }
  if (!cfg.projectId) {
    return { ok: false, reason: '缺凭证', detail: '没有 COCKPIT_PROJECT_ID，先跑 fix 按项目名称找回' }
  }
  const r = await request(cfg.baseUrl, 'config', { projectId: cfg.projectId }, fetchImpl)
  if (r.status === 200) return { ok: true, reason: '正常', payload: r.body }
  if (r.status === 404) {
    return { ok: false, reason: '凭证无效', detail: `项目「${cfg.projectName || '（未填名称）'}」，跑 fix 按名称找回` }
  }
  if (r.status === 402) return { ok: false, reason: '已过期', detail: '联系管理员续期' }
  if (r.status === 401) return { ok: false, reason: '缺凭证', detail: '服务端要 X-Project-Id' }
  return { ok: false, reason: `异常状态 ${r.status}`, detail: JSON.stringify(r.body).slice(0, 160) }
}

/** fix：按项目名称从驾驶舱读回运行凭证（需要 AI 口令或管理员会话） */
export async function fix(cfg: CliConfig, fetchImpl?: FetchLike): Promise<{ runtimeId: string; projectName: string }> {
  if (!isBaseUrlUsable(cfg.baseUrl)) throw new Error('COCKPIT_API_BASE_URL 必须以 = 或 / 结尾')
  if (!cfg.projectName) throw new Error('缺 COCKPIT_PROJECT_NAME：没有它就没法按名称找回')
  if (!cfg.token) throw new Error('缺 COCKPIT_TOKEN：按名称查项目需要 AI 口令')
  const r = await request(cfg.baseUrl, 'projects', { token: cfg.token }, fetchImpl)
  if (r.status !== 200) throw new Error(`读项目列表失败：${r.status} ${JSON.stringify(r.body).slice(0, 160)}`)
  const runtimeId = findRuntimeIdByName(r.body.projects as ProjectRow[] | undefined, cfg.projectName)
  if (!runtimeId) throw new Error(`没有找到项目：${cfg.projectName}`)
  return { runtimeId, projectName: cfg.projectName }
}

/** 在 .env 文本里替换一行，不存在的行追加到末尾 */
export function replaceLine(text: string, key: string, value: string): string {
  const re = new RegExp(`^${key}=.*$`, 'm')
  const line = `${key}=${value}`
  return re.test(text) ? text.replace(re, line) : `${text.replace(/\s*$/, '')}\n${line}\n`
}

// ---------- CLI ----------

function argValue(argv: readonly string[], name: string): string | undefined {
  const i = argv.indexOf(name)
  return i >= 0 ? argv[i + 1] : undefined
}

async function main(argv: readonly string[]): Promise<number> {
  const cmd = argv[0]
  const cfg = readConfig(process.env)

  if (cmd === 'doctor') {
    const r = await doctor(cfg)
    if (r.ok) {
      const count = Object.keys(r.payload.config ?? {}).length
      const expires = r.payload.expiresAt ? `，到期 ${new Date(r.payload.expiresAt).toISOString()}` : '，长期有效'
      console.log(`地址     ${cfg.baseUrl}`)
      console.log(`项目     ${r.payload.project?.name ?? cfg.projectName}`)
      console.log(`凭证     ${cfg.projectId.slice(0, 6)}…（尾 ${cfg.projectId.slice(-4)}）`)
      console.log(`取配置   200 ✓  ${count} 项配置${expires}`)
      console.log(`缓存/宽限 ${r.payload.cacheDays} / ${r.payload.graceDays} 天`)
      return 0
    }
    console.error(`✗ ${r.reason}：${r.detail ?? ''}`)
    return 1
  }

  if (cmd === 'fix') {
    const { runtimeId } = await fix(cfg)
    console.log(`项目「${cfg.projectName}」的运行凭证：`)
    console.log(runtimeId)
    const file = argValue(argv, '--file')
    if (argv.includes('--write') && file) {
      if (!existsSync(file)) {
        console.error(`✗ 文件不存在：${file}`)
        return 1
      }
      writeFileSync(file, replaceLine(readFileSync(file, 'utf8'), 'COCKPIT_PROJECT_ID', runtimeId))
      console.log(`已写回 ${file}`)
    } else if (file) {
      console.log(`（加 --write 可写回 ${file}）`)
    }
    return 0
  }

  console.error('用法：cockpit-cli.ts doctor | fix [--file <env 文件>] [--write]')
  return 2
}

if (import.meta.filename === process.argv[1]) {
  main(process.argv.slice(2))
    .then((code) => process.exit(code))
    .catch((e: unknown) => {
      console.error(`✗ ${e instanceof Error ? e.message : String(e)}`)
      process.exit(1)
    })
}
