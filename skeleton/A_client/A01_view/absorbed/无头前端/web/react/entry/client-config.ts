/**
 * 浏览器组合根（六边形的应用装配点）：按 shell.config.ts 选适配器，组装运行时。
 * 这是浏览器进程唯一认识所有层的地方；项目零引用——项目装配经 assembly.generated.ts
 * （由 build-loaders.mjs 按入口挂载清单生成）进入，新装项目只改 shell.config.ts。
 *
 * 多套并存：backends.data 是唯一决定——remote 时装远程代理（数据在远端），
 * memory/local 时装配主项目的真服务。页面对运行时自行收窄类型（骨架不认识项目）。
 * 浏览器不认识部署目标（deploy.target 是服务端进程的事）。
 *
 * 按需加载：remote 形态不把本地 Dexie/内存数据源拉进首屏；只有本地数据形态才动态加载它们。
 */

import type { ShellConfig } from '../../../../kernel/compose/config.ts'
import type { Entity } from '../../../../kernel/ports/data-source.ts'
import type { AssemblyContext } from '../../../../kernel/ports/assembly.ts'
import type { DataSourceKind } from '../../../../backends/factory.ts'
import type { ProjectRuntimeRegistry } from '../../../../kernel/domain/runtime.ts'
import { createAdminApi, createApiCaller, createRemoteDashboard } from '../../../../backends/remote/wire/client.ts'
import { appModel } from '@app-model'

const { assemblies, defaultProject, remoteMethods, remoteCachePolicy } = appModel

export async function createRuntime(config: ShellConfig): Promise<ProjectRuntimeRegistry> {
  const runtimes: Record<string, unknown> = {}

  const dataKind = config.backends.data as DataSourceKind
  // remote 数据源 = 数据在远端：所有项目共用同一组代理，调用按请求头区分项目。
  if (dataKind === 'remote') {
    const call = createApiCaller(`${location.origin}/api.node.js`)
    const runtime = {
      dashboard: createRemoteDashboard(call, remoteMethods, remoteCachePolicy),
      admin: createAdminApi(call, `${location.origin}/api.node.js`),
      // 组合根在运行时就绪后立刻预热登录态：与设计样式加载并行，不等 React 挂载才开始第一次 me。
      warm: () => { void runtime.admin.me().catch(() => {}) },
    }
    for (const projectId of Object.keys(assemblies)) runtimes[projectId] = runtime
    return { kind: 'project-runtimes', defaultProject, runtimes }
  }

  // 本地装配才需要的重依赖（IndexedDB/Dexie 等）按需加载，绝不进首屏主包。
  const [{ createDataSource }, { UlidGenerator }, { SystemClock }, { ConsoleLogger }] = await Promise.all([
    import('../../../../backends/factory.ts'),
    import('../../../../kernel/defaults/id.ts'),
    import('../../../../kernel/defaults/clock.ts'),
    import('../../../../kernel/defaults/logger.ts'),
  ])
  const localContext = (): AssemblyContext => ({
    source: <T extends Entity>() => createDataSource<T>(dataKind),
    ids: new UlidGenerator(),
    clock: new SystemClock(),
    logger: new ConsoleLogger(),
  })

  // 本地装配：每个项目都拿自己的 Service；项目切换只切运行时，不改模块代码。
  // 装配函数按需动态加载（生成物给出 loader），remote 形态永远不会加载它们。
  const loaded = await Promise.all(
    Object.entries(assemblies).map(async ([projectId, load]) => [projectId, await load()] as const),
  )
  for (const [projectId, assemble] of loaded) {
    const built = assemble(localContext())
    runtimes[projectId] = built && typeof built === 'object' && 'dashboard' in built
      ? built
      : { dashboard: built }
  }
  if (!runtimes[defaultProject]) {
    throw new Error(`装配表缺少主项目：${defaultProject}（重跑 node foundation/tools/build-loaders.mjs）`)
  }
  return { kind: 'project-runtimes', defaultProject, runtimes }
}
