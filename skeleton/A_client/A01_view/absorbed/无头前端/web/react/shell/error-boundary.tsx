/**
 * 页面级容错：模块加载失败或页面渲染抛错时，只替换内容区并给出重试，
 * 侧栏、标签与外壳保持可用；不认识任何业务模块。
 */

import { Component, type ErrorInfo, type ReactNode } from 'react'

export function PageFallback({
  title = '页面暂时无法显示',
  detail,
  onRetry,
}: {
  title?: string
  detail?: string
  onRetry?: () => void
}) {
  return (
    <div className="hs-dash-page-scroll">
      <div className="hs-dash-page-scroll-body">
        <div className="hs-page-fallback">
          <div className="hs-page-fallback-card" role="alert">
            <div className="hs-page-fallback-title">{title}</div>
            {detail ? <div className="hs-page-fallback-detail">{detail}</div> : null}
            {onRetry ? (
              <div className="hs-page-fallback-actions">
                <button type="button" className="hs-btn is-ghost is-md" onClick={onRetry}>
                  重试
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  )
}

interface State {
  error: Error | null
}

export class PageErrorBoundary extends Component<{ children: ReactNode; resetKey?: string }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: unknown): State {
    return { error: error instanceof Error ? error : new Error(String(error)) }
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('[page-error]', error, info.componentStack)
  }

  componentDidUpdate(prevProps: { resetKey?: string }): void {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) this.setState({ error: null })
  }

  render(): ReactNode {
    if (this.state.error) {
      return (
        <PageFallback
          title="页面渲染出错"
          detail={this.state.error.message || String(this.state.error)}
          onRetry={() => this.setState({ error: null })}
        />
      )
    }
    return this.props.children
  }
}
