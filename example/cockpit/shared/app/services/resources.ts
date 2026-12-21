/**
 * 驾驶舱资源域：项目服务（含密钥脱敏/历史）、运行配置与下发、旧凭据兼容、控制面登记。
 * 只拿到端口注入，不认识具体数据库；由 service.ts 组合成群并复用读取助手。
 */

import type { DataSource } from '@kernel/ports/data-source.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import type { Logger } from '@kernel/ports/logger.ts'
import type { AdapterCatalog } from '@kernel/ports/service-adapter.ts'
import {
  configToEnv,
  runtimePolicy,
  createService,
  normalizeConfigItem,
  normalizeService,
  updateService as updateServicePure,
  type NewServiceInput,
  type ServicePatch,
} from '../../domain/config.ts'
import type { RuntimeConfigSource } from '../config-provider.ts'
import {
  createCredential,
  updateCredential,
  publicView,
  visibleTo,
  type NewCredentialInput,
  type CredentialView,
} from '../../domain/credential.ts'
import {
  createControlPlane,
  findControlPlane,
  updateControlPlane,
  type NewControlPlaneInput,
  type ControlPlanePatch,
} from '../../domain/controlplane.ts'
import type {
  ConfigEntry,
  ConfigItem,
  ControlPlane,
  Credential,
  CredentialLevel,
  Project,
  ProjectConfig,
  ProjectServiceView,
  RuntimeConfigPayload,
  ServiceHistory,
  ServiceSecret,
} from '../../domain/types.ts'
import type { DashboardService } from '../service.ts'

export interface ResourceServiceDeps {
  services: DataSource<ServiceSecret>
  serviceHistory: DataSource<ServiceHistory>
  configs: DataSource<ConfigEntry>
  credentials?: DataSource<Credential>
  controlplanes: DataSource<ControlPlane>
  adapterCatalog?: AdapterCatalog
  configSource?: RuntimeConfigSource
  ids: IdGenerator
  clock: Clock
  logger?: Logger
  audit?: (action: string, label: string) => Promise<void>
  requireProject: (projectId: string) => Promise<Project>
  lookupByRuntimeId: (runtimeId: string) => Promise<Project | null>
}

export type ResourceService = Pick<DashboardService,
  | 'registerProjectService' | 'listProjectServices' | 'listAllProjectServices' | 'listServicesRaw'
  | 'updateProjectService' | 'removeProjectService' | 'getServiceReferences' | 'revealProjectServiceSecret'
  | 'listServices' | 'registerService' | 'updateService' | 'removeService' | 'listServiceHistory' | 'listDueServices'
  | 'getProjectConfig' | 'setConfigItem' | 'removeConfigItem' | 'buildConfig' | 'resolveRuntime'
  | 'registerCredential' | 'listCredentials' | 'rotateCredential' | 'revealCredential'
  | 'upsertControlPlane' | 'listControlPlanes' | 'getControlPlane'>

export interface ResourceReadHelpers {
  readRawServices(projectId: string): Promise<ServiceSecret[]>
  readConfigEntries(projectId: string): Promise<ConfigEntry[]>
  toServiceView(s: ServiceSecret, entries: readonly ConfigEntry[]): ProjectServiceView
  toConfigView(projectId: string, entries: readonly ConfigEntry[]): ProjectConfig
}

export function createResourceService(deps: ResourceServiceDeps): { service: ResourceService; helpers: ResourceReadHelpers } {
  const { services, serviceHistory, configs, credentials, controlplanes, ids, clock, logger, requireProject, lookupByRuntimeId } = deps

  async function readAllConfigEntries(): Promise<ConfigEntry[]> {
    const page = await configs.list({ orderBy: { field: 'key', direction: 'asc' } })
    return page.rows.filter((e) => Boolean(e.projectId) && Boolean(e.key))
  }

  async function readConfigEntries(projectId: string): Promise<ConfigEntry[]> {
    const page = await configs.list({ where: { projectId }, orderBy: { field: 'key', direction: 'asc' } })
    return page.rows
      .filter((e) => e.projectId === projectId && Boolean(e.key))
      .sort((a, b) => a.key.localeCompare(b.key))
  }

  function toConfigItem(e: ConfigEntry): ConfigItem {
    return {
      key: e.key,
      label: e.label || e.key,
      value: e.value,
      fromServiceId: e.fromServiceId,
      fromShared: e.fromServiceId ? undefined : e.fromShared,
      note: e.note,
    }
  }

  function toConfigView(projectId: string, entries: readonly ConfigEntry[]): ProjectConfig {
    const updatedAt = entries.reduce((m, e) => Math.max(m, e.updatedAt ?? 0), 0) || clock.now()
    return { id: projectId, projectId, items: entries.map(toConfigItem), updatedAt }
  }

  /** 适配器声明的密钥字段（无目录时按常见命名兜底） */
  function secretConfigKeys(adapter: string | undefined): Set<string> {
    const spec = deps.adapterCatalog?.descriptors().find((d) => d.key === adapter)
    if (spec) return new Set(spec.fields.filter((f) => f.type === 'secret').map((f) => f.key))
    return new Set()
  }
  const SECRET_KEY_RE = /(secret|token|pass(word|wd)?|api[-_]?key|private[-_]?key|access[-_]?key|authorization)/i
  /** 给前端看的 attrs：复制一份并抹掉 attrs.config 里的密钥字段，绝不把明文密钥下发到列表/表单 */
  function publicAttrs(service: ServiceSecret): Record<string, unknown> | undefined {
    const attrs = service.attrs
    if (!attrs) return attrs
    const cfg = (attrs as { config?: unknown }).config
    if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return attrs
    const known = secretConfigKeys(service.adapter)
    const clean: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(cfg as Record<string, unknown>)) {
      if (known.has(k) || (!known.size && SECRET_KEY_RE.test(k))) continue
      clean[k] = v
    }
    return { ...attrs, config: clean }
  }
  function toServiceView(s: ServiceSecret, entries: readonly ConfigEntry[]): ProjectServiceView {
    const service = normalizeService(s)
    const referenceKeys = entries
      .filter((e) => e.projectId === service.projectId && (
        e.fromServiceId === service.id ||
        (!e.fromServiceId && e.fromShared != null && e.fromShared === service.name)
      ))
      .map((e) => e.key)
    return {
      id: service.id,
      projectId: service.projectId,
      name: service.name,
      kind: service.kind,
      adapter: service.adapter,
      note: service.note,
      hasSecret: Boolean(service.secret),
      status: service.status,
      attrs: publicAttrs(service),
      expiresAt: service.expiresAt,
      rotateAt: service.rotateAt,
      referenceKeys,
      createdAt: service.createdAt,
      updatedAt: service.updatedAt,
    }
  }

  async function readRawServices(projectId: string): Promise<ServiceSecret[]> {
    const page = await services.list({ where: { projectId }, orderBy: { field: 'updatedAt', direction: 'desc' } })
    return page.rows
      .filter((s) => !s.deletedAt && normalizeService(s).projectId === projectId)
      .map(normalizeService)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async function readAllRawServices(): Promise<ServiceSecret[]> {
    const page = await services.list({ orderBy: { field: 'updatedAt', direction: 'desc' } })
    return page.rows
      .filter((s) => !s.deletedAt)
      .map(normalizeService)
      .sort((a, b) => b.updatedAt - a.updatedAt)
  }

  async function serviceRefKeys(service: ServiceSecret): Promise<string[]> {
    const entries = await readAllConfigEntries()
    return entries
      .filter((e) => e.projectId === service.projectId && (
        e.fromServiceId === service.id ||
        (!e.fromServiceId && e.fromShared != null && e.fromShared === service.name)
      ))
      .map((e) => e.key)
  }

  /** 更新服务的密钥同步：attrs.config 里的适配器密钥字段是运行时首选值，service.secret 与之保持一致 */
  function prepareServiceUpdate(prev: ServiceSecret, patch: ServicePatch): { patch: ServicePatch; attrs?: Record<string, unknown> } {
    const known = secretConfigKeys(prev.adapter)
    const isSecretKey = (k: string) => known.has(k) || (!known.size && SECRET_KEY_RE.test(k))
    const oldCfg = (prev.attrs as { config?: Record<string, unknown> } | undefined)?.config
    const rawAttrs = patch.attrs
    const newCfg = (rawAttrs as { config?: Record<string, unknown> } | undefined)?.config
    if (!newCfg || typeof newCfg !== 'object' || Array.isArray(newCfg)) {
      return { patch, attrs: rawAttrs }
    }
    const cfg: Record<string, unknown> = { ...newCfg }
    const oldObj = oldCfg && typeof oldCfg === 'object' && !Array.isArray(oldCfg) ? oldCfg : {}
    const allKeys = [...new Set([...Object.keys(oldObj), ...Object.keys(cfg)])]
    const secretKeys = allKeys.filter(isSecretKey)
    if (secretKeys.length) {
      // 表单不回显密钥字段：留空表示不修改；若填了具体适配器密钥字段则以它为准，否则服务级密钥优先
      const first = secretKeys[0]!
      const typed = String(cfg[first] ?? '').trim()
      for (const k of secretKeys) {
        if (k !== first && !String(cfg[k] ?? '').trim() && oldObj[k] != null) cfg[k] = oldObj[k]
      }
      const nextSecret = typed || patch.secret?.trim() || String(oldObj[first] ?? '').trim()
      if (nextSecret) cfg[first] = nextSecret
      else if (!String(cfg[first] ?? '').trim() && oldObj[first] != null) cfg[first] = oldObj[first]
      const attrs = { ...rawAttrs, config: cfg }
      return { patch: { ...patch, attrs, secret: nextSecret || patch.secret }, attrs }
    }
    const attrs = { ...rawAttrs, config: cfg }
    return { patch: { ...patch, attrs }, attrs }
  }

  async function updateProjectServiceInternal(id: string, patch: ServicePatch, by: string): Promise<ServiceSecret> {
    const raw = await services.get(id)
    if (!raw) throw new Error(`服务不存在：${id}`)
    const prev = normalizeService(raw)
    if (prev.deletedAt) throw new Error(`服务已删除：${prev.name}`)
    const prepared = prepareServiceUpdate(prev, patch)
    const next = updateServicePure(prev, prepared.patch, clock)
    const siblings = await readRawServices(prev.projectId)
    if (siblings.some((s) => s.id !== id && s.name === next.name)) {
      throw new Error(`项目内服务名称已存在：${next.name}`)
    }
    await services.save(next)
    await serviceHistory.save({ id: ids.newId(), projectId: prev.projectId, serviceId: id, by, at: clock.now(), prev })
    logger?.info('更新服务', { id, projectId: prev.projectId, by, fields: Object.keys(patch) })
    return next
  }

  async function removeProjectServiceInternal(id: string, by: string): Promise<void> {
    const raw = await services.get(id)
    if (!raw) throw new Error(`服务不存在：${id}`)
    const prev = normalizeService(raw)
    if (prev.deletedAt) return
    const refs = await serviceRefKeys(prev)
    if (refs.length) throw new Error(`服务「${prev.name}」正被运行配置引用：${refs.join('、')}，请先解除引用`)
    const now = clock.now()
    await services.save({ ...prev, deletedAt: now, updatedAt: now })
    await serviceHistory.save({ id: ids.newId(), projectId: prev.projectId, serviceId: id, by, at: now, prev })
    logger?.info('软删服务', { id, projectId: prev.projectId, by })
  }


  async function listServicesInternal(projectId?: string): Promise<ProjectServiceView[]> {
    const rows = projectId ? await readRawServices(projectId) : await readAllRawServices()
    const entries = await readAllConfigEntries()
    return rows.map((s) => toServiceView(s, entries))
  }

  const service: ResourceService = {
    // ---------- 项目服务（含凭据）：项目子表，列表脱敏，按 id 引用 ----------
    async registerProjectService(projectId, input, by = '未知') {
      await requireProject(projectId)
      // 适配器密钥字段与 service.secret 对齐：表单填了适配器密钥字段时以它为准
      const known = secretConfigKeys(input.adapter)
      const cfg = (input.attrs as { config?: Record<string, unknown> } | undefined)?.config
      let synced = input
      if (cfg && typeof cfg === 'object' && !Array.isArray(cfg)) {
        const keys = Object.keys(cfg)
        const first = keys.find((k) => known.has(k)) ?? keys.find((k) => !known.size && SECRET_KEY_RE.test(k))
        const val = first ? String(cfg[first] ?? '').trim() : ''
        if (val) synced = { ...input, secret: val }
      }
      const svc = createService({ ids, clock }, projectId, synced)
      const siblings = await readRawServices(projectId)
      if (siblings.some((s) => s.name === svc.name)) throw new Error(`项目内服务名称已存在：${svc.name}`)
      await services.save(svc)
      await serviceHistory.save({ id: ids.newId(), projectId, serviceId: svc.id, by, at: clock.now(), prev: svc })
      logger?.info('登记项目服务', { id: svc.id, projectId, name: svc.name, by })
      return toServiceView(svc, await readConfigEntries(projectId))
    },
    async listProjectServices(projectId) {
      await requireProject(projectId)
      const rows = await readRawServices(projectId)
      const entries = await readConfigEntries(projectId)
      return rows.map((s) => toServiceView(s, entries))
    },
    async listAllProjectServices() {
      const rows = await readAllRawServices()
      const entries = await readAllConfigEntries()
      return rows.map((s) => toServiceView(s, entries))
    },
    async listServicesRaw(projectId) {
      return readRawServices(projectId)
    },
    async updateProjectService(id, patch, by = '未知') {
      const next = await updateProjectServiceInternal(id, patch, by)
      return toServiceView(next, await readConfigEntries(next.projectId))
    },
    async removeProjectService(id, by = '未知') {
      await removeProjectServiceInternal(id, by)
    },
    async getServiceReferences(serviceId) {
      const raw = await services.get(serviceId)
      if (!raw) throw new Error(`服务不存在：${serviceId}`)
      return serviceRefKeys(normalizeService(raw))
    },
    async revealProjectServiceSecret(projectId, id) {
      const raw = await services.get(id)
      if (!raw) throw new Error(`服务不存在：${id}`)
      const svc = normalizeService(raw)
      if (svc.deletedAt || svc.projectId !== projectId) throw new Error(`服务不存在或不属于该项目：${id}`)
      if (!svc.secret) throw new Error(`服务「${svc.name}」未存密钥`)
      try { await deps.audit?.('services.reveal', svc.name) } catch { /* 审计尽力而为，不阻断取用 */ }
      logger?.info('服务密钥取用', { id: svc.id, projectId, name: svc.name })
      return { id: svc.id, name: svc.name, kind: svc.kind, value: svc.secret }
    },
    async listServices(projectId) {
      const rows = projectId ? await readRawServices(projectId) : await readAllRawServices()
      const entries = await readAllConfigEntries()
      return rows.map((s) => toServiceView(s, entries))
    },
    async registerService(input) {
      const projectId = input.projectId?.trim() || 'cockpit'
      const svc = createService({ ids, clock }, projectId, input)
      await services.save(svc)
      return svc
    },
    async updateService(id, patch, by = '未知') {
      return updateProjectServiceInternal(id, patch, by)
    },
    async removeService(id, by = '未知') {
      await removeProjectServiceInternal(id, by)
    },
    async listServiceHistory(serviceId) {
      const page = await serviceHistory.list({ where: { serviceId }, orderBy: { field: 'at', direction: 'desc' } })
      return page.rows.filter((h) => h.serviceId === serviceId)
    },
    async listDueServices(projectId) {
      const now = clock.now()
      const WEEK = 7 * 24 * 60 * 60 * 1000
      const rows = (await listServicesInternal(projectId)).filter((s) => s.expiresAt != null)
      return {
        expired: rows.filter((s) => s.expiresAt! <= now),
        expiringSoon: rows.filter((s) => s.expiresAt! > now && s.expiresAt! <= now + WEEK),
      }
    },

    // ---------- 运行配置（一行一条；按服务 id 引用或直写值） ----------
    async getProjectConfig(projectId) {
      await requireProject(projectId)
      return toConfigView(projectId, await readConfigEntries(projectId))
    },
    async setConfigItem(projectId, item) {
      await requireProject(projectId)
      // 兼容旧 fromShared：先按项目内服务名解析成 fromServiceId，再按新规则校验，不再写入名称引用
      let inputItem = item
      if (!item.fromServiceId && item.fromShared?.trim()) {
        const svc = (await readRawServices(projectId)).find((s) => s.name === item.fromShared!.trim())
        if (!svc) throw new Error(`引用的服务不存在：${item.fromShared}`)
        inputItem = { ...item, fromShared: undefined, fromServiceId: svc.id }
      }
      const normalized = normalizeConfigItem(inputItem)
      if (normalized.fromServiceId) {
        const svc = await services.get(normalized.fromServiceId)
        if (!svc) throw new Error(`引用的服务不存在：${normalized.fromServiceId}`)
        const raw = normalizeService(svc)
        if (raw.deletedAt || raw.projectId !== projectId) throw new Error('只能引用本项目的服务')
      }
      const rows = await readConfigEntries(projectId)
      const prev = rows.find((e) => e.key === normalized.key)
      const now = clock.now()
      const entry: ConfigEntry = {
        id: prev?.id ?? ids.newId(),
        projectId,
        key: normalized.key,
        label: normalized.label,
        value: normalized.value,
        fromServiceId: normalized.fromServiceId,
        note: normalized.note,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
      }
      await configs.save(entry)
      return toConfigView(projectId, await readConfigEntries(projectId))
    },
    async removeConfigItem(projectId, key) {
      await requireProject(projectId)
      const rows = await readConfigEntries(projectId)
      const hit = rows.find((e) => e.key === key)
      if (hit) await configs.remove(hit.id)
      return toConfigView(projectId, await readConfigEntries(projectId))
    },
    async buildConfig(projectId) {
      const project = await requireProject(projectId)
      const remote = deps.configSource ? await deps.configSource.resolve(project.id, project.runtimeId).catch(() => null) : null
      if (remote) return {
        project: { id: project.id, name: project.name },
        config: remote.config,
        expiresAt: project.expiresAt,
        cacheDays: remote.cacheDays,
        graceDays: remote.graceDays,
      }
      const config = toConfigView(projectId, await readConfigEntries(projectId))
      const rawServices = await readRawServices(projectId)
      return {
        project: { id: project.id, name: project.name },
        config: configToEnv(config, rawServices),
        expiresAt: project.expiresAt,
        ...runtimePolicy(config, rawServices),
      }
    },
    async resolveRuntime(runtimeId) {
      const project = await lookupByRuntimeId(runtimeId)
      if (!project) return null
      const expired = project.expiresAt != null && project.expiresAt <= clock.now()
      return { project, expired }
    },

    // ---------- 旧凭据（仅内部兼容测试，不再暴露到动作目录；新凭据走项目服务） ----------
    async registerCredential(input) {
      if (!credentials) throw new Error('未装配凭据源（旧凭据已停用，请使用项目服务）')
      const c = createCredential({ ids, clock }, input)
      await credentials.save(c)
      logger?.info('登记凭据', { id: c.id, level: c.level })
      return c
    },
    async listCredentials(scope = 'global', level) {
      if (!credentials) throw new Error('未装配凭据源（旧凭据已停用，请使用项目服务）')
      const all = (await credentials.list()).rows
      return all
        .filter((c) => visibleTo(c, scope))
        .filter((c) => level == null || c.level === level)
        .map(publicView) // 统一脱敏：明文只走 revealCredential
    },
    async revealCredential(idOrName) {
      if (!credentials) throw new Error('未装配凭据源（旧凭据已停用，请使用项目服务）')
      const all = (await credentials.list()).rows
      const hit = all.find((c) => c.id === idOrName) ?? all.find((c) => c.name === idOrName)
      if (!hit) throw new Error(`凭据不存在：${idOrName}`)
      if (!hit.value) throw new Error(`凭据「${hit.name}」未存明文：请先 credentials.rotate 写入`)
      try { await deps.audit?.('credentials.reveal', hit.name) } catch { /* 审计尽力而为，不阻断取用 */ }
      logger?.info('凭据明文取用', { id: hit.id, name: hit.name })
      return { id: hit.id, name: hit.name, kind: hit.kind, level: hit.level, value: hit.value }
    },
    async rotateCredential(id, value) {
      if (!credentials) throw new Error('未装配凭据源（旧凭据已停用，请使用项目服务）')
      const prev = await credentials.get(id)
      if (!prev) throw new Error(`凭据不存在：${id}`)
      const next = updateCredential(prev, { value }, clock)
      await credentials.save(next)
      return next
    },

    // ---------- 控制面登记（通用开发入口） ----------
    async upsertControlPlane(input) {
      const prev = input.id ? await controlplanes.get(input.id) : null
      const byName = prev ? null : findControlPlane((await controlplanes.list()).rows, input.name)
      const base = prev ?? byName
      const next = base
        ? updateControlPlane(base, input as ControlPlanePatch, clock)
        : createControlPlane({ ids, clock }, input)
      await controlplanes.save(next)
      return next
    },
    async listControlPlanes() {
      return (await controlplanes.list()).rows.sort((a, b) => a.name.localeCompare(b.name))
    },
    async getControlPlane(nameOrId) {
      return findControlPlane((await controlplanes.list()).rows, nameOrId)
    },

  }

  return {
    service,
    helpers: { readRawServices, readConfigEntries, toServiceView, toConfigView },
  }
}
