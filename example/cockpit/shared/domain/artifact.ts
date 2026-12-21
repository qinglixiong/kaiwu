/**
 * 交付物工厂：驾驶舱侧的创建/回放规则，字段仍以地基 artifact.ts 为准。
 * 不碰任何电器（内存 / HTTP / SQL 由端口注入）。
 */
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import { auditPassed, type Artifact, type NewArtifact } from '@kernel/domain/artifact.ts'

export function createArtifact(deps: { ids: IdGenerator; clock: Clock }, input: NewArtifact): Artifact {
  const at = deps.clock.now()
  return { ...input, id: deps.ids.newId(), createdAt: at, updatedAt: at }
}

/** 回放链：从指定交付物沿 refIds 向上追溯前置（深度优先，防环）。 */
export function artifactChain( all: Artifact[], rootId: string ): Artifact[] {
  const byId = new Map(all.map((a) => [a.id, a]))
  const out: Artifact[] = []
  const seen = new Set<string>()
  const visit = (id: string): void => {
    if (seen.has(id)) return
    seen.add(id)
    const a = byId.get(id)
    if (!a) return
    for (const ref of a.refIds ?? []) visit(ref)
    out.push(a)
  }
  visit(rootId)
  return out
}

/** 可放行：终审通过且对所有待人工门都留了人签字（这里只判机器侧，人签字由调用方核对）。 */
export function releasable(all: Artifact[], projectId: string): boolean {
  return all.some((a) => a.projectId === projectId && auditPassed(a))
}
