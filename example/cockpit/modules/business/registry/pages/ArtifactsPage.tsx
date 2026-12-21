/**
 * 交付物回放页：黑板「制品区」的界面（规则 §20 R18）。
 * 按项目列专家交付物，点一条沿 refIds 回放上游链；终审证据包显示判定。
 * 页面只声明布局与数据，样式走组件/令牌，不内联视觉。
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DashboardService } from '../../../../shared/app/service.ts'
import type { Artifact } from '../../../../shared/domain/types.ts'
import { Notice } from '../../../../shared/ui/shared.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Icon } from '@frontends/web/react/ui/components/Icon.tsx'
import { Sheet } from '@frontends/web/react/ui/components/Sheet.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { ListPage } from '@frontends/web/react/ui/page-templates/ListPage.tsx'

const verdictText: Record<string, string> = { passed: '通过', rejected: '驳回', unverified: '未验证' }
const verdictTone = (v?: string): 'success' | 'danger' | 'warn' | 'neutral' =>
  v === 'passed' ? 'success' : v === 'rejected' ? 'danger' : v === 'unverified' ? 'warn' : 'neutral'

export function ArtifactsPage({ service, projectId, refreshKey }: { service: DashboardService; projectId?: string; refreshKey: number }) {
  const [rows, setRows] = useState<Artifact[]>([])
  const [error, setError] = useState('')
  const [chainFor, setChainFor] = useState<Artifact | null>(null)
  const [chain, setChain] = useState<Artifact[]>([])
  const [chainLoading, setChainLoading] = useState(false)

  const load = useCallback(async () => {
    setError('')
    try {
      const id = projectId ?? (await service.listProjects())[0]?.id
      if (!id) { setRows([]); setError('还没有项目，登记项目后才能查看交付物。'); return }
      setRows(await service.listArtifacts(id))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [service, projectId])
  useEffect(() => { void load() }, [load, refreshKey])

  async function replay(a: Artifact) {
    setError('')
    setChainFor(a)
    setChain([])
    setChainLoading(true)
    try {
      setChain(await service.artifactChain(a.id))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setChainLoading(false)
    }
  }

  const columns: TableColumn<Artifact>[] = useMemo(() => [
    { key: 'role', title: '角色', colWidth: { preset: 'name-sm', fit: true }, render: (a) => <Text weight={500}>{a.role}</Text> },
    { key: 'kind', title: '类型', colWidth: { preset: 'tag-md' }, muted: true, render: (a) => a.kind },
    { key: 'summary', title: '摘要', render: (a) => <Text tone="secondary">{a.summary}</Text> },
    {
      key: 'verdict',
      title: '判定',
      colWidth: { preset: 'tag-md' },
      align: 'center',
      render: (a) => <Badge tone={verdictTone(a.verdict)}>{a.verdict ? verdictText[a.verdict] ?? a.verdict : '—'}</Badge>,
    },
    {
      key: 'uri',
      title: '来源',
      colWidth: { preset: 'text-lg' },
      muted: true,
      render: (a) => <Text variant="code">{a.uri}{a.commit ? ` @ ${a.commit}` : ''}</Text>,
    },
    {
      key: 'actions',
      title: '',
      colWidth: { preset: 'op' },
      align: 'right',
      render: (a) => <Button size="sm" variant="ghost" onClick={() => void replay(a)}>回放</Button>,
    },
  ], [service])

  return (
    <>
      <ListPage
        title="交付物回放"
        description="查看专家角色产出的交付物与终审判定；点「回放」沿来源链还原它是怎么做出来的。"
        columns={columns}
        searchText={(a) => [a.role, a.kind, a.summary, a.uri, a.commit, a.verdict].filter(Boolean).join(' ')}
        searchPlaceholder="搜索角色 / 摘要 / 来源"
        pageSize={20}
        minWidth={960}
        viewOptions
        exportCsv={{ filename: 'artifacts.csv' }}
        rows={rows}
        rowKey={(a) => a.id}
        summary={error ? <Notice value={error} /> : undefined}
        empty={
          <Empty
            icon="package"
            title="还没有交付物"
            description="专家角色产出后，会登记在这里；之后可以沿回放链查看它的来源。"
          />
        }
        actions={<Button size="sm" variant="secondary" onClick={() => void load()}><Icon name="refresh-cw" size="sm" /> 刷新</Button>}
      />

      <Sheet
        open={chainFor !== null}
        onOpenChange={(open) => { if (!open) { setChainFor(null); setChain([]) } }}
        title={chainFor ? `回放链 · ${chainFor.role}` : '回放链'}
        footer={<Button size="sm" variant="secondary" onClick={() => { setChainFor(null); setChain([]) }}>关闭</Button>}
      >
        {chainLoading ? (
          <Empty title="正在读取回放链…" />
        ) : (
          <Stack gap={3}>
            {chainFor ? <Text variant="caption" tone="tertiary" as="p">源头 → 当前，共 {chain.length} 条</Text> : null}
            {chain.length === 0 ? (
              <Empty icon="inbox" title="没有回放记录" />
            ) : (
              <div className="hs-dash-chain">
                {chain.map((a) => (
                  <div key={a.id} className="hs-dash-chain-item">
                    <div className="hs-dash-chain-meta">
                      <Text weight={500}>{a.role}</Text>
                      <Badge tone="neutral">{a.kind}</Badge>
                      <Badge tone={verdictTone(a.verdict)}>{a.verdict ? verdictText[a.verdict] ?? a.verdict : '—'}</Badge>
                    </div>
                    <Text tone="secondary">{a.summary}</Text>
                    <Text variant="code" className="hs-dash-wrap">{a.uri}{a.commit ? ` @ ${a.commit}` : ''}</Text>
                  </div>
                ))}
              </div>
            )}
          </Stack>
        )}
      </Sheet>
    </>
  )
}
