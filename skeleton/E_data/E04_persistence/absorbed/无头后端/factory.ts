/**
 * 数据后端工厂：组合根用它按 shell.config.ts 的 backends.data 选实现。
 * 业务与领域代码永远不认识这个文件——它们只认 DataSource 端口。
 * 名字与目录一一对应：memory → backends/memory/、remote → backends/remote/、local → backends/local/。
 */

import type { DataSource, Entity } from '../kernel/ports/data-source.ts'
import { MemoryDataSource } from './memory/data.ts'
import { HttpDataSource, type HttpDataSourceOptions } from './remote/data.ts'
import { IndexedDbDataSource } from './local/data.ts'

/** 浏览器侧可用的数据后端（服务端后端由 deploys/<目标> 直接实例化）。 */
export type DataSourceKind = 'memory' | 'remote' | 'local'

export function createDataSource<T extends Entity>(
  kind: DataSourceKind,
  options?: HttpDataSourceOptions | { dbName: string; store: string },
): DataSource<T> {
  switch (kind) {
    case 'memory':
      return new MemoryDataSource<T>()
    case 'remote':
      return new HttpDataSource<T>(options as HttpDataSourceOptions)
    case 'local': {
      const { dbName, store } = options as { dbName: string; store: string }
      return new IndexedDbDataSource<T>(dbName, store)
    }
    default:
      throw new Error(`未知数据后端：${String(kind)}`)
  }
}
