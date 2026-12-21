/**
 * 账号栏（左栏底部，豆包/CodeBuddy 同款）：
 * 触发器 = 头像首字 + 展示名（身份只在触发器出现一次，菜单不重复）；
 * 菜单 = 应用声明的功能列表（adminOnly 项仅管理员可见）；
 * 未登录 = 登录入口。行为契约：path 项壳内跳转；login/switch/logout 由绑定层语义承接。
 */

import { useEffect, useState } from 'react'
import type { AppAccountBar, AppAccountIdentity } from '../../../../../kernel/domain/app-model.ts'
import { ShellIcon } from './ShellIcon.tsx'
import { DeferredMenu as Menu } from './deferred-menu.tsx'

export function ShellAccountBar({
  config,
  resolveIdentity,
  onAction,
}: {
  config?: AppAccountBar
  /** 取登录身份（绑定层注入：运行时 admin.me()）；不注入时保持默认静态外观 */
  resolveIdentity?: () => Promise<AppAccountIdentity | null>
  onAction?: (id: string) => void
}) {
  const [identity, setIdentity] = useState<AppAccountIdentity | null | undefined>(undefined)

  useEffect(() => {
    if (!resolveIdentity) return
    let alive = true
    resolveIdentity()
      .then((value) => { if (alive) setIdentity(value) })
      .catch(() => { if (alive) setIdentity(null) })
    return () => { alive = false }
  }, [resolveIdentity])

  const isAdmin = identity?.role === 'admin'
  const items = (config?.items ?? [
    { id: 'settings', label: '设置' },
    { id: 'switch', label: '切换账号' },
    { id: 'logout', label: '退出登录' },
  ])
    .filter((item) => !item.adminOnly || isAdmin)
    .map((item) => ({ id: item.id, label: item.label, danger: item.id === 'logout' }))

  // 身份未知的加载态：保持默认外观，避免闪跳
  const loading = resolveIdentity && identity === undefined
  const authed = Boolean(identity)
  const displayName = identity?.name || identity?.email?.split('@')[0] || config?.name || '账户'
  const initial = displayName.slice(0, 1).toUpperCase()

  const avatar = (
    <span className={`hs-account-avatar${authed ? ' is-initial' : ''}`} aria-hidden="true">
      {authed ? initial : <ShellIcon name="user" size="sm" />}
    </span>
  )

  const menuItems = authed || loading
    ? items
    : [{ id: 'login', label: '登录', danger: false }]

  return (
    <div className="hs-rail-foot hs-account-bar">
      <Menu
        trigger={
          <button type="button" className="hs-btn is-ghost is-md hs-account-trigger" aria-label={authed ? `账号：${displayName}` : '登录驾驶舱'}>
            {avatar}
            <span className="hs-nav-label">{loading ? '账户' : authed ? displayName : '登录'}</span>
            {loading ? null : <ShellIcon name="chevronDown" size="xs" className="hs-project-chevron" />}
          </button>
        }
        items={menuItems}
        onSelect={onAction}
      />
    </div>
  )
}
