/**
 * CSV 导入预览弹层（配方）：
 * - 行为：显示表头映射/校验结果/错误行，确认后只提交有效行；无列声明时走原始矩阵兼容预览。
 * - 结构：Dialog + Table（预览滚动区）+ 摘要徽标 + 底部确认；样式只消费令牌（state.css 结构类）。
 */

import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Checkbox } from '../components/Checkbox.tsx'
import { Dialog } from '../components/Dialog.tsx'
import { Stack } from '../components/Stack.tsx'
import { Table, type TableColumn } from '../components/Table.tsx'
import { Text } from '../components/Text.tsx'
import { planCsvImport, type CsvImportPlan, type CsvImportRow, type TableImportSpec } from '../../../../../kernel/domain/table-import.ts'

const PREVIEW_LIMIT = 100

export interface ImportCsvDialogProps {
  open: boolean
  filename: string
  matrix: string[][] | null
  /** 业务列声明；缺省时按原始字符串矩阵预览（兼容旧 onImportCsv） */
  spec?: TableImportSpec
  importing?: boolean
  error?: string | null
  onOpenChange: (open: boolean) => void
  onConfirm: (validRows: Record<string, unknown>[], plan: CsvImportPlan) => void | Promise<void>
  onImportRaw?: (matrix: string[][]) => void | Promise<void>
}

interface RawPreviewRow {
  rowNumber: number
  raw: string[]
}

export function ImportCsvDialog({
  open,
  filename,
  matrix,
  spec,
  importing = false,
  error,
  onOpenChange,
  onConfirm,
  onImportRaw,
}: ImportCsvDialogProps) {
  const [onlyErrors, setOnlyErrors] = useState(false)
  const input = matrix ?? []
  useEffect(() => {
    setOnlyErrors(false)
  }, [open, matrix])
  const plan = useMemo(
    () => (spec ? planCsvImport(input, spec.columns, { allowPartial: spec.allowPartial, maxRows: spec.maxRows }) : null),
    [input, spec],
  )

  const rawData = useMemo(() => {
    if (spec) return null
    const headers = input[0] ?? []
    const width = Math.max(headers.length, ...input.slice(1).map((row) => row.length), 1)
    const rows: RawPreviewRow[] = input.slice(1)
      .map((raw, index) => ({ rowNumber: index + 2, raw }))
      .filter((row) => row.raw.some((cell) => cell.trim() !== ''))
    return { headers, width, rows, hasHeader: headers.some((cell) => cell.trim() !== '') }
  }, [input, spec])

  if (!spec && !rawData) return null

  const title = spec?.title ?? '导入 CSV'
  const description = [filename, spec?.description ?? '核对数据后再导入；错误行会标出 CSV 行号，可跳过错误行只导入有效行。']
    .filter(Boolean)
    .join(' · ')

  let body: ReactNode
  let footer: ReactNode

  if (spec && plan) {
    const previewRows = onlyErrors ? plan.errorRows : plan.rows
    const shown = previewRows.slice(0, PREVIEW_LIMIT)
    const columns: TableColumn<CsvImportRow>[] = [
      {
        key: '__row',
        title: '行',
        align: 'right',
        mono: true,
        colWidth: { preset: 'seq' },
        render: (row) => row.rowNumber,
      },
      ...spec.columns.map((column) => ({
        key: column.key,
        title: column.title,
        colWidth: { preset: 'text-sm' as const },
        render: (row: CsvImportRow) => row.rawValues[column.key] ?? '',
      })),
      {
        key: '__state',
        title: '状态',
        colWidth: { preset: 'tag-sm' },
        render: (row) => (
          <Badge tone={row.errors.length > 0 ? 'danger' : plan.globalErrors.length > 0 ? 'neutral' : 'success'}>
            {row.errors.length > 0 ? '有错误' : plan.globalErrors.length > 0 ? '待定' : '可导入'}
          </Badge>
        ),
      },
      {
        key: '__errors',
        title: '错误原因',
        colWidth: { preset: 'remark' },
        render: (row) => (row.errors.length > 0 ? <Text variant="caption" tone="danger">{row.errors.join('；')}</Text> : <Text variant="caption" tone="tertiary">—</Text>),
      },
    ]
    const blocked = !plan.canImport
    const hasGlobalErrors = plan.globalErrors.length > 0
    const displayValid = hasGlobalErrors ? 0 : plan.validCount
    const confirmLabel = importing
      ? '导入中…'
      : blocked
        ? displayValid === 0
          ? '没有可导入行'
          : '无法导入'
        : plan.errorCount > 0
          ? `导入有效行（${plan.validCount}）`
          : `确认导入（${plan.validCount} 行）`
    body = (
      <Stack gap={3} className="hs-import-dialog">
        <Stack direction="row" align="center" gap={2} wrap>
          <Badge tone="neutral">共 {plan.totalRows} 行</Badge>
          <Badge tone={displayValid > 0 ? 'success' : 'neutral'}>可导入 {displayValid}</Badge>
          {plan.errorCount > 0 ? <Badge tone="danger">错误行 {plan.errorCount}</Badge> : null}
          {plan.errorCount > 0 ? (
            <Checkbox label={`只看错误行（${plan.errorCount}）`} checked={onlyErrors} onCheckedChange={setOnlyErrors} />
          ) : null}
        </Stack>
        {plan.globalErrors.length > 0 ? (
          <Stack gap={1}>
            {plan.globalErrors.map((message) => (
              <Text key={message} variant="caption" tone="danger">{message}</Text>
            ))}
          </Stack>
        ) : null}
        {plan.unknownHeaders.length > 0 ? (
          <Text variant="caption" tone="tertiary">未匹配列将被忽略：{plan.unknownHeaders.join('、')}</Text>
        ) : null}
        {hasGlobalErrors ? (
          <Text variant="caption" tone="secondary">请先按上方提示修复 CSV 表头或文件内容，再进行导入。</Text>
        ) : plan.errorCount > 0 && plan.validCount > 0 ? (
          <Text variant="caption" tone="secondary">
            {spec.allowPartial === false ? '存在错误行，当前配置不允许跳过错误行。' : `确认后仅导入 ${plan.validCount} 条有效行，跳过 ${plan.errorCount} 条错误行。`}
          </Text>
        ) : null}
        {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
        {shown.length > 0 ? (
          <>
            <div className="hs-import-preview">
              <Table
                columns={columns}
                rows={shown}
                rowKey={(row) => String(row.rowNumber)}
                density="compact"
                maxHeight="16rem"
                minWidth={`${Math.max(32, spec.columns.length * 7 + 18)}rem`}
              />
            </div>
            {previewRows.length > PREVIEW_LIMIT ? (
              <Text variant="caption" tone="tertiary">仅预览前 {PREVIEW_LIMIT} 行，共 {previewRows.length} 行。</Text>
            ) : null}
          </>
        ) : (
          <Text variant="caption" tone="tertiary">{hasGlobalErrors ? '表头或文件校验未通过，暂无预览。' : onlyErrors ? '没有错误行。' : '没有可预览的数据行。'}</Text>
        )}
      </Stack>
    )
    footer = (
      <>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={importing}>取消</Button>
        <Button
          variant="primary"
          loading={importing}
          disabled={blocked}
          onClick={() => { void onConfirm(plan.validRows.map((row) => row.values), plan) }}
        >
          {confirmLabel}
        </Button>
      </>
    )
  } else if (rawData) {
    const previewRows = rawData.rows.slice(0, PREVIEW_LIMIT)
    const columns: TableColumn<RawPreviewRow>[] = [
      { key: '__row', title: '行', align: 'right', mono: true, colWidth: { preset: 'seq' }, render: (row) => row.rowNumber },
      ...Array.from({ length: rawData.width }, (_, index) => ({
        key: `c${index}`,
        title: rawData.headers[index]?.trim() || `列 ${index + 1}`,
        colWidth: { preset: 'text-sm' as const },
        render: (row: RawPreviewRow) => row.raw[index] ?? '',
      })),
    ]
    const blocked = !rawData.hasHeader || rawData.rows.length === 0 || !onImportRaw
    body = (
      <Stack gap={3} className="hs-import-dialog">
        <Stack direction="row" align="center" gap={2} wrap>
          <Badge tone="neutral">共 {rawData.rows.length} 行</Badge>
          <Badge tone={rawData.hasHeader ? 'brand' : 'danger'}>{rawData.hasHeader ? '原始矩阵预览' : '缺少表头'}</Badge>
        </Stack>
        <Text variant="caption" tone="secondary">未声明字段校验规则，将按原始字符串矩阵交给业务处理；确认前请核对表头与行数。</Text>
        {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
        {previewRows.length > 0 ? (
          <>
            <div className="hs-import-preview">
              <Table
                columns={columns}
                rows={previewRows}
                rowKey={(row) => String(row.rowNumber)}
                density="compact"
                maxHeight="16rem"
                minWidth={`${Math.max(28, rawData.width * 7 + 8)}rem`}
              />
            </div>
            {rawData.rows.length > PREVIEW_LIMIT ? (
              <Text variant="caption" tone="tertiary">仅预览前 {PREVIEW_LIMIT} 行，共 {rawData.rows.length} 行。</Text>
            ) : null}
          </>
        ) : (
          <Text variant="caption" tone="tertiary">没有可预览的数据行。</Text>
        )}
      </Stack>
    )
    footer = (
      <>
        <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={importing}>取消</Button>
        <Button
          variant="primary"
          loading={importing}
          disabled={blocked}
          onClick={() => { void onImportRaw?.(input) }}
        >
          {importing ? '导入中…' : `确认导入（${rawData.rows.length} 行）`}
        </Button>
      </>
    )
  } else {
    return null
  }

  const handleOpenChange = (next: boolean) => {
    if (!next && importing) return
    onOpenChange(next)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title={title}
      description={description}
      size="lg"
      footer={footer}
    >
      {body}
    </Dialog>
  )
}
