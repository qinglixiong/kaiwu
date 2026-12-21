/** 配方预览：EntityPage。声明式列表 + 新建/编辑弹层 + 行动作 + 删除确认。 */

import { useState } from 'react'
import { EntityPage } from '../../../../ui/recipes/EntityPage.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import type { EntityPageSpec } from '../../../../../../../kernel/domain/entity-page.ts'

interface MaterialRow {
  id: string
  name: string
  category: string
  qty: number
}

const INITIAL: MaterialRow[] = [
  { id: 'm1', name: '伟星 PPR 管', category: '管材', qty: 120 },
  { id: 'm2', name: '日丰 PPR 管', category: '管材', qty: 80 },
  { id: 'm3', name: '公牛插座', category: '电气', qty: 200 },
]

const FORM_FIELDS = [
  { name: 'name', label: '品名', placeholder: '输入物料名称' },
  { name: 'category', label: '类别', kind: 'select' as const, options: [{ label: '管材', value: '管材' }, { label: '电气', value: '电气' }], defaultValue: '管材' },
  { name: 'qty', label: '库存', kind: 'number' as const, defaultValue: '0' },
]

const SPEC: EntityPageSpec<MaterialRow> = {
  title: '物料台账',
  description: '一页配齐列表、新建/编辑弹层、行动作与删除确认；产品事实全在 EntityPageSpec。',
  list: {
    columns: [
      { key: 'name', title: '品名', value: (row) => row.name, sortable: true },
      {
        key: 'category',
        title: '类别',
        value: (row) => row.category,
        tone: (row) => (row.category === '管材' ? 'brand' : 'neutral'),
      },
      { key: 'qty', title: '库存', value: (row) => row.qty, align: 'right', mono: true, semantic: 'amount', sortable: true },
    ],
    search: [(row) => row.name, (row) => row.category],
    searchPlaceholder: '搜索品名或类别',
    pageSize: 5,
    emptyText: '还没有物料，先登记一条',
  },
  forms: {
    create: { title: '登记物料', submitText: '登记', fields: [{ ...FORM_FIELDS[0]!, label: '品名', placeholder: '输入物料名称' }, FORM_FIELDS[1]!, FORM_FIELDS[2]!] },
    edit: { title: '编辑物料', submitText: '保存', fields: [FORM_FIELDS[0]!, FORM_FIELDS[1]!, FORM_FIELDS[2]!] },
  },
  actions: {
    createLabel: '登记物料',
    editLabel: '编辑',
    removeLabel: '删除',
    row: [{
      id: 'restock',
      label: '补货',
      denyReason: (row) => (row.qty > 150 ? '库存充足，无需补货' : null),
    }],
  },
}

export default function EntityPageDemo() {
  const [rows, setRows] = useState<MaterialRow[]>(INITIAL)
  const [seq, setSeq] = useState(1)
  const parse = (values: Record<string, string>) => ({
    name: values.name?.trim() || '未命名物料',
    category: values.category || '管材',
    qty: Math.max(0, Number(values.qty) || 0),
  })
  const spec: EntityPageSpec<MaterialRow> = {
    ...SPEC,
    actions: {
      ...SPEC.actions,
      row: [{
        id: 'restock',
        label: '补货',
        denyReason: (row) => (row.qty > 150 ? '库存充足，无需补货' : null),
      }],
    },
  }
  return (
    <EntityPage
      headingLevel={2}
      spec={spec}
      rows={rows}
      rowKey={(row) => row.id}
      onCreate={async (values) => {
        await new Promise((resolve) => setTimeout(resolve, 120))
        const next = parse(values)
        setSeq((value) => value + 1)
        setRows((prev) => [{ id: `new-${seq}`, ...next }, ...prev])
        toast.create({ title: `已登记 ${next.name}`, type: 'success' })
      }}
      onUpdate={async (row, values) => {
        await new Promise((resolve) => setTimeout(resolve, 120))
        const next = parse(values)
        setRows((prev) => prev.map((item) => (item.id === row.id ? { ...item, ...next } : item)))
        toast.create({ title: `已保存 ${next.name}`, type: 'success' })
      }}
      onRemove={async (row) => {
        await new Promise((resolve) => setTimeout(resolve, 120))
        setRows((prev) => prev.filter((item) => item.id !== row.id))
        toast.create({ title: `已删除 ${row.name}`, type: 'info' })
      }}
      onRowAction={(id, row) => toast.create({ title: `${id === 'restock' ? '补货' : id}：${row.name}`, type: 'info' })}
    />
  )
}