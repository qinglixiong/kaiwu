/**
 * 用户表格视图跨设备同步域：按登录主体（viewer.actorId）隔离，storageKey 区分页面/表格。
 * 规则收敛在内核 table-view 纯模型；服务端只做归属校验、体量守卫与 upsert。
 */
import type { DataSource } from '@kernel/ports/data-source.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import {
  normalizeViewPrefs,
  type TableViewPrefs,
} from '@kernel/domain/table-view.ts'
import {
  normalizeTableViewStorageKey,
  TABLE_VIEW_PREFS_MAX_BYTES,
  TABLE_VIEW_USER_MAX,
  tableViewRecordId,
} from '../../domain/tableView.ts'
import type { UserTableViewRecord } from '../../domain/types.ts'
import type { DashboardService } from '../service.ts'

export interface ViewsServiceDeps {
  tableViews?: DataSource<UserTableViewRecord>
  clock: Clock
}

export type ViewsService = Pick<DashboardService, 'getTableViewSync' | 'saveTableViewSync'>

function normalizePrefsInput(input: unknown): TableViewPrefs {
  const prefs = normalizeViewPrefs(input)
  if (prefs.userViews.length > TABLE_VIEW_USER_MAX) {
    throw new Error(`用户视图最多保存 ${TABLE_VIEW_USER_MAX} 个，请先删除不用的视图`)
  }
  if (prefs.defaultId && prefs.defaultId.length > 120) throw new Error('默认视图标识过长')
  const defaultId = prefs.defaultId?.trim() || undefined
  const normalized: TableViewPrefs = { ...prefs, defaultId }
  if (defaultId === undefined) delete normalized.defaultId
  const bytes = new TextEncoder().encode(JSON.stringify(normalized)).length
  if (bytes > TABLE_VIEW_PREFS_MAX_BYTES) throw new Error('视图配置过大，请减少视图数量或列宽配置')
  return normalized
}

function requireOwner(ownerId: unknown): string {
  const owner = typeof ownerId === 'string' ? ownerId.trim() : ''
  if (!owner) throw new Error('缺少用户身份，无法同步个人视图')
  return owner
}

export function createViewsService(deps: ViewsServiceDeps): ViewsService {
  const { tableViews, clock } = deps
  const store = (): DataSource<UserTableViewRecord> => {
    if (!tableViews) throw new Error('视图同步存储未装配')
    return tableViews
  }

  return {
    async getTableViewSync(storageKey, ownerId) {
      const owner = requireOwner(ownerId)
      const key = normalizeTableViewStorageKey(storageKey)
      const row = await store().get(tableViewRecordId(owner, key))
      if (!row) return null
      return normalizeViewPrefs(row.prefs)
    },
    async saveTableViewSync(storageKey, prefs, ownerId) {
      const owner = requireOwner(ownerId)
      const key = normalizeTableViewStorageKey(storageKey)
      const normalized = normalizePrefsInput(prefs)
      await store().save({
        id: tableViewRecordId(owner, key),
        ownerId: owner,
        storageKey: key,
        prefs: normalized,
        updatedAt: clock.now(),
      })
      return normalized
    },
  }
}
