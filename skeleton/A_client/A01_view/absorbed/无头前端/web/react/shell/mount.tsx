/**
 * React 壳的挂载：布局 glob 注册 + 模块页面懒加载。
 * 壳不认识任何具体业务模块；只认识模块注册表与通用页面 host。
 */

import { StrictMode, Suspense, lazy, useEffect, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import type { ModulePageProps } from '../../../../kernel/domain/module.ts'
import type { AppAccountIdentity, AppShellModel } from '../../../../kernel/domain/app-model.ts'
import type { IconName } from './frame/ShellIcon.tsx'
import { getTheme, setTheme } from '../ui/theme.ts'
import { pageAt, projectAt } from '../modules.ts'
import { isProjectRuntimeRegistry, runtimeForPath } from '../../../../kernel/domain/runtime.ts'
import { useShell } from './frame/shell-state.tsx'
import { useShellSlots } from './frame/slots.tsx'
import { UiSpecProvider } from '../ui/spec-context.tsx'
import { Skeleton } from '../ui/components/Skeleton.tsx'
import type { ConsoleLayoutProps } from './layouts/console/Layout.tsx'

// 反馈宿主（Ark Dialog/Toast 引擎链）走异步块，保留首屏 JS 预算。
const FeedbackHosts = lazy(() => import('../ui/hooks/FeedbackHosts.tsx'))
import { loadPageComponent, pageEntry, resetPageLoad, type PageLoad } from './page-modules.ts'
import { PageErrorBoundary, PageFallback } from './error-boundary.tsx'
import { perfNow, recordPerf } from '../../../../kernel/domain/perf.ts'

type LayoutComponent = ComponentType<ConsoleLayoutProps>

const layoutModules = import.meta.glob('./layouts/*/Layout.tsx', { eager: true }) as Record<
  string,
  { default?: LayoutComponent }
>
const layouts: Record<string, LayoutComponent> = {}
for (const [path, mod] of Object.entries(layoutModules)) {
  const name = path.split('/')[2]
  if (name && mod.default) layouts[name] = mod.default
}

function PageSkeleton() {
  return (
    <div className="hs-dash-page-scroll" aria-busy="true" aria-label="页面加载中">
      <div className="hs-dash-page-scroll-body">
        <span className="hs-sr-only" role="status">页面加载中</span>
        <div className="hs-page-skeleton">
          <Skeleton className="hs-page-skeleton-title" />
          <Skeleton className="hs-page-skeleton-line" />
          <Skeleton className="hs-page-skeleton-line is-short" />
          <div className="hs-page-skeleton-cards" aria-hidden="true">
            <Skeleton className="hs-page-skeleton-card" />
            <Skeleton className="hs-page-skeleton-card" />
            <Skeleton className="hs-page-skeleton-card" />
          </div>
        </div>
      </div>
    </div>
  )
}

function LazyPage({ load, ...props }: ModulePageProps & { load: PageLoad }) {
  const entry = pageEntry(load)
  const [Comp, setComp] = useState(() => entry.component ?? null)
  const [error, setError] = useState<unknown>(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (entry.component) {
      setComp(() => entry.component!)
      setError(null)
      return
    }
    let alive = true
    const startedAt = perfNow()
    setError(null)
    loadPageComponent(load)
      .then((loaded) => {
        recordPerf({ name: 'page', ms: perfNow() - startedAt, detail: props.path })
        if (alive) setComp(() => loaded)
      })
      .catch((reason) => {
        if (alive) setError(reason)
      })
    return () => {
      alive = false
    }
  }, [load, entry, attempt])

  if (error) {
    return (
      <PageFallback
        title="页面加载失败"
        detail={error instanceof Error ? error.message : String(error)}
        onRetry={() => {
          resetPageLoad(load)
          setError(null)
          setAttempt((n) => n + 1)
        }}
      />
    )
  }
  if (!Comp) return <PageSkeleton />
  return <Comp {...props} />
}

function PageHost({ runtime }: { runtime: unknown }) {
  const { activePath, navigate, openTab, setTabTitle, openPanel } = useShell()
  const { registerSlot } = useShellSlots()
  const match = pageAt(activePath)
  if (!match) {
    return (
      <div className="hs-dash-page-scroll">
        <div className="hs-dash-page-scroll-body">页面不存在：{activePath}</div>
      </div>
    )
  }
  if (!match.page.load) {
    return (
      <div className="hs-dash-page-scroll">
        <div className="hs-dash-page-scroll-body">
          页面未登记加载器：{match.module.id}:{match.page.id}（重跑 node foundation/tools/build-loaders.mjs，或检查 pages/{match.page.id}/page.ts + view.tsx）
        </div>
      </div>
    )
  }
  return (
    <PageErrorBoundary key={activePath} resetKey={activePath}>
      <LazyPage
        load={match.page.load}
        path={activePath}
        runtime={isProjectRuntimeRegistry(runtime) ? runtimeForPath(runtime, projectAt(activePath)) : runtime}
        navigate={navigate}
        openTab={openTab}
        setTitle={setTabTitle}
        openPanel={(panel) => openPanel({ title: panel.title, node: panel.node as ReactNode })}
        registerSlot={registerSlot}
      />
    </PageErrorBoundary>
  )
}

export function mountReact(root: HTMLElement, runtime: unknown, model: AppShellModel): void {
  const Layout = layouts[model.layout]
  if (!Layout) {
    root.textContent = `布局不存在：${model.layout}（已注册：${Object.keys(layouts).join(', ')}）`
    return
  }

  // 壳级身份只解析一次：账号栏与导航权限裁剪共用同一个 Promise（StrictMode 双调用也不重复请求）。
  let identityPromise: Promise<AppAccountIdentity | null> | null = null
  const resolveAccount = () => {
    if (identityPromise) return identityPromise
    identityPromise = (async () => {
      const registry = isProjectRuntimeRegistry(runtime) ? runtime : null
      const candidates: unknown[] = registry ? Object.values(registry.runtimes) : [runtime]
      for (const candidate of candidates) {
        const admin = (candidate as { admin?: { me?: () => Promise<{ authenticated?: boolean; label?: string; role?: string; permissions?: readonly string[] }> } } | null)?.admin
        if (!admin?.me) continue
        const state = await admin.me()
        return state.authenticated
          ? { name: state.label, role: state.role, permissions: state.permissions ?? [] }
          : null
      }
      return null
    })()
    return identityPromise
  }

  root.replaceChildren()
  createRoot(root).render(
    <StrictMode>
      <UiSpecProvider selection={model.uiSpecs}>
        <Layout
          nav={model.nav}
          title={model.title}
          resolveTab={model.resolveTab}
          projects={model.projects}
          defaultProject={model.defaultProject}
          topActions={model.topActions.map((action) => ({ ...action, icon: action.icon as IconName | undefined, onClick: () => {
            if (action.id === 'theme') setTheme(getTheme().includes('dark') ? 'qoder' : 'qoder-dark')
          } }))}
          status={model.status}
          account={model.account}
          resolveAccount={resolveAccount}
          onAccountAction={(id) => {
            // 壳级保留语义：login = 刷新进登录屏；switch/logout = 登出当前账号后回登录屏（免密多会话切换后续经 multiSession 升级）
            if (id === 'login') { location.reload(); return }
            if (id !== 'logout' && id !== 'switch') return
            const registry = isProjectRuntimeRegistry(runtime) ? runtime : null
            const candidates = registry
              ? Object.values(registry.runtimes)
              : [runtime]
            for (const candidate of candidates) {
              const admin = (candidate as { admin?: { logout?: () => Promise<void> } } | null)?.admin
              if (admin?.logout) {
                void admin.logout().finally(() => location.reload())
                return
              }
            }
          }}
        >
          <PageHost runtime={runtime} />
        </Layout>
        <Suspense fallback={null}><FeedbackHosts /></Suspense>
      </UiSpecProvider>
    </StrictMode>,
  )
}