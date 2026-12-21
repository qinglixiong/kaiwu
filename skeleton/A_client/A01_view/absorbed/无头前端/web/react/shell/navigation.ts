/** 应用导航投影：由模块注册表派生，shell 不读全局配置。 */
import type { TabDef } from '../../../../kernel/domain/tabs.ts'
import { appNav, tabAt } from '../modules.ts'

export { appNav }

export function resolveAppTab(path: string): TabDef | null {
  if (path === '/') return null
  return tabAt(path)
}
