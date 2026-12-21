/**
 * 本项目页面共享件（只放 React 绑定）：字段/提示。
 * 业务词汇表在 projects/cockpit/shared/domain/vocabulary.ts，时间格式在 kernel/domain/format.ts——
 * 这里是框架层，不持有产品事实。
 */

import { Input } from '@frontends/web/react/ui/components/Input.tsx'
import { Select } from '@frontends/web/react/ui/components/Select.tsx'
import { Field as UIField } from '@frontends/web/react/ui/components/Field.tsx'
import { Alert } from '@frontends/web/react/ui/components/Alert.tsx'

export function Field({ label, value, onChange, type = 'text', placeholder, helper, full = false, disabled = false, autocomplete, revealable }: {
  label: string
  value: string
  onChange: (v: string) => void
  type?: string
  placeholder?: string
  helper?: string
  full?: boolean
  disabled?: boolean
  /** 原生 autocomplete 提示（如 username / current-password / new-password / email） */
  autocomplete?: string
  /** type=password 时显示"显示/隐藏密码"切换；密码字段默认开启 */
  revealable?: boolean
}) {
  const isPassword = type === 'password'
  return (
    <UIField label={label} helper={helper} className={full ? 'hs-form-field is-full' : 'hs-form-field'}>
      <Input
        type={type}
        value={value}
        placeholder={placeholder}
        disabled={disabled}
        autoComplete={autocomplete}
        revealable={revealable ?? isPassword}
        onChange={(e) => onChange(e.target.value)}
      />
    </UIField>
  )
}

export type NoticeTone = 'danger' | 'success' | 'info' | 'warning'

/** 提示条：委托地基 Alert 组件（四语气软底深字），错误默认 role=alert。 */
export function Notice({ value, tone = 'danger' }: { value?: string; tone?: NoticeTone }) {
  if (!value) return null
  return <Alert tone={tone}>{value}</Alert>
}

export function SelectField({ label, value, onChange, options, full = false, disabled = false, helper, placeholder }: {
  label: string
  value: string
  onChange: (v: string) => void
  options: readonly (string | { label: string; value: string })[]
  full?: boolean
  disabled?: boolean
  helper?: string
  placeholder?: string
}) {
  return (
    <UIField label={label} helper={helper} className={full ? 'hs-form-field is-full' : 'hs-form-field'}>
      <Select items={options} value={value || undefined} onValueChange={onChange} disabled={disabled} placeholder={placeholder} />
    </UIField>
  )
}
