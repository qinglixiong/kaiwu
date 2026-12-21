import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { AdminApi, MeState } from '../app/admin.ts'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Icon } from '@frontends/web/react/ui/components/Icon.tsx'
import { Field, Notice } from './shared.tsx'

// ---------- 登录 / 首次初始化 / 忘记密码 / 重置密码 ----------

type Screen = 'login' | 'forgot' | 'reset' | 'register' | 'mfa'

function AuthCard({ title = '驾驶舱', description, children }: { title?: string; description: ReactNode; children: ReactNode }) {
  return (
    <div className="hs-panel hs-dash-auth-panel">
      <div className="hs-dash-auth-head">
        <span className="hs-dash-auth-mark" aria-hidden="true"><Icon name="layout-grid" size="md" /></span>
        <h1 className="hs-heading-2">{title}</h1>
        <p className="hs-dash-auth-desc">{description}</p>
      </div>
      {children}
    </div>
  )
}

export function AuthScreen({ admin }: { admin: AdminApi }) {
  const [state, setState] = useState<MeState | null>(null)
  const [screen, setScreen] = useState<Screen>('login')
  const [bootstrap, setBootstrap] = useState('')
  const [account, setAccount] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [email, setEmail] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [busy, setBusy] = useState(false)
  const [mfaAccount, setMfaAccount] = useState('')
  const [code, setCode] = useState('')

  useEffect(() => {
    const q = new URLSearchParams(location.search)
    const t = q.get('token')
    if (t) {
      setResetToken(t)
      setScreen('reset')
    } else if (q.get('error') === 'INVALID_TOKEN') {
      setError('重置链接无效或已过期，请重新申请。')
      setScreen('forgot')
    }
    admin.me().then(setState).catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [admin])

  if (!state) {
    return (
      <AuthCard description="正在检查登录状态…">
        {error ? <Notice value={error} /> : null}
      </AuthCard>
    )
  }

  const firstRun = !state.initialized

  async function submitLogin() {
    setBusy(true)
    setError('')
    try {
      if (!account.trim()) throw new Error('请填写账号')
      if (password.length < 6) throw new Error('密码至少 6 位')
      if (firstRun) {
        const boundEmail = email.trim().toLowerCase() || (account.includes('@') ? account.trim().toLowerCase() : '')
        if (!boundEmail || !boundEmail.includes('@')) throw new Error('请填写绑定邮箱（用于找回密码）')
        if (password !== confirm) throw new Error('两次输入的密码不一致')
        await admin.initAdmin(bootstrap, account, password, boundEmail)
      } else {
        const out = await admin.login(account, password)
        if (out.twoFactorRequired) {
          setMfaAccount(account.trim())
          setPassword('')
          setCode('')
          setInfo('')
          setScreen('mfa')
          return
        }
      }
      location.reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function submitMfa() {
    setBusy(true)
    setError('')
    try {
      if (!code.trim()) throw new Error('请填写验证码或备份码')
      await admin.verifyMfa(code.trim(), mfaAccount || undefined)
      location.reload()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function submitForgot() {
    setBusy(true)
    setError('')
    setInfo('')
    try {
      if (!email.trim() || !email.includes('@')) throw new Error('请填写绑定账号的邮箱')
      await admin.requestPasswordReset(email.trim().toLowerCase())
      setInfo('如果该邮箱已绑定驾驶舱账号，重置链接已发送到邮箱（30 分钟内有效）。没收到请检查垃圾邮件，或确认是登录页显示的绑定邮箱。')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function submitRegister() {
    setBusy(true)
    setError('')
    setInfo('')
    try {
      if (!email.trim() || !email.includes('@')) throw new Error('请填写有效邮箱')
      if (password.length < 6) throw new Error('密码至少 6 位')
      if (password !== confirm) throw new Error('两次输入的密码不一致')
      const out = await admin.registerAccount({ email: email.trim().toLowerCase(), password, name: account.trim() || undefined })
      if (out.mode === 'approval') {
        setPassword(''); setConfirm(''); setError('')
        setScreen('login')
        setInfo('申请已提交，请等待管理员审批；通过后用该邮箱和密码登录。')
      } else {
        await admin.login(email.trim().toLowerCase(), password)
        location.reload()
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  async function submitReset() {
    setBusy(true)
    setError('')
    try {
      if (password.length < 6) throw new Error('新密码至少 6 位')
      if (password !== confirm) throw new Error('两次输入的新密码不一致')
      await admin.resetPassword(resetToken, password)
      history.replaceState(null, '', location.pathname)
      setResetToken('')
      setPassword('')
      setConfirm('')
      setScreen('login')
      setInfo('密码已重置，请用新密码登录。')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  if (screen === 'mfa') {
    return (
      <AuthCard title="两步验证" description={`账号 ${mfaAccount} 已开启两步验证：输入验证器 App 里的 6 位验证码；手机不在身边时可用一枚备份码（每个只能用一次）。`}>
        <form className="hs-dash-auth-form" onSubmit={(event) => { event.preventDefault(); void submitMfa() }}>
          <Field label="验证码或备份码" value={code} onChange={setCode} type="text" placeholder="6 位数字或 xxxx-xxxx" autocomplete="one-time-code" />
          {error ? <Notice value={error} /> : null}
          <Button type="submit" variant="primary" className="hs-dash-auth-submit" loading={busy}>{busy ? '验证中…' : '验证并登录'}</Button>
          <div className="hs-dash-auth-links">
            <Button variant="ghost" size="sm" onClick={() => { setError(''); setInfo(''); setCode(''); setPassword(''); setScreen('login') }}>返回登录</Button>
          </div>
        </form>
      </AuthCard>
    )
  }

  if (screen === 'reset') {
    return (
      <AuthCard title="设置新密码" description="为账号设置一个新密码，保存后原密码立即失效。">
        <form className="hs-dash-auth-form" onSubmit={(event) => { event.preventDefault(); void submitReset() }}>
          <Field label="新密码" value={password} onChange={setPassword} type="password" helper="至少 6 位" autocomplete="new-password" />
          <Field label="确认新密码" value={confirm} onChange={setConfirm} type="password" autocomplete="new-password" />
          {error ? <Notice value={error} /> : null}
          <Button type="submit" variant="primary" className="hs-dash-auth-submit" loading={busy}>{busy ? '处理中…' : '保存新密码'}</Button>
          <div className="hs-dash-auth-links">
            <Button variant="ghost" size="sm" onClick={() => { history.replaceState(null, '', location.pathname); setResetToken(''); setError(''); setInfo(''); setScreen('login') }}>返回登录</Button>
          </div>
        </form>
      </AuthCard>
    )
  }

  if (screen === 'register') {
    return (
      <AuthCard
        title={state.registrationMode === 'approval' ? '申请账号' : '注册账号'}
        description={state.registrationMode === 'approval' ? '提交后需管理员审批通过才能登录。' : '填写邮箱和密码即可开始使用。'}
      >
        <form className="hs-dash-auth-form" onSubmit={(event) => { event.preventDefault(); void submitRegister() }}>
          <Field label="姓名（可选）" value={account} onChange={setAccount} type="text" placeholder="用于显示的名称" autocomplete="name" />
          <Field label="邮箱" value={email} onChange={setEmail} type="text" placeholder="name@example.com" autocomplete="email" />
          <Field label="密码" value={password} onChange={setPassword} type="password" helper="至少 6 位" autocomplete="new-password" />
          <Field label="确认密码" value={confirm} onChange={setConfirm} type="password" autocomplete="new-password" />
          {error ? <Notice value={error} /> : null}
          <Button type="submit" variant="primary" className="hs-dash-auth-submit" loading={busy}>
            {busy ? '提交中…' : state.registrationMode === 'approval' ? '提交申请' : '注册并登录'}
          </Button>
          <div className="hs-dash-auth-links">
            <Button variant="ghost" size="sm" onClick={() => { setError(''); setInfo(''); setEmail(''); setPassword(''); setConfirm(''); setAccount(''); setScreen('login') }}>返回登录</Button>
          </div>
        </form>
      </AuthCard>
    )
  }

  if (screen === 'forgot') {
    return (
      <AuthCard title="找回密码" description="填写绑定账号的邮箱，系统会发送一封带重置链接的邮件。">
        <form className="hs-dash-auth-form" onSubmit={(event) => { event.preventDefault(); void submitForgot() }}>
          <Field label="绑定邮箱" value={email} onChange={setEmail} type="text" placeholder="name@example.com" autocomplete="email" />
          {info ? <Notice tone="success" value={info} /> : null}
          {error ? <Notice value={error} /> : null}
          <Button type="submit" variant="primary" className="hs-dash-auth-submit" loading={busy}>{busy ? '发送中…' : '发送重置邮件'}</Button>
          <div className="hs-dash-auth-links">
            <Button variant="ghost" size="sm" onClick={() => { setError(''); setInfo(''); setScreen('login') }}>返回登录</Button>
          </div>
        </form>
      </AuthCard>
    )
  }

  return (
    <AuthCard description={firstRun ? '首次初始化：填写部署口令并创建管理员账号。' : '使用账号与密码登录，用户名或邮箱均可。'}>
      <form className="hs-dash-auth-form" onSubmit={(event) => { event.preventDefault(); void submitLogin() }}>
        {firstRun && <Field label="部署口令" value={bootstrap} onChange={setBootstrap} type="password" autocomplete="one-time-code" />}
        <Field label="账号" value={account} onChange={setAccount} type="text" placeholder="用户名或邮箱" autocomplete="username" />
        {firstRun && <Field label="绑定邮箱（用于找回密码）" value={email} onChange={setEmail} type="text" placeholder="name@example.com" autocomplete="email" />}
        <Field label="密码" value={password} onChange={setPassword} type="password" autocomplete={firstRun ? 'new-password' : 'current-password'} />
        {firstRun && <Field label="确认密码" value={confirm} onChange={setConfirm} type="password" autocomplete="new-password" />}
        {info ? <Notice tone="success" value={info} /> : null}
        {error ? <Notice value={error} /> : null}
        <Button type="submit" variant="primary" className="hs-dash-auth-submit" loading={busy}>
          {busy ? '处理中…' : firstRun ? '初始化并登录' : '登录'}
        </Button>
        {!firstRun && (
          <div className="hs-dash-auth-links">
            {state.channels?.email.available ? (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setError(''); setInfo(''); setEmail(''); setScreen('forgot') }}>忘记密码？</Button>
            ) : <span />}
            {state.registrationMode && state.registrationMode !== 'closed' ? (
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setError(''); setInfo(''); setEmail(''); setPassword(''); setConfirm(''); setAccount(''); setScreen('register') }}>
                {state.registrationMode === 'approval' ? '申请账号' : '注册账号'}
              </Button>
            ) : null}
          </div>
        )}
      </form>
    </AuthCard>
  )
}
