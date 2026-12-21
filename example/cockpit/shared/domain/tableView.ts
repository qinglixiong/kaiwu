/** 用户视图同步的纯规则：存储键与行 id 归一（零 IO）。 */

export const TABLE_VIEW_KEY_MAX = 200
export const TABLE_VIEW_PREFS_MAX_BYTES = 256 * 1024
export const TABLE_VIEW_USER_MAX = 50

/** ownerId + storageKey → 单行主键（编码后避免路径冒号/斜杠造成 KV 键冲突） */
export function tableViewRecordId(ownerId: string, storageKey: string): string {
  return `tv:${encodeURIComponent(ownerId)}:${encodeURIComponent(storageKey)}`
}

export function normalizeTableViewStorageKey(raw: unknown): string {
  const key = typeof raw === 'string' ? raw.trim() : ''
  if (!key) throw new Error('视图存储键不能为空')
  if (key.length > TABLE_VIEW_KEY_MAX) throw new Error(`视图存储键过长（最多 ${TABLE_VIEW_KEY_MAX} 字符）`)
  return key
}
