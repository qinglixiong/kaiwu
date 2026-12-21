/**
 * 系统设置页（系统模块）：驾驶舱自身的注册与登录策略，按配置项逐行呈现、弹窗修改。
 * 注册策略（closed / approval / open）、身份字段策略（邮箱/手机 off/optional/required）、安保问题开关；
 * 验证通道只读，由项目服务绑定推导，不在这里手填。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ModulePageProps } from '@kernel/domain/module.ts'
import type { ShellRuntime } from '../../../../../shared/app/assembly.ts'
import type { AdminApi, ChannelStatus, MeState, PolicyView } from '../../../../../shared/app/admin.ts'
import { AuthGate, PagePanel } from '../../../../../shared/ui/AuthGate.tsx'
import { Checkbox } from '@frontends/web/react/ui/components/Checkbox.tsx'
import { Badge } from '@frontends/web/react/ui/components/Badge.tsx'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import type { TableColumn } from '@frontends/web/react/ui/components/Table.tsx'
import { Field as UIField } from '@frontends/web/react/ui/components/Field.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { ManagedTable } from '@frontends/web/react/ui/recipes/ManagedTable.tsx'
import { Notice, SelectField } from '../../../../../shared/ui/shared.tsx'
import { PageShell } from '@frontends/web/react/ui/recipes/PageShell.tsx'

function allowed(me: MeState | null, perm: string): boolean {
  const perms = me?.permissions ?? []
  return perms.includes('*') || perms.includes(perm)
}

const REG_MODES = [
  { label: '仅邀请（closed）— 管理员创建账号，不开放自助注册', value: 'closed' },
  { label: '审批制（approval）— 可提交注册申请，管理员审批通过后才能登录', value: 'approval' },
  { label: '开放注册（open）— 注册后直接登录（默认成员角色）', value: 'open' },
]
const FIELD_MODES = [
  { label: '不要（off）', value: 'off' },
  { label: '可选（optional）', value: 'optional' },
  { label: '必填（required）', value: 'required' },
]
const REG_SHORT: Record<string, string> = { closed: '仅邀请', approval: '审批制', open: '开放注册' }
const FIELD_SHORT: Record<string, string> = { off: '不要', optional: '可选', required: '必填' }

type SettingRow = {
  key: string
  label: string
  group: string
  value: string
  detail: string
  editable: boolean
  channel?: { available: boolean }
}

function SettingsView({ admin }: { admin: AdminApi }) {
  const [me, setMe] = useState<MeState | null>(null)
  const [policy, setPolicy] = useState<PolicyView | null>(null)
  const [channels, setChannels] = useState<ChannelStatus | null>(null)
  const [editingKey, setEditingKey] = useState('')
  const [draftValue, setDraftValue] = useState('')
  const [draftBool, setDraftBool] = useState(false)
  const [dialogError, setDialogError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [saving, setSaving] = useState(false)

  const load = useCallback(async () => {
    try {
      const state = await admin.me()
      setMe(state)
      if (!state.authenticated) return
      const out = await admin.getSettings()
      setPolicy(out.policy)
      setChannels(out.channels)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [admin])

  useEffect(() => { void load() }, [load])

  const canEdit = allowed(me, 'settings.manage')

  function openEdit(row: SettingRow) {
    if (!policy || !row.editable) return
    setDialogError(''); setError(''); setNotice('')
    setEditingKey(row.key)
    if (row.key === 'securityQuestion') { setDraftBool(policy.securityQuestion); setDraftValue('') }
    else {
      const cur = row.key === 'registrationMode' ? policy.registrationMode : row.key === 'emailMode' ? policy.emailMode : policy.phoneMode
      setDraftValue(cur); setDraftBool(false)
    }
  }

  async function saveEdit() {
    if (!policy || !editingKey) return
    setDialogError(''); setSaving(true)
    try {
      const next: PolicyView = {
        ...policy,
        ...(editingKey === 'registrationMode' ? { registrationMode: draftValue as PolicyView['registrationMode'] } : {}),
        ...(editingKey === 'emailMode' ? { emailMode: draftValue as PolicyView['emailMode'] } : {}),
        ...(editingKey === 'phoneMode' ? { phoneMode: draftValue as PolicyView['phoneMode'] } : {}),
        ...(editingKey === 'securityQuestion' ? { securityQuestion: draftBool } : {}),
      }
      const out = await admin.updateSettings({
        registrationMode: next.registrationMode, emailMode: next.emailMode,
        phoneMode: next.phoneMode, securityQuestion: next.securityQuestion,
      })
      setPolicy(out.policy)
      setNotice('设置已保存，立即生效。')
      setEditingKey('')
      await load()
    } catch (e) {
      setDialogError(e instanceof Error ? e.message : String(e))
    } finally {
      setSaving(false)
    }
  }

  const rows: SettingRow[] = useMemo(() => {
    const list: SettingRow[] = []
    if (policy) {
      list.push(
        { key: 'registrationMode', label: '开户方式', group: '注册策略', value: REG_SHORT[policy.registrationMode] ?? policy.registrationMode, detail: REG_MODES.find((m) => m.value === policy.registrationMode)?.label ?? '—', editable: canEdit },
        { key: 'emailMode', label: '邮箱字段', group: '身份字段', value: FIELD_SHORT[policy.emailMode] ?? policy.emailMode, detail: '注册或邀请账号时邮箱是否必填。', editable: canEdit },
        { key: 'phoneMode', label: '手机字段', group: '身份字段', value: FIELD_SHORT[policy.phoneMode] ?? policy.phoneMode, detail: '注册或邀请账号时手机号是否必填。', editable: canEdit },
        { key: 'securityQuestion', label: '安保问题', group: '找回密码', value: policy.securityQuestion ? '开启' : '关闭', detail: '找回密码的备用方式，默认关闭；本期仅保留开关。', editable: canEdit },
      )
    }
    if (channels) {
      list.push(
        { key: 'channel:email', label: '邮件通道', group: '验证通道（只读）', value: channels.email.available ? `可用 · ${channels.email.service}` : '不可用', detail: channels.email.available ? '决定登录页“忘记密码？”与邀请/重置邮件是否可用。' : '未绑定可用邮件服务；可在项目表的项目「配置 → 服务绑定」里绑定。', editable: false, channel: { available: channels.email.available } },
        { key: 'channel:sms', label: '短信通道', group: '验证通道（只读）', value: channels.sms.available ? `可用 · ${channels.sms.service ?? '—'}` : '不可用', detail: channels.sms.available ? '用于短信验证码与通知。' : '本期仅预留接口，未接供应商。', editable: false, channel: { available: channels.sms.available } },
      )
    }
    return list
  }, [policy, channels, canEdit])

  const columns: TableColumn<SettingRow>[] = [
    {
      key: 'label',
      title: '配置项',
      colWidth: { preset: 'name-md' },
      render: (r) => (
        <>
          <Text weight={500}>{r.label}</Text>
          <Text variant="caption" tone="tertiary"> · {r.group}</Text>
        </>
      ),
    },
    {
      key: 'value',
      title: '当前值',
      colWidth: { preset: 'text-md' },
      render: (r) => r.channel
        ? <Stack direction="row" gap={2} align="center"><Badge tone={r.channel.available ? 'success' : 'neutral'}>{r.channel.available ? '可用' : '不可用'}</Badge><Text variant="caption" tone="secondary">{r.value}</Text></Stack>
        : <Text weight={500}>{r.value}</Text>,
    },
    { key: 'detail', title: '说明', muted: true, render: (r) => r.detail },
    {
      key: 'actions',
      title: '',
      colWidth: { preset: 'op' },
      align: 'right',
      render: (r) => r.editable
        ? <Button size="sm" variant="secondary" onClick={() => openEdit(r)}>修改</Button>
        : <Text variant="caption" tone="tertiary">只读</Text>,
    },
  ]

  const editingRow = rows.find((r) => r.key === editingKey)

  return (
    <>
      <PageShell
        title="系统设置"
        description="驾驶舱自身的账户与登录策略（不同项目可各有自己的设置）。每行一项，点击「修改」弹窗调整；验证通道只读，由服务绑定自动推导。"
      >
        <Stack gap={3}>
          {error ? <Notice value={error} /> : null}
          {notice ? <Notice tone="success" value={notice} /> : null}
          {!canEdit ? <Notice tone="info" value="当前账号只有查看权限，不能修改设置。" /> : null}
          <ManagedTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.key}
            searchText={(r) => [r.label, r.group, r.value, r.detail].join(' ').toLowerCase()}
            searchPlaceholder="搜索设置项"
            pageSize={20}
            minWidth={880}
            emptyText={policy ? '暂无设置项' : '加载中或无权查看…'}
          />
        </Stack>

        <FormDialog
          open={Boolean(editingKey)}
          onOpenChange={(open) => { if (!open) { setEditingKey(''); setDialogError('') } }}
          title={editingRow ? `修改 · ${editingRow.label}` : '修改设置'}
          description={editingRow?.detail}
          submitText="保存修改"
          saving={saving}
          error={dialogError}
          onSubmit={() => void saveEdit()}
          size="md"
        >
          <div className="hs-form-grid">
            {editingKey === 'registrationMode' ? (
              <SelectField label="开户方式" value={draftValue} onChange={setDraftValue} options={REG_MODES} full />
            ) : null}
            {editingKey === 'emailMode' ? (
              <SelectField label="邮箱字段" value={draftValue} onChange={setDraftValue} options={FIELD_MODES} full />
            ) : null}
            {editingKey === 'phoneMode' ? (
              <SelectField label="手机字段" value={draftValue} onChange={setDraftValue} options={FIELD_MODES} full />
            ) : null}
            {editingKey === 'securityQuestion' ? (
              <UIField label="安保问题" helper="找回密码的备用方式，默认关闭；本期仅保留开关。" className="hs-form-field is-full">
                <Checkbox label="启用安保问题" checked={draftBool} onCheckedChange={setDraftBool} />
              </UIField>
            ) : null}
          </div>
        </FormDialog>
      </PageShell>
    </>
  )
}

export default function SettingsRoute({ runtime }: ModulePageProps) {
  const { admin } = runtime as ShellRuntime
  if (!admin) return <PagePanel><Text tone="secondary">未接入账户体系</Text></PagePanel>
  return (
    <AuthGate admin={admin}>
      <PagePanel>
        <SettingsView admin={admin} />
      </PagePanel>
    </AuthGate>
  )
}
