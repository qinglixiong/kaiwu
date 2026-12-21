/**
 * 我们的 Progress：任务进度条（确定值或不确定态）。
 *   - 行为（数值/ARIA role=progressbar）→ Ark Progress（Zag），不内联。
 *   - 长相 → progress/classic look.css。替换 ExportJobDialog 的原生 progress。
 */
import { Progress as ArkProgress } from '@ark-ui/react/progress'
import type { ReactNode } from 'react'

export interface ProgressProps {
  /** 当前值；null = 不确定态（indeterminate） */
  value: number | null
  max?: number
  label?: ReactNode
  /** 自定义数值文案（如 "3 / 10"）；缺省显示百分比或"进行中" */
  valueText?: ReactNode
}

export function Progress({ value, max = 100, label, valueText }: ProgressProps) {
  const indeterminate = value === null
  const pct = indeterminate ? 0 : Math.round((value / max) * 100)
  return (
    <ArkProgress.Root className="hs-progress-root" value={indeterminate ? undefined : value} max={max}>
      {label || valueText ? (
        <div className="hs-progress-header">
          {label ? <ArkProgress.Label className="hs-progress-label">{label}</ArkProgress.Label> : <span />}
          <ArkProgress.ValueText className="hs-progress-value">
            {valueText ?? (indeterminate ? '进行中…' : `${pct}%`)}
          </ArkProgress.ValueText>
        </div>
      ) : null}
      <ArkProgress.Track className="hs-progress-track" data-state={indeterminate ? 'indeterminate' : 'determinate'}>
        <ArkProgress.Range className="hs-progress-range" />
      </ArkProgress.Track>
    </ArkProgress.Root>
  )
}
