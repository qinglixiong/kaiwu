/**
 * 类别表：AI 协作的入口与写入护栏的登记面（005 v2）。
 * 说明必填（协作契约）；清理规则按类别绑定，随时可绑可解绑；手动清扫兜底 days 规则。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DashboardService } from '../../../../shared/app/service.ts'
import type { LedgerCategoryView } from '../../../../shared/domain/types.ts'
import { addCategoryForm, categoriesList, ruleText } from '../../../../shared/ui/views/registry.ts'
import { FormFields, toColumns, toListDefinition, useFormState } from '@frontends/web/react/renderers/view.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Select } from '@frontends/web/react/ui/components/Select.tsx'
import { Empty } from '@frontends/web/react/ui/components/Empty.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { ListPage } from '@frontends/web/react/ui/page-templates/ListPage.tsx'
import { Field, Notice } from '../../../../shared/ui/shared.tsx'
import { toast } from '@frontends/web/react/ui/components/Toast.tsx'

export function CategoriesPage({ service, refreshKey }: { service: DashboardService; refreshKey: number }) {
  const [rows, setRows] = useState<LedgerCategoryView[]>([])
  const [adding, setAdding] = useState(false)
  const [ruleFor, setRuleFor] = useState<LedgerCategoryView | null>(null)
  const [ruleKind, setRuleKind] = useState<'count' | 'days' | 'none'>('count')
  const [ruleValue, setRuleValue] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [formError, setFormError] = useState('')
  const [ruleError, setRuleError] = useState('')
  const form = useFormState(addCategoryForm)

  const loadRows = useCallback(async () => {
    try {
      setRows(await service.listLedgerCategories())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [service, refreshKey])

  useEffect(() => { void loadRows() }, [loadRows])

  async function add() {
    setFormError('')
    const name = (form.values.name ?? '').trim()
    try {
      await service.addLedgerCategory(name, form.values.description ?? '')
      form.reset()
      setAdding(false)
      await loadRows()
      toast.create({ title: `类别「${name}」已登记`, type: 'success' })
    } catch (e) {
      setFormError(e instanceof Error ? e.message : String(e))
    }
  }

  function openRule(c: LedgerCategoryView) {
    setRuleFor(c)
    setRuleKind(c.rule?.kind ?? 'count')
    setRuleValue(c.rule ? String(c.rule.value) : '')
    setRuleError('')
  }

  async function saveRule() {
    if (!ruleFor) return
    setRuleError('')
    if (ruleKind !== 'none' && !(Number(ruleValue) > 0)) {
      setRuleError('保留量要大于 0（按条数或按天数）')
      return
    }
    try {
      const rule = ruleKind === 'none' ? null : { kind: ruleKind, value: Number(ruleValue) }
      const next = await service.setLedgerRule(ruleFor.name, rule)
      setRuleFor(null)
      setNotice(`已更新"${next.name}"的清理规则：${ruleText(next.rule)}`)
      await loadRows()
    } catch (e) {
      setRuleError(e instanceof Error ? e.message : String(e))
    }
  }

  async function sweep() {
    setError('')
    try {
      const r = await service.sweepLedger()
      setNotice(r.removed > 0 ? `清扫完成：清掉 ${r.removed} 条过期流水` : '清扫完成：没有需要清理的流水')
      await loadRows()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  // 列/卡片/详情来自 shared/ui/views 声明；行尾"规则"是带交互的控件，只能留在页面接线。
  const columns: TableColumn<LedgerCategoryView>[] = [
    ...toColumns(categoriesList.columns),
    {
      key: 'actions',
      title: '',
      colWidth: { preset: 'op' },
      align: 'right',
      render: (c: LedgerCategoryView) => (
        <span className="hs-dash-cell-actions">
          <Button size="sm" variant="ghost" onClick={() => openRule(c)}>规则</Button>
        </span>
      ),
    },
  ]

  const list = useMemo(() => toListDefinition(categoriesList), [])

  return (
    <>
      <ListPage
        title="类别表"
        description="类别规定流水能记什么、每类存什么。写入前先在这里登记类别；未知类别会被程序拦截。"
        {...list}
        columns={columns}
        rows={rows}
        rowKey={(c) => c.id}
        summary={<><Notice value={error} /><Notice tone="success" value={notice} /></>}
        empty={
          <Empty
            icon="list"
            title="还没有登记类别"
            description="先登记第一个类别并写清说明，之后才能按它登记流水。"
            action={<Button size="sm" variant="primary" onClick={() => setAdding(true)}>登记类别</Button>}
          />
        }
        actions={
          <>
            <Button size="sm" variant="primary" onClick={() => setAdding(true)}>登记类别</Button>
            <Button size="sm" onClick={() => void sweep()}>手动清扫</Button>
          </>
        }
      />
      <FormDialog
        open={adding}
        onOpenChange={(next) => {
          if (!next) {
            form.reset()
            setFormError('')
          }
          setAdding(next)
        }}
        title={addCategoryForm.title}
        description={addCategoryForm.description}
        submitText={addCategoryForm.submitText}
        onSubmit={() => void add()}
        error={formError}
      >
        <FormFields spec={addCategoryForm} values={form.values} set={form.set} />
      </FormDialog>
      <FormDialog
        open={!!ruleFor}
        onOpenChange={(next) => {
          if (!next) {
            setRuleFor(null)
            setRuleError('')
          }
        }}
        title={`清理规则 · ${ruleFor?.name ?? ''}`}
        description="规则是数据，随时可绑可解绑；写入时惰性清理只清本类，手动清扫兜底按天规则。"
        submitText="保存规则"
        onSubmit={() => void saveRule()}
        error={ruleError}
      >
        <Select
          items={[
            { label: '只留最近 N 条', value: 'count' },
            { label: '只留最近 N 天', value: 'days' },
            { label: '永久保留（解绑）', value: 'none' },
          ]}
          value={ruleKind}
          onValueChange={(v) => setRuleKind(v as 'count' | 'days' | 'none')}
          className="hs-select-auto"
        />
        {ruleKind !== 'none' && <Field label="保留量 N" value={ruleValue} onChange={setRuleValue} type="number" full />}
      </FormDialog>
    </>
  )
}
