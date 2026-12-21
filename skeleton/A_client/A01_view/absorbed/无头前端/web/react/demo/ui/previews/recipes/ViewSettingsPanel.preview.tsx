/** 配方预览：ViewSettingsPanel。行高、字段显隐/搜索/排序、列宽与固定都在同一弹层。 */

import { useState } from 'react'
import { ViewSettingsPanel, type ViewSettingsColumn } from '../../../../ui/recipes/ViewSettingsPanel.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { Text } from '../../../../ui/components/Text.tsx'
import { DemoRow } from '../../preview-kit.tsx'

const WIDTHS = ['自动', '窄', '中', '宽', '弹性']
const INITIAL: ViewSettingsColumn[] = [
  { key: 'name', title: '品名', widthLabel: '自动', hidden: false, pinned: 'start', canMoveUp: false, canMoveDown: true },
  { key: 'spec', title: '规格', widthLabel: '中', hidden: false, pinned: null, canMoveUp: true, canMoveDown: true },
  { key: 'qty', title: '库存', widthLabel: '窄', hidden: false, pinned: null, canMoveUp: true, canMoveDown: true },
  { key: 'price', title: '单价', widthLabel: '中', hidden: false, pinned: null, canMoveUp: true, canMoveDown: true },
  { key: 'note', title: '备注', widthLabel: '弹性', hidden: true, pinned: null, canMoveUp: true, canMoveDown: false },
]

function syncEdges(columns: ViewSettingsColumn[]): ViewSettingsColumn[] {
  return columns.map((column, index) => ({
    ...column,
    canMoveUp: index > 0,
    canMoveDown: index < columns.length - 1,
  }))
}

export default function ViewSettingsPanelDemo() {
  const [open, setOpen] = useState(false)
  const [compact, setCompact] = useState(false)
  const [columns, setColumns] = useState<ViewSettingsColumn[]>(INITIAL)
  const [sortRules, setSortRules] = useState<Array<{ key: string; dir: 'asc' | 'desc' }>>([{ key: 'qty', dir: 'desc' }])
  const [groupBy, setGroupBy] = useState<string | null>(null)
  const panelSortRules = sortRules.map((rule, index) => {
    const column = columns.find((item) => item.key === rule.key)
    return {
      key: rule.key,
      title: column?.title ?? rule.key,
      dir: rule.dir,
      hidden: column?.hidden ?? true,
      canMoveUp: index > 0,
      canMoveDown: index < sortRules.length - 1,
    }
  })

  const setColumn = (key: string, patch: (column: ViewSettingsColumn) => ViewSettingsColumn) => {
    setColumns((prev) => prev.map((column) => (column.key === key ? patch(column) : column)))
  }
  const move = (from: number, to: number) => {
    setColumns((prev) => {
      if (to < 0 || to >= prev.length || from === to) return prev
      const next = [...prev]
      const [item] = next.splice(from, 1)
      next.splice(to, 0, item!)
      return syncEdges(next)
    })
  }

  return (
    <Stack gap={3}>
      <DemoRow label="点击「显示」打开视图设置">
        <ViewSettingsPanel
          columns={columns}
          compact={compact}
          onCompactChange={setCompact}
          sortRules={panelSortRules}
          onAddSort={(key) => setSortRules((prev) => (prev.some((rule) => rule.key === key) ? prev : [...prev, { key, dir: 'asc' }]))}
          onToggleSortDir={(key) => setSortRules((prev) => prev.map((rule) => (rule.key === key ? { ...rule, dir: rule.dir === 'asc' ? 'desc' : 'asc' } : rule)))}
          onMoveSort={(key, dir) => setSortRules((prev) => {
            const index = prev.findIndex((rule) => rule.key === key)
            const target = dir === 'up' ? index - 1 : index + 1
            if (index < 0 || target < 0 || target >= prev.length) return prev
            const next = [...prev]
            const [item] = next.splice(index, 1)
            next.splice(target, 0, item!)
            return next
          })}
          onRemoveSort={(key) => setSortRules((prev) => prev.filter((rule) => rule.key !== key))}
          groupBy={groupBy}
          onGroupByChange={setGroupBy}
          onToggleColumn={(key) => setColumn(key, (column) => ({ ...column, hidden: !column.hidden }))}
          onSetVisible={(keys, visible) => setColumns((prev) => prev.map((column) => (keys.includes(column.key) ? { ...column, hidden: !visible } : column)))}
          onShowAll={() => setColumns((prev) => prev.map((column) => ({ ...column, hidden: false })))}
          onMoveColumn={(key, dir) => {
            const index = columns.findIndex((column) => column.key === key)
            move(index, dir === 'up' ? index - 1 : index + 1)
          }}
          onMoveColumnTo={(fromKey, toKey) => {
            const from = columns.findIndex((column) => column.key === fromKey)
            const to = columns.findIndex((column) => column.key === toKey)
            move(from, to)
          }}
          onCyclePin={(key) => setColumn(key, (column) => ({
            ...column,
            pinned: column.pinned === 'start' ? 'end' : column.pinned === 'end' ? null : 'start',
          }))}
          onCycleWidth={(key) => setColumn(key, (column) => {
            const index = WIDTHS.indexOf(column.widthLabel)
            return { ...column, widthLabel: WIDTHS[(index + 1) % WIDTHS.length]! }
          })}
          onReset={() => {
            setCompact(false)
            setColumns(INITIAL)
            setSortRules([{ key: 'qty', dir: 'desc' }])
            setGroupBy(null)
          }}
          customized={compact || JSON.stringify(columns) !== JSON.stringify(INITIAL) || JSON.stringify(sortRules) !== JSON.stringify([{ key: 'qty', dir: 'desc' }]) || groupBy !== null}
          open={open}
          onOpenChange={setOpen}
        />
      </DemoRow>
      <Text variant="caption" tone="tertiary">
        当前：{compact ? '紧凑' : '舒适'}行高 · 已显示 {columns.filter((column) => !column.hidden).length}/{columns.length} 个字段。
      </Text>
    </Stack>
  )
}