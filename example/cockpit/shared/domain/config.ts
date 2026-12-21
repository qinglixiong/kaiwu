/**
 * 项目服务 / 运行配置（纯函数，零 IO）。
 * 口径：服务与凭据是项目子表，各项目独立；运行配置按服务 id 显式引用。
 */

import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { ConfigItem, ProjectConfig, ServiceSecret } from './types.ts'

/** 环境变量名：字母/下划线开头，后接字母数字下划线 */
const CONFIG_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/

export function isConfigKeyValid(key: string): boolean {
  return CONFIG_KEY_RE.test(key)
}

/** 登记建模版本（004）：新登记一律 v2；存量 v1 记录经 normalizeService 归一 */
export const SERVICE_SCHEMA_VER = 2

export interface NewServiceInput {
  name: string
  kind: string
  /** 所选适配器 key（来自适配器目录）；服务实例据此在运行时构造外部服务对象 */
  adapter?: string
  note?: string
  secret: string
  /** 启用/停用；缺省 enabled */
  status?: 'enabled' | 'disabled'
  /** 扩展属性：不明晰字段、适配器非敏感配置放这里 */
  attrs?: Record<string, unknown>
  /** 时效：到期 / 应轮换日期 */
  expiresAt?: number
  rotateAt?: number
}

export function createService(
  deps: { ids: IdGenerator; clock: Clock },
  projectId: string,
  input: NewServiceInput,
): ServiceSecret {
  const pid = projectId.trim()
  if (!pid) throw new Error('所属项目不能为空')
  const name = input.name.trim()
  if (!name) throw new Error('服务名不能为空')
  if (!input.secret.trim()) throw new Error('服务密钥不能为空')
  const now = deps.clock.now()
  return {
    id: deps.ids.newId(),
    projectId: pid,
    name,
    kind: input.kind.trim() || '未分类',
    adapter: input.adapter?.trim() || undefined,
    note: input.note?.trim() ?? '',
    secret: input.secret,
    status: input.status ?? 'enabled',
    schemaVer: SERVICE_SCHEMA_VER,
    attrs: input.attrs,
    expiresAt: input.expiresAt,
    rotateAt: input.rotateAt,
    createdAt: now,
    updatedAt: now,
  }
}

/** 读取归一：兼容旧格式（无 projectId/status），不灾难式迁移 */
export function normalizeService(raw: ServiceSecret): ServiceSecret {
  const anyRaw = raw as ServiceSecret & { kind?: string; status?: string; projectId?: string }
  const status = anyRaw.status === 'disabled' ? 'disabled' : 'enabled'
  if (anyRaw.schemaVer != null && anyRaw.projectId && anyRaw.status && anyRaw.schemaVer >= SERVICE_SCHEMA_VER) return { ...anyRaw, status }
  return {
    ...anyRaw,
    projectId: anyRaw.projectId || 'cockpit',
    status,
    schemaVer: anyRaw.schemaVer ?? SERVICE_SCHEMA_VER,
    attrs: anyRaw.attrs ?? {},
  }
}

export interface ServicePatch {
  name?: string
  kind?: string
  /** 适配器 key；传空串=清除 */
  adapter?: string
  note?: string
  secret?: string
  status?: 'enabled' | 'disabled'
  attrs?: Record<string, unknown>
  /** 到期时间：数字=改期；null=清除；不传=保持不变 */
  expiresAt?: number | null
  rotateAt?: number | null
}

export function updateService(prev: ServiceSecret, patch: ServicePatch, clock: Clock): ServiceSecret {
  const name = patch.name?.trim() ?? prev.name
  if (!name) throw new Error('服务名不能为空')
  const secret = patch.secret ?? prev.secret
  if (!secret.trim()) throw new Error('服务密钥不能为空')
  return {
    ...prev,
    name,
    kind: patch.kind?.trim() ?? prev.kind,
    adapter: patch.adapter !== undefined ? (patch.adapter.trim() || undefined) : prev.adapter,
    note: patch.note?.trim() ?? prev.note,
    secret,
    status: patch.status ?? prev.status,
    attrs: patch.attrs ?? prev.attrs,
    expiresAt: patch.expiresAt === null ? undefined : patch.expiresAt ?? prev.expiresAt,
    rotateAt: patch.rotateAt === null ? undefined : patch.rotateAt ?? prev.rotateAt,
    schemaVer: SERVICE_SCHEMA_VER,
    updatedAt: clock.now(),
  }
}

/** 空配置（项目登记时即落库，保证单例） */
export function emptyConfig(projectId: string, clock: Clock): ProjectConfig {
  return { id: projectId, projectId, items: [], updatedAt: clock.now() }
}

/** 规范化配置项：自有值与引用服务必须二选一；引用按服务 id */
export function normalizeConfigItem(item: ConfigItem): ConfigItem {
  const key = item.key.trim()
  if (!isConfigKeyValid(key)) throw new Error(`配置名不合法：${item.key}`)
  const label = item.label.trim() || key
  const fromServiceId = item.fromServiceId?.trim() || undefined
  const value = item.value
  if (fromServiceId && value != null && value !== '') {
    throw new Error(`配置 ${key} 不能同时给自有值和引用服务`)
  }
  if (!fromServiceId && (value == null || value === '')) {
    throw new Error(`配置 ${key} 要么给自有值，要么引用一条服务`)
  }
  return {
    key,
    label,
    value: fromServiceId ? undefined : value,
    fromServiceId,
    note: item.note?.trim() || undefined,
  }
}

/** 加配置 / 换配置：按 key 覆盖，不存在则追加 */
export function upsertConfigItem(prev: ProjectConfig, item: ConfigItem, clock: Clock): ProjectConfig {
  const next = normalizeConfigItem(item)
  const exists = prev.items.some((i) => i.key === next.key)
  return {
    ...prev,
    items: exists ? prev.items.map((i) => (i.key === next.key ? next : i)) : [...prev.items, next],
    updatedAt: clock.now(),
  }
}

export function removeConfigItem(prev: ProjectConfig, key: string, clock: Clock): ProjectConfig {
  return { ...prev, items: prev.items.filter((i) => i.key !== key), updatedAt: clock.now() }
}

/**
 * 下发产物：配置项 → 环境变量表。
 * 引用项目服务的项按 serviceId 取密钥，不复制；指向不存在/停用服务时直接报错，不静默下发空值。
 */
export function configToEnv(
  config: ProjectConfig,
  services: readonly ServiceSecret[] | Record<string, string> = {},
): Record<string, string> {
  const env: Record<string, string> = {}
  const list = Array.isArray(services) ? services : null
  const byId = new Map((list ?? []).map((s) => [s.id, s]))
  const legacy = Array.isArray(services) ? null : (services as Record<string, string>)
  for (const item of config.items) {
    if (item.fromServiceId) {
      if (list) {
        const svc = byId.get(item.fromServiceId)
        if (!svc) throw new Error(`引用的服务不存在：${item.fromServiceId}（配置 ${item.key}）`)
        if (svc.status === 'disabled') throw new Error(`引用的服务已停用：${svc.name}（配置 ${item.key}）`)
        env[item.key] = svc.secret
      } else if (legacy && legacy[item.fromServiceId] !== undefined) {
        env[item.key] = legacy[item.fromServiceId]
      } else {
        throw new Error(`引用的服务不存在：${item.fromServiceId}（配置 ${item.key}）`)
      }
    } else if (item.fromShared) {
      const v = legacy?.[item.fromShared] ?? list?.find((s) => s.name === item.fromShared)?.secret
      if (v === undefined) throw new Error(`引用的服务不存在：${item.fromShared}（配置 ${item.key}）`)
      env[item.key] = v
    } else {
      env[item.key] = item.value ?? ''
    }
  }
  return env
}

/** 兼容旧调用：服务名 → 密钥值 */
export function sharedSecretMap(services: readonly ServiceSecret[]): Record<string, string> {
  const map: Record<string, string> = {}
  for (const s of services) map[s.name] = s.secret
  return map
}

/**
 * 配置下发的缓存与宽限（天）：由服务器返回，项目不写死。
 * 缓存期内不发请求也能启动；超过宽限且无缓存才提示授权问题。
 */
export const CONFIG_CACHE_DAYS = 7
export const CONFIG_GRACE_DAYS = 3

/** 后台可配的运行策略：项目配置项覆盖默认值，非法值回退默认值。 */
export const CONFIG_CACHE_DAYS_KEY = 'COCKPIT_CACHE_DAYS'
export const CONFIG_GRACE_DAYS_KEY = 'COCKPIT_GRACE_DAYS'

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 ? n : fallback
}

export function runtimePolicy(config: ProjectConfig, services: readonly ServiceSecret[] | Record<string, string> = {}): {
  cacheDays: number
  graceDays: number
} {
  const env = configToEnv(config, services)
  return {
    cacheDays: positiveInt(env[CONFIG_CACHE_DAYS_KEY], CONFIG_CACHE_DAYS),
    graceDays: positiveInt(env[CONFIG_GRACE_DAYS_KEY], CONFIG_GRACE_DAYS),
  }
}
