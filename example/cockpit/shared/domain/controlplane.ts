/** 控制面登记：纯逻辑，零 IO。驾驶舱只登记通用控制面是什么、在哪、哪个版本，不保存其内容。 */
import type { Clock } from '@kernel/ports/clock.ts'
import type { IdGenerator } from '@kernel/ports/id.ts'
import type { ControlPlane } from './types.ts'

export type ControlPlaneStatus = 'active' | 'deprecated'

export interface NewControlPlaneInput {
  name: string
  repo: string
  version: string
  entry: string
  status?: ControlPlaneStatus
  description?: string
}

export interface ControlPlanePatch extends Partial<NewControlPlaneInput> {}

/** 建登记：名字、仓库、版本、入口都必须给出，避免新环境拿到半截信息。 */
export function createControlPlane(
  deps: { ids: IdGenerator; clock: Clock },
  input: NewControlPlaneInput,
): ControlPlane {
  const name = input.name?.trim()
  const repo = input.repo?.trim()
  const version = input.version?.trim()
  const entry = input.entry?.trim()
  if (!name) throw new Error('控制面名称不能为空')
  if (!repo) throw new Error('控制面仓库地址不能为空')
  if (!version) throw new Error('控制面版本不能为空')
  if (!entry) throw new Error('控制面入口不能为空')
  return {
    id: deps.ids.newId(),
    name, repo, version, entry,
    status: input.status ?? 'active',
    description: input.description?.trim() ?? '',
    updatedAt: deps.clock.now(),
  }
}

/** 更新登记：换仓库/版本/入口即刷新时间；状态只认 active / deprecated。 */
export function updateControlPlane(
  prev: ControlPlane,
  patch: ControlPlanePatch,
  clock: Clock,
): ControlPlane {
  const status = patch.status === undefined ? prev.status : patch.status
  if (status !== 'active' && status !== 'deprecated') throw new Error('控制面状态只能是 active / deprecated')
  return {
    ...prev,
    name: patch.name?.trim() ?? prev.name,
    repo: patch.repo?.trim() ?? prev.repo,
    version: patch.version?.trim() ?? prev.version,
    entry: patch.entry?.trim() ?? prev.entry,
    status,
    description: patch.description === undefined ? prev.description : patch.description.trim(),
    updatedAt: clock.now(),
  }
}

/** 按名字或 id 找登记：新环境只知道名字时也能取到。 */
export function findControlPlane(all: readonly ControlPlane[], nameOrId: string): ControlPlane | null {
  const key = nameOrId.trim()
  return all.find((c) => c.name === key || c.id === key) ?? null
}
