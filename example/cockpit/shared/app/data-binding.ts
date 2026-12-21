/**
 * 驾驶舱数据绑定：项目实体 → 集合/表名的唯一映射。
 * 地基适配器只接集合名；业务语义住这里。
 */
export const COCKPIT_COLLECTIONS = {
  projects: 'projects',
  tasks: 'tasks',
  leases: 'leases',
  decisions: 'decisions',
  statuses: 'statuses',
  workspaces: 'workspaces',
  logs: 'logs',
  services: 'services',
  configs: 'configs',
  progress: 'progress',
  credentials: 'credentials',
  helpdocs: 'helpdocs',
  helpAtoms: 'help_atoms',
  controlplanes: 'controlplanes',
  runtimeIds: 'runtime_ids',
} as const

export type CockpitCollection = keyof typeof COCKPIT_COLLECTIONS

export function collectionOf(name: CockpitCollection): string {
  return COCKPIT_COLLECTIONS[name]
}
