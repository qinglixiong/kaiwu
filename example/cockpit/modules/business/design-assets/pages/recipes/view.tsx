/** 页面视图：组合配方分组页与配方详情，复用组件中心（按路径识别当前分组/配方）。 */
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { recipeScenariosOf, scenariosOf } from '@frontends/web/react/demo/ui/preview-registry.ts'
import ComponentCenterPage from '../../../../../shared/ui/ComponentCenterPage.tsx'

export default function Page({ path, navigate }: ModulePageProps) {
  return (
    <ComponentCenterPage
      path={path}
      navigate={navigate}
      scenariosOf={scenariosOf}
      recipeScenariosOf={recipeScenariosOf}
    />
  )
}
