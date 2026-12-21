/**
 * 审计日志页（系统模块）：按结果筛选 + 文本搜索，展示完整事件（who/what/when/where/target/outcome）。
 * 仅拥有 audit.view 权限的账号可读；服务端仍强制校验，前端隐藏不是安全边界。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModulePageProps } from '@kernel/domain/module.ts'
import { timeText } from '@kernel/domain/format.ts'
import type { ShellRuntime } from '../../../../../shared/app/assembly.ts'
import type { AdminApi } from '../../../../../shared/app/admin.ts'
import type { AuditQuery, AuditView } from '@kernel/ports/admin.ts'
import { AuthGate, PagePanel } from '../../../../../shared/ui/AuthGate.tsx'
import { Notice } from '../../../../../shared/ui/shared.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Select } from '@frontends/web/react/ui/components/Select.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { ManagedTable } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'

const OUTCOME_OPTIONS = [
  { label: '全部结果', value: '' },
  { label: '成功', value: 'success' },
  { label: '被拒绝', value: 'denied' },
  { label: '失败', value: 'failed' },
]

const OUTCOME_LABEL: Record<string, string> = { success: '成功', denied: '拒绝', failed: '失败' }
const OUTCOME_TONE: Record<string, 'success' | 'warn' | 'danger'> = { success: 'success', denied: 'warn', failed: 'danger' }

function allowed(me: { permissions?: string[] } | null, perm: string): boolean {
  const perms = me?.permissions ?? []
  return perms.includes('*') || perms.includes(perm)
}

function AuditViewPage({ admin }: { admin: AdminApi }) {
  const [me, setMe] = useState<Awaited<ReturnType<AdminApi['me']>> | null>(null)
  const [entries, setEntries] = useState<AuditView[]>([])
  const [outcome, setOutcome] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async (filterOutcome = outcome) => {
    setError('')
    setLoading(true)
    try {
      const state = await admin.me()
      setMe(state)
      if (!state.authenticated || !allowed(state, 'audit.view')) return
      const query: AuditQuery = { limit: 200 }
      if (filterOutcome) query.outcome = filterOutcome as AuditQuery['outcome']
      setEntries(await admin.listAudit(query))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }, [admin, outcome])

  useEffect(() => { void load(outcome) }, [load, outcome])

  const columns: TableColumn<AuditView>[] = useMemo(() => [
    {
      key: 'at',
      title: '时间',
      colWidth: { preset: 'datetime' },
      render: (e) => <Text tone="secondary">{timeText(e.at)}</Text>,
    },
    {
      key: 'action',
      title: '动作',
      colWidth: { preset: 'text-md' },
      render: (e) => (
        <>
          <Text weight={500}>{e.action}</Text>
          {e.permission ? <Text variant="caption" tone="tertiary"> · {e.permission}</Text> : null}
        </>
      ),
    },
    {
      key: 'actor',
      title: '操作人',
      colWidth: { preset: 'name-md' },
      render: (e) => (
        <>
          <Text>{e.actorLabel}</Text>
          <Text variant="caption" tone="tertiary"> · {e.actorKind}{e.actorId ? ` ${e.actorId}` : ''}</Text>
        </>
      ),
    },
    {
      key: 'target',
      title: '目标 / 项目',
      colWidth: { preset: 'text-md' },
      render: (e) => (
        <>
          <Text>{e.targetType || '—'}{e.targetId ? ` · ${e.targetId}` : ''}</Text>
          <Text variant="caption" tone="tertiary"> · {e.projectId || '全局'}</Text>
        </>
      ),
    },
    {
      key: 'outcome',
      title: '结果',
      colWidth: { preset: 'tag-md' },
      render: (e) => <Badge tone={OUTCOME_TONE[e.outcome] ?? 'neutral'}>{OUTCOME_LABEL[e.outcome] ?? e.outcome}</Badge>,
    },
    {
      key: 'detail',
      title: '说明',
      muted: true,
      render: (e) => e.reason || e.summary || (e.status ? `HTTP ${e.status}` : '—'),
    },
  ], [])

  return (
    <PageShell
      title="审计日志"
      description="所有写动作、被拒绝访问与敏感读取都会留痕：谁在何时、对什么对象、做了什么、结果如何。"
      actions={<Button size="sm" variant="secondary" disabled={loading} onClick={() => void load(outcome)}>{loading ? '加载中…' : '刷新'}</Button>}
    >
      <Stack gap={3}>
        {error ? <Notice value={error} /> : null}
        {me && !allowed(me, 'audit.view') ? (
          <Notice tone="info" value="当前账号没有查看审计记录的权限（需要 audit.view）。" />
        ) : (
          <>
            <div className="hs-dash-row">
              <Select items={OUTCOME_OPTIONS} value={outcome} onValueChange={setOutcome} className="hs-select-auto" />
            </div>
            <ManagedTable
              columns={columns}
              rows={entries}
              rowKey={(e) => e.id}
              searchText={(e) => [e.action, e.actorLabel, e.actorId, e.targetType, e.targetId, e.projectId, e.permission, e.reason, e.requestId].filter(Boolean).join(' ').toLowerCase()}
              searchPlaceholder="搜索动作 / 操作人 / 目标 / 请求号"
              pageSize={30}
              minWidth={1120}
              empty={<Empty icon="data" title="还没有审计记录" description="执行写操作或触发权限拒绝后会出现在这里。" />}
            />
          </>
        )}
      </Stack>
    </PageShell>
  )
}

export default function AuditRoute({ runtime }: ModulePageProps) {
  const { admin } = runtime as ShellRuntime
  if (!admin) return <PagePanel><Text tone="secondary">未接入账户体系</Text></PagePanel>
  return (
    <AuthGate admin={admin}>
      <AuditViewPage admin={admin} />
    </AuthGate>
  )
}
