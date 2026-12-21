/**
 * 应用模型（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「lab」。
 * 禁手改；改 pages/<id>/page.ts、module.ts 或 shell.config.ts 后重跑生成器。
 */

import type { AppModel } from '../../../../../../foundation/kernel/domain/app-model.ts'
import { placements } from './module-registry.generated.ts'
import { MODULE_LOADERS } from './module-loaders.generated.ts'
import { assemblies, defaultProject, REMOTE_METHODS, REMOTE_CACHE_POLICY } from './assembly.generated.ts'

export const appModel = {
  appId: "lab",
  title: "项目表",
  uiSpecs: {"button":"classic","switch":"classic","icon":"base","text":"base","input":"classic","field":"base","checkbox":"classic","select":"classic","menu":"classic","dialog":"classic","sheet":"classic","toast":"classic","popover":"classic","tooltip":"classic","progress":"classic","skeleton":"base","alert":"base","tabs":"classic","tree":"classic","table":"classic","pagination":"classic","surface":"base","stack":"base","empty":"base","badge":"classic","codeview":"base","toolbar":"base","primitives":"base","shell":"console"},
  layout: "console",
  defaultProject,
  placements,
  loaders: MODULE_LOADERS,
  assemblies,
  remoteMethods: REMOTE_METHODS,
  remoteCachePolicy: REMOTE_CACHE_POLICY,
  topActions: [],
  status: [],
  account: undefined,
  projects: [{"id":"cockpit","title":"驾驶舱","icon":"folder","defaultRoute":"/","defaultTitle":"项目表"}],
} satisfies AppModel<typeof placements, typeof MODULE_LOADERS, typeof assemblies>
