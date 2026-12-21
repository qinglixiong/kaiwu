/**
 * 配方 FilterPanel：表格工具栏的「筛选」收纳入口（已生效条件条由 FacetBar 独立承载）。
 * 结构约定（任何表格接入都长同一样子）：
 *   工具栏固定四段 [搜索][主筛选 ≤2] [筛选按钮 + 角标] …留白… [视图·导入导出·主操作]；
 *   其余筛选一律声明成 FilterField 收进面板（select 单选 / multi 多选 / toggle 开关 / text·number·date 条件），不往工具栏塞控件；
 *   字段支持操作符（等于/不等于/包含/不包含/区间/为空/不为空）、条件组（全部满足/任一满足）、选项搜索；
 *   已生效条件在工具栏下方独立一行 chips（multi 按值拆条），可逐个删。
 * 行为归 Ark Popover（定位/翻转/Escape/焦点），动效走 motion.css；过滤执行由 ManagedTable 负责。
 */

import { PopoverParts } from '../components/Popover.tsx'
import { useState, type ReactNode } from 'react'
import {
  FILTER_OPERATOR_LABELS,
  activeFilterCount,
  filterOperators,
  isFilterCondition,
  type FilterCondition,
  type FilterField,
  type FilterLogic,
  type FilterMode,
  type FilterOperator,
  type FilterOption,
  type FilterValue,
  type FilterValues,
} from '../../../../../kernel/domain/table-filter.ts'
import { Button } from '../components/Button.tsx'
import { Icon } from '../components/Icon.tsx'
import { Input } from '../components/Input.tsx'
import { Select } from '../components/Select.tsx'
import { Switch } from '../components/Switch.tsx'

export type {
  FilterValue,
  FilterValues,
  FilterMode,
  FilterOption,
  FilterField,
  FilterOperator,
  FilterCondition,
  FilterLogic,
  ManagedFacet,
} from '../../../../../kernel/domain/table-filter.ts'
export { normalizeFilterValues } from '../../../../../kernel/domain/table-filter.ts'

export interface FilterPanelProps<R = unknown> {
  fields: readonly FilterField<R>[]
  /** 面板正在编辑的值（apply 模式是草稿；instant 模式就是已生效值） */
  value: FilterValues
  onChange: (next: FilterValues) => void
  /** 已生效筛选数量：按钮角标 + 高亮 */
  appliedCount: number
  mode: FilterMode
  onApply: () => void
  onReset: () => void
  /** 面板开合（由表壳控制：应用/重置后主动关闭，打开时同步草稿） */
  open: boolean
  onOpenChange: (open: boolean) => void
}

function OptionLabel({ option }: { option: FilterOption }) {
  return (
    <>
      {option.label}
      {option.count !== undefined ? <span className="hs-filter-option-count">{option.count}</span> : null}
    </>
  )
}

/** 选项按钮组：选项多或字段声明 optionSearch 时带选项搜索框 */
function OptionButtons({
  field,
  selected,
  onSelect,
}: {
  field: FilterField<any>
  selected: readonly string[]
  onSelect: (next: string[]) => void
}) {
  const [query, setQuery] = useState('')
  const options = field.options ?? []
  const searchable = field.optionSearch || options.length > 6
  const keyword = query.trim().toLowerCase()
  const visible = keyword
    ? options.filter((option) => option.label.toLowerCase().includes(keyword) || option.value.toLowerCase().includes(keyword))
    : options
  return (
    <>
      {searchable ? (
        <Input
          inputSize="sm"
          className="hs-filter-option-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={`搜索${field.label}`}
          aria-label={`搜索${field.label}选项`}
          prefix={<Icon name="search" size="xs" tone="tertiary" />}
          clearable
        />
      ) : null}
      <div className="hs-filter-options" role="group" aria-label={field.label}>
        {visible.map((option) => {
          const on = selected.includes(option.value)
          return (
            <Button
              key={option.value}
              size="sm"
              variant={on ? 'primary' : 'secondary'}
              className="hs-filter-option"
              aria-pressed={on}
              onClick={() => onSelect(on ? selected.filter((value) => value !== option.value) : [...selected, option.value])}
            >
              <OptionLabel option={option} />
            </Button>
          )
        })}
        {visible.length === 0 ? <span className="hs-filter-empty">没有匹配的选项</span> : null}
      </div>
    </>
  )
}

function operatorValueFromPlain(field: FilterField<any>, current: FilterValue | undefined): string | string[] {
  if (field.kind === 'multi') {
    if (Array.isArray(current)) return current.map(String)
    if (typeof current === 'string' && current !== '') return [current]
    if (isFilterCondition(current) && current.value) return [current.value]
    return []
  }
  if (typeof current === 'string') return current
  if (isFilterCondition(current) && current.value) return current.value
  return ''
}

function switchOperator(field: FilterField<any>, current: FilterValue | undefined, next: FilterOperator): FilterValue | undefined {
  if (next === 'is') return operatorValueFromPlain(field, current)
  if (next === 'between') {
    const prev = isFilterCondition(current) && current.op === 'between' ? current : undefined
    return { op: 'between', ...(prev?.from ? { from: prev.from } : {}), ...(prev?.to ? { to: prev.to } : {}) }
  }
  if (next === 'isEmpty' || next === 'isNotEmpty') return { op: next }
  const value = isFilterCondition(current) && current.value ? current.value : typeof current === 'string' ? current : ''
  return { op: next, value }
}

function FilterFieldControl({
  field,
  current,
  onChange,
}: {
  field: FilterField<any>
  current: FilterValue | undefined
  onChange: (next: FilterValue | undefined) => void
}) {
  if (field.kind === 'toggle') {
    return (
      <div className="hs-filter-field hs-filter-field-inline">
        <Switch label={field.label} checked={current === true} onCheckedChange={(checked) => onChange(checked)} />
      </div>
    )
  }
  const operators = filterOperators(field)
  const condition = isFilterCondition(current) ? current : undefined
  const defaultOp: FilterOperator = field.kind === 'select' || field.kind === 'multi' ? 'is' : (operators[0] ?? 'contains')
  const op: FilterOperator = condition ? condition.op : defaultOp
  const conditionValue = condition?.op === 'between' ? { from: condition.from ?? '', to: condition.to ?? '' } : { from: '', to: '' }

  let control: ReactNode
  if (op === 'is' && (field.kind === 'select' || field.kind === 'multi')) {
    const selected = operatorValueFromPlain(field, current)
    const list = Array.isArray(selected) ? selected : [selected]
    control = (
      <OptionButtons
        field={field}
        selected={list.filter(Boolean)}
        onSelect={(next) => {
          if (field.kind === 'multi') onChange(next.length > 0 ? next : [])
          else onChange(next[0] ?? '')
        }}
      />
    )
  } else if (op === 'between') {
    control = (
      <div className="hs-filter-range">
        <Input
          inputSize="sm"
          type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
          value={conditionValue.from}
          onChange={(event) => onChange({ op: 'between', from: event.target.value, ...(conditionValue.to ? { to: conditionValue.to } : {}) })}
          placeholder="起始值"
          aria-label={`${field.label}起始值`}
        />
        <span className="hs-filter-range-sep">至</span>
        <Input
          inputSize="sm"
          type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
          value={conditionValue.to}
          onChange={(event) => onChange({ op: 'between', ...(conditionValue.from ? { from: conditionValue.from } : {}), to: event.target.value })}
          placeholder="结束值"
          aria-label={`${field.label}结束值`}
        />
      </div>
    )
  } else if (op === 'isEmpty' || op === 'isNotEmpty') {
    control = <span className="hs-filter-empty">无需填写值</span>
  } else if (field.kind === 'select' || field.kind === 'multi') {
    // 显式操作符（如 contains / isNot）走单个输入框
    const value = condition?.value ?? (typeof current === 'string' ? current : '')
    control = (
      <Input
        inputSize="sm"
        value={value}
        onChange={(event) => onChange({ op, value: event.target.value })}
        placeholder={`输入${field.label}取值`}
        aria-label={`${field.label}${FILTER_OPERATOR_LABELS[op]}取值`}
        clearable
      />
    )
  } else {
    const value = condition?.value ?? (typeof current === 'string' ? current : '')
    control = (
      <Input
        inputSize="sm"
        type={field.kind === 'number' ? 'number' : field.kind === 'date' ? 'date' : 'text'}
        value={value}
        onChange={(event) => onChange(op === defaultOp && !condition ? event.target.value : { op, value: event.target.value })}
        placeholder={`输入${field.label}`}
        aria-label={`${field.label}取值`}
        clearable
      />
    )
  }

  return (
    <div className="hs-filter-field">
      <div className="hs-filter-field-head">
        <span className="hs-filter-field-label">{field.label}</span>
        {operators.length > 1 ? (
          <Select
            className="hs-filter-operator"
            items={operators.map((operator) => ({ value: operator, label: FILTER_OPERATOR_LABELS[operator] }))}
            value={op}
            onValueChange={(next) => onChange(switchOperator(field, current, next as FilterOperator))}
            placeholder="条件"
          />
        ) : null}
      </div>
      {control}
    </div>
  )
}

export function FilterPanel<R>({ fields, value, onChange, appliedCount, mode, onApply, onReset, open, onOpenChange }: FilterPanelProps<R>) {
  const setField = (key: string, next: FilterValue | undefined) => onChange({ ...value, [key]: next })
  const logic: FilterLogic = value.__logic === 'or' ? 'or' : 'and'
  const setLogic = (next: FilterLogic) => {
    if (next === 'and') {
      const rest = { ...value }
      delete rest.__logic
      onChange(rest)
    } else {
      onChange({ ...value, __logic: 'or' })
    }
  }

  const body: ReactNode = fields.map((field) => (
    <FilterFieldControl key={field.key} field={field} current={value[field.key] as FilterValue | undefined} onChange={(next) => setField(field.key, next)} />
  ))

  return (
    <PopoverParts.Root open={open} positioning={{ gutter: 4, placement: 'bottom-start' }} onOpenChange={(details) => onOpenChange(details.open)}>
      <PopoverParts.Trigger asChild>
        <Button
          size="sm"
          variant={appliedCount > 0 ? 'primary' : 'secondary'}
          className="hs-filter-trigger"
          aria-label={appliedCount > 0 ? `筛选，已生效 ${appliedCount} 项` : '筛选'}
        >
          <Icon name="filter" size="sm" />
          <span>筛选</span>
          {appliedCount > 0 ? <span className="hs-filter-count">{appliedCount}</span> : null}
        </Button>
      </PopoverParts.Trigger>
      <PopoverParts.Portal>
        <PopoverParts.Positioner className="hs-filter-panel-positioner">
          <PopoverParts.Content className="hs-filter-panel" aria-label="筛选条件">
            <div className="hs-filter-panel-body">
              {fields.length > 1 ? (
                <div className="hs-filter-logic">
                  <span className="hs-filter-field-label">条件组合</span>
                  <div className="hs-filter-options" role="group" aria-label="条件组合">
                    <Button size="sm" variant={logic === 'and' ? 'primary' : 'secondary'} aria-pressed={logic === 'and'} onClick={() => setLogic('and')}>
                      全部满足
                    </Button>
                    <Button size="sm" variant={logic === 'or' ? 'primary' : 'secondary'} aria-pressed={logic === 'or'} onClick={() => setLogic('or')}>
                      任一满足
                    </Button>
                  </div>
                </div>
              ) : null}
              {body}
            </div>
            <div className="hs-filter-panel-footer">
              <Button size="sm" variant="ghost" onClick={onReset} disabled={activeFilterCount(fields, value) === 0 && appliedCount === 0}>
                重置
              </Button>
              {mode === 'apply' ? (
                <Button size="sm" variant="primary" onClick={onApply}>
                  应用
                </Button>
              ) : null}
            </div>
          </PopoverParts.Content>
        </PopoverParts.Positioner>
      </PopoverParts.Portal>
    </PopoverParts.Root>
  )
}
