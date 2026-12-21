/**
 * Id 端口：业务只依赖"拿到合法 ID"，具体算法（ULID/nanoid/uuid）藏在适配器。
 */

import type { Id } from './data-source.ts'

export interface IdGenerator {
  newId(): Id
}
