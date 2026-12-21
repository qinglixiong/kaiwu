/**
 * 左栏：标题行 + 导航树 + 底部入口。收起/展开的唯一入口在顶栏最左侧（这里没有收起键）。
 * 两种形态共用这一棵树：展开=贴在左侧、占宽度；收起=不占宽度，整条消失，
 * 顶栏键悬停/聚焦时同一元素当浮层从左侧滑入覆盖内容。手机由 ShellDrawer 包成整高抽屉（inDrawer）。
 * 右栏是浮层（ShellRight），不在这里渲染任何右侧列。
 */

import type { ReactNode } from 'react'
import type { NavNode } from '../../../../../kernel/domain/nav.ts'
import { NavTree } from './NavTree.tsx'
import { ShellButton } from './ShellButton.tsx'
import { ShellIcon } from './ShellIcon.tsx'
import { SlotOutlet } from './slots.tsx'
import { useShell } from './shell-state.tsx'
import { ShellAccountBar } from './ShellAccountBar.tsx'
import type { AppAccountBar, AppAccountIdentity } from '../../../../../kernel/domain/app-model.ts'
import { DeferredMenu as Menu } from './deferred-menu.tsx'

export function ShellRail({
  footer,
  onAction,
  inDrawer = false,
  account,
  resolveIdentity,
  onAccountAction,
}: {
  footer?: ReactNode
  onAction?: (node: NavNode) => void
  /** 手机抽屉内渲染：撑满抽屉面板，关闭键收抽屉 */
  inDrawer?: boolean
  /** 账号栏声明（菜单项/显示名）；缺省为「设置 / 退出登录」。所有项目通用 */
  account?: AppAccountBar
  /** 取登录身份（绑定层注入）；未注入保持默认静态外观 */
  resolveIdentity?: () => Promise<AppAccountIdentity | null>
  /** 账号栏菜单点击 */
  onAccountAction?: (id: string) => void
}) {
  const {
    layout,
    railCollapsed,
    closeDrawer,
    railSections,
    railTitle,
    railIsModule,
    navigate,
    railPreviewOpen,
    openRailPreview,
    scheduleRailPreviewClose,
    cancelRailPreviewClose,
    switcher,
  } = useShell()
  const mobile = layout.mode === 'mobile'
  // 桌面收起态：同一棵树当浮层用，不占宽度、不出图标条
  const flyout = !mobile && !inDrawer && railCollapsed
  const flyoutOpen = flyout && railPreviewOpen

  const currentProject = switcher?.options.find((o) => o.id === switcher.currentId)

  return (
    <aside
      id="hs-rail"
      className={`hs-rail hs-panel${inDrawer ? ' is-drawer' : ''}`}
      data-collapsed={flyout ? 'true' : 'false'}
      data-open={flyout ? String(flyoutOpen) : undefined}
      aria-hidden={flyout && !flyoutOpen ? true : undefined}
      inert={flyout && !flyoutOpen ? true : undefined}
      onPointerEnter={flyout ? openRailPreview : undefined}
      onPointerLeave={flyout ? scheduleRailPreviewClose : undefined}
      onFocus={flyout ? openRailPreview : undefined}
      onBlur={
        flyout
          ? (event) => {
              const next = event.relatedTarget
              if (!next || !event.currentTarget.contains(next as Node)) scheduleRailPreviewClose()
            }
          : undefined
      }
    >
      <div className="hs-row hs-rail-head">
        {railIsModule ? (
          <ShellButton
            variant="ghost"
            icon="arrowLeft"
            iconOnly
            title="返回全部导航"
            aria-label="返回全部导航"
            onClick={() => navigate('/')}
          />
        ) : null}
        <SlotOutlet name="rail.brand.mark" />
        {switcher ? (
          <Menu
            trigger={
              <button type="button" className="hs-btn is-ghost is-md hs-project-switch" aria-label="切换项目">
                <span className="hs-project-mark" aria-hidden="true"><ShellIcon name="grid" size="sm" /></span>
                <span className="hs-nav-label">{currentProject?.title ?? '项目'}</span>
                <ShellIcon name="chevronDown" size="xs" className="hs-project-chevron" />
              </button>
            }
            items={switcher.options.map((option) => ({
              id: option.id,
              label: option.title,
              checked: option.id === switcher.currentId,
            }))}
            onSelect={switcher.switchTo}
          />
        ) : (
          <SlotOutlet name="rail.brand.name" fallback={<span className="hs-rail-title">{railTitle}</span>} />
        )}
        {inDrawer ? (
          <ShellButton
            className="hs-rail-close"
            variant="ghost"
            icon="close"
            iconOnly
            title="关闭导航"
            aria-label="关闭导航"
            onClick={closeDrawer}
          />
        ) : null}
      </div>
      <SlotOutlet name="rail.primary" />
      <div className="hs-rail-scroll">
        <SlotOutlet name="rail.nav.before" />
        <NavTree sections={railSections} onAction={onAction} />
        <SlotOutlet name="rail.nav.after" />
      </div>
      {/* 账号栏：所有项目通用，固定在左栏底部（豆包/CodeBuddy 同款）。
          身份感知（头像首字/角色徽标/身份卡/adminOnly）在 ShellAccountBar。 */}
      <ShellAccountBar config={account} resolveIdentity={resolveIdentity} onAction={onAccountAction} />
      <SlotOutlet name="rail.footer" />
      {footer ? <div className="hs-rail-foot">{footer}</div> : null}
    </aside>
  )
}
