/**
 * 配方 EntityPage：配置驱动的实体页（列表 + 新建/编辑弹层 + 行动作 + 权限只降不藏）。
 * 一页的产品事实集中在 EntityPageSpec（view-spec 的 ListSpec + FormSpec + ActionSpec），
 * 这里只做装配：声明 → 列/弹层/按钮；业务读写由页面用 onCreate/onUpdate/onRemove/onRowAction 接线。
 */

import { useMemo, useState, type ReactNode } from 'react'
import type { FormSpec } from '../../../../../kernel/domain/view-spec.ts'
import type { EntityPageSpec } from '../../../../../kernel/domain/entity-page.ts'
import { permissionGranted } from '../../../../../kernel/domain/permission.ts'
import { formFields, toColumns, toListDefinition } from '../../renderers/view.tsx'
import { ListPage } from '../page-templates/ListPage.tsx'
import { FormDialog } from './FormDialog.tsx'
import { Confirm } from './Confirm.tsx'
import { Button } from '../components/Button.tsx'
import type { TableColumn } from '../components/Table.tsx'

export interface EntityPageProps<R> {
  spec: EntityPageSpec<R>
  rows: readonly R[]
  rowKey: (row: R, index: number) => string
  /** 已授予权限点（缺省 ['*'] 全放行）；配合 spec.permission 判定 */
  granted?: readonly string[]
  loading?: boolean
  error?: ReactNode
  summary?: ReactNode
  headerActions?: ReactNode
  selectionResetKey?: string
  onCreate?: (values: Record<string, string>) => void | Promise<void>
  onUpdate?: (row: R, values: Record<string, string>) => void | Promise<void>
  onRemove?: (row: R) => void | Promise<void>
  onRowAction?: (id: string, row: R) => void
  /** 编辑弹层初始值（缺省由 row 按字段名平铺取值） */
  getValues?: (row: R) => Record<string, string>
  /** 删除确认文案 */
  removeConfirm?: (row: R) => string
  /** 标题语义层级；嵌在预览/面板中可降到 h2。 */
  headingLevel?: 1 | 2 | 3
}

function emptyValues(form: FormSpec | undefined): Record<string, string> {
  return Object.fromEntries((form?.fields ?? []).map((field) => [field.name, field.defaultValue ?? '']))
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function EntityPage<R>({
  spec,
  rows,
  rowKey,
  granted = ['*'],
  loading,
  error,
  summary,
  headerActions,
  selectionResetKey,
  onCreate,
  onUpdate,
  onRemove,
  onRowAction,
  getValues,
  removeConfirm,
  headingLevel,
}: EntityPageProps<R>) {
  const canCreate = !spec.permission?.create || permissionGranted(granted, spec.permission.create)
  const canEdit = !spec.permission?.edit || permissionGranted(granted, spec.permission.edit)
  const canRemove = !spec.permission?.remove || permissionGranted(granted, spec.permission.remove)
  const createForm = spec.forms?.create
  const editForm = spec.forms?.edit
  const actions = spec.actions

  const [creating, setCreating] = useState(false)
  const [createValues, setCreateValues] = useState<Record<string, string>>(() => emptyValues(createForm))
  const [editing, setEditing] = useState<R | null>(null)
  const [editValues, setEditValues] = useState<Record<string, string>>({})
  const [removing, setRemoving] = useState<R | null>(null)
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState('')
  const [removeError, setRemoveError] = useState('')

  const base = useMemo(() => toListDefinition(spec.list, (id, row) => onRowAction?.(id, row)), [spec.list, onRowAction])

  const columns: TableColumn<R>[] = useMemo(() => {
    const cols = base.columns as TableColumn<R>[]
    const rowActions = actions?.row ?? []
    const showEdit = Boolean(editForm && onUpdate)
    const showRemove = Boolean(onRemove)
    if (rowActions.length === 0 && !showEdit && !showRemove) return cols
    const actionCol = {
      key: '__actions__',
      title: '操作',
      colWidth: { preset: 'op' as const, fit: true, max: 320 },
      align: 'right' as const,
      render: (row: R) => (
        <span className="hs-managed-actions">
          {rowActions.map((action) => {
            const denied = action.denyReason?.(row) ?? null
            return (
              <Button
                key={action.id}
                size="sm"
                variant="ghost"
                disabled={Boolean(denied)}
                title={denied ?? undefined}
                onClick={(event) => {
                  event.stopPropagation()
                  onRowAction?.(action.id, row)
                }}
              >
                {action.label}
              </Button>
            )
          })}
          {showEdit ? (
            (() => {
              const denied = canEdit ? (actions?.denyEdit?.(row) ?? null) : '没有编辑权限'
              return (
                <Button
                  size="sm"
                  variant="secondary"
                  disabled={Boolean(denied)}
                  title={denied ?? undefined}
                  onClick={(event) => {
                    event.stopPropagation()
                    setFormError('')
                    setEditing(row)
                    setEditValues(getValues ? getValues(row) : Object.fromEntries((editForm?.fields ?? []).map((field) => [field.name, String((row as Record<string, unknown>)[field.name] ?? '')])))
                  }}
                >
                  {actions?.editLabel ?? '编辑'}
                </Button>
              )
            })()
          ) : null}
          {showRemove ? (
            (() => {
              const denied = canRemove ? (actions?.denyRemove?.(row) ?? null) : '没有删除权限'
              return (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={Boolean(denied)}
                  title={denied ?? undefined}
                  onClick={(event) => {
                    event.stopPropagation()
                    setRemoving(row)
                  }}
                >
                  {actions?.removeLabel ?? '删除'}
                </Button>
              )
            })()
          ) : null}
        </span>
      ),
    }
    return [...cols, actionCol]
  }, [base.columns, actions, editForm, onUpdate, onRemove, onRowAction, canEdit, canRemove, getValues])

  return (
    <>
      <ListPage
        title={spec.title}
        headingLevel={headingLevel}
        description={spec.description}
        headerActions={headerActions}
        {...base}
        columns={columns}
        rows={rows}
        rowKey={rowKey}
        loading={loading}
        error={error}
        summary={summary}
        selectionResetKey={selectionResetKey}
        actions={
          <>
            {createForm && onCreate && canCreate ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  setFormError('')
                  setCreateValues(emptyValues(createForm))
                  setCreating(true)
                }}
              >
                {actions?.createLabel ?? '新建'}
              </Button>
            ) : null}
          </>
        }
      />
      {createForm ? (
        <FormDialog
          open={creating}
          onOpenChange={(next) => {
            if (!next) setFormError('')
            setCreating(next)
          }}
          title={createForm.title}
          description={createForm.description}
          submitText={createForm.submitText ?? '保存'}
          saving={busy}
          error={formError}
          onSubmit={() => {
            if (busy || !onCreate) return
            setBusy(true)
            setFormError('')
            void Promise.resolve(onCreate(createValues))
              .then(() => {
                setCreating(false)
                setCreateValues(emptyValues(createForm))
              })
              .catch((err) => setFormError(errorText(err)))
              .finally(() => setBusy(false))
          }}
        >
          {formFields(createForm.fields, createValues, (name) => (value) => setCreateValues((prev) => ({ ...prev, [name]: value })))}
        </FormDialog>
      ) : null}
      {editForm ? (
        <FormDialog
          open={editing !== null}
          onOpenChange={(next) => {
            if (!next) {
              setEditing(null)
              setFormError('')
            }
          }}
          title={editForm.title}
          description={editForm.description}
          submitText={editForm.submitText ?? '保存'}
          saving={busy}
          error={formError}
          onSubmit={() => {
            if (busy || editing === null || !onUpdate) return
            const target = editing
            setBusy(true)
            setFormError('')
            void Promise.resolve(onUpdate(target, editValues))
              .then(() => {
                setEditing(null)
              })
              .catch((err) => setFormError(errorText(err)))
              .finally(() => setBusy(false))
          }}
        >
          {formFields(editForm.fields, editValues, (name) => (value) => setEditValues((prev) => ({ ...prev, [name]: value })))}
        </FormDialog>
      ) : null}
      <Confirm
        open={removing !== null}
        onOpenChange={(next) => {
          if (!next) { setRemoving(null); setRemoveError('') }
        }}
        title="确认删除"
        description={removing ? (
          <>
            {removeConfirm ? removeConfirm(removing) : '删除后不可恢复，确认继续？'}
            {removeError ? <div className="hs-alert is-danger">{removeError}</div> : null}
          </>
        ) : ''}
        confirmLabel={actions?.removeLabel ?? '删除'}
        danger
        loading={busy}
        onConfirm={() => {
          if (busy || removing === null || !onRemove) return
          const target = removing
          setBusy(true); setRemoveError('')
          void Promise.resolve(onRemove(target))
            .then(() => setRemoving(null))
            .catch((err) => setRemoveError(errorText(err)))
            .finally(() => setBusy(false))
        }}
      />
    </>
  )
}