/**
 * 异步大导出任务弹层（配方）：
 * - 行为：展示 submit → queued/running（进度）→ succeeded/failed/canceled，提供取消/重试/下载。
 * - 结构：Dialog + 徽标 + Progress 组件 + 操作区；样式只消费令牌（state.css 结构类）。
 */

import { Badge } from '../components/Badge.tsx'
import { Button } from '../components/Button.tsx'
import { Dialog } from '../components/Dialog.tsx'
import { Progress } from '../components/Progress.tsx'
import { Stack } from '../components/Stack.tsx'
import { Text } from '../components/Text.tsx'
import {
  exportJobProgressPercent,
  exportJobStatusLabel,
  type TableExportJob,
} from '../../../../../kernel/domain/table-export.ts'

export interface ExportJobDialogProps {
  open: boolean
  job: TableExportJob | null
  /** 正在提交任务（尚未拿到服务端 job id） */
  pending?: boolean
  error?: string | null
  onOpenChange: (open: boolean) => void
  onCancel?: () => void
  onRetry?: () => void
  onDownload?: () => void
}

export function ExportJobDialog({
  open,
  job,
  pending = false,
  error,
  onOpenChange,
  onCancel,
  onRetry,
  onDownload,
}: ExportJobDialogProps) {
  if (!open || (!job && !pending)) return null
  const status = pending ? 'queued' : (job?.status ?? 'queued')
  const label = pending ? '正在创建导出任务' : exportJobStatusLabel({ status })
  const percent = status === 'queued' || status === 'running' ? exportJobProgressPercent(job?.progress) : null
  const busy = status === 'queued' || status === 'running'
  const filename = job?.filename
  const tone = status === 'succeeded' ? 'success' : status === 'failed' ? 'danger' : status === 'canceled' ? 'neutral' : 'brand'
  const progressText = pending
    ? '正在向服务提交导出请求…'
    : status === 'queued'
      ? '任务已排队，稍后自动开始…'
      : status === 'running'
        ? percent !== null
          ? `正在导出，已完成 ${percent}%`
          : '正在生成 CSV 文件…'
        : status === 'succeeded'
          ? `导出完成，可下载文件${job?.rowCount !== undefined ? `（共 ${job.rowCount} 行）` : ''}`
          : status === 'failed'
            ? (error ?? job?.error ?? '导出任务失败，请重试')
            : '任务已取消。'

  const handleOpenChange = (next: boolean) => {
    if (!next && pending) return
    onOpenChange(next)
  }

  const footer = (
    <>
      <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={pending}>关闭</Button>
      {busy && !pending && onCancel ? (
        <Button variant="secondary" onClick={onCancel}>取消任务</Button>
      ) : null}
      {(status === 'failed' || status === 'canceled') && onRetry ? (
        <Button variant="primary" onClick={onRetry}>重试</Button>
      ) : null}
      {status === 'succeeded' && onDownload ? (
        <Button variant="primary" onClick={onDownload} disabled={!job?.downloadUrl}>下载 CSV</Button>
      ) : null}
    </>
  )

  return (
    <Dialog
      open={open}
      onOpenChange={handleOpenChange}
      title="导出 CSV"
      description={filename ? `文件：${filename}` : '服务端异步生成导出文件'}
      size="sm"
      footer={footer}
    >
      <Stack gap={3} className="hs-export-dialog">
        <Stack direction="row" align="center" gap={2} wrap>
          <Badge tone={tone}>{label}</Badge>
          {job?.id && !pending && job.id.startsWith('__') === false ? (
            <Text variant="caption" tone="tertiary">任务 {job.id}</Text>
          ) : null}
        </Stack>
        {percent !== null ? (
          <Progress value={percent} label="导出进度" />
        ) : null}
        <Text variant="caption" tone={status === 'failed' ? 'danger' : 'secondary'}>{progressText}</Text>
        {status === 'succeeded' && !job?.downloadUrl ? (
          <Text variant="caption" tone="danger">任务已完成但未返回下载地址，请重试或联系服务端检查导出契约。</Text>
        ) : null}
        {error && status !== 'failed' ? <Text variant="caption" tone="danger">{error}</Text> : null}
      </Stack>
    </Dialog>
  )
}
