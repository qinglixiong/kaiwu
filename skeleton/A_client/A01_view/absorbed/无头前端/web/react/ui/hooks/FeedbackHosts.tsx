/**
 * 反馈宿主合集：确认宿主 + 提示视口，应用根挂一次。
 *
 * 单独成文件是为了让 mount.tsx 能 React.lazy 整块加载——Ark Dialog/Toast 引擎链
 * 走异步块，不进首屏包（首屏 JS 有 perf-budget 硬预算）。两个宿主都必须 portal 到
 * body 根层，放在哪都行；这里由 mount 以 Suspense fallback=null 挂在 UiSpecProvider 内。
 */
import { ToastViewport } from '../components/Toast.tsx'
import { ConfirmHost } from './useConfirm.tsx'

export default function FeedbackHosts() {
  return (
    <>
      <ToastViewport />
      <ConfirmHost />
    </>
  )
}
