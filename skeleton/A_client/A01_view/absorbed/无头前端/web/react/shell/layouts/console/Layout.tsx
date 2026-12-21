/**
 * 布局模板：控制台（shell/console 真版契约）。
 * 结构：顶栏一行通栏（横跨左栏与内容）；下面一行 = 左栏占位 + 左栏面板 + 内容列 + 右栏浮层。
 * 左栏与内容都从顶栏下沿开始；右栏浮层只盖内容区；手机左抽屉。
 * 数字读当前选中的外壳契约（design/shell/console），core 求解几何。
 *
 * 左栏内容由"当前标签"决定：首页用全局导航，文档标签可用自己的侧栏。
 * 运行时几何写回 CSS 变量：--hs-c-shell-frame-rail-width（右栏四至与顶栏左段宽度用）、--hs-c-shell-content-bottom（底栏实测）。
 */

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import type { NavNode, NavSection } from '../../../../../../kernel/domain/nav.ts'
import type { TabDef } from '../../../../../../kernel/domain/tabs.ts'
import type { ProjectProfile } from '../../../../../../kernel/domain/app-model.ts'
import { shellConsoleSpec } from '../../../../../../kernel/design/shell/console/spec.ts'
import { ShellProvider, useShell } from '../../frame/shell-state.tsx'
import { ShellTopBar } from '../../frame/ShellTopBar.tsx'
import { ShellTabs } from '../../frame/ShellTabs.tsx'
import { ShellRail } from '../../frame/ShellRail.tsx'
import type { AppAccountBar, AppAccountIdentity } from '../../../../../../kernel/domain/app-model.ts'

function railAccountAction(
  account: AppAccountBar | undefined,
  custom: ((id: string) => void) | undefined,
  navigate: (path: string) => void,
): ((id: string) => void) | undefined {
  if (!account && !custom) return undefined
  return (id) => {
    const item = account?.items?.find((candidate) => candidate.id === id)
    if (item?.path) navigate(item.path)
    else custom?.(id)
  }
}
import { ShellDrawer } from '../../frame/ShellDrawer.tsx'
import { ShellRight } from '../../frame/ShellRight.tsx'
import { ShellToolbar } from '../../frame/ShellToolbar.tsx'
import { ShellTopActions, type TopActionItem } from '../../frame/ShellTopActions.tsx'
import { ShellStatusBar, type StatusItem } from '../../frame/ShellStatusBar.tsx'
import {
  ShellSlotsProvider,
  SlotOutlet,
  useOptionalShellSlots,
  type SlotContribution,
} from '../../frame/slots.tsx'

const SPEC = shellConsoleSpec

const CONSTS = {
  railMin: SPEC.rail.minWidth,
  railMax: SPEC.rail.maxWidth,
  railDefault: SPEC.rail.defaultWidth,
  railCollapsed: SPEC.rail.collapsedWidth,
  centerMin: SPEC.centerMin,
  autoCollapse: 1024,
  drawer: SPEC.drawerBreakpoint,
  right: {
    trackMin: SPEC.right.trackMin,
    overlayMin: SPEC.right.overlayMin,
    defaultRatio: SPEC.right.defaultRatio,
    maxRatio: SPEC.right.maxRatio,
    edgeGap: SPEC.right.edgeGap,
  },
}

export interface ConsoleLayoutProps {
  children: ReactNode
  /** 首页/全局导航的侧栏 */
  nav?: NavSection[]
  title?: string
  status?: StatusItem[]
  projects?: ProjectProfile[]
  defaultProject?: string
  /** 深链接/刷新：把路径还原成带独立侧栏的标签 */
  resolveTab?: (path: string) => TabDef | null
  /** 顶栏右侧固定动作（搜索/账户等，永不折叠） */
  actions?: ReactNode
  saveLabel?: string
  /** 顶栏中段页面动作带：放不下的收进「更多」 */
  topActions?: TopActionItem[]
  /** 内容区悬浮工具条（模块唯一入口 data-shell-insert="canvas-toolbar"） */
  toolbar?: ReactNode
  /** 内容区右上视图切换（用 ShellViewToggle） */
  viewToggle?: ReactNode
  /** 左栏底部入口 */
  footer?: ReactNode
  onAction?: (node: NavNode) => void
  /** 账号栏声明（左栏底部）；缺省保持地基默认（设置/退出登录） */
  account?: AppAccountBar
  /** 取登录身份（绑定层注入：运行时 admin.me()） */
  resolveAccount?: () => Promise<AppAccountIdentity | null>
  /** 账号栏动作：path 项已在壳内跳转，剩余 id 交给应用（如 logout） */
  onAccountAction?: (id: string) => void
  /** 额外槽位贡献；现有 props 仍是默认内容，槽位为空时视觉不变 */
  slots?: readonly SlotContribution[]
}

function ConsoleFrame({
  children,
  title = '首页',
  status = [],
  actions,
  saveLabel,
  topActions,
  toolbar,
  viewToggle,
  footer,
  onAction,
  account,
  resolveAccount,
  onAccountAction,
}: ConsoleLayoutProps) {
  const { layout, navigate } = useShell()
  const slots = useOptionalShellSlots()
  const hasBottomSlot = (slots?.list('shell.bottom').length ?? 0) > 0
  const mobile = layout.mode === 'mobile'
  const bottomRef = useRef<HTMLDivElement>(null)
  const [bottomHeight, setBottomHeight] = useState(0)

  // 底栏实测高度写回 --hs-c-shell-content-bottom：右栏浮层下不压底栏
  useEffect(() => {
    const el = bottomRef.current
    if (!el) {
      setBottomHeight(0)
      return
    }
    const measure = () => setBottomHeight(el.offsetHeight)
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [status.length, hasBottomSlot])

  const railWidth = layout.rail.mode === 'drawer' ? 0 : layout.rail.width
  const vars: CSSProperties = {
    ['--hs-c-shell-frame-rail-width' as string]: `${railWidth}px`,
    ...(bottomHeight > 0
      ? { ['--hs-c-shell-content-bottom' as string]: `${bottomHeight + SPEC.gap + SPEC.contentInset}px` }
      : {}),
  }

  return (
    <div className="hs-shell" style={vars}>
      <SlotOutlet name="shell.leading" />

      {/* 左栏通高（从窗口顶到底），内容列自负负责自己的顶栏：收起后内容铺满，顶栏自然横跨整个宽度 */}
      <div className="hs-body">
        {mobile ? (
          <ShellDrawer>
            <ShellRail inDrawer footer={footer} onAction={onAction} account={account} resolveIdentity={resolveAccount} onAccountAction={railAccountAction(account, onAccountAction, navigate)} />
          </ShellDrawer>
        ) : (
          <>
            {/* 占位条：左栏宽度由它撑开（展开 148 / 收起 0，200ms 过渡），左栏本身绝对定位 */}
            <div className="hs-rail-space" aria-hidden="true" />
            <ShellRail footer={footer} onAction={onAction} account={account} resolveIdentity={resolveAccount} onAccountAction={railAccountAction(account, onAccountAction, navigate)} />
          </>
        )}

        <div className="hs-main-col">
          <div className="hs-topbar-band hs-panel">
            <ShellTopBar
              title={title}
              saveLabel={saveLabel}
              actions={actions}
              center={topActions && topActions.length > 0 ? <ShellTopActions items={topActions} /> : undefined}
            />
          </div>

          <div className="hs-tabs hs-panel">
            <ShellTabs />
          </div>

          <main className="hs-center hs-panel" id="hs-main" tabIndex={-1}>
            <SlotOutlet name="content.top" />
            {toolbar ? <ShellToolbar>{toolbar}</ShellToolbar> : null}
            {viewToggle}
            {children}
            <SlotOutlet name="content.bottom" />
            <SlotOutlet name="content.overlay" />
          </main>

          {status.length > 0 || hasBottomSlot ? (
            <div className="hs-bottom-wrap hs-panel" ref={bottomRef}>
              <SlotOutlet name="shell.bottom" />
              {status.length > 0 ? <ShellStatusBar items={status} /> : null}
            </div>
          ) : null}
        </div>

        <ShellRight />
      </div>

      <SlotOutlet name="shell.overlay" />
    </div>
  )
}

export function LayoutConsole({ nav = [], resolveTab, slots, resolveAccount, ...props }: ConsoleLayoutProps) {
  // 账号权限只在这里取一次：导航裁剪与账号栏共用同一个身份来源（绑定层可缓存 Promise）。
  const [permissions, setPermissions] = useState<readonly string[] | undefined>(undefined)
  useEffect(() => {
    if (!resolveAccount) return
    let alive = true
    void resolveAccount().then((identity) => {
      if (alive) setPermissions(identity?.permissions)
    }).catch(() => {
      if (alive) setPermissions(undefined)
    })
    return () => { alive = false }
  }, [resolveAccount])
  return (
    <ShellSlotsProvider initial={slots}>
      <ShellProvider
        title={props.title ?? '首页'}
        consts={CONSTS}
        nav={nav}
        permissions={permissions}
        resolveTab={resolveTab}
        projects={props.projects}
        defaultProject={props.defaultProject}
      >
        <ConsoleFrame {...props} resolveAccount={resolveAccount} nav={nav} resolveTab={resolveTab} />
      </ShellProvider>
    </ShellSlotsProvider>
  )
}

export default LayoutConsole
