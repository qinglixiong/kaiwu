/** 页面视图：数据与内容分组页，直接复用组件中心（按路径识别当前分组）。 */
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { scenariosOf } from '@frontends/web/react/demo/ui/preview-registry.ts'
import ComponentCenterPage from '../../../../../shared/ui/ComponentCenterPage.tsx'

export default function Page({ path, navigate }: ModulePageProps) {
  return <ComponentCenterPage path={path} navigate={navigate} scenariosOf={scenariosOf} />
}