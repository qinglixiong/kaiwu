/**
 * 驾驶舱业务词汇表（纯 .ts，零框架）。
 *
 * 状态 → 人读的标签与语气，是产品事实而不是 UI 细节：
 * CSV 导出、任何前端绑定、服务端渲染都必须用同一份。一事实一家，页面不得另写一套。
 * 语气（tone）是既有 BadgeTone 字面量，不含任何组件引用。
 */

import type { BadgeTone } from './types-shared.ts'
import type { Face, TaskStatus } from './types.ts'

/** 任务状态 → 语气（状态名本身按原样显示，不翻译） */
export const TASK_TONE: Record<TaskStatus, BadgeTone> = {
  ready: 'brand',
  doing: 'brand',
  verifying: 'warn',
  done: 'success',
  blocked: 'danger',
  archived: 'neutral',
}

/** 分拣：任务属于哪一面（顺序即界面顺序） */
export const FACES: { value: Face; label: string }[] = [
  { value: 'project', label: '项目面' },
  { value: 'control', label: '控制面' },
  { value: 'platform', label: '平台面' },
]
