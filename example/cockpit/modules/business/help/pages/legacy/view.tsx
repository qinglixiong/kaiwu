/** 旧地址兼容：/help/<atomId> 查出作用域后进入新路径。 */
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { HelpLegacyRoute } from '../../../../../shared/ui/HelpCenterPage.tsx'

export default function Page(props: ModulePageProps) {
  return <HelpLegacyRoute {...props} />
}
