/**
 * 驾驶舱交付物域：专家交付物登记（引用 + 摘要）、项目/角色/类型过滤、前置链回放、终审证据判断。
 */

import type { DataSource } from '@kernel/ports/data-source.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { Clock } from '@kernel/ports/clock.ts'
import { querySource } from '@kernel/domain/query.ts'
import { createArtifact, artifactChain, releasable } from '../../domain/artifact.ts'
import type { Artifact, NewArtifact } from '../../domain/types.ts'
import type { DashboardService } from '../service.ts'

export interface ArtifactServiceDeps {
  artifacts: DataSource<Artifact>
  ids: IdGenerator
  clock: Clock
}

export type ArtifactService = Pick<DashboardService,
  'registerArtifact' | 'listArtifacts' | 'artifactChain' | 'hasAudit'>

export function createArtifactService(deps: ArtifactServiceDeps): ArtifactService {
  const { artifacts, ids, clock } = deps

  return {
    async registerArtifact(input) {
      // 引用完整性：uri 必填、终审证据包无 unverified；字段契约在地基 artifact.ts
      if (!input.uri?.trim()) throw new Error('交付物登记需要 uri（制品位置），不能只写摘要')
      if (input.role === 'final-auditor' && input.evidence?.some((e) => e.result === 'unverified')) {
        throw new Error('终审证据包不能含未验证项——跑了什么写什么，没跑写未验证但不算终审通过')
      }
      const a = createArtifact({ ids, clock }, input)
      await artifacts.save(a)
      return a
    },
    async listArtifacts(projectId, filter) {
      const filters = [{ field: 'projectId', op: 'eq' as const, value: projectId }]
      if (filter?.role) filters.push({ field: 'role', op: 'eq' as const, value: filter.role })
      if (filter?.kind) filters.push({ field: 'kind', op: 'eq' as const, value: filter.kind })
      return (await querySource(artifacts, { filters, sort: [{ field: 'createdAt', direction: 'desc' }] })).rows
    },
    async artifactChain(rootId) {
      const all = (await artifacts.list()).rows
      return artifactChain(all, rootId)
    },
    async hasAudit(projectId) {
      const all = (await artifacts.list()).rows
      return releasable(all, projectId)
    },
  }
}
