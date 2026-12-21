/**
 * 组件长相（look.css）键名归一。
 *
 * Vite 的 import.meta.glob 键相对「写 glob 的这个文件」，内核按自己的视角查表：
 *   ../design/components/<件>/<方案>/look.css
 * 两个视角必须对齐，否则内核查不到、整层长相静默不加载（页面只剩骨架与状态色）。
 * 归一放这里而不是内核里，是为了内核不认识绑定层目录深度；放成纯函数是为了能被单测覆盖。
 */

const LOOK_KEY = /\/design\/components\/([^/]+)\/([^/]+)\/look\.css$/

export function toKernelLookKeys<T>(files: Record<string, T>): Record<string, T> {
  const mapped: Record<string, T> = {}
  for (const [key, value] of Object.entries(files)) {
    const hit = LOOK_KEY.exec(key)
    if (!hit) continue
    mapped[`../design/components/${hit[1]}/${hit[2]}/look.css`] = value
  }
  return mapped
}
