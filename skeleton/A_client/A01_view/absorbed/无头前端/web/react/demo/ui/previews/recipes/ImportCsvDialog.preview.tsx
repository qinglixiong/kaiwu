/** 配方预览：ImportCsvDialog。CSV 导入预览、校验与错误行反馈。 */

import { useState } from 'react'
import { ImportCsvDialog } from '../../../../ui/recipes/ImportCsvDialog.tsx'
import { Button } from '../../../../ui/components/Button.tsx'
import { Stack } from '../../../../ui/components/Stack.tsx'
import { toast } from '../../../../ui/components/Toast.tsx'
import type { TableImportSpec } from '../../../../../../../kernel/domain/table-import.ts'
import { DemoRow } from '../../preview-kit.tsx'

const sampleMatrix = [
  ['品名', '库存'],
  ['螺丝', '12'],
  ['', '5'],
  ['螺母', 'abc'],
  ['垫片', '8'],
]

const spec: TableImportSpec = {
  title: '导入商品 CSV',
  description: '品名与库存必填，错误行标出行号并可跳过。',
  columns: [
    { key: 'name', title: '品名', required: true },
    {
      key: 'qty',
      title: '库存',
      required: true,
      parse: (raw) => {
        const value = Number(raw)
        return Number.isInteger(value) && value >= 0 ? value : { ok: false as const, error: '需为非负整数' }
      },
    },
  ],
  onImport: async (rows, plan) => {
    await new Promise((resolve) => setTimeout(resolve, 150))
    toast.create({ title: `已导入 ${rows.length} 行`, description: plan.errorCount > 0 ? `已跳过 ${plan.errorCount} 条错误行` : undefined, type: 'success' })
  },
}

export default function ImportCsvDialogDemo() {
  const [open, setOpen] = useState(false)
  return (
    <Stack gap={3}>
      <DemoRow label="示例 CSV 含必填空品名与坏库存">
        <Button onClick={() => setOpen(true)}>打开导入预览</Button>
      </DemoRow>
      <ImportCsvDialog
        open={open}
        filename="products.csv"
        matrix={sampleMatrix}
        spec={spec}
        onOpenChange={setOpen}
        onConfirm={async (rows, plan) => {
          await spec.onImport(rows, plan)
        }}
      />
    </Stack>
  )
}
