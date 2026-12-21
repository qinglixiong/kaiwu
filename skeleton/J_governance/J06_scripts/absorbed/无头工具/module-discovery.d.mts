/** 目录发现器的类型投影：测试与生成/门禁共用同一份契约。 */
import type { ModuleManifest, NavSectionId, ProjectManifest } from '../kernel/domain/module.ts'

export interface DiscoveredPageFile {
  /** = pages/ 下的目录名 */
  id: string
  /** 页面导航声明相对路径 */
  decl: string
  /** 页面组件相对路径 */
  view: string
}

export interface DiscoveredPlacement {
  project: ProjectManifest
  section: NavSectionId
  module: ModuleManifest
  files: {
    module: string
    pages: DiscoveredPageFile[]
  }
}

export const MODULE_SECTIONS: string[]
export function moduleDirs(root: string, projectId: string, section: string): string[]
export function pageDirs(root: string, moduleDir: string): string[]
export function discoverModules(root: string): Promise<DiscoveredPlacement[]>
export function mountedPlacements(placements: DiscoveredPlacement[], entry: unknown): DiscoveredPlacement[]
