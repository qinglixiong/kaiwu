/** 页面视图：只做路由壳，把地基预览注册表注入产品页（组件中心不直接依赖 demo）。 */
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { scenariosOf } from '@frontends/web/react/demo/ui/preview-registry.ts'
import ComponentCenterPage from '../../../../../shared/ui/ComponentCenterPage.tsx'

export default function Page({ path, navigate }: ModulePageProps) {
  return <ComponentCenterPage path={path} navigate={navigate} scenariosOf={scenariosOf} />
}
