/**
 * 外壳运行时状态：当前路径、左栏收起、手机抽屉、导航展开、标签、右栏浮层。
 *
 * 标签是"文档"：当前标签决定左栏内容（独立侧栏），全局导航只是首页的侧栏。
 * 路径是唯一真相：前进/后退、刷新、深链接都按 URL 还原标签与侧栏。
 * 右栏一律浮层（不占列）：收起只隐藏不卸载，面板内滚动/表单/数据保留。
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import type { ProjectProfile } from '../../../../../kernel/domain/app-model.ts'
import { DEFAULT_LAYOUT_CONST, solveLayout, type LayoutConst, type LayoutResult } from '../../../../../kernel/domain/layout.ts'
import {
  breadcrumbs,
  filterNavByAccess,
  navForProject,
  projectOfPath,
  projectOptions,
  sectionEntry,
  type Breadcrumb,
  type NavSection,
} from '../../../../../kernel/domain/nav.ts'
import {
  closeAllTabs as closeAllTabsModel,
  closeTab as closeTabModel,
  matchTab,
  openTab as openTabModel,
  renameTab,
  resolveRail,
  syncResolvedTab,
  tabsForProject,
  type TabDef,
} from '../../../../../kernel/domain/tabs.ts'

/** 右栏面板定义：dock=bottom 的工具窗在手机上变底部抽屉 */
export interface RightPanelDef {
  title: string
  node: ReactNode
  dock?: 'right' | 'bottom'
}

interface ShellContextValue {
  activePath: string
  navigate: (path: string) => void
  /** 点标签：跨项目标签会先切到标签所属项目，再跳路径 */
  navigateToTab: (tab: TabDef) => void
  openTab: (tab: TabDef) => void
  setTabTitle: (path: string, title: string) => void
  layout: LayoutResult
  railCollapsed: boolean
  toggleRail: () => void
  /** 收起态浮层：顶栏折叠键悬停/聚焦时整棵导航树浮出（覆盖内容，不占列） */
  railPreviewOpen: boolean
  openRailPreview: () => void
  closeRailPreview: () => void
  /** 收浮层前留一点余量：指针从折叠键移进浮层时不会被判定为"移开" */
  scheduleRailPreviewClose: () => void
  cancelRailPreviewClose: () => void
  drawerOpen: boolean
  openDrawer: () => void
  closeDrawer: () => void
  openGroups: Record<string, boolean>
  toggleGroup: (id: string) => void
  tabs: TabDef[]
  /** 当前标签 id（全局页面归到固定的首页标签） */
  activeTabId?: string
  closeTab: (id: string) => void
  /** 关闭全部：只留固定标签，回首页 */
  closeAllTabs: () => void
  /** 当前标签的侧栏（没有独立侧栏就用全局导航） */
  railSections: NavSection[]
  railTitle: string
  /** 左栏被某个模块接管（标签自带侧栏）：此时必须有回到全局导航的入口 */
  railIsModule: boolean
  /** 项目切换器：多项目时才有选项；单项目为 null，不渲染 */
  switcher: {
    options: { id: string; title: string; icon?: string }[]
    currentId: string
    switchTo: (id: string) => void
  } | null
  crumbs: Breadcrumb[]
  /** 右栏浮层 */
  rightOpen: boolean
  rightPanel: RightPanelDef | null
  openPanel: (panel: RightPanelDef) => void
  closePanel: () => void
  setRightWidth: (width: number) => void
}

const ShellContext = createContext<ShellContextValue | null>(null)

const RAIL_KEY = 'hs.rail.collapsed'
const GROUPS_KEY = 'hs.nav.groups'
const RIGHT_KEY = 'hs.right.width'
const PROJECT_KEY = 'hs.project.current'
/** 浮层收起前的余量（ms）：与 contract.json 的 rail.motion.flyout 同量级，只用来跨"折叠键→浮层"这一段空隙 */
const RAIL_PREVIEW_CLOSE_DELAY = 160

function readNumber(key: string): number {
  try {
    const raw = localStorage.getItem(key)
    const n = raw ? Number(raw) : 0
    return Number.isFinite(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}

function readFlag(key: string): boolean {
  try {
    return localStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

function readGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GROUPS_KEY)
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {}
  } catch {
    return {}
  }
}

function writeGroups(groups: Record<string, boolean>): void {
  try {
    localStorage.setItem(GROUPS_KEY, JSON.stringify(groups))
  } catch {
    /* 存储不可用时只保留本次会话 */
  }
}

function currentPath(): string {
  return typeof window === 'undefined' ? '/' : window.location.pathname || '/'
}

function pushPath(path: string): void {
  if (typeof window !== 'undefined') window.history.pushState({}, '', path)
}

/**
 * 路径 → 标签：语义规则在 kernel（syncResolvedTab），这里只把手边的 resolveTab / 归属函数接进去。
 */
function syncTab(
  tabs: TabDef[],
  path: string,
  resolveTab: ((path: string) => TabDef | null) | undefined,
  ownerOf: (path: string) => string | undefined,
): TabDef[] {
  return syncResolvedTab(tabs, path, resolveTab?.(path), ownerOf(path))
}

export function ShellProvider({
  children,
  title = '首页',
  consts = DEFAULT_LAYOUT_CONST,
  nav = [],
  resolveTab,
  projects = [],
  defaultProject,
  permissions,
}: {
  children: ReactNode
  title?: string
  consts?: LayoutConst
  /** 首页/全局导航的侧栏 */
  nav?: NavSection[]
  /** 当前账号权限点；传入时按 NavNode.attrs.visibleWhen 裁剪导航（不替代接口鉴权） */
  permissions?: readonly string[]
  /** 深链接/刷新时把当前路径还原成一个带独立侧栏的标签 */
  resolveTab?: (path: string) => TabDef | null
  /** 项目 profile：入口标签与默认落点的唯一事实 */
  projects?: ProjectProfile[]
  defaultProject?: string
}) {
  const [activePath, setActivePath] = useState(currentPath)
  const [railCollapsed, setRailCollapsed] = useState(() => readFlag(RAIL_KEY))
  const [railPreviewOpen, setRailPreviewOpen] = useState(false)
  const railPreviewTimer = useRef<number | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [rightOpen, setRightOpen] = useState(false)
  const [rightPreference, setRightPreference] = useState(() => readNumber(RIGHT_KEY))
  const [rightPanel, setRightPanel] = useState<RightPanelDef | null>(null)
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(readGroups)
  // 权限裁剪：未提供权限点时不裁剪（由接口鉴权兜底）；提供后整棵导航同源过滤。
  const visibleNav = useMemo(
    () => (permissions ? filterNavByAccess(nav, permissions) : nav),
    [nav, permissions],
  )
  // 当前项目：多项目时才有意义；缺省取第一个（由 projectOptions 顺序决定）
  const projectOpts = useMemo(() => projectOptions(visibleNav), [visibleNav])
  // 路径 → 归属项目（标签归属与反向切换共用这一处事实）
  const ownerOf = useCallback((path: string) => projectOfPath(visibleNav, path), [visibleNav])
  const [currentProjectId, setCurrentProjectId] = useState<string | undefined>(() => {
    try {
      return localStorage.getItem(PROJECT_KEY) ?? undefined
    } catch {
      return undefined
    }
  })
  // 当前项目：路径优先；刷新深链接时不能靠 localStorage 覆盖 URL 归属。
  const effectiveProjectId = useMemo(() => {
    const fromPath = ownerOf(activePath)
    if (fromPath) return fromPath
    if (projectOpts.length === 0) return undefined
    if (projectOpts.some((option) => option.id === currentProjectId)) return currentProjectId
    return defaultProject ?? projectOpts[0]!.id
  }, [activePath, ownerOf, projectOpts, currentProjectId, defaultProject])

  const projectProfile = useCallback(
    (id: string | undefined) => projects.find((project) => project.id === id),
    [projects],
  )

  const entryTab = useCallback(
    (id: string | undefined): TabDef => {
      const profile = projectProfile(id)
      if (profile) {
        return {
          id: `entry:${profile.id}`,
          title: profile.defaultTitle,
          path: profile.defaultRoute,
          projectId: profile.id,
          pinned: true,
          icon: 'home',
          rail: undefined,
        }
      }
      return { id: 'entry', title, path: '/', pinned: true, icon: 'home', rail: undefined }
    },
    [projectProfile, title],
  )

  const [tabs, setTabs] = useState<TabDef[]>(() => {
    const path = currentPath()
    const projectId = ownerOf(path) ?? defaultProject ?? projectOpts[0]?.id
    const entry = entryTab(projectId)
    if (!path || path === entry.path) return [entry]
    const resolved = resolveTab?.(path)
    const tab = resolved ?? { id: path, title: path, path }
    return [entry, { ...tab, projectId: ownerOf(path) ?? tab.projectId ?? projectId }]
  })

  const syncPath = useCallback(
    (path: string) => {
      setActivePath(path)
      setTabs((prev) => syncTab(prev, path, resolveTab, ownerOf))
    },
    [resolveTab, ownerOf],
  )

  useEffect(() => {
    const onPop = () => syncPath(currentPath())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [syncPath])

  /** 普通跳转：切路径、复用已有标签；不新建文档标签 */
  const navigate = useCallback(
    (path: string) => {
      if (path !== activePath) pushPath(path)
      setActivePath(path)
      setDrawerOpen(false)
      setRailPreviewOpen(false)
      setTabs((prev) => syncTab(prev, path, resolveTab, ownerOf))
    },
    [activePath, resolveTab, ownerOf],
  )

  /** 打开文档标签：新增/更新后跳到它的路径 */
  const openTab = useCallback(
    (tab: TabDef) => {
      setTabs((prev) => openTabModel(prev, tab))
      pushPath(tab.path)
      setActivePath(tab.path)
      setDrawerOpen(false)
      setRailPreviewOpen(false)
    },
    [],
  )

  const setTabTitle = useCallback((path: string, title: string) => {
    setTabs((prev) => renameTab(prev, path, title))
  }, [])

  const cancelRailPreviewClose = useCallback(() => {
    if (railPreviewTimer.current !== null) {
      window.clearTimeout(railPreviewTimer.current)
      railPreviewTimer.current = null
    }
  }, [])

  const openRailPreview = useCallback(() => {
    cancelRailPreviewClose()
    setRailPreviewOpen(true)
  }, [cancelRailPreviewClose])

  const closeRailPreview = useCallback(() => {
    cancelRailPreviewClose()
    setRailPreviewOpen(false)
  }, [cancelRailPreviewClose])

  const scheduleRailPreviewClose = useCallback(() => {
    cancelRailPreviewClose()
    railPreviewTimer.current = window.setTimeout(() => {
      railPreviewTimer.current = null
      setRailPreviewOpen(false)
    }, RAIL_PREVIEW_CLOSE_DELAY)
  }, [cancelRailPreviewClose])

  const toggleRail = useCallback(() => {
    cancelRailPreviewClose()
    setRailPreviewOpen(false)
    setRailCollapsed((prev) => {
      const next = !prev
      try {
        localStorage.setItem(RAIL_KEY, next ? '1' : '0')
      } catch {
        /* 忽略 */
      }
      return next
    })
  }, [cancelRailPreviewClose])

  const toggleGroup = useCallback((id: string) => {
    setOpenGroups((prev) => {
      const next = { ...prev, [id]: !prev[id] }
      writeGroups(next)
      return next
    })
  }, [])

  /**
   * 切换项目（一个原子动作，四态一致）：记住选择 → 清手动展开态 → 过滤标签到本项目
   * → 若本项目无标签则用落点新开一个 → 跳落点。杜绝"项目已切、标签还挂着旧项目"的错乱。
   */
  const switchProject = useCallback(
    (id: string) => {
      setCurrentProjectId(id)
      try {
        localStorage.setItem(PROJECT_KEY, id)
      } catch {
        /* 存储不可用只保留本次会话 */
      }
      setOpenGroups({})
      const entry = entryTab(id)
      setTabs((prev) => {
        const kept = tabsForProject(prev, id)
        return openTabModel(kept, entry)
      })
      pushPath(entry.path)
      setActivePath(entry.path)
      setDrawerOpen(false)
      setRailPreviewOpen(false)
    },
    [entryTab],
  )

  /**
   * 点标签：若标签属于别的项目，先把项目切过去（四态一起换），再跳它的路径；
   * 否则普通跳转。保证"点哪个项目的标签，就进入哪个项目的工作区"。
   */
  const navigateToTab = useCallback(
    (tab: TabDef) => {
      if (tab.projectId && tab.projectId !== effectiveProjectId) {
        setCurrentProjectId(tab.projectId)
        try {
          localStorage.setItem(PROJECT_KEY, tab.projectId)
        } catch {
          /* 忽略 */
        }
        setOpenGroups({})
      }
      if (tab.path !== activePath) pushPath(tab.path)
      setActivePath(tab.path)
      setDrawerOpen(false)
      setRailPreviewOpen(false)
    },
    [effectiveProjectId, activePath],
  )

  /** 开右栏：换面板内容并打开；收起只隐藏，面板状态保留 */
  const openPanel = useCallback((panel: RightPanelDef) => {
    setRightPanel(panel)
    setRightOpen(true)
  }, [])

  const closePanel = useCallback(() => setRightOpen(false), [])

  const setRightWidth = useCallback((width: number) => {
    const next = Math.max(0, Math.round(width))
    setRightPreference(next)
    try {
      localStorage.setItem(RIGHT_KEY, String(next))
    } catch {
      /* 存储不可用时只保留本次会话 */
    }
  }, [])

  const closeTab = useCallback(
    (id: string) => {
      const result = closeTabModel(tabs, id, activePath)
      if (result.tabs === tabs) return
      setTabs(result.tabs)
      if (result.nextPath) {
        pushPath(result.nextPath)
        setActivePath(result.nextPath)
      }
    },
    [tabs, activePath],
  )

  const closeAllTabs = useCallback(() => {
    const result = closeAllTabsModel(tabs, effectiveProjectId)
    setTabs(result.tabs)
    pushPath(result.nextPath)
    setActivePath(result.nextPath)
  }, [tabs])

  const layout = useMemo(
    () =>
      solveLayout(
        {
          railPreference: railCollapsed ? 0 : consts.railDefault,
          drawerOpen,
          rightOpen,
          rightPreference,
        },
        consts,
      ),
    [railCollapsed, drawerOpen, rightOpen, rightPreference, consts],
  )

  // 切到桌面宽度时抽屉自动关闭，避免留下半开的固定层
  useEffect(() => {
    if (layout.mode !== 'mobile' && drawerOpen) setDrawerOpen(false)
  }, [layout.mode, drawerOpen])

  // 浮层是桌面收起态的临时层：Esc 关闭；切到手机改用抽屉，浮层不能留着
  useEffect(() => {
    if (!railPreviewOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRailPreviewOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [railPreviewOpen])

  useEffect(() => {
    if (layout.mode === 'mobile' && railPreviewOpen) setRailPreviewOpen(false)
  }, [layout.mode, railPreviewOpen])

  // 左栏导航：先按当前项目投影（多项目只显示该项目的树），再让标签自带侧栏接管
  const globalNav = useMemo(
    () => navForProject(visibleNav, effectiveProjectId),
    [visibleNav, effectiveProjectId],
  )
  // 全局导航页与项目文档一样各自成标签；找不到时回固定首页标签
  const activeTab = matchTab(tabs, activePath) ?? tabs.find((tab) => tab.pinned)
  const railSections = resolveRail(tabs, activePath, globalNav)
  const railIsModule = Boolean(activeTab?.rail)
  const railTitle = railIsModule ? activeTab!.title : '导航'
  const crumbs = useMemo(() => {
    const fromRail = breadcrumbs(railSections, activePath)
    const base: Breadcrumb[] = fromRail.length > 0
      ? fromRail
      : activeTab ? [{ label: activeTab.title, current: true }] : [{ label: title, current: true }]
    // 接管左栏时补一段「导航」：面包屑必须能指回全局导航，否则上下文断在这里
    return railIsModule ? [{ label: '导航', path: '/' }, ...base] : base
  }, [railSections, activePath, activeTab, title, railIsModule])

  const value: ShellContextValue = {
    activePath,
    navigate,
    navigateToTab,
    openTab,
    setTabTitle,
    layout,
    railCollapsed,
    toggleRail,
    railPreviewOpen,
    openRailPreview,
    closeRailPreview,
    scheduleRailPreviewClose,
    cancelRailPreviewClose,
    drawerOpen,
    openDrawer: () => setDrawerOpen(true),
    closeDrawer: () => setDrawerOpen(false),
    openGroups,
    toggleGroup,
    tabs,
    activeTabId: activeTab?.id,
    closeTab,
    closeAllTabs,
    railSections,
    railTitle,
    railIsModule,
    switcher:
      projectOpts.length > 1 && effectiveProjectId
        ? { options: projectOpts, currentId: effectiveProjectId, switchTo: switchProject }
        : null,
    crumbs,
    rightOpen,
    rightPanel,
    openPanel,
    closePanel,
    setRightWidth,
  }

  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>
}

export function useShell(): ShellContextValue {
  const ctx = useContext(ShellContext)
  if (!ctx) throw new Error('外壳组件必须包在 <ShellProvider> 内')
  return ctx
}
