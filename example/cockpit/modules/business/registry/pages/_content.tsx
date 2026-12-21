/**
 * 信息中枢模块的页面适配：项目表 / 流水台账 / 类别表 / 交付物回放共用一个入口，按路径分发。
 * 登记中枢数据在登录门后面；未登录给提示而不是空白。
 */

import type { ModulePageProps } from '@kernel/domain/module.ts'
import type { ShellRuntime } from '../../../../shared/app/assembly.ts'
import { AuthGate, PagePanel } from '../../../../shared/ui/AuthGate.tsx'
import { CategoriesPage } from './CategoriesPage.tsx'
import { ProjectsPage } from './ProjectsPage.tsx'
import { LedgerPage } from './LedgerPage.tsx'
import { ArtifactsPage } from './ArtifactsPage.tsx'
import { ProjectConfigPage } from './ProjectConfigPage.tsx'

export default function RegistryRoute({ path, runtime, navigate }: ModulePageProps) {
  const { dashboard, admin } = runtime as ShellRuntime
  const page = path === '/artifacts'
    ? <ArtifactsPage service={dashboard} refreshKey={0} />
    : path === '/ledger-categories'
      ? <CategoriesPage service={dashboard} refreshKey={0} />
      : path === '/ledger'
        ? <LedgerPage service={dashboard} refreshKey={0} />
        : path.startsWith('/projects/') && admin
          ? <ProjectConfigPage dashboard={dashboard} admin={admin} path={path} navigate={navigate} />
          : <ProjectsPage service={dashboard} refreshKey={0} navigate={navigate} />
  return (
    <AuthGate admin={admin}>
      <PagePanel>{page}</PagePanel>
    </AuthGate>
  )
}
