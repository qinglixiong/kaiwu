/** Turso DataSource：Hrana HTTP 执行器 + JSON 行 DataSource 的薄绑定。 */
import type { Entity } from '../../kernel/ports/data-source.ts'
import { JsonSqlDataSource } from '../sql/json-data.ts'
import { createTursoSql } from './http.ts'

export class TursoDataSource<T extends Entity> extends JsonSqlDataSource<T> {
  constructor(deps: { url: string; token: string; table: string; fetch?: typeof fetch }) {
    super({ query: createTursoSql(deps), table: deps.table })
  }
}
