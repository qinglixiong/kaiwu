/**
 * 两步验证自助面板（账户与安全页）：
 * 开启 = 密码确认 → 扫码/手输密钥 → 一次 6 位验证码确认（避免配错 App 把自己锁在外面）→ 备份码只显示这一次。
 * 关闭 = 密码确认。全部动作走服务端 auth.mfa.* 动作并写入审计。
 */
import { useState } from 'react'
import type { AdminApi, MeState } from '../app/admin.ts'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Stack } from '@frontends/web/react/ui/components/Stack.tsx'
import { Text } from '@frontends/web/react/ui/components/Text.tsx'
import { FormDialog } from '@frontends/web/react/ui/recipes/FormDialog.tsx'
import { Field, Notice } from './shared.tsx'
import { QrCode } from './QrCode.tsx'

/** 从 otpauth:// 链接里取手动录入用密钥（扫不了码时的兜底） */
function secretOf(uri: string): string {
  try { return new URL(uri).searchParams.get('secret') ?? '' } catch { return '' }
}

export function MfaPanel({ admin, me, onChanged }: {
  admin: AdminApi
  me: MeState
  onChanged: () => Promise<void> | void
}) {
  const enabled = Boolean(me.mfa?.enabled)
  const [password, setPassword] = useState('')
  const [enableOpen, setEnableOpen] = useState(false)
  const [disableOpen, setDisableOpen] = useState(false)
  const [enroll, setEnroll] = useState<{ totpURI: string; backupCodes: string[] } | null>(null)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  async function startEnable() {
    setError('')
    if (!password) { setError('请输入当前密码以确认身份'); return }
    setBusy(true)
    try {
      const out = await admin.enableTwoFactor(password)
      setEnroll(out)
      setPassword('')
      setCode('')
      setEnableOpen(false)
      setNotice('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function confirmEnable() {
    setError(''); setNotice('')
    const c = code.trim()
    if (!/^\d{6}$/.test(c)) { setError('请输入验证器 App 中的 6 位数字验证码'); return }
    setBusy(true)
    try {
      await admin.confirmTwoFactor(c)
      setEnroll(null)
      setCode('')
      setNotice('两步验证已开启：下次登录在密码之后还需要输入验证器 App 的 6 位验证码（或一枚备份码）。')
      await onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function confirmDisable() {
    setError('')
    if (!password) { setError('请输入当前密码以确认身份'); return }
    setBusy(true)
    try {
      await admin.disableTwoFactor(password)
      setDisableOpen(false)
      setPassword('')
      setNotice('两步验证已关闭：现在登录只需要密码。')
      await onChanged()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const dialogOpen = enableOpen || disableOpen
  const secret = enroll ? secretOf(enroll.totpURI) : ''

  return (
    <>
      <Stack gap={3}>
        {error && !dialogOpen ? <Notice value={error} /> : null}
        {notice ? <Notice tone="success" value={notice} /> : null}

        {enabled && !enroll ? (
          <>
            <Text>两步验证已开启。登录时在密码之后还需要输入验证器 App 的 6 位验证码；手机丢失时可用一枚一次性备份码登录。</Text>
            <div className="hs-dash-row">
              <Button size="sm" variant="secondary" onClick={() => { setError(''); setNotice(''); setPassword(''); setDisableOpen(true) }}>关闭两步验证</Button>
            </div>
          </>
        ) : null}

        {!enabled && !enroll ? (
          <>
            <Text>两步验证未开启。开启后登录需要「密码 + 验证器 App 的 6 位验证码」，密码泄露也进不来。</Text>
            <div className="hs-dash-row">
              <Button size="sm" variant="primary" onClick={() => { setError(''); setNotice(''); setPassword(''); setEnableOpen(true) }}>开启两步验证</Button>
            </div>
          </>
        ) : null}

        {enroll ? (
          <div className="hs-dash-row">
            <QrCode text={enroll.totpURI} label="两步验证绑定二维码" />
            <Stack gap={3}>
              <Text>① 用验证器 App（Google Authenticator、Microsoft Authenticator、1Password 等）扫描左侧二维码；扫不了就手动输入这串密钥：</Text>
              <code className="hs-code-block">{secret}</code>
              <Text>② 把下面的备份码存进密码管理器或抄到纸上：只显示这一次，每个只能用一次。</Text>
              <ul className="hs-dash-backup-codes">
                {enroll.backupCodes.map((c) => <li key={c}><code className="hs-code-block">{c}</code></li>)}
              </ul>
              <Field
                label="③ 输入验证器 App 显示的 6 位验证码以确认开启"
                value={code}
                onChange={setCode}
                type="text"
                placeholder="000000"
                autocomplete="one-time-code"
                full
              />
              <div className="hs-dash-row">
                <Button size="sm" variant="primary" loading={busy} onClick={() => void confirmEnable()}>确认开启</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setEnroll(null); setCode(''); setError(''); setNotice('') }}>取消</Button>
              </div>
            </Stack>
          </div>
        ) : null}
      </Stack>

      <FormDialog
        open={enableOpen}
        onOpenChange={(next) => { setEnableOpen(next); if (!next) { setPassword(''); setError('') } }}
        title="开启两步验证"
        description="先输入当前密码确认是你本人操作；下一步会给出绑定二维码与一次性备份码。"
        submitText="下一步：绑定验证器"
        saving={busy}
        error={error}
        onSubmit={() => void startEnable()}
        size="md"
      >
        <Field label="当前密码" value={password} onChange={setPassword} type="password" autocomplete="current-password" full />
      </FormDialog>

      <FormDialog
        open={disableOpen}
        onOpenChange={(next) => { setDisableOpen(next); if (!next) { setPassword(''); setError('') } }}
        title="关闭两步验证"
        description="关闭后登录只需要密码，确认后立即生效；验证器绑定与备份码同时作废。"
        submitText="确认关闭"
        saving={busy}
        error={error}
        onSubmit={() => void confirmDisable()}
        size="md"
      >
        <Field label="当前密码" value={password} onChange={setPassword} type="password" autocomplete="current-password" full />
      </FormDialog>
    </>
  )
}
