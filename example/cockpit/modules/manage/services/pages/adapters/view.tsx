/**
 * 服务总览（后台管理·只读跨项目汇总）：全部项目服务按项目展示，可跳到对应项目工作台维护。
 * 所有新增、修改、停用、删除都在项目内「服务与配置」完成，避免两处都能改。
 * 适配器目录只读，来自代码即目录生成物。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModulePageProps } from '@kernel/domain/module.ts'
import type { ShellRuntime } from '../../../../../shared/app/assembly.ts'
import type { AdminApi, MeState } from '../../../../../shared/app/admin.ts'
import type { AdapterDescriptor, ServiceCapability } from '@kernel/ports/service-adapter.ts'
import type { Project, ProjectServiceView } from '../../../../../shared/domain/types.ts'
import { AuthGate, PagePanel } from '../../../../../shared/ui/AuthGate.tsx'
import { Notice } from '../../../../../shared/ui/shared.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { TabPanel, Tabs } from '@frontends/web/react/ui/components/Tabs.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { ManagedTable } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'

type CapabilityOption = { key: ServiceCapability; label: string; description: string }

function allowed(me: MeState | null, perm: string): boolean {
  const perms = me?.permissions ?? []
  return perms.includes('*') || perms.includes(perm)
}

function fmtTime(ms?: number): string {
  if (!ms) return '—'
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function ServicesOverviewView({ dashboard, admin, navigate }: { dashboard: NonNullable<ShellRuntime['dashboard']>; admin: AdminApi; navigate: (path: string) => void }) {
  const [me, setMe] = useState<MeState | null>(null)
  const [caps, setCaps] = useState<readonly CapabilityOption[]>([])
  const [adapters, setAdapters] = useState<AdapterDescriptor[]>([])
  const [services, setServices] = useState<ProjectServiceView[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [tab, setTab] = useState('services')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setError('')
    try {
      const state = await admin.me()
      setMe(state)
      if (!state.authenticated) return
      const canServices = allowed(state, 'services.view')
      const [cat, svc, proj] = await Promise.all([
        admin.listAdapters(),
        canServices ? dashboard.listAllProjectServices() : Promise.resolve([]),
        // 项目清单读不到就整体报错重试：静默给空表会让服务登记到错误的项目上
        allowed(state, 'projects.view') ? dashboard.listProjects() : Promise.resolve([]),
      ])
      setCaps(cat.capabilities as readonly CapabilityOption[])
      setAdapters(cat.adapters)
      setServices(svc)
      setProjects(proj)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [admin, dashboard])

  useEffect(() => { void load() }, [load])

  const capLabel = (key: string) => caps.find((c) => c.key === key)?.label ?? key
  const adapterLabel = (key?: string) => adapters.find((a) => a.key === key)?.name ?? (key || '—')
  const projectLabel = (projectId: string) => projects.find((p) => p.id === projectId)?.name ?? projectId

  const serviceColumns: TableColumn<ProjectServiceView>[] = useMemo(() => [
    { key: 'project', title: '所属项目', colWidth: { preset: 'name-sm' }, render: (s) => <Text weight={500}>{projectLabel(s.projectId)}</Text> },
    { key: 'name', title: '服务名称', colWidth: { preset: 'name-md' }, render: (s) => (
      <>
        <Text weight={500}>{s.name}</Text>
        {s.note ? <Text variant="caption" tone="tertiary"> · {s.note}</Text> : null}
      </>
    ) },
    { key: 'kind', title: '能力', colWidth: { preset: 'tag-md' }, render: (s) => <Badge tone="neutral">{capLabel(s.kind)}</Badge> },
    { key: 'adapter', title: '适配器', colWidth: { preset: 'name-sm' }, muted: true, render: (s) => adapterLabel(s.adapter) },
    { key: 'status', title: '状态', colWidth: { preset: 'tag-sm' }, render: (s) => <Badge tone={s.status === 'enabled' ? 'success' : 'neutral'}>{s.status === 'enabled' ? '启用' : '停用'}</Badge> },
    { key: 'secret', title: '凭据', colWidth: { preset: 'tag-sm' }, render: (s) => <Badge tone={s.hasSecret ? 'success' : 'neutral'}>{s.hasSecret ? '已填' : '未填'}</Badge> },
    { key: 'refs', title: '被引用', colWidth: { preset: 'text-sm' }, render: (s) => s.referenceKeys.length ? s.referenceKeys.join('、') : '—' },
    { key: 'updatedAt', title: '更新时间', colWidth: { preset: 'datetime' }, muted: true, render: (s) => fmtTime(s.updatedAt) },
    { key: 'actions', title: '操作', colWidth: { preset: 'op' }, align: 'right', render: (s) => (
      <Button size="sm" variant="ghost" onClick={() => navigate(`/projects/${encodeURIComponent(s.projectId)}/config`)}>去项目</Button>
    ) },
  ], [adapters, caps, projects, navigate])

  const adapterColumns: TableColumn<AdapterDescriptor>[] = [
    { key: 'name', title: '适配器', colWidth: { preset: 'name-md' }, render: (a) => (
      <>
        <Text weight={500}>{a.name}</Text>
        <Text variant="caption" tone="tertiary"> · {a.key}</Text>
      </>
    ) },
    { key: 'capability', title: '能力', colWidth: { preset: 'tag-md' }, render: (a) => <Badge tone="neutral">{capLabel(a.capability)}</Badge> },
    { key: 'desc', title: '说明', colWidth: { preset: 'text-lg' }, muted: true, render: (a) => a.description || '—' },
    { key: 'fields', title: '配置字段', colWidth: { preset: 'elastic', min: 200 }, muted: true, render: (a) => a.fields.map((f) => `${f.label}${f.required ? '*' : ''}`).join('、') || '—' },
  ]

  return (
    <PageShell
      title="服务总览"
      description="跨项目只读查看全部项目服务与适配器目录。项目服务属于各自项目；新增、修改、停用、删除请进入对应项目工作台的「服务与配置」。"
    >
      <Stack gap={3}>
        {error ? <Notice value={error} /> : null}
        <Tabs
          value={tab}
          onValueChange={setTab}
          items={[
            { value: 'services', label: `全部项目服务 · ${services.length}` },
            { value: 'catalog', label: `适配器目录 · ${adapters.length}` },
          ]}
        >
          <TabPanel value="services">
            <ManagedTable
              columns={serviceColumns}
              rows={services}
              rowKey={(s) => s.id}
              searchText={(s) => [projectLabel(s.projectId), s.name, s.kind, s.adapter, s.note, s.status, ...s.referenceKeys].filter(Boolean).join(' ').toLowerCase()}
              searchPlaceholder="搜索项目 / 服务 / 能力"
              pageSize={20}
              minWidth={1040}
              empty={<Empty icon="plug" title="还没有项目服务" description="进入任意项目工作台的「服务与配置」登记服务与凭据。" />}
            />
          </TabPanel>
          <TabPanel value="catalog">
            <ManagedTable
              columns={adapterColumns}
              rows={adapters}
              rowKey={(a) => a.key}
              searchText={(a) => [a.name, a.key, a.capability, a.description].filter(Boolean).join(' ').toLowerCase()}
              searchPlaceholder="搜索适配器 / 能力"
              pageSize={20}
              minWidth={880}
              empty={<Empty icon="plug" title="代码目录里还没有适配器" description="适配器来自代码即目录生成物，不在数据库里手工维护。" />}
            />
          </TabPanel>
        </Tabs>
      </Stack>
    </PageShell>
  )
}

export default function AdaptersRoute({ runtime, navigate }: ModulePageProps) {
  const { admin, dashboard } = runtime as ShellRuntime
  if (!admin || !dashboard) return <PagePanel><Text tone="secondary">未接入账户体系</Text></PagePanel>
  return (
    <AuthGate admin={admin}>
      <PagePanel>
        <ServicesOverviewView dashboard={dashboard} admin={admin} navigate={navigate} />
      </PagePanel>
    </AuthGate>
  )
}