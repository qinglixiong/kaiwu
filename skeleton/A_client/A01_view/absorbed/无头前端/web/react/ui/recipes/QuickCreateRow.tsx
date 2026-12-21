/**
 * QuickCreateRow：空行快录（页尾一行输入，连续录入）。
 * 回车提交、提交成功清空输入；不合法的填错提示就地显示（error 槽）。
 * 渲染进 Table 的 footer 槽；业务提交由调用方的 onSubmit 接线。
 */
import { useState, type ReactNode } from 'react'
import { Input } from '../components/Input.tsx'
import { Select } from '../components/Select.tsx'
import { Button } from '../components/Button.tsx'
import type { QuickCreateSpec } from '../../../../../kernel/domain/view-spec.ts'

export function QuickCreateRow({ spec, error }: { spec: QuickCreateSpec; error?: ReactNode }) {
  const empty = () => Object.fromEntries(spec.fields.map((field) => [field.key, '']))
  const [values, setValues] = useState<Record<string, string>>(empty)
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    setBusy(true)
    try {
      await spec.onSubmit(values)
      setValues(empty())
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="hs-quick-create" data-busy={busy ? '1' : undefined}>
      {spec.fields.map((field) => {
        const value = values[field.key] ?? ''
        const set = (next: string) => setValues((prev) => ({ ...prev, [field.key]: next }))
        const label = field.label ?? field.placeholder ?? field.key
        return field.kind === 'select' ? (
          <Select
            key={field.key}
            className="hs-quick-create-field"
            items={[...(field.options ?? [])]}
            value={value || undefined}
            placeholder={field.placeholder ?? label}
            onValueChange={set}
          />
        ) : (
          <Input
            key={field.key}
            inputSize="sm"
            className="hs-quick-create-field"
            type={field.kind === 'number' ? 'number' : 'text'}
            value={value}
            aria-label={label}
            placeholder={field.placeholder ?? label}
            onChange={(event) => set(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                void submit()
              }
            }}
          />
        )
      })}
      <Button size="sm" variant="primary" loading={busy} onClick={() => void submit()}>
        {spec.submitLabel ?? '添加'}
      </Button>
      {error ? <span className="hs-quick-create-error">{error}</span> : null}
    </div>
  )
}