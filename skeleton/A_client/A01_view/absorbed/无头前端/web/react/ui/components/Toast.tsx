/**
 * 我们的 Toast wrapper：
 *   - 行为（队列/自动消失/悬停暂停/进出场 Presence）→ Ark createToaster，不内联。
 *   - 长相 → toast look.css；类型语义色归 state.css。
 */

import { Toast as ArkToast, Toaster, createToaster } from '@ark-ui/react/toast'
import { DEFAULT_UI_SPECS, selectUiSpec } from '../specs.ts'
import { Icon } from './Icon.tsx'

const toastSpec = selectUiSpec('toast', DEFAULT_UI_SPECS.toast)

/** 全局提示队列（单例） */
export const toast = createToaster({ placement: toastSpec.placement, gap: 8, overlap: true })

/** 提示视口：应用根部挂一次即可 */
export function ToastViewport() {
  return (
    <Toaster toaster={toast} className="hs-toast-viewport">
      {(t) => (
        <ArkToast.Root className="hs-toast-root" data-type={t.type}>
          <ArkToast.Title className="hs-toast-title">{t.title}</ArkToast.Title>
          {t.description ? <ArkToast.Description className="hs-toast-description">{t.description}</ArkToast.Description> : null}
          <ArkToast.CloseTrigger className="hs-toast-close">
            <Icon name="x" size="xs" />
          </ArkToast.CloseTrigger>
        </ArkToast.Root>
      )}
    </Toaster>
  )
}
