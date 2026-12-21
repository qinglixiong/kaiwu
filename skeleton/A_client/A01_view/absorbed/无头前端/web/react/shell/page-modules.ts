/**
 * 页面模块加载缓存：同一页面只加载一次，已加载/预取过的页面在再次进入时同步渲染，
 * 不经过 Suspense 回退，避免切页时反复闪「加载中」。
 */

import type { ComponentType } from 'react'
import type { ModulePageProps } from '../../../../kernel/domain/module.ts'

export type PageLoad = () => Promise<{ default: unknown }>
export type PageComponent = ComponentType<ModulePageProps>

export interface PageEntry {
  component?: PageComponent
  promise?: Promise<PageComponent>
  error?: unknown
}

const entries = new WeakMap<PageLoad, PageEntry>()

export function pageEntry(load: PageLoad): PageEntry {
  let entry = entries.get(load)
  if (!entry) {
    entry = {}
    entries.set(load, entry)
  }
  return entry
}

/** 读取（必要时发起）页面模块加载；失败会清掉在途 promise，允许下次重试。 */
export function loadPageComponent(load: PageLoad): Promise<PageComponent> {
  const entry = pageEntry(load)
  if (entry.component) return Promise.resolve(entry.component)
  if (!entry.promise) {
    entry.error = undefined
    entry.promise = load()
      .then((mod) => {
        const component = (mod as { default?: unknown }).default
        if (typeof component !== 'function') throw new Error('页面模块缺少默认导出')
        entry.component = component as PageComponent
        return entry.component
      })
      .catch((error) => {
        entry.promise = undefined
        entry.error = error
        throw error
      })
    // 预取失败不产生未处理拒绝；真正进入页面时仍会重试并展示错误。
    void entry.promise.catch(() => {})
  }
  return entry.promise
}

/** 清掉失败记录，让下一次进入页面重新加载模块。 */
export function resetPageLoad(load: PageLoad): void {
  const entry = pageEntry(load)
  entry.promise = undefined
  entry.error = undefined
  entry.component = undefined
}

/** 悬停/聚焦导航时预取页面模块：点击前模块已就绪，首开也不闪加载态。 */
export function prefetchPageLoad(load: PageLoad): void {
  void loadPageComponent(load).catch(() => {})
}
