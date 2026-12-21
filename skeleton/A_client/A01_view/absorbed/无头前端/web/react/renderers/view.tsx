/**
 * 声明 → React 绑定。这是项目侧视图声明唯一的落地处，也是唯一有 JSX 的地方。
 *
 * projects/<项目>/shared/ui/views/*.ts 说"显示什么"（列、顺序、标题、取值、格式、动作、表单字段），
 * 这里说"怎么画"（哪个组件、什么类名）。换前端框架 = 换这个文件，声明一行不改。
 */

import { useState } from 'react'
import type { ReactNode } from 'react'
import { Badge } from '../ui/components/Badge.tsx'
import { Button } from '../ui/components/Button.tsx'
import { Input } from '../ui/components/Input.tsx'
import { Select } from '../ui/components/Select.tsx'
import { Field } from '../ui/components/Field.tsx'
import { Text } from '../ui/components/Text.tsx'
import type { TableColumn } from '../ui/components/Table.tsx'
import type { ListDefinition, ManagedFacet, ManagedView } from '../ui/recipes/ManagedTable.tsx'
import type { QuickCreateSpec } from '../../../../kernel/domain/view-spec.ts'
import { formatValue } from '../../../../kernel/domain/format.ts'
import type { ValueFormat } from '../../../../kernel/domain/format.ts'
import type {
  ActionSpec,
  CardSpec,
  ColumnSpec,
  DetailSpec,
  FieldSpec,
  FormFieldSpec,
  FormSpec,
  ListSpec,
  PartSpec,
  ValueOf,
} from '../../../../kernel/domain/view-spec.ts'
import { columnSemanticDefaults } from '../../../../kernel/domain/column-semantic.ts'

/** 一段文本：code 走等宽弱化，emphasis 加重，其余原样 */
function partNode(part: { text: string; format?: ValueFormat; emphasis?: boolean }, key: number): ReactNode {
  if (part.format === 'code') return <Text key={key} variant="code" tone="tertiary">{part.text}</Text>
  if (part.emphasis) return <Text key={key} weight={600}>{part.text}</Text>
  return <Text key={key}>{part.text}</Text>
}

function renderParts<R>(parts: readonly PartSpec<R>[], row: R): ReactNode {
  const nodes: ReactNode[] = []
  parts.forEach((part, i) => {
    if (i > 0) nodes.push(' ')
    nodes.push(partNode({ text: formatValue(part.value(row), part.format), format: part.format, emphasis: part.emphasis }, i))
  })
  return <>{nodes}</>
}

function renderCell<R>(column: ColumnSpec<R>, row: R): ReactNode {
  if (column.parts) return renderParts(column.parts, row)
  const text = formatValue(column.value(row), column.format)
  if (column.tone) return <Badge tone={column.tone(row)}>{text}</Badge>
  if (column.format === 'code') return <Text variant="code" tone={column.emphasis ? 'primary' : 'tertiary'}>{text}</Text>
  return text
}

/** 布尔值不参与排序/导出，统一转成字符串 */
function asScalar(value: string | number | boolean | null | undefined): string | number | null | undefined {
  return typeof value === 'boolean' ? String(value) : value
}

/** 列声明 → 表壳列定义 */
export function toColumns<R>(specs: readonly ColumnSpec<R>[]): TableColumn<R>[] {
  return specs.map((column) => {
    const defaults = columnSemanticDefaults({ semantic: column.semantic, format: column.format, hasTone: Boolean(column.tone), align: column.align, muted: column.muted, mono: column.mono })
    return {
      key: column.key,
      title: column.title,
      colWidth: column.colWidth,
      width: column.width,
      align: defaults.align,
      muted: defaults.muted,
      mono: defaults.mono,
      lines: column.lines,
      optional: column.optional,
      sortable: column.sortable,
      edit: column.edit,
      valueState: column.valueState,
      render: (row: R) => renderCell(column, row),
      sortValue: (row: R) => (column.sortValue ? column.sortValue(row) : asScalar(column.value(row))),
      exportValue: (row: R) => (column.exportValue ? column.exportValue(row) : formatValue(column.value(row), column.format)),
    }
  })
}

/** 标签 + 值 的字段行（卡片与详情共用） */
function fieldRenderers<R>(fields: readonly FieldSpec<R>[] | undefined) {
  return (fields ?? []).map((field) => ({
    label: field.label,
    render: (row: R): ReactNode => formatValue(field.value(row), field.format),
  }))
}

function actionButtons<R>(actions: readonly ActionSpec<R>[] | undefined, row: R, onAction?: (id: string, row: R) => void): ReactNode {
  if (!actions || actions.length === 0) return null
  return (
    <>
      {actions.map((action) => {
        // 权限只降不藏：不能做时按钮保留、禁用并展示理由
        const denied = action.denyReason?.(row) ?? null
        return (
          <Button
            key={action.id}
            size="sm"
            variant={action.variant ?? 'ghost'}
            disabled={Boolean(denied)}
            title={denied ?? undefined}
            onClick={(event) => {
              event.stopPropagation()
              onAction?.(action.id, row)
            }}
          >
            {action.label}
          </Button>
        )
      })}
    </>
  )
}

function toCard<R>(card: CardSpec<R> | undefined, onAction?: (id: string, row: R) => void) {
  if (!card) return undefined
  return {
    title: (row: R) => formatValue(card.title(row)),
    subtitle: card.subtitle ? (row: R) => formatValue(card.subtitle!(row)) : undefined,
    badges: card.badge
      ? (row: R) => <Badge tone={card.tone ? card.tone(row) : 'neutral'}>{formatValue(card.badge!(row))}</Badge>
      : undefined,
    fields: fieldRenderers(card.fields),
    actions: card.actions ? (row: R) => actionButtons(card.actions, row, onAction) : undefined,
  }
}

function toDetail<R>(detail: DetailSpec<R> | undefined, onAction?: (id: string, row: R) => void) {
  if (!detail) return undefined
  return {
    title: (row: R) => formatValue(detail.title(row)),
    subtitle: detail.subtitle ? (row: R) => formatValue(detail.subtitle!(row)) : undefined,
    fields: fieldRenderers(detail.fields),
    actions: detail.actions
      ? (row: R, close: () => void) =>
          actionButtons(detail.actions, row, (id, target) => {
            close()
            onAction?.(id, target)
          })
      : undefined,
  }
}

/** 列表声明 → 表壳定义。onAction 接住卡片/详情里的动作意图。 */
export function toListDefinition<R>(
  spec: ListSpec<R>,
  onAction?: (id: string, row: R) => void,
): ListDefinition<R> {
  const facets: ManagedFacet<R>[] | undefined = spec.facets?.map((facet) => ({
    key: facet.key,
    title: facet.title,
    value: (row: R) => String(facet.value(row) ?? ''),
  }))
  const views: ManagedView<R>[] | undefined = spec.views
  const quickCreate = spec.quickCreate as QuickCreateSpec | undefined
  return {
    columns: toColumns(spec.columns),
    searchText: (row: R) => spec.search.map((take: ValueOf<R>) => take(row)).join(' ').toLowerCase(),
    pageSize: spec.pageSize,
    searchPlaceholder: spec.searchPlaceholder,
    emptyText: spec.emptyText,
    display: spec.display,
    minWidth: spec.minWidth,
    viewOptions: spec.viewOptions,
    exportCsv: spec.exportCsv,
    importCsv: spec.importCsv,
    card: toCard(spec.card, onAction),
    detail: toDetail(spec.detail, onAction),
    facets,
    views,
    quickCreate,
  }
}

/** 表单状态：字段清单来自声明，初值一律空串。只需 .fields，整表 FormSpec 或字段片段都能喂。 */
export function useFormState(spec: { fields: readonly FormFieldSpec[] }) {
  const empty = () => Object.fromEntries(spec.fields.map((field) => [field.name, field.defaultValue ?? '']))
  const [values, setValues] = useState<Record<string, string>>(empty)
  return {
    values,
    set: (name: string) => (value: string) => setValues((prev) => ({ ...prev, [name]: value })),
    reset: () => setValues(empty()),
  }
}

/** 字段声明片段 → 字段控件（数组版）：页面把一段表单直接嵌进工具条/网格时用 */
export function formFields(
  specs: readonly FormFieldSpec[],
  values: Record<string, string>,
  set: (name: string) => (value: string) => void,
): ReactNode {
  return specs.map((field: FormFieldSpec) => {
    const value = values[field.name] ?? ''
    const onChange = set(field.name)
    const className = field.full ? 'hs-form-field is-full' : 'hs-form-field'
    if (field.kind === 'select') {
      return (
        <Field key={field.name} label={field.label} className={className}>
          <Select items={field.options ?? []} value={value || undefined} placeholder={field.placeholder} onValueChange={onChange} />
        </Field>
      )
    }
    return field.kind === 'multiline' ? (
      <Field key={field.name} label={field.label} className={className}>
        <Input multiline rows={4} value={value} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
      </Field>
    ) : (
      <Field key={field.name} label={field.label} className={className}>
        <Input
          type={field.kind === 'password' ? 'password' : field.kind === 'number' ? 'number' : 'text'}
          value={value}
          placeholder={field.placeholder}
          onChange={(e) => onChange(e.target.value)}
        />
      </Field>
    )
  })
}

/** 表单字段声明 → 字段控件（整表版，弹层/表单页用） */
export function FormFields({ spec, values, set }: {
  spec: FormSpec
  values: Record<string, string>
  set: (name: string) => (value: string) => void
}) {
  return <>{formFields(spec.fields, values, set)}</>
}
