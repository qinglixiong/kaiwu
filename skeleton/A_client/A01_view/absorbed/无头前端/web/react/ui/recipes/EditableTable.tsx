/**
 * 配方 EditableTable：把「格内编辑」作为独立能力叠在纯展示 Table 之上。
 *
 * 两种场景（能力表见 kernel/domain/table-scenario.ts）：
 *   - scenario="quick-edit"：原子快改——点格即改、提交即落业务（onCellCommit 或列 edit.onApply），
 *     支持 confirm 确认层（原值 → 新值 + 影响范围 + 校验）；非编辑格仍点行进详情。
 *   - scenario="entry"：连续录入——单击选中、Enter/F2/直接键入开始编辑；Tab/Enter 提交进本地草稿并跳格；
 *     页尾常驻「未保存 N 项 · 放弃 / 保存」，保存成功才清草稿；录入态不触发行详情。
 *
 * 基础件 Table 不含任何编辑逻辑；这里通过 columns.render（格内输入）与 cellProps（roving tabindex / 选中）
 * 两个插槽叠加，展示型页面零成本。
 */

import { useMemo, useRef, useState, type ReactNode } from 'react'
import { normalizeSort, sortRows, type SortRule, type SortState } from '../../../../../kernel/domain/table-model.ts'
import { parseGateValue } from '../../../../../kernel/domain/cell-spec.ts'
import {
  applyRowDrafts,
  scenarioCapabilities,
  type CellCommitChange,
  type CellCommitResult,
} from '../../../../../kernel/domain/table-scenario.ts'
import { Table, type TableColumn, type TableProps } from '../components/Table.tsx'
import { Button } from '../components/Button.tsx'
import { Dialog } from '../components/Dialog.tsx'
import { Input } from '../components/Input.tsx'
import { Select } from '../components/Select.tsx'
import { Stack } from '../components/Stack.tsx'
import { Text } from '../components/Text.tsx'
import { useCellGrid, type EditableScenario, type GridColumn } from '../hooks/useCellGrid.ts'
import '../managed-table.css'

export type EditableTableScenario = EditableScenario

export interface EditableTableProps<R> extends TableProps<R> {
  /** 编辑场景：quick-edit（默认，提交即落业务）/ entry（草稿 + 显式保存） */
  scenario?: EditableTableScenario
  /** quick-edit 的提交回调：返回 {ok:false,error} 或抛错 → 留在编辑态显示错误；缺省退回列 edit.onApply */
  onCellCommit?: (change: CellCommitChange<R>) => CellCommitResult | void | Promise<CellCommitResult | void>
  /** entry 的保存回调：把草稿清单一次性提交；成功清草稿，失败保留草稿并显示错误 */
  onSaveDraft?: (changes: CellCommitChange<R>[]) => CellCommitResult | void | Promise<CellCommitResult | void>
}

export function EditableTable<R>({
  scenario = 'quick-edit',
  columns,
  rows,
  rowKey,
  sort,
  onSortChange,
  defaultSort,
  manualSort = false,
  onRowClick,
  onCellCommit,
  onSaveDraft,
  footer,
  className,
  ...rest
}: EditableTableProps<R>) {
  const caps = scenarioCapabilities(scenario)
  const rootRef = useRef<HTMLDivElement>(null)
  const [innerSort, setInnerSort] = useState<SortState>(() => normalizeSort(defaultSort))
  const effectiveSort = normalizeSort(sort !== undefined ? sort : innerSort)

  const sorted = useMemo(() => {
    if (manualSort) return [...rows]
    const accessor = (row: R, key: string) => {
      const column = columns.find((item) => item.key === key)
      return column?.sortValue ? column.sortValue(row) : (row as Record<string, unknown>)[key]
    }
    return sortRows(rows, effectiveSort, accessor)
  }, [rows, effectiveSort, columns, manualSort])

  const grid = useCellGrid<R>({
    rootRef,
    rows: sorted,
    columns: columns as readonly GridColumn<R>[],
    rowKey,
    scenario,
    onCommit: onCellCommit,
    onSaveDraft,
    onOpenRow: caps.rowClickOpensDetail ? onRowClick : undefined,
  })

  const displayRows = useMemo(() => applyRowDrafts(sorted, rowKey, grid.drafts), [sorted, rowKey, grid.drafts])

  const displayColumns = useMemo<TableColumn<R>[]>(() => columns.map((column, colIndex) => {
    const edit = column.edit
    if (!edit || edit.entry === 'none') return column
    const rawRender = column.render
    return {
      ...column,
      render: (row: R, rowIndex: number) => {
        const editing = grid.mode === 'inline' && grid.active?.row === rowIndex && grid.active?.col === colIndex
        if (editing) {
          return (
            <Input
              inputSize="sm"
              className="hs-table-cell-input"
              value={grid.draft}
              invalid={Boolean(grid.error)}
              disabled={grid.pending}
              aria-label={`编辑 ${typeof column.title === 'string' ? column.title : column.key}`}
              title={grid.error ?? undefined}
              onChange={(event) => grid.setDraft(event.target.value)}
            />
          )
        }
        return rawRender ? rawRender(row, rowIndex) : String((row as Record<string, unknown>)[column.key] ?? '')
      },
    }
  }), [columns, grid.mode, grid.active, grid.draft, grid.error, grid.pending, grid.setDraft])

  const handleSort = (next: SortRule[]) => {
    const normalized = normalizeSort(next)
    if (onSortChange) onSortChange(normalized)
    else setInnerSort(normalized)
  }

  const gate = grid.gate
  const gateNext = gate ? parseGateValue(gate.gate, grid.draft, gate.row) : undefined
  const gateBullets = gate?.gate?.bullets ? gate.gate.bullets(gate.row, gateNext) : []
  const gateTitle = gate
    ? (typeof gate.gate?.title === 'function' ? gate.gate.title(gate.row) : gate.gate?.title ?? `修改「${typeof gate.column.title === 'string' ? gate.column.title : gate.column.key}」`)
    : ''

  const draftBar: ReactNode = caps.draftBar ? (
    <div className="hs-editable-bar">
      <Text variant="caption" tone={grid.saveError ? 'danger' : 'tertiary'} className="hs-editable-status">
        {grid.saveError ?? (grid.unsaved > 0 ? `未保存 ${grid.unsaved} 项` : '没有未保存的改动')}
      </Text>
      <Stack direction="row" gap={2} align="center">
        <Button size="sm" variant="secondary" disabled={grid.pending || grid.unsaved === 0} onClick={grid.discardDraft}>放弃</Button>
        <Button size="sm" variant="primary" disabled={grid.pending || grid.unsaved === 0} onClick={() => void grid.saveDraft()}>
          {grid.pending ? '保存中…' : '保存'}
        </Button>
      </Stack>
    </div>
  ) : null

  const footerNode = draftBar && footer
    ? <div className="hs-editable-footers">{draftBar}{footer}</div>
    : draftBar ?? footer

  return (
    <div className="hs-editable" ref={rootRef} {...grid.rootProps}>
      <Table
        {...rest}
        columns={displayColumns}
        rows={displayRows}
        rowKey={rowKey}
        sort={effectiveSort}
        onSortChange={handleSort}
        manualSort
        onRowClick={caps.rowClickOpensDetail ? onRowClick : undefined}
        cellProps={(row, column, rowIndex, colIndex) => grid.cellProps(rowIndex, colIndex, column)}
        footer={footerNode}
        className={['is-editable', className].filter(Boolean).join(' ')}
      />
      {gate ? (
        <Dialog
          open={grid.mode === 'confirm'}
          onOpenChange={(open) => {
            if (!open) grid.cancelGate()
          }}
          title={gateTitle}
          size="sm"
          footer={
            <>
              <Button variant="secondary" disabled={grid.pending} onClick={grid.cancelGate}>取消</Button>
              <Button variant="primary" disabled={grid.pending} onClick={grid.submitGate}>
                {grid.pending ? '提交中…' : '确认修改'}
              </Button>
            </>
          }
        >
          <div className="hs-table-gate">
            <div className="hs-table-gate-diff">
              <span className="hs-table-gate-old" title={gate.oldText || '（空）'}>{gate.oldText || '（空）'}</span>
              <span aria-hidden="true">→</span>
              <span className="hs-table-gate-new" title={grid.draft || '（空）'}>{grid.draft || '（空）'}</span>
            </div>
            {gate.gate?.input !== 'none' ? (
              gate.gate?.input === 'dict' && gate.gate.options ? (
                <Select items={gate.gate.options} value={grid.draft || undefined} onValueChange={grid.setDraft} />
              ) : (
                <Input
                  value={grid.draft}
                  invalid={Boolean(grid.error)}
                  disabled={grid.pending}
                  placeholder={gate.gate?.input === 'picker' ? '输入检索值' : '输入新值'}
                  onChange={(event) => grid.setDraft(event.target.value)}
                />
              )
            ) : null}
            {gateBullets.length > 0 ? (
              <ul className="hs-table-gate-bullets">
                {gateBullets.map((line, i) => <li key={i}>{line}</li>)}
              </ul>
            ) : null}
            {grid.error ? <span className="hs-table-gate-error">{grid.error}</span> : null}
          </div>
        </Dialog>
      ) : null}
    </div>
  )
}