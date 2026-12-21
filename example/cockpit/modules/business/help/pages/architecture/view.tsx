/** 地基架构手册页面：只做路由壳，正文与交互由共用帮助视图承载。 */
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { HelpCenterRoute } from '../../../../../shared/ui/HelpCenterPage.tsx'

export default function Page(props: ModulePageProps) {
  return <HelpCenterRoute scope="architecture" {...props} />
}
