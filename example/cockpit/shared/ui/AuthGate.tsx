/**
 * 登录门 + 页面容器：多个模块的页面共用同一套"先确认登录身份，再渲染页面"。
 * 只做门与容器，不认识具体业务页；页面自己决定渲染什么。
 */

import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { AdminApi, MeState } from '../app/admin.ts'
import { Button } from '@frontends/web/react/ui/components/Button.tsx'
import { Icon } from '@frontends/web/react/ui/components/Icon.tsx'
import { Field, Notice } from './shared.tsx'
import { AuthScreen } from './AuthScreen.tsx'
import './pages.css'

/** 页面滚动容器：外壳内容区里统一的内边距与滚动行为 */
export function PagePanel({ children }: { children: ReactNode }) {
  return (
    <div className="hs-dash-page-scroll">
      <div className="hs-dash-page-scroll-body">{children}</div>
    </div>
  )
}

function ForceChangePassword({ admin, onDone }: { admin: AdminApi; onDone: () => void }) {
  const [oldPassword, setOldPassword] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit() {
    setError('')
    if (!oldPassword) { setError('请填写当前密码'); return }
    if (next.length < 6) { setError('新密码至少 6 位'); return }
    if (next !== confirm) { setError('两次输入的新密码不一致'); return }
    setBusy(true)
    try {
      await admin.changePassword(oldPassword, next)
      onDone()
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="hs-panel hs-dash-auth-panel">
      <div className="hs-dash-auth-head">
        <span className="hs-dash-auth-mark" aria-hidden="true"><Icon name="lock" size="md" /></span>
        <h1 className="hs-heading-2">设置新密码</h1>
        <p className="hs-dash-auth-desc">首次登录或密码由管理员重置后，须先设置自己的新密码才能继续使用。</p>
      </div>
      <form className="hs-dash-auth-form" onSubmit={(event) => { event.preventDefault(); void submit() }}>
        <Field label="当前密码（一次性初始口令或原密码）" value={oldPassword} onChange={setOldPassword} type="password" autocomplete="current-password" />
        <Field label="新密码" value={next} onChange={setNext} type="password" helper="至少 6 位" autocomplete="new-password" />
        <Field label="确认新密码" value={confirm} onChange={setConfirm} type="password" autocomplete="new-password" />
        {error ? <Notice value={error} /> : null}
        <Button type="submit" variant="primary" className="hs-dash-auth-submit" loading={busy}>{busy ? '保存中…' : '设置新密码'}</Button>
      </form>
    </div>
  )
}

// 同一页面会话内记住最近一次登录态：切页重新挂载页面时先按已知状态渲染，
// 同时后台再向服务端确认一次；避免每切一页都闪一下「正在检查登录状态…」。
const meCache = new WeakMap<AdminApi, MeState>()

export function AuthGate({ admin, children }: { admin?: AdminApi; children: ReactNode }) {
  const cached = admin ? meCache.get(admin) : undefined
  const [authed, setAuthed] = useState(!admin || Boolean(cached?.authenticated))
  const [checking, setChecking] = useState(Boolean(admin) && !cached)
  const [me, setMe] = useState<MeState | null>(cached ?? null)

  useEffect(() => {
    if (!admin) return
    let alive = true
    admin
      .me()
      .then((state) => {
        meCache.set(admin, state)
        if (!alive) return
        setMe(state)
        setAuthed(state.authenticated)
      })
      .catch(() => {
        // 网络失败时保留已知登录态；没有已知状态则按未登录展示。
        if (alive && !meCache.has(admin)) setAuthed(false)
      })
      .finally(() => {
        if (alive) setChecking(false)
      })
    return () => {
      alive = false
    }
  }, [admin])

  if (admin && checking) {
    return (
      <div className="hs-canvas hs-dash-auth-canvas">
        <div className="hs-panel hs-dash-auth-panel">
          <div className="hs-dash-auth-head">
            <span className="hs-dash-auth-mark" aria-hidden="true"><Icon name="layout-grid" size="md" /></span>
            <h1 className="hs-heading-2">驾驶舱</h1>
            <p className="hs-dash-auth-desc">正在检查登录状态…</p>
          </div>
        </div>
      </div>
    )
  }

  if (admin && !authed) {
    return (
      <div className="hs-canvas hs-dash-auth-canvas">
        <AuthScreen admin={admin} />
      </div>
    )
  }

  if (admin && me?.mustChangePassword) {
    return (
      <div className="hs-canvas hs-dash-auth-canvas">
        <ForceChangePassword admin={admin} onDone={() => location.reload()} />
      </div>
    )
  }

  return <>{children}</>
}
