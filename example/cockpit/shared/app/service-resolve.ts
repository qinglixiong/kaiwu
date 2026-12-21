/**
 * 运行时服务解析：项目自己的服务（含凭据）→ 按 adapter key 在注入的适配器目录里构造。
 * 只取启用状态、属于该项目且适配器可用的服务；停用/残缺/构造失败跳过。
 * 目录经 AdapterCatalog 端口注入，项目不认识任何具体适配器实现。
 */

import type { AdapterCatalog, AdapterDescriptor, ServiceCapability } from '@kernel/ports/service-adapter.ts'
import type { ServiceSecret } from '../domain/types.ts'

function descriptor(catalog: AdapterCatalog, key: string | undefined): AdapterDescriptor | undefined {
  if (!key) return undefined
  return catalog.descriptors().find((d) => d.key === key)
}

/** 服务实例字段值：存 attrs.config；老登记没 config 时按适配器首个 secret 字段用 secret 兜底 */
export function serviceConfig(catalog: AdapterCatalog, service: ServiceSecret): Record<string, string> {
  const raw = (service.attrs as { config?: unknown } | undefined)?.config
  const cfg: Record<string, string> = {}
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw as Record<string, unknown>)) cfg[k] = v == null ? '' : String(v)
  }
  const spec = descriptor(catalog, service.adapter)
  const firstSecret = spec?.fields.find((f) => f.type === 'secret')
  if (firstSecret && !cfg[firstSecret.key] && service.secret) cfg[firstSecret.key] = service.secret
  return cfg
}

/** 按适配器声明构造可用实例；适配器不在目录、缺必填项或构造抛错都返回 null */
export function constructAdapter<T = unknown>(catalog: AdapterCatalog, service: ServiceSecret): T | null {
  const key = service.adapter
  const spec = descriptor(catalog, key)
  if (!spec || !key) return null
  const cfg = serviceConfig(catalog, service)
  for (const f of spec.fields) {
    if (f.required && !(cfg[f.key] ?? '').trim()) return null
  }
  try {
    return catalog.create(key, cfg) as T
  } catch {
    return null
  }
}

export interface ServiceSource {
  /** 运行面内部读取：某项目原始服务（含密钥，不暴露到前端 RPC） */
  listServicesRaw(projectId: string): Promise<ServiceSecret[]>
}

/** 某项目某能力当前可用服务：项目内最近更新优先，跳过停用/不匹配/不可用的继续找 */
export async function resolveProjectService<T = unknown>(
  catalog: AdapterCatalog,
  source: ServiceSource,
  projectId: string,
  capability: ServiceCapability,
): Promise<{ service: ServiceSecret; instance: T } | null> {
  const services = await source.listServicesRaw(projectId)
  const sorted = [...services]
    .filter((s) => s.projectId === projectId && !s.deletedAt && s.status !== 'disabled')
    .sort((a, b) => b.updatedAt - a.updatedAt)
  for (const s of sorted) {
    if (catalog.capabilityOf(s.adapter ?? '') !== capability) continue
    const instance = constructAdapter<T>(catalog, s)
    if (instance) return { service: s, instance }
  }
  return null
}

/** 项目通道状态：由绑定推导（配了可用邮件服务 → 邮箱通道可用；没配自动关闭） */
export async function projectChannels(
  catalog: AdapterCatalog,
  source: ServiceSource,
  projectId: string,
): Promise<{ email: { available: boolean; service?: string }; sms: { available: boolean; service?: string } }> {
  // 一次取服务清单再看各能力：原来 mail/sms 各查一遍库，每次 me 都要多付一次往返。
  const services = await source.listServicesRaw(projectId)
  const sorted = services
    .filter((s) => s.projectId === projectId && !s.deletedAt && s.status !== 'disabled')
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const find = (capability: ServiceCapability): string | undefined => {
    for (const s of sorted) {
      if (catalog.capabilityOf(s.adapter ?? '') !== capability) continue
      if (constructAdapter(catalog, s)) return s.name
    }
    return undefined
  }
  const email = find('mail')
  const sms = find('sms')
  return {
    email: email ? { available: true, service: email } : { available: false },
    sms: sms ? { available: true, service: sms } : { available: false },
  }
}
