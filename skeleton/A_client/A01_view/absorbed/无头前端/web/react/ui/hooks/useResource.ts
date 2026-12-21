/**
 * 异步资源原语：加载 / 错误 / 重试 / 有旧值先显示（stale-while-revalidate）四件事只写一次。
 * 约定：
 * - 读失败必须显形（error 非空），调用方不得再用 catch(() => []) 把空数组当正常结果；
 * - 卸载或依赖变化后回来的结果直接丢弃，不 setState 到已失效的组件；
 * - 重新加载期间保留上一次成功的数据，界面不闪空。
 */
import { useCallback, useEffect, useRef, useState } from 'react'

export interface Resource<T> {
  /** 最近一次成功的数据；从未成功过为 null */
  data: T | null
  /** 最近一次失败的原因；成功后清空 */
  error: string
  loading: boolean
  /** 手动重读（写操作成功后调用） */
  reload: () => void
}

export function useResource<T>(load: () => Promise<T>, deps: readonly unknown[]): Resource<T> {
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [tick, setTick] = useState(0)
  const loadRef = useRef(load)
  loadRef.current = load

  useEffect(() => {
    let alive = true
    setLoading(true)
    loadRef.current()
      .then((next) => {
        if (!alive) return
        setData(next)
        setError('')
      })
      .catch((e: unknown) => {
        if (!alive) return
        setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => { alive = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])

  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { data, error, loading, reload }
}
