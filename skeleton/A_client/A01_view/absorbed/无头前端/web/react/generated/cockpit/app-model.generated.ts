/**
 * 应用模型（生成物）：由 foundation/tools/build-loaders.mjs 生成，入口「cockpit」。
 * 禁手改；改 pages/<id>/page.ts、module.ts 或 shell.config.ts 后重跑生成器。
 */

import type { AppModel } from '../../../../../../foundation/kernel/domain/app-model.ts'
import { placements } from './module-registry.generated.ts'
import { MODULE_LOADERS } from './module-loaders.generated.ts'
import { assemblies, defaultProject, REMOTE_METHODS, REMOTE_CACHE_POLICY } from './assembly.generated.ts'

export const appModel = {
  appId: "cockpit",
  title: "项目表",
  uiSpecs: {"button":"classic","switch":"classic","icon":"base","text":"base","input":"classic","field":"base","checkbox":"classic","select":"classic","menu":"classic","dialog":"classic","sheet":"classic","toast":"classic","popover":"classic","tooltip":"classic","progress":"classic","skeleton":"base","alert":"base","tabs":"classic","tree":"classic","table":"classic","pagination":"classic","surface":"base","stack":"base","empty":"base","badge":"classic","codeview":"base","toolbar":"base","primitives":"base","shell":"console"},
  layout: "console",
  defaultProject,
  placements,
  loaders: MODULE_LOADERS,
  assemblies,
  remoteMethods: REMOTE_METHODS,
  remoteCachePolicy: REMOTE_CACHE_POLICY,
  topActions: [{"id":"theme","label":"深浅色","icon":"sun"}],
  status: [{"label":"存储","value":"本地"},{"label":"版本","value":"0.1.0"}],
  account: {"items":[{"id":"switch","label":"切换账号"},{"id":"logout","label":"退出登录"}]},
  projects: [{"id":"cockpit","title":"驾驶舱","icon":"folder","defaultRoute":"/","defaultTitle":"项目表"},{"id":"storefront","title":"分层样板","icon":"layers","defaultRoute":"/storefront/catalog","defaultTitle":"商品目录"}],
} satisfies AppModel<typeof placements, typeof MODULE_LOADERS, typeof assemblies>
