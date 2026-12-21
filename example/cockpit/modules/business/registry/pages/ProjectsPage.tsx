/**
 * 项目表：驾驶舱的第一层（按项目分类）。
 * 所有信息都挂在项目下——先在这里选项目，再进它的方方面面（流水台账按项目过滤）。
 */

import { useMemo, useState } from 'react'
import type { DashboardService } from '../../../../shared/app/service.ts'
import type { Project } from '../../../../shared/domain/types.ts'
import { createProjectForm, projectsList } from '../../../../shared/ui/views/registry.ts'
import { FormFields, toListDefinition, useFormState } from '@frontends/web/react/renderers/view.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { ListPage } from '@frontends/web/react/ui/page-templates/ListPage.tsx'
import { Notice } from '../../../../shared/ui/shared.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { Icon } from '@frontends/web/react/ui/components/Icon.tsx'
import { useResource } from '@frontends/web/react/ui/hooks/useResource.ts'
import { confirm } from '@frontends/web/react/ui/hooks/useConfirm.tsx'
import { toast } from '@frontends/web/react/ui/components/Toast.tsx'

export const PROJECT_STORAGE_KEY = 'cockpit:project'

export function ProjectsPage({ service, refreshKey, navigate }: {
  service: DashboardService
  refreshKey: number
  navigate: (path: string) => void
}) {
  const [creating, setCreating] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [formError, setFormError] = useState('')
  /** 动作结果（归档/解除归档），与读取错误分开：读取失败不能被一次写结果覆盖掉 */
  const [notice, setNotice] = useState('')
  const form = useFormState(createProjectForm)
  const res = useResource(
    () => Promise.all([service.listProjects(), service.listArchivedProjects()]).then(([live, gone]) => ({ live, gone })),
    [service, refreshKey],
  )
  const rows = res.data?.live ?? []
  const archived = res.data?.gone ?? []
  const error = res.error || notice
  const load = res.reload

  function openLedger(projectId: string) {
    try { localStorage.setItem(PROJECT_STORAGE_KEY, projectId) } catch { /* 忽略 */ }
    navigate('/ledger')
  }

  const list = useMemo(() => {
    const base = toListDefinition(projectsList)
    const detail = base.detail && {
      ...base.detail,
      actions: (r: Project) => (
        <Button size="sm" variant="secondary" onClick={() => navigate(`/projects/${encodeURIComponent(r.id)}/config`)}>进入项目工作台</Button>
      ),
    }
    const columns = [
      ...(base.columns ?? []),
      {
        key: 'actions',
        title: '操作',
        colWidth: { preset: 'op' as const, fit: true, max: 280 },
        align: 'right' as const,
        render: (r: Project) => (
          <span className="hs-dash-cell-actions">
            <Button
              size="sm"
              variant="secondary"
              onClick={(e) => {
                e.stopPropagation()
                navigate(`/projects/${encodeURIComponent(r.id)}/config`)
              }}
            >
              工作台
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation()
                void confirm({
                  title: `归档项目「${r.name}」？`,
                  description: '归档后默认列表不再显示、运行凭证立即失效；流水与交付物全部保留，随时可解除。',
                  confirmLabel: '归档',
                  danger: true,
                }).then((ok) => {
                  if (ok) void service.archiveProject(r.id).then(load).catch((err) => setNotice(err instanceof Error ? err.message : String(err)))
                })
              }}
            >
              归档
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={(e) => {
                e.stopPropagation()
                openLedger(r.id)
              }}
            >
              流水
            </Button>
          </span>
        ),
      },
    ]
    return { ...base, columns, detail }
  }, [navigate])

  async function add() {
    setFormError('')
    if (!(form.values.name ?? '').trim()) {
      setFormError('项目名必填。')
      return
    }
    if (!(form.values.repo ?? '').trim()) {
      setFormError('仓库地址必填：跨设备的 AI 靠它 clone 仓库。')
      return
    }
    const name = form.values.name.trim()
    try {
      await service.registerProject({
        name,
        id: (form.values.id ?? '').trim() || undefined,
        summary: form.values.summary ?? '',
        repo: form.values.repo ?? '',
      })
      form.reset()
      setCreating(false)
      await load()
      toast.create({ title: `项目「${name}」已登记`, type: 'success' })
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <>
      <ListPage
        title="项目表"
        description="项目表只登记项目身份和仓库地址：标识、名称、简介、仓库地址。行操作「工作台」进入项目的工作协作与服务配置；流水按项目查看。"
        {...list}
        rows={rows}
        rowKey={(r) => r.id}
        summary={<Notice value={error} />}
        empty={
          <Empty
            icon="folder"
            title="还没有项目"
            description="先登记第一个项目：给标识、名称、简介和仓库地址，别的设备上的 AI 才能找到代码并开工。"
            action={<Button size="sm" variant="primary" onClick={() => setCreating(true)}>登记项目</Button>}
          />
        }
        actions={
          <>
            <Button size="sm" variant="ghost" onClick={() => setShowArchived(true)}>已归档{archived.length ? `（${archived.length}）` : ''}</Button>
            <Button size="sm" variant="primary" onClick={() => setCreating(true)}><Icon name="plus" size="sm" /> 登记项目</Button>
          </>
        }
      />
      <FormDialog
        open={creating}
        onOpenChange={(next) => {
          if (!next) { form.reset(); setFormError('') }
          setCreating(next)
        }}
        title={createProjectForm.title}
        description={createProjectForm.description}
        submitText={createProjectForm.submitText}
        onSubmit={() => void add()}
        error={formError}
      >
        <FormFields spec={createProjectForm} values={form.values} set={form.set} />
      </FormDialog>
      <FormDialog
        open={showArchived}
        onOpenChange={setShowArchived}
        title="已归档项目"
        description="归档 = 只读档案位：默认列表和运行面都不再认它，流水、任务、交付物一条没删。解除归档会换发一枚新运行凭证。"
        submitText="关闭"
        onSubmit={() => setShowArchived(false)}
        error={error}
      >
        {archived.length === 0 ? (
          <p className="hs-dash-muted-note">没有已归档的项目。</p>
        ) : (
          <ul className="hs-dash-kv-list">
            {archived.map((r) => (
              <li key={r.id}>
                <span>{r.name}<span className="hs-dash-muted-note">（{r.id}）</span></span>
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={() => {
                    void confirm({
                      title: `解除项目「${r.name}」的归档？`,
                      description: '会重新发一枚运行凭证，旧凭证不再有效。',
                      confirmLabel: '解除归档',
                    }).then((ok) => {
                      if (!ok) return
                      void service.restoreProject(r.id)
                        .then((p) => { setNotice(`已解除归档：${p.name}，新运行凭证 ${p.runtimeId}（只显示这一次）`) })
                        .then(load)
                        .catch((err) => setNotice(err instanceof Error ? err.message : String(err)))
                    })
                  }}
                >
                  解除归档
                </Button>
              </li>
            ))}
          </ul>
        )}
      </FormDialog>
    </>
  )
}