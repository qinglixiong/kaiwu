/**
 * 单元格网格状态机（编辑层的全部焦点/键盘/草稿逻辑住在这里，组件只消费）。
 *
 * 只服务 EditableTable 的两个场景：
 *   - quick-edit：单击可编辑格即进入编辑，提交即落业务（onCellCommit 或列 edit.onApply）；失败留在编辑态显示错误。
 *   - entry：单击选中、Enter/F2/直接键入进入编辑；提交先进本地草稿，页尾统一保存/放弃；不触发行详情。
 * 展示型表格不加载本 hook（Table 保持纯展示）。
 *
 * 模型对齐电子表格的单一焦点：任意时刻只有一个 active cell（roving tabindex），
 * 键盘导航/编辑态 Enter·Tab·Esc/确认层校验都在这里；单元格渲染由配方按 active/mode 决定。
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type RefObject } from 'react'
import {
  parseGateValue,
  validateGateDraft,
  type CellEditSpec,
  type CellGateSpec,
} from '../../../../../kernel/domain/cell-spec.ts'
import {
  clearDrafts,
  draftCount,
  listDraftChanges,
  normalizeCommitResult,
  scenarioCapabilities,
  setCellDraft,
  type CellCommitChange,
  type CellCommitResult,
  type CellDrafts,
  type TableScenario,
} from '../../../../../kernel/domain/table-scenario.ts'

export interface GridColumn<R> {
  key: string
  title: unknown
  edit?: CellEditSpec<R>
}

/** browse 场景不使用本 hook，仅接受可编辑的两档 */
export type EditableScenario = Exclude<TableScenario, 'browse'>

type Mode = 'idle' | 'inline' | 'confirm'

export interface ActiveCell {
  row: number
  col: number
}

export interface GateState<R = unknown> {
  row: R
  rowIndex: number
  colIndex: number
  column: GridColumn<R>
  gate: CellGateSpec<R> | undefined
  oldText: string
}

export interface CellGridApi<R> {
  active: ActiveCell | null
  mode: Mode
  draft: string
  error: string | null
  gate: GateState<R> | null
  /** 提交中（quick 单格提交 / entry 保存草稿）：防重复提交与重复按键 */
  pending: boolean
  /** entry 场景草稿（原样给展示层补值） */
  drafts: CellDrafts
  /** 待保存/待放弃的格子数 */
  unsaved: number
  saveError: string | null
  /** 展开到编辑层根容器（含 onKeyDown 委托） */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  rootProps: Record<string, any>
  /** 展开到每个数据格（Table 的 cellProps 插槽消费） */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  cellProps: (rowIndex: number, colIndex: number, column: GridColumn<any>) => Record<string, any>
  setDraft: (value: string) => void
  submitGate: () => void
  cancelGate: () => void
  saveDraft: () => Promise<void>
  discardDraft: () => void
}

function rawValue<R>(row: R, column: GridColumn<R>): unknown {
  const edit = column.edit
  if (edit?.read) return edit.read(row)
  return (row as Record<string, unknown>)[column.key]
}

function textOf(value: unknown): string {
  if (value == null) return ''
  return String(value)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if ((a == null) && (b == null)) return true
  return false
}

function firstGridCol<R>(columns: readonly GridColumn<R>[], scenario: EditableScenario): number {
  if (scenario === 'entry') return 0
  const index = columns.findIndex((column) => Boolean(column.edit && column.edit.entry !== 'none'))
  return index >= 0 ? index : 0
}

export function useCellGrid<R>({
  rootRef,
  rows,
  columns,
  rowKey,
  scenario,
  onCommit,
  onSaveDraft,
  onOpenRow,
}: {
  rootRef: RefObject<HTMLElement | null>
  rows: readonly R[]
  columns: readonly GridColumn<R>[]
  rowKey: (row: R, index: number) => string
  scenario: EditableScenario
  onCommit?: (change: CellCommitChange<R>) => CellCommitResult | void | Promise<CellCommitResult | void>
  onSaveDraft?: (changes: CellCommitChange<R>[]) => CellCommitResult | void | Promise<CellCommitResult | void>
  onOpenRow?: (row: R) => void
}): CellGridApi<R> {
  const caps = scenarioCapabilities(scenario)
  const [active, setActive] = useState<ActiveCell | null>(null)
  const [mode, setMode] = useState<Mode>('idle')
  const [draft, setDraftState] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [gate, setGate] = useState<GateState<R> | null>(null)
  const [drafts, setDrafts] = useState<CellDrafts>({})
  const [pending, setPending] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  /** 连续键入启动编辑的缓冲：第一键后输入框尚未拿到焦点时，后续键先累积在这里，避免被覆盖成单字 */
  const typeSessionRef = useRef<{ row: number; col: number; text: string } | null>(null)
  /** 进入 inline 时是否全选初值：点击/Enter 进入=全选便于覆盖；直接键入进入=光标置尾不吞字 */
  const selectOnFocusRef = useRef(true)

  const unsaved = useMemo(() => draftCount(drafts), [drafts])

  const focusCell = useCallback((row: number, col: number) => {
    const root = rootRef.current
    if (!root) return
    const el = root.querySelector<HTMLElement>(`[data-grid-cell][data-row="${row}"][data-col="${col}"]`)
    el?.focus({ preventScroll: false })
  }, [rootRef])

  const resetEdit = useCallback(() => {
    setMode('idle')
    setDraftState('')
    setError(null)
    setGate(null)
    typeSessionRef.current = null
  }, [])

  const currentValue = useCallback((rowIndex: number, colIndex: number): unknown => {
    const row = rows[rowIndex]
    const column = columns[colIndex]
    if (!row || !column?.edit) return ''
    const draftRow = drafts[rowKey(row, rowIndex)]
    if (draftRow && column.key in draftRow) return draftRow[column.key]
    return rawValue(row, column)
  }, [rows, columns, drafts, rowKey])

  // 翻页/筛选后行或列变少：当前焦点失效 → 复位
  useEffect(() => {
    if (active && (active.row >= rows.length || active.col >= columns.length)) {
      setActive(null)
      resetEdit()
    }
  }, [active, rows.length, columns.length, resetEdit])

  // 进入 inline 编辑后把焦点送进输入框并全选
  useEffect(() => {
    if (mode !== 'inline' || !active) return
    const root = rootRef.current
    if (!root) return
    const input = root.querySelector<HTMLInputElement>(`[data-grid-cell][data-row="${active.row}"][data-col="${active.col}"] input`)
    input?.focus()
    if (selectOnFocusRef.current) input?.select?.()
    else if (input) {
      const end = input.value.length
      input.setSelectionRange?.(end, end)
    }
  }, [mode, active, rootRef])

  const beginEdit = useCallback((rowIndex: number, colIndex: number, initialText?: string) => {
    const row = rows[rowIndex]
    const column = columns[colIndex]
    const edit = column?.edit
    if (!row || !edit || edit.entry === 'none') return
    const oldText = textOf(currentValue(rowIndex, colIndex))
    if (initialText === undefined) typeSessionRef.current = null
    selectOnFocusRef.current = initialText === undefined
    setActive({ row: rowIndex, col: colIndex })
    setError(null)
    if (edit.entry === 'confirm') {
      setDraftState(oldText)
      setGate({ row, rowIndex, colIndex, column, gate: edit.gate, oldText })
      setMode('confirm')
      return
    }
    if (edit.entry === 'inline') {
      setDraftState(initialText ?? oldText)
      setMode('inline')
      return
    }
    onOpenRow?.(row)
  }, [rows, columns, currentValue, onOpenRow])

  const moveBy = useCallback((from: ActiveCell, dr: number, dc: number) => {
    typeSessionRef.current = null
    const row = Math.min(rows.length - 1, Math.max(0, from.row + dr))
    const col = Math.min(columns.length - 1, Math.max(0, from.col + dc))
    setActive({ row, col })
    setMode('idle')
    setDraftState('')
    setError(null)
    setGate(null)
    focusCell(row, col)
  }, [rows.length, columns.length, focusCell])

  /** 把解析后的值落进对应场景：quick 立即提交业务；entry 写本地草稿 */
  const deliverValue = useCallback(async (rowIndex: number, colIndex: number, value: unknown): Promise<CellCommitResult> => {
    const row = rows[rowIndex]
    const column = columns[colIndex]
    const edit = column?.edit
    if (!row || !edit) return { ok: false, error: '该单元格不可编辑' }
    const key = rowKey(row, rowIndex)
    if (scenario === 'entry') {
      const base = edit.read ? edit.read(row) : rawValue(row, column)
      setDrafts((prev) => setCellDraft(prev, key, column.key, sameValue(value, base) ? undefined : value))
      setSaveError(null)
      return { ok: true }
    }
    try {
      let result: CellCommitResult | void | undefined
      if (onCommit) result = await onCommit({ row, rowKey: key, columnKey: column.key, value })
      else if (edit.onApply) await edit.onApply(row, value)
      return normalizeCommitResult(result)
    } catch (err) {
      return { ok: false, error: errorText(err) }
    }
  }, [rows, columns, rowKey, scenario, onCommit])

  /** 带方向提交：Enter 下移（Shift 上移），Tab 右移（Shift 左移） */
  const commitInlineMove = useCallback((dr: number, dc: number) => {
    if (mode !== 'inline' || !active || pending) return
    const pos = active
    const row = rows[pos.row]
    const column = columns[pos.col]
    const edit = column?.edit
    if (!row || !edit) {
      resetEdit()
      return
    }
    const reason = validateGateDraft(edit, draft, row)
    if (reason) {
      setError(reason)
      return
    }
    const parsed = parseGateValue(edit.gate, draft, row)
    void (async () => {
      setPending(true)
      const result = await deliverValue(pos.row, pos.col, parsed)
      setPending(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      resetEdit()
      moveBy(pos, dr, dc)
    })()
  }, [mode, active, pending, rows, columns, draft, deliverValue, resetEdit, moveBy])

  const cancelEdit = useCallback(() => {
    typeSessionRef.current = null
    setMode('idle')
    setDraftState('')
    setError(null)
    setGate(null)
    if (active) focusCell(active.row, active.col)
  }, [active, focusCell])

  const submitGate = useCallback(() => {
    if (!gate || mode !== 'confirm' || pending) return
    const { row, rowIndex, colIndex, column } = gate
    const edit = column.edit
    if (!edit) {
      resetEdit()
      return
    }
    const reason = validateGateDraft(edit, draft, row)
    if (reason) {
      setError(reason)
      return
    }
    const parsed = parseGateValue(edit.gate, draft, row)
    if (scenario === 'entry') {
      void deliverValue(rowIndex, colIndex, parsed).then((res) => {
        if (!res.ok) {
          setError(res.error)
          return
        }
        resetEdit()
        focusCell(rowIndex, colIndex)
      })
      return
    }
    void (async () => {
      setPending(true)
      const result = await deliverValue(rowIndex, colIndex, parsed)
      setPending(false)
      if (!result.ok) {
        setError(result.error)
        return
      }
      resetEdit()
      focusCell(rowIndex, colIndex)
    })()
  }, [gate, mode, pending, draft, scenario, deliverValue, resetEdit, focusCell])

  const cancelGate = useCallback(() => {
    cancelEdit()
  }, [cancelEdit])

  const saveDraft = useCallback(async () => {
    if (scenario !== 'entry' || pending || unsaved === 0) return
    const changes = listDraftChanges(drafts, rows, rowKey)
    if (changes.length === 0) {
      setDrafts(clearDrafts())
      return
    }
    if (!onSaveDraft) {
      setSaveError('未接线保存回调：请给 EditableTable 传 onSaveDraft')
      return
    }
    setPending(true)
    setSaveError(null)
    try {
      const result = normalizeCommitResult(await onSaveDraft(changes))
      if (!result.ok) {
        setSaveError(result.error)
        return
      }
      setDrafts(clearDrafts())
      resetEdit()
    } catch (err) {
      setSaveError(errorText(err))
    } finally {
      setPending(false)
    }
  }, [scenario, pending, unsaved, drafts, rows, rowKey, onSaveDraft, resetEdit])

  const discardDraft = useCallback(() => {
    if (pending) return
    setDrafts(clearDrafts())
    setSaveError(null)
    resetEdit()
  }, [pending, resetEdit])

  const setDraft = useCallback((value: string) => {
    setDraftState(value)
    setError(null)
  }, [])

  const rootProps = {
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      const target = event.target as HTMLElement
      if (mode === 'inline' && active) {
        if (pending) return
        if (event.key === 'Enter') {
          event.preventDefault()
          commitInlineMove(event.shiftKey ? -1 : 1, 0)
        } else if (event.key === 'Escape') {
          event.preventDefault()
          cancelEdit()
        } else if (event.key === 'Tab') {
          event.preventDefault()
          commitInlineMove(0, event.shiftKey ? -1 : 1)
        }
        return
      }
      if (mode !== 'idle') return
      const cellEl = target.closest<HTMLElement>('[data-grid-cell]')
      if (!cellEl) return
      const rowIndex = Number(cellEl.dataset.row)
      const colIndex = Number(cellEl.dataset.col)
      if (!Number.isFinite(rowIndex) || !Number.isFinite(colIndex)) return
      const pos = { row: rowIndex, col: colIndex }
      const column = columns[colIndex]
      const editableCell = Boolean(column?.edit && column.edit.entry !== 'none')
      if (event.key === 'ArrowDown') {
        event.preventDefault()
        moveBy(pos, 1, 0)
      } else if (event.key === 'ArrowUp') {
        event.preventDefault()
        moveBy(pos, -1, 0)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        moveBy(pos, 0, 1)
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        moveBy(pos, 0, -1)
      } else if (event.key === 'Home') {
        event.preventDefault()
        moveBy(pos, 0, -columns.length)
      } else if (event.key === 'End') {
        event.preventDefault()
        moveBy(pos, 0, columns.length)
      } else if (event.key === 'Enter' || event.key === 'F2') {
        if (editableCell) {
          event.preventDefault()
          beginEdit(rowIndex, colIndex)
        } else if (event.key === 'Enter' && caps.rowClickOpensDetail && rows[rowIndex] && onOpenRow) {
          event.preventDefault()
          onOpenRow(rows[rowIndex])
        }
      } else if (event.key === 'Tab' && scenario === 'entry') {
        event.preventDefault()
        moveBy(pos, 0, event.shiftKey ? -1 : 1)
      } else if (event.key === 'Escape') {
        setActive(null)
        resetEdit()
        cellEl.blur()
      } else if (
        caps.typeToEdit &&
        editableCell &&
        event.key.length === 1 &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey
      ) {
        event.preventDefault()
        const session = typeSessionRef.current
        const text = session && session.row === rowIndex && session.col === colIndex ? session.text + event.key : event.key
        typeSessionRef.current = { row: rowIndex, col: colIndex, text }
        beginEdit(rowIndex, colIndex, text)
      }
    },
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cellProps = (rowIndex: number, colIndex: number, column: GridColumn<any>): Record<string, any> => {
    const isActive = active?.row === rowIndex && active?.col === colIndex
    const editable = Boolean(column.edit && column.edit.entry !== 'none')
    const isFirst = active === null && rowIndex === 0 && colIndex === firstGridCol(columns, scenario)
    const editingThis = isActive && mode === 'inline'
    const base: Record<string, any> = {
      'data-grid-cell': editable ? 'edit' : 'cell',
      'data-row': rowIndex,
      'data-col': colIndex,
      tabIndex: isActive || isFirst ? 0 : -1,
      className: editingThis ? 'is-editing' : undefined,
    }
    if (scenario === 'quick-edit') {
      if (!editable) return base
      base.onClick = (event: ReactMouseEvent) => {
        event.stopPropagation()
        if (isActive && mode !== 'idle') return
        beginEdit(rowIndex, colIndex)
      }
      return base
    }
    // entry：选格不弹详情；可编辑格再次点击进入编辑
    base.onClick = (event: ReactMouseEvent) => {
      event.stopPropagation()
      if (!editable) {
        setActive({ row: rowIndex, col: colIndex })
        resetEdit()
        focusCell(rowIndex, colIndex)
        return
      }
      if (isActive && mode === 'idle') {
        beginEdit(rowIndex, colIndex)
        return
      }
      if (isActive && mode !== 'idle') return
      setActive({ row: rowIndex, col: colIndex })
      resetEdit()
      focusCell(rowIndex, colIndex)
    }
    return base
  }

  return {
    active,
    mode,
    draft,
    error,
    gate,
    pending,
    drafts,
    unsaved,
    saveError,
    rootProps,
    cellProps,
    setDraft,
    submitGate,
    cancelGate,
    saveDraft,
    discardDraft,
  }
}