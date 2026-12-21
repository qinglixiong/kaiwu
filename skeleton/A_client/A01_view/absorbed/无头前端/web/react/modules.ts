/**
 * 模块注册表（绑定层）：全部来自当前 app 的生成投影。
 * shell 只读这里给出的 nav / page / tab 事实，不认识具体项目模块。
 */
import { buildAppNav, findModulePage, resolveModuleTab } from '../../../kernel/domain/module.ts'
import type { AppShellModel } from '../../../kernel/domain/app-model.ts'
import { appModel } from '@app-model'
import { prefetchPageLoad, type PageLoad } from './shell/page-modules.ts'

for (const { project, module } of appModel.placements) {
  for (const page of module.pages) {
    page.load = appModel.loaders[`${project.id}:${module.id}:${page.id}`] ?? page.load
  }
}

export const modules = appModel.placements.map((item) => item.module)
export const appNav = buildAppNav(appModel.placements)

export function projectAt(path: string) {
  const match = findModulePage(modules, path)
  if (!match) return undefined
  return appModel.placements.find((item) => item.module === match.module)?.project.id
}

export function pageAt(path: string) {
  return findModulePage(modules, path)
}

export function tabAt(path: string) {
  return resolveModuleTab(modules, path)
}

export const appShellModel: AppShellModel = {
  appId: appModel.appId,
  title: appModel.title,
  uiSpecs: appModel.uiSpecs,
  layout: appModel.layout,
  nav: appNav,
  resolveTab: tabAt,
  projects: appModel.projects,
  defaultProject: appModel.defaultProject,
  topActions: appModel.topActions,
  status: appModel.status,
  account: appModel.account,
}

/** 导航悬停/聚焦时预取页面模块（只预取代码，不发业务请求）。 */
export function prefetchPath(path: string): void {
  const load = pageAt(path)?.page.load as PageLoad | undefined
  if (load) prefetchPageLoad(load)
}
