/** 配方预览：ExportJobDialog。服务端异步导出任务的进度、取消、重试与下载。 */

import { useState } from 'react'
import { ExportJobDialog } from '../../../../ui/recipes/ExportJobDialog.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import type { TableExportJob } from '../../../../../../../kernel/domain/table-export.ts'
import { DemoRow } from '../../preview-kit.tsx'

const runningJob: TableExportJob = { id: 'exp-demo', status: 'running', filename: 'products.csv', progress: 0.62 }
const doneJob: TableExportJob = {
  id: 'exp-demo',
  status: 'succeeded',
  filename: 'products.csv',
  downloadUrl: 'blob:preview',
  rowCount: 1280,
  progress: 1,
}

export default function ExportJobDialogDemo() {
  const [open, setOpen] = useState(false)
  const [job, setJob] = useState<TableExportJob | null>(runningJob)
  return (
    <Stack gap={3}>
      <DemoRow label="打开后展示导出中进度，可取消；完成态可下载">
        <Button onClick={() => { setJob(runningJob); setOpen(true) }}>打开导出任务</Button>
        <Button variant="secondary" onClick={() => { setJob(doneJob); setOpen(true) }}>打开完成态</Button>
      </DemoRow>
      <ExportJobDialog
        open={open}
        job={job}
        onOpenChange={setOpen}
        onCancel={() => setJob((prev) => (prev ? { ...prev, status: 'canceled' } : prev))}
        onRetry={() => setJob(runningJob)}
        onDownload={() => toast.create({ title: '开始下载 products.csv', description: '演示环境不创建真实文件', type: 'info' })}
      />
    </Stack>
  )
}
