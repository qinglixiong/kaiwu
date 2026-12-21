/**
 * 测试用最小 DataSource 替身——项目测试不依赖地基任何具体后端（架构门禁要求）。
 * 只为测试提供 get/list/save/remove 的内存行为，领域/service 零改动即可跑。
 */
import type { DataSource, Entity, Id, ListQuery, Page, SaveOptions } from '@kernel/ports/data-source.ts'
import { ConflictError, initialVersion, nextVersion } from '@kernel/domain/consistency.ts'

export class MemSource<T extends Entity> implements DataSource<T> {
  private rows = new Map<Id, T>()

  async get(id: Id): Promise<T | null> {
    return this.rows.get(id) ?? null
  }

  async list(_query: ListQuery = {}): Promise<Page<T>> {
    return { rows: [...this.rows.values()] }
  }

  /** 与 SQL 适配器同口径：声明了 version 就自增；传 expectVersion 走比较写，不匹配抛 409 */
  async save(entity: T, options?: SaveOptions): Promise<void> {
    const versioned = entity as unknown as { version?: number }
    if (typeof versioned.version !== 'number' && options?.expectVersion === undefined) {
      this.rows.set(entity.id, entity)
      return
    }
    const existing = this.rows.get(entity.id) as unknown as { version?: number } | undefined
    if (options?.expectVersion !== undefined) {
      const current = existing?.version ?? (existing ? initialVersion() : undefined)
      if (current !== options.expectVersion) {
        throw new ConflictError(`记录已被其他写入更新（期望版本 ${options.expectVersion}，当前 ${current ?? '不存在'}）`, options.expectVersion, current ?? null)
      }
      versioned.version = nextVersion(options.expectVersion)
    } else if (existing) {
      versioned.version = nextVersion(existing.version ?? initialVersion())
    } else {
      versioned.version = initialVersion()
    }
    this.rows.set(entity.id, entity)
  }

  async remove(id: Id): Promise<void> {
    this.rows.delete(id)
  }
}
