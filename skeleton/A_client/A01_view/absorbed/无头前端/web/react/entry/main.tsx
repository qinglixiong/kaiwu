/**
 * React 前端绑定入口（浏览器组合根）：
 * 1. Vite glob 货架清单；2. kernel/compose 校验+加载设计；3. 本绑定 client-config 出运行时；4. mount。
 */

import config from '../../../../../shell.config.ts'
import { loadDesign } from '../../../../kernel/compose/compose.ts'
import { initTheme } from '../ui/theme.ts'
import { createRuntime } from './client-config.ts'
import { toKernelLookKeys } from './look-glob.ts'
import { mountReact } from '../shell/mount.tsx'
import { appShellModel } from '../modules.ts'
import { perfNow, recordPerf, perfSummary, perfEntries } from '../../../../kernel/domain/perf.ts'
// Ark 引擎的浮层动效投影：绑定层专属，不进框架无关的 kernel/design。
import '../ui/motion.css'

// 只收集 validateConfig 真正会探测的设计/后端/部署/项目入口文件：
// 以前 glob 整个仓库会把全部源码路径与动态引用带进主包（一个 500 KB+ 的首屏 chunk）。
const shelfFiles = Object.keys(
  import.meta.glob([
    '/foundation/kernel/design/tokens/*/tokens.css',
    '/foundation/kernel/design/themes/*/theme.css',
    '/foundation/kernel/design/primitives/*/spec.ts',
    '/foundation/kernel/design/shell/*/spec.ts',
    '/foundation/kernel/design/components/*/*/spec.ts',
    '/foundation/frontends/*/*/shell/layouts/*/Layout.tsx',
    '/foundation/backends/*/data.ts',
    '/foundation/backends/*/auth.ts',
    '/foundation/deploys/*/build/index.ts',
    '/projects/*/project.ts',
  ]),
).map((p) => p.slice(1))
const shelf = new Set(shelfFiles)
const lookGlob = toKernelLookKeys(
  import.meta.glob('../../../../kernel/design/components/*/*/look.css') as Record<string, () => Promise<unknown>>,
)

/** glob 只列文件；目录型选项（如 deploys/<目标>/）按前缀判定存在。 */
const exists = (target: string) => shelf.has(target) || shelfFiles.some((file) => file.startsWith(`${target}/`))

async function bootstrap() {
  const bootstrapAt = perfNow()
  const root = document.getElementById('root')
  if (!root) throw new Error('#root 不存在')
  try {
    initTheme({ tokens: config.design.tokens, theme: config.design.theme })
    // 运行时组装与设计样式并行准备；remote 形态不加载本地数据源，首屏更轻。
    const runtimeP = createRuntime(config)
    // 运行时一就绪就按通用约定预热（例如登录态 me），与仍在加载的设计样式并行。
    void runtimeP.then((runtime) => (runtime as { warm?: () => void }).warm?.())
    const [runtime] = await Promise.all([
      runtimeP,
      loadDesign(config, exists, lookGlob),
    ])
    mountReact(root, runtime, appShellModel)
    recordPerf({ name: 'bootstrap', ms: perfNow() - bootstrapAt, detail: config.app })
  } catch (error) {
    root.textContent = error instanceof Error ? error.message : String(error)
  }
}

const localHost = typeof location !== 'undefined' && (location.hostname === 'localhost' || location.hostname === '127.0.0.1' || location.protocol === 'file:')
if (localHost && typeof globalThis !== 'undefined') {
  ;(globalThis as { __HS_PERF__?: () => { summary: ReturnType<typeof perfSummary>; entries: ReturnType<typeof perfEntries> } }).__HS_PERF__ = () => ({ summary: perfSummary(), entries: perfEntries() })
}

void bootstrap()
